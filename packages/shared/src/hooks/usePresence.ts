import { useState, useEffect, useCallback, useRef } from 'react';
import { PresenceService } from '../services/presence';
import type { PresenceState, PresenceStatus, SenderType } from '../types/chat';

interface UsePresenceOptions {
  channelName: string;
  userId?: string;
  autoSubscribe?: boolean;
  updateActivityOnMount?: boolean;
  onUserJoin?: (user: PresenceState) => void;
  onUserLeave?: (user: PresenceState) => void;
  onStatusChange?: (userId: string, oldStatus: PresenceStatus, newStatus: PresenceStatus) => void;
}

interface UsePresenceReturn {
  presence: PresenceState[];
  onlineUsers: PresenceState[];
  awayUsers: PresenceState[];
  offlineUsers: PresenceState[];
  presenceCount: {
    online: number;
    away: number;
    offline: number;
    total: number;
  };
  isUserOnline: (userId: string) => boolean;
  getUserPresence: (userId: string) => PresenceState | undefined;
  setOnline: (metadata?: PresenceState['metadata']) => Promise<void>;
  setAway: (metadata?: PresenceState['metadata']) => Promise<void>;
  setOffline: () => Promise<void>;
  updateActivity: () => Promise<void>;
  updatePresence: (status: PresenceStatus, metadata?: PresenceState['metadata']) => Promise<void>;
  subscribe: () => void;
  unsubscribe: () => void;
  isSubscribed: boolean;
}

export function usePresence(options: UsePresenceOptions): UsePresenceReturn {
  const {
    channelName,
    userId,
    autoSubscribe = true,
    updateActivityOnMount = true,
    onUserJoin,
    onUserLeave,
    onStatusChange
  } = options;

  const [presence, setPresence] = useState<PresenceState[]>([]);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const activityTimeoutRef = useRef<NodeJS.Timeout>();

  // Calculate derived presence data
  const onlineUsers = presence.filter(p => p.status === 'online');
  const awayUsers = presence.filter(p => p.status === 'away');
  const offlineUsers = presence.filter(p => p.status === 'offline');
  
  const presenceCount = {
    online: onlineUsers.length,
    away: awayUsers.length,
    offline: offlineUsers.length,
    total: presence.length
  };

  // Subscribe to presence updates
  const subscribe = useCallback(() => {
    if (isSubscribed || !channelName) return;

    const callbacks = {
      onPresenceUpdate: (newPresence: PresenceState[]) => {
        setPresence(newPresence);
      },
      onUserJoin: (user: PresenceState) => {
        onUserJoin?.(user);
      },
      onUserLeave: (user: PresenceState) => {
        onUserLeave?.(user);
      },
      onStatusChange: (userId: string, oldStatus: PresenceStatus, newStatus: PresenceStatus) => {
        onStatusChange?.(userId, oldStatus, newStatus);
      }
    };

    unsubscribeRef.current = PresenceService.subscribeToPresence(channelName, callbacks);
    setIsSubscribed(true);
  }, [channelName, isSubscribed, onUserJoin, onUserLeave, onStatusChange]);

  // Unsubscribe from presence updates
  const unsubscribe = useCallback(() => {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
      setIsSubscribed(false);
    }
  }, []);

  // Presence update methods
  const setOnline = useCallback(async (metadata?: PresenceState['metadata']) => {
    if (!userId) throw new Error('userId is required to update presence');
    await PresenceService.setOnline(channelName, userId, metadata);
  }, [channelName, userId]);

  const setAway = useCallback(async (metadata?: PresenceState['metadata']) => {
    if (!userId) throw new Error('userId is required to update presence');
    await PresenceService.setAway(channelName, userId, metadata);
  }, [channelName, userId]);

  const setOffline = useCallback(async () => {
    if (!userId) throw new Error('userId is required to update presence');
    await PresenceService.setOffline(channelName, userId);
  }, [channelName, userId]);

  const updatePresence = useCallback(async (
    status: PresenceStatus,
    metadata?: PresenceState['metadata']
  ) => {
    if (!userId) throw new Error('userId is required to update presence');
    await PresenceService.updatePresence(channelName, userId, status, metadata);
  }, [channelName, userId]);

  const updateActivity = useCallback(async () => {
    if (!userId) return;
    await PresenceService.updateActivity(channelName, userId);
  }, [channelName, userId]);

  // Utility functions
  const isUserOnline = useCallback((targetUserId: string) => {
    return presence.some(p => p.user_id === targetUserId && p.status === 'online');
  }, [presence]);

  const getUserPresence = useCallback((targetUserId: string) => {
    return presence.find(p => p.user_id === targetUserId);
  }, [presence]);

  // Auto-activity tracking
  useEffect(() => {
    if (!userId || !isSubscribed) return;

    const handleActivity = () => {
      updateActivity().catch(console.error);
    };

    // Track user activity for automatic presence updates
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];
    
    // Throttle activity updates
    const throttledHandleActivity = () => {
      if (activityTimeoutRef.current) {
        clearTimeout(activityTimeoutRef.current);
      }
      
      activityTimeoutRef.current = setTimeout(handleActivity, 5000); // 5 second throttle
    };

    events.forEach(event => {
      document.addEventListener(event, throttledHandleActivity, { passive: true });
    });

    // Initial activity update
    if (updateActivityOnMount) {
      handleActivity();
    }

    return () => {
      events.forEach(event => {
        document.removeEventListener(event, throttledHandleActivity);
      });
      
      if (activityTimeoutRef.current) {
        clearTimeout(activityTimeoutRef.current);
      }
    };
  }, [userId, isSubscribed, updateActivity, updateActivityOnMount]);

  // Auto-subscribe and cleanup
  useEffect(() => {
    if (autoSubscribe && channelName) {
      subscribe();
    }

    return () => {
      unsubscribe();
      if (activityTimeoutRef.current) {
        clearTimeout(activityTimeoutRef.current);
      }
    };
  }, [channelName, autoSubscribe, subscribe, unsubscribe]);

  // Set user offline when component unmounts or userId changes
  useEffect(() => {
    return () => {
      if (userId && isSubscribed) {
        PresenceService.setOffline(channelName, userId).catch(console.error);
      }
    };
  }, [channelName, userId, isSubscribed]);

  return {
    presence,
    onlineUsers,
    awayUsers,
    offlineUsers,
    presenceCount,
    isUserOnline,
    getUserPresence,
    setOnline,
    setAway,
    setOffline,
    updateActivity,
    updatePresence,
    subscribe,
    unsubscribe,
    isSubscribed
  };
}