import { useEffect, useCallback } from 'preact/hooks';
import { MinimalRealtimeService as RealtimeService } from './minimal-realtime';
import type { ChatMessage } from './chat';

interface UseMessageSubscriptionOptions {
  sessionId?: string;
  onNewMessage: (message: ChatMessage) => void;
  onError?: (error: string) => void;
}

export function useMessageSubscription(options: UseMessageSubscriptionOptions) {
  const { sessionId, onNewMessage, onError } = options;

  const handleNewMessage = useCallback((message: ChatMessage) => {
    // Only handle messages from agents (visitors' own messages are handled locally)
    if (message.sender_type === 'agent') {
      onNewMessage(message);
    }
  }, [onNewMessage]);

  const handleError = useCallback((error: string) => {
    onError?.(error);
  }, [onError]);

  useEffect(() => {
    if (!sessionId) return;

    // Subscribe to new messages for this session
    const unsubscribe = RealtimeService.subscribeToMessages({
      sessionId,
      onMessage: handleNewMessage,
    });

    // Subscribe to errors
    const unsubscribeError = RealtimeService.onError(handleError);

    return () => {
      unsubscribe();
      unsubscribeError();
    };
  }, [sessionId, handleNewMessage, handleError]);
}

// Simplified hook for initial message loading
export function useInitialMessages(sessionId?: string) {
  const { ChatService } = require('./chat');
  
  const loadMessages = useCallback(async (): Promise<ChatMessage[]> => {
    if (!sessionId) return [];
    
    try {
      return await ChatService.getMessages(sessionId);
    } catch (error) {
      console.error('Failed to load initial messages:', error);
      return [];
    }
  }, [sessionId]);

  return { loadMessages };
}