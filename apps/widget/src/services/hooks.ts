import { useEffect, useCallback, useRef, useState } from 'preact/hooks';
import { MinimalRealtimeService as RealtimeService } from './minimal-realtime';
import { ChatService } from './chat';
import type { 
  ConnectionStatus, 
  ChatMessage, 
  SendMessageRequest,
  VisitorInfo 
} from './chat';

// Hook for real-time connection management
interface UseRealtimeConnectionOptions {
  onConnectionChange: (status: ConnectionStatus) => void;
  onError: (error: string) => void;
}

export function useRealtimeConnection(options: UseRealtimeConnectionOptions) {
  const { onConnectionChange, onError } = options;
  const connectionTimeoutRef = useRef<NodeJS.Timeout>();
  const reconnectTimeoutRef = useRef<NodeJS.Timeout>();
  const [isConnected, setIsConnected] = useState(false);

  const connect = useCallback(async () => {
    try {
      // Clear any existing timeout
      if (connectionTimeoutRef.current) {
        clearTimeout(connectionTimeoutRef.current);
      }

      await RealtimeService.initialize();
      setIsConnected(true);
    } catch (error) {
      setIsConnected(false);
      onError(error instanceof Error ? error.message : 'Connection failed');
      
      // Auto-retry after 5 seconds
      reconnectTimeoutRef.current = setTimeout(() => {
        connect().catch(() => {}); // Silent retry
      }, 5000);
    }
  }, [onError]);

  const disconnect = useCallback(() => {
    // Clear timeouts
    if (connectionTimeoutRef.current) {
      clearTimeout(connectionTimeoutRef.current);
    }
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
    }

    RealtimeService.disconnect();
    setIsConnected(false);
  }, []);

  useEffect(() => {
    // Subscribe to connection status changes
    const unsubscribeConnection = RealtimeService.onConnectionChange((status) => {
      onConnectionChange(status);
      setIsConnected(status === 'connected');
    });

    const unsubscribeError = RealtimeService.onError((error) => {
      onError(error);
      setIsConnected(false);
    });

    return () => {
      unsubscribeConnection();
      unsubscribeError();
      disconnect();
    };
  }, [onConnectionChange, onError, disconnect]);

  return {
    connect,
    disconnect,
    isConnected,
  };
}

// Hook for message queue with offline support
interface UseMessageQueueOptions {
  onMessageSent: (message: ChatMessage) => void;
  onError: (error: string) => void;
}

interface QueuedMessage {
  id: string;
  request: SendMessageRequest;
  timestamp: number;
  retries: number;
}

export function useMessageQueue(options: UseMessageQueueOptions) {
  const { onMessageSent, onError } = options;
  const queueRef = useRef<QueuedMessage[]>([]);
  const retryTimeoutRef = useRef<NodeJS.Timeout>();

  const sendMessage = useCallback(async (request: SendMessageRequest): Promise<ChatMessage> => {
    try {
      const message = await ChatService.sendMessage(request);
      onMessageSent(message);
      return message;
    } catch (error) {
      // Add to queue for retry
      const queuedMessage: QueuedMessage = {
        id: crypto.randomUUID(),
        request,
        timestamp: Date.now(),
        retries: 0,
      };
      
      queueRef.current.push(queuedMessage);
      
      // Create optimistic message for immediate UI feedback
      const optimisticMessage: ChatMessage = {
        id: queuedMessage.id,
        session_id: request.session_id,
        sender_type: 'visitor',
        sender_id: 'anonymous',
        content: request.content,
        message_type: request.message_type || 'text',
        created_at: new Date().toISOString(),
        delivery_status: 'pending',
      };
      
      onMessageSent(optimisticMessage);
      
      const errorMessage = error instanceof Error ? error.message : 'Failed to send message';
      onError(errorMessage);
      
      return optimisticMessage;
    }
  }, [onMessageSent, onError]);

  const retryFailedMessages = useCallback(async () => {
    const queue = [...queueRef.current];
    queueRef.current = [];

    for (const queuedMessage of queue) {
      if (queuedMessage.retries >= 3) {
        // Max retries exceeded
        onError('Message failed to send after multiple attempts');
        continue;
      }

      try {
        const message = await ChatService.sendMessage(queuedMessage.request);
        // Update the optimistic message with real data
        onMessageSent({ ...message, id: queuedMessage.id });
      } catch (error) {
        // Re-queue with increased retry count
        queueRef.current.push({
          ...queuedMessage,
          retries: queuedMessage.retries + 1,
        });
      }
    }

    // Schedule next retry if there are still queued messages
    if (queueRef.current.length > 0) {
      retryTimeoutRef.current = setTimeout(retryFailedMessages, 30000); // 30 seconds
    }
  }, [onMessageSent, onError]);

  useEffect(() => {
    return () => {
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
      }
    };
  }, []);

  return {
    sendMessage,
    retryFailedMessages,
  };
}

// Hook for typing indicators
interface UseTypingIndicatorOptions {
  sessionId?: string;
  onTypingChange: (isTyping: boolean) => void;
}

export function useTypingIndicator(options: UseTypingIndicatorOptions) {
  const { sessionId, onTypingChange } = options;
  const typingTimeoutRef = useRef<NodeJS.Timeout>();
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!sessionId) return;

    // Subscribe to typing indicators from agents
    const unsubscribe = RealtimeService.subscribeToTyping({
      sessionId,
      onTypingChange,
    });

    setIsConnected(true);

    return () => {
      unsubscribe();
      setIsConnected(false);
    };
  }, [sessionId, onTypingChange]);

  const startTyping = useCallback(() => {
    if (!sessionId || !isConnected) return;

    RealtimeService.sendTypingIndicator(sessionId, true);

    // Auto-stop typing after 3 seconds
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    
    typingTimeoutRef.current = setTimeout(() => {
      stopTyping();
    }, 3000);
  }, [sessionId, isConnected]);

  const stopTyping = useCallback(() => {
    if (!sessionId || !isConnected) return;

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    RealtimeService.sendTypingIndicator(sessionId, false);
  }, [sessionId, isConnected]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  return {
    startTyping,
    stopTyping,
  };
}

// Export everything to match mock interface
export { ChatService, type VisitorInfo };