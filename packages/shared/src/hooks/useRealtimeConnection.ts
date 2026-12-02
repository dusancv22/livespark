import { useState, useEffect, useCallback, useRef } from 'react';
import { RealtimeService } from '../services/realtime';
import type { ConnectionState, ConnectionConfig, ConnectionMetrics } from '../types/chat';

interface UseRealtimeConnectionOptions {
  autoConnect?: boolean;
  onConnectionChange?: (state: ConnectionState) => void;
  onError?: (error: Error) => void;
  reconnectOnError?: boolean;
}

interface UseRealtimeConnectionReturn {
  connectionState: ConnectionState;
  metrics: ConnectionMetrics;
  isConnected: boolean;
  isConnecting: boolean;
  hasError: boolean;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  reconnect: () => Promise<void>;
  updateConfig: (config: Partial<ConnectionConfig>) => void;
  getConfig: () => ConnectionConfig;
  resetMetrics: () => void;
}

export function useRealtimeConnection(
  options: UseRealtimeConnectionOptions = {}
): UseRealtimeConnectionReturn {
  const {
    autoConnect = true,
    onConnectionChange,
    onError,
    reconnectOnError = true
  } = options;

  const [connectionState, setConnectionState] = useState<ConnectionState>({
    status: 'disconnected',
    reconnectAttempts: 0,
    channels: []
  });
  
  const [metrics, setMetrics] = useState<ConnectionMetrics>(() => 
    RealtimeService.getMetrics()
  );

  const reconnectTimeoutRef = useRef<NodeJS.Timeout>();
  const metricsIntervalRef = useRef<NodeJS.Timeout>();

  // Update metrics periodically
  const updateMetrics = useCallback(() => {
    setMetrics(RealtimeService.getMetrics());
  }, []);

  // Initialize connection monitoring
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    const initializeConnection = async () => {
      try {
        // Subscribe to connection state changes
        unsubscribe = RealtimeService.onConnectionStateChange((state) => {
          setConnectionState(state);
          onConnectionChange?.(state);

          // Handle reconnection on error
          if (state.status === 'error' && reconnectOnError && state.lastError) {
            onError?.(state.lastError);
            
            // Retry connection after delay
            if (reconnectTimeoutRef.current) {
              clearTimeout(reconnectTimeoutRef.current);
            }
            
            reconnectTimeoutRef.current = setTimeout(() => {
              RealtimeService.reconnect().catch(console.error);
            }, 3000);
          }
        });

        // Auto-connect if requested
        if (autoConnect) {
          await RealtimeService.initialize();
        }
      } catch (error) {
        console.error('Failed to initialize realtime connection:', error);
        onError?.(error as Error);
      }
    };

    initializeConnection();

    // Start metrics updates
    metricsIntervalRef.current = setInterval(updateMetrics, 5000);

    return () => {
      unsubscribe?.();
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (metricsIntervalRef.current) {
        clearInterval(metricsIntervalRef.current);
      }
    };
  }, [autoConnect, onConnectionChange, onError, reconnectOnError, updateMetrics]);

  // Connection methods
  const connect = useCallback(async () => {
    try {
      await RealtimeService.initialize();
    } catch (error) {
      onError?.(error as Error);
      throw error;
    }
  }, [onError]);

  const disconnect = useCallback(async () => {
    try {
      RealtimeService.shutdown();
    } catch (error) {
      onError?.(error as Error);
      throw error;
    }
  }, [onError]);

  const reconnect = useCallback(async () => {
    try {
      await RealtimeService.reconnect();
    } catch (error) {
      onError?.(error as Error);
      throw error;
    }
  }, [onError]);

  const updateConfig = useCallback((config: Partial<ConnectionConfig>) => {
    RealtimeService.updateConfig(config);
  }, []);

  const getConfig = useCallback(() => {
    return RealtimeService.getConfig();
  }, []);

  const resetMetrics = useCallback(() => {
    RealtimeService.resetMetrics();
    updateMetrics();
  }, [updateMetrics]);

  return {
    connectionState,
    metrics,
    isConnected: connectionState.status === 'connected',
    isConnecting: connectionState.status === 'connecting',
    hasError: connectionState.status === 'error',
    connect,
    disconnect,
    reconnect,
    updateConfig,
    getConfig,
    resetMetrics
  };
}