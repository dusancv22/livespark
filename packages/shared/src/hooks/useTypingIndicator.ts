import { useState, useEffect, useCallback, useRef } from 'react';
import { TypingService } from '../services/typing';
import type { TypingIndicator, SenderType } from '../types/chat';

interface UseTypingIndicatorOptions {
  sessionId: string;
  userId?: string;
  senderType?: SenderType;
  autoSubscribe?: boolean;
  typingThrottleMs?: number;
  onTypingStart?: (indicator: TypingIndicator) => void;
  onTypingStop?: (indicator: TypingIndicator) => void;
  onTypingUpdate?: (typingUsers: TypingIndicator[]) => void;
}

interface UseTypingIndicatorReturn {
  typingUsers: TypingIndicator[];
  isTyping: boolean;
  typingCount: number;
  hasTypingUsers: boolean;
  startTyping: () => Promise<void>;
  stopTyping: () => Promise<void>;
  updateTyping: () => Promise<void>;
  isUserTyping: (userId: string) => boolean;
  getTypingUsersByType: (senderType: SenderType) => TypingIndicator[];
  subscribe: () => void;
  unsubscribe: () => void;
  isSubscribed: boolean;
}

export function useTypingIndicator(
  options: UseTypingIndicatorOptions
): UseTypingIndicatorReturn {
  const {
    sessionId,
    userId,
    senderType = 'visitor',
    autoSubscribe = true,
    typingThrottleMs = 1000,
    onTypingStart,
    onTypingStop,
    onTypingUpdate
  } = options;

  const [typingUsers, setTypingUsers] = useState<TypingIndicator[]>([]);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout>();
  const throttleTimeoutRef = useRef<NodeJS.Timeout>();

  // Derived state
  const typingCount = typingUsers.length;
  const hasTypingUsers = typingCount > 0;

  // Subscribe to typing indicators
  const subscribe = useCallback(() => {
    if (isSubscribed || !sessionId) return;

    const callbacks = {
      onTypingStart: (indicator: TypingIndicator) => {
        onTypingStart?.(indicator);
      },
      onTypingStop: (indicator: TypingIndicator) => {
        onTypingStop?.(indicator);
      },
      onTypingUpdate: (users: TypingIndicator[]) => {
        setTypingUsers(users);
        onTypingUpdate?.(users);
      }
    };

    unsubscribeRef.current = TypingService.subscribeToTyping(sessionId, callbacks);
    setIsSubscribed(true);
  }, [sessionId, isSubscribed, onTypingStart, onTypingStop, onTypingUpdate]);

  // Unsubscribe from typing indicators
  const unsubscribe = useCallback(() => {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
      setIsSubscribed(false);
    }
  }, []);

  // Start typing indicator
  const startTyping = useCallback(async () => {
    if (!userId) {
      throw new Error('userId is required to start typing');
    }

    try {
      await TypingService.startTyping(sessionId, userId, senderType);
      setIsTyping(true);

      // Auto-stop typing after timeout
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }

      typingTimeoutRef.current = setTimeout(async () => {
        await stopTyping();
      }, 5000); // 5 seconds auto-stop
    } catch (error) {
      console.error('Failed to start typing:', error);
      throw error;
    }
  }, [sessionId, userId, senderType]);

  // Stop typing indicator
  const stopTyping = useCallback(async () => {
    if (!userId) {
      throw new Error('userId is required to stop typing');
    }

    try {
      await TypingService.stopTyping(sessionId, userId, senderType);
      setIsTyping(false);

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = undefined;
      }
    } catch (error) {
      console.error('Failed to stop typing:', error);
      throw error;
    }
  }, [sessionId, userId, senderType]);

  // Update typing activity
  const updateTyping = useCallback(async () => {
    if (!userId) {
      throw new Error('userId is required to update typing');
    }

    // Throttle typing updates
    if (throttleTimeoutRef.current) {
      return;
    }

    try {
      await TypingService.updateTyping(sessionId, userId, senderType);
      setIsTyping(true);

      // Set throttle timeout
      throttleTimeoutRef.current = setTimeout(() => {
        throttleTimeoutRef.current = undefined;
      }, typingThrottleMs);

      // Reset auto-stop timeout
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }

      typingTimeoutRef.current = setTimeout(async () => {
        await stopTyping();
      }, 5000);
    } catch (error) {
      console.error('Failed to update typing:', error);
      throw error;
    }
  }, [sessionId, userId, senderType, typingThrottleMs, stopTyping]);

  // Utility functions
  const isUserTyping = useCallback((targetUserId: string) => {
    return typingUsers.some(indicator => indicator.user_id === targetUserId);
  }, [typingUsers]);

  const getTypingUsersByType = useCallback((targetSenderType: SenderType) => {
    return typingUsers.filter(indicator => indicator.sender_type === targetSenderType);
  }, [typingUsers]);

  // Auto-subscribe and cleanup
  useEffect(() => {
    if (autoSubscribe && sessionId) {
      subscribe();
    }

    return () => {
      unsubscribe();
    };
  }, [sessionId, autoSubscribe, subscribe, unsubscribe]);

  // Cleanup timeouts on unmount or when dependencies change
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      if (throttleTimeoutRef.current) {
        clearTimeout(throttleTimeoutRef.current);
      }
    };
  }, []);

  // Stop typing when user becomes inactive
  useEffect(() => {
    if (!isTyping || !userId) return;

    let inactivityTimeout: NodeJS.Timeout;

    const resetInactivityTimer = () => {
      if (inactivityTimeout) {
        clearTimeout(inactivityTimeout);
      }

      inactivityTimeout = setTimeout(() => {
        stopTyping().catch(console.error);
      }, 3000); // Stop typing after 3 seconds of inactivity
    };

    // Track activity events
    const events = ['keydown', 'input', 'focus'];
    const handleActivity = () => {
      resetInactivityTimer();
    };

    events.forEach(event => {
      document.addEventListener(event, handleActivity, { passive: true });
    });

    resetInactivityTimer();

    return () => {
      events.forEach(event => {
        document.removeEventListener(event, handleActivity);
      });
      
      if (inactivityTimeout) {
        clearTimeout(inactivityTimeout);
      }
    };
  }, [isTyping, userId, stopTyping]);

  // Auto-stop typing when component unmounts
  useEffect(() => {
    return () => {
      if (isTyping && userId) {
        TypingService.forceStopTyping(sessionId, userId).catch(console.error);
      }
    };
  }, [sessionId, userId, isTyping]);

  return {
    typingUsers,
    isTyping,
    typingCount,
    hasTypingUsers,
    startTyping,
    stopTyping,
    updateTyping,
    isUserTyping,
    getTypingUsersByType,
    subscribe,
    unsubscribe,
    isSubscribed
  };
}

// Helper hook for input field integration
export function useTypingIndicatorInput(
  options: UseTypingIndicatorOptions & {
    inputRef?: React.RefObject<HTMLInputElement | HTMLTextAreaElement>;
  }
) {
  const { inputRef, ...typingOptions } = options;
  const typing = useTypingIndicator(typingOptions);

  useEffect(() => {
    const input = inputRef?.current;
    if (!input) return;

    let typingTimer: NodeJS.Timeout;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't start typing for non-printable keys
      if (e.key.length > 1 && !['Backspace', 'Delete'].includes(e.key)) {
        return;
      }

      typing.updateTyping().catch(console.error);

      // Clear existing timer
      if (typingTimer) {
        clearTimeout(typingTimer);
      }

      // Set timer to stop typing
      typingTimer = setTimeout(() => {
        typing.stopTyping().catch(console.error);
      }, 2000);
    };

    const handleBlur = () => {
      if (typingTimer) {
        clearTimeout(typingTimer);
      }
      typing.stopTyping().catch(console.error);
    };

    input.addEventListener('keydown', handleKeyDown);
    input.addEventListener('blur', handleBlur);

    return () => {
      input.removeEventListener('keydown', handleKeyDown);
      input.removeEventListener('blur', handleBlur);
      
      if (typingTimer) {
        clearTimeout(typingTimer);
      }
    };
  }, [inputRef, typing]);

  return typing;
}