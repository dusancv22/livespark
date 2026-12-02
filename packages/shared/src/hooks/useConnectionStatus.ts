import { useState, useEffect, useCallback, useRef } from 'react';
import { RealtimeService } from '../services/realtime';
import { ConnectionManager } from '../services/connection-manager';
import type { ConnectionStatus, ConnectionState } from '../types/chat';

interface UseConnectionStatusOptions {
  onStatusChange?: (status: ConnectionStatus) => void;
  onReconnectAttempt?: (attempt: number) => void;
  onReconnectSuccess?: () => void;
  onReconnectFailure?: (error: Error) => void;
  autoReconnect?: boolean;
  maxReconnectAttempts?: number;
  reconnectDelay?: number;
}

interface UseConnectionStatusReturn {
  status: ConnectionStatus;
  isConnected: boolean;
  isConnecting: boolean;
  isDisconnected: boolean;
  hasError: boolean;
  reconnectAttempts: number;
  lastConnected?: Date;
  lastError?: Error;
  activeChannels: string[];
  connectionMetrics: {
    totalConnections: number;
    activeConnections: number;
    visitorConnections: number;
    agentConnections: number;
    averageSessionDuration: number;
    connectionsPerWebsite: Record<string, number>;
  };
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  reconnect: () => Promise<void>;
  forceReconnect: () => Promise<void>;
  createConnection: (websiteId: string, sessionId: string, userId: string, type: 'visitor' | 'agent') => string;
  removeConnection: (connectionId: string) => void;
  updateActivity: (connectionId: string) => void;
}

export function useConnectionStatus(
  options: UseConnectionStatusOptions = {}
): UseConnectionStatusReturn {
  const {
    onStatusChange,
    onReconnectAttempt,
    onReconnectSuccess,
    onReconnectFailure,
    autoReconnect = true,
    maxReconnectAttempts = 5,
    reconnectDelay = 1000
  } = options;

  const [connectionState, setConnectionState] = useState<ConnectionState>({
    status: 'disconnected',
    reconnectAttempts: 0,
    channels: []
  });

  const [connectionMetrics, setConnectionMetrics] = useState(() => 
    ConnectionManager.getConnectionMetrics()
  );

  const reconnectTimeoutRef = useRef<NodeJS.Timeout>();
  const metricsIntervalRef = useRef<NodeJS.Timeout>();
  const isReconnectingRef = useRef(false);

  // Update connection metrics
  const updateMetrics = useCallback(() => {
    setConnectionMetrics(ConnectionManager.getConnectionMetrics());
  }, []);

  // Derived state
  const isConnected = connectionState.status === 'connected';
  const isConnecting = connectionState.status === 'connecting';
  const isDisconnected = connectionState.status === 'disconnected';
  const hasError = connectionState.status === 'error';

  // Connection methods
  const connect = useCallback(async () => {
    try {
      await RealtimeService.initialize();
    } catch (error) {
      console.error('Failed to connect:', error);
      throw error;
    }
  }, []);

  const disconnect = useCallback(async () => {
    try {
      RealtimeService.shutdown();
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = undefined;
      }
      isReconnectingRef.current = false;
    } catch (error) {
      console.error('Failed to disconnect:', error);
      throw error;
    }
  }, []);

  const reconnect = useCallback(async () => {
    if (isReconnectingRef.current) {
      return; // Already attempting to reconnect
    }

    try {
      isReconnectingRef.current = true;
      await RealtimeService.reconnect();
      onReconnectSuccess?.();
    } catch (error) {
      console.error('Failed to reconnect:', error);
      onReconnectFailure?.(error as Error);
      throw error;
    } finally {
      isReconnectingRef.current = false;
    }
  }, [onReconnectSuccess, onReconnectFailure]);

  const forceReconnect = useCallback(async () => {
    isReconnectingRef.current = false;
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = undefined;
    }
    await reconnect();
  }, [reconnect]);

  // Connection manager methods
  const createConnection = useCallback((
    websiteId: string,
    sessionId: string,
    userId: string,
    type: 'visitor' | 'agent'
  ): string => {
    const connectionId = ConnectionManager.createConnection(websiteId, sessionId, userId, type);
    updateMetrics();
    return connectionId;
  }, [updateMetrics]);

  const removeConnection = useCallback((connectionId: string) => {
    ConnectionManager.removeConnection(connectionId);
    updateMetrics();
  }, [updateMetrics]);

  const updateActivity = useCallback((connectionId: string) => {
    ConnectionManager.updateActivity(connectionId);
    updateMetrics();
  }, [updateMetrics]);

  // Auto-reconnect logic
  const attemptReconnect = useCallback(async (attempt: number) => {
    if (attempt > maxReconnectAttempts || !autoReconnect) {
      console.error(`Max reconnection attempts (${maxReconnectAttempts}) reached`);
      return;
    }

    onReconnectAttempt?.(attempt);

    const delay = reconnectDelay * Math.pow(2, attempt - 1); // Exponential backoff
    
    reconnectTimeoutRef.current = setTimeout(async () => {
      try {
        await reconnect();
      } catch (error) {
        // Schedule next attempt
        await attemptReconnect(attempt + 1);
      }
    }, delay);
  }, [maxReconnectAttempts, autoReconnect, onReconnectAttempt, reconnectDelay, reconnect]);

  // Set up connection state monitoring
  useEffect(() => {
    const unsubscribe = RealtimeService.onConnectionStateChange((newState) => {
      setConnectionState(newState);
      onStatusChange?.(newState.status);

      // Handle reconnection on connection loss
      if (newState.status === 'disconnected' || newState.status === 'error') {
        if (autoReconnect && !isReconnectingRef.current) {
          attemptReconnect(newState.reconnectAttempts + 1);
        }
      } else if (newState.status === 'connected') {
        // Clear reconnection timeout on successful connection
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = undefined;
        }
        isReconnectingRef.current = false;
      }
    });

    return () => {
      unsubscribe();
    };
  }, [onStatusChange, autoReconnect, attemptReconnect]);

  // Set up metrics updates
  useEffect(() => {
    metricsIntervalRef.current = setInterval(updateMetrics, 5000);

    return () => {
      if (metricsIntervalRef.current) {
        clearInterval(metricsIntervalRef.current);
      }
    };
  }, [updateMetrics]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (metricsIntervalRef.current) {
        clearInterval(metricsIntervalRef.current);
      }
    };
  }, []);

  // Monitor browser online/offline events
  useEffect(() => {
    const handleOnline = () => {
      if (autoReconnect && !isConnected) {
        forceReconnect().catch(console.error);
      }
    };

    const handleOffline = () => {
      console.log('Browser went offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [autoReconnect, isConnected, forceReconnect]);

  // Page visibility API integration
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && autoReconnect && !isConnected) {
        // Reconnect when page becomes visible
        forceReconnect().catch(console.error);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [autoReconnect, isConnected, forceReconnect]);

  return {
    status: connectionState.status,
    isConnected,
    isConnecting,
    isDisconnected,
    hasError,
    reconnectAttempts: connectionState.reconnectAttempts,
    lastConnected: connectionState.lastConnected,
    lastError: connectionState.lastError,
    activeChannels: connectionState.channels,
    connectionMetrics,
    connect,
    disconnect,
    reconnect,
    forceReconnect,
    createConnection,
    removeConnection,
    updateActivity
  };
}

// Specialized hook for monitoring network status
export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [networkType, setNetworkType] = useState<string>('unknown');

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Network Information API (if available)
    if ('connection' in navigator) {
      const connection = (navigator as any).connection;
      setNetworkType(connection.effectiveType || 'unknown');

      const handleNetworkChange = () => {
        setNetworkType(connection.effectiveType || 'unknown');
      };

      connection.addEventListener('change', handleNetworkChange);

      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        connection.removeEventListener('change', handleNetworkChange);
      };
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return {
    isOnline,
    isOffline: !isOnline,
    networkType
  };
}