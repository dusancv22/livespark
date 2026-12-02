import { useState, useEffect, useCallback, useRef } from 'react';
import { MessageQueue } from '../services/message-queue';
import type { 
  QueuedMessage, 
  ChatMessage, 
  MessageDeliveryStatus 
} from '../types/chat';

interface UseMessageQueueOptions {
  sessionId?: string;
  autoFlushInterval?: number;
  onMessageSent?: (message: QueuedMessage) => void;
  onMessageFailed?: (message: QueuedMessage) => void;
  onQueueUpdate?: (queuedMessages: QueuedMessage[]) => void;
}

interface UseMessageQueueReturn {
  queuedMessages: QueuedMessage[];
  sessionMessages: QueuedMessage[];
  queueMetrics: {
    totalQueued: number;
    totalSent: number;
    totalFailed: number;
    currentQueueSize: number;
    averageRetryCount: number;
    oldestMessageAge: number;
  };
  isProcessing: boolean;
  enqueueMessage: (message: Omit<ChatMessage, 'id' | 'created_at'>, maxRetries?: number) => string;
  dequeueMessage: (localId: string) => void;
  updateMessageStatus: (localId: string, status: MessageDeliveryStatus, serverId?: string) => void;
  retryFailedMessages: () => Promise<void>;
  sendMessageImmediately: (localId: string) => Promise<void>;
  clearQueue: () => void;
  clearSessionMessages: () => void;
  flushQueue: () => Promise<void>;
  getQueuedMessage: (localId: string) => QueuedMessage | undefined;
}

export function useMessageQueue(
  options: UseMessageQueueOptions = {}
): UseMessageQueueReturn {
  const {
    sessionId,
    autoFlushInterval = 2000,
    onMessageSent,
    onMessageFailed,
    onQueueUpdate
  } = options;

  const [queuedMessages, setQueuedMessages] = useState<QueuedMessage[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  
  const flushIntervalRef = useRef<NodeJS.Timeout>();
  const pollIntervalRef = useRef<NodeJS.Timeout>();

  // Update queued messages state
  const updateQueuedMessages = useCallback(() => {
    const allMessages = MessageQueue.getAllMessages();
    setQueuedMessages(allMessages);
    onQueueUpdate?.(allMessages);
  }, [onQueueUpdate]);

  // Get session-specific messages
  const sessionMessages = sessionId 
    ? queuedMessages.filter(msg => msg.message.session_id === sessionId)
    : [];

  // Queue operations
  const enqueueMessage = useCallback((
    message: Omit<ChatMessage, 'id' | 'created_at'>,
    maxRetries?: number
  ): string => {
    const localId = MessageQueue.enqueue(message, maxRetries);
    updateQueuedMessages();
    return localId;
  }, [updateQueuedMessages]);

  const dequeueMessage = useCallback((localId: string) => {
    MessageQueue.dequeue(localId);
    updateQueuedMessages();
  }, [updateQueuedMessages]);

  const updateMessageStatus = useCallback((
    localId: string,
    status: MessageDeliveryStatus,
    serverId?: string
  ) => {
    const message = MessageQueue.getQueuedMessage(localId);
    
    MessageQueue.updateMessageStatus(localId, status, serverId);
    updateQueuedMessages();

    // Trigger callbacks
    if (message) {
      if (status === 'sent' || status === 'delivered') {
        onMessageSent?.(message);
      } else if (status === 'failed') {
        onMessageFailed?.(message);
      }
    }
  }, [updateQueuedMessages, onMessageSent, onMessageFailed]);

  const retryFailedMessages = useCallback(async () => {
    setIsProcessing(true);
    try {
      await MessageQueue.retryFailedMessages();
      updateQueuedMessages();
    } finally {
      setIsProcessing(false);
    }
  }, [updateQueuedMessages]);

  const sendMessageImmediately = useCallback(async (localId: string) => {
    setIsProcessing(true);
    try {
      await MessageQueue.sendImmediately(localId);
      updateQueuedMessages();
    } finally {
      setIsProcessing(false);
    }
  }, [updateQueuedMessages]);

  const clearQueue = useCallback(() => {
    MessageQueue.clear();
    updateQueuedMessages();
  }, [updateQueuedMessages]);

  const clearSessionMessages = useCallback(() => {
    if (sessionId) {
      MessageQueue.clearSession(sessionId);
      updateQueuedMessages();
    }
  }, [sessionId, updateQueuedMessages]);

  const flushQueue = useCallback(async () => {
    setIsProcessing(true);
    try {
      await MessageQueue.flush();
      updateQueuedMessages();
    } finally {
      setIsProcessing(false);
    }
  }, [updateQueuedMessages]);

  const getQueuedMessage = useCallback((localId: string) => {
    return MessageQueue.getQueuedMessage(localId);
  }, []);

  // Get queue metrics
  const queueMetrics = MessageQueue.getMetrics();

  // Auto-flush setup
  useEffect(() => {
    if (autoFlushInterval > 0) {
      flushIntervalRef.current = setInterval(() => {
        flushQueue().catch(console.error);
      }, autoFlushInterval);

      return () => {
        if (flushIntervalRef.current) {
          clearInterval(flushIntervalRef.current);
        }
      };
    }
  }, [autoFlushInterval, flushQueue]);

  // Periodic queue state updates
  useEffect(() => {
    pollIntervalRef.current = setInterval(() => {
      updateQueuedMessages();
    }, 1000); // Poll every second

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [updateQueuedMessages]);

  // Initial queue state
  useEffect(() => {
    updateQueuedMessages();
  }, [updateQueuedMessages]);

  return {
    queuedMessages,
    sessionMessages,
    queueMetrics,
    isProcessing,
    enqueueMessage,
    dequeueMessage,
    updateMessageStatus,
    retryFailedMessages,
    sendMessageImmediately,
    clearQueue,
    clearSessionMessages,
    flushQueue,
    getQueuedMessage
  };
}

// Specialized hook for offline message handling
export function useOfflineMessageQueue(sessionId: string) {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const messageQueue = useMessageQueue({
    sessionId,
    onMessageSent: (message) => {
      console.log('Message sent from offline queue:', message.local_id);
    },
    onMessageFailed: (message) => {
      console.warn('Message failed from offline queue:', message.local_id);
    }
  });

  // Track online/offline status
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // Flush queue when coming back online
      messageQueue.flushQueue().catch(console.error);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [messageQueue]);

  // Enhanced enqueue that handles offline state
  const sendMessage = useCallback((
    message: Omit<ChatMessage, 'id' | 'created_at'>
  ) => {
    if (isOnline) {
      // Try to send immediately when online
      const localId = messageQueue.enqueueMessage(message);
      messageQueue.sendMessageImmediately(localId).catch(console.error);
      return localId;
    } else {
      // Queue for later when offline
      return messageQueue.enqueueMessage(message);
    }
  }, [isOnline, messageQueue]);

  return {
    ...messageQueue,
    sendMessage,
    isOnline,
    hasQueuedMessages: messageQueue.sessionMessages.length > 0
  };
}