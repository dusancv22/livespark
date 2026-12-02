// Export all real-time hooks
export { useRealtimeConnection } from './useRealtimeConnection';
export { usePresence } from './usePresence';
export { useTypingIndicator, useTypingIndicatorInput } from './useTypingIndicator';
export { useMessageQueue, useOfflineMessageQueue } from './useMessageQueue';
export { useConnectionStatus, useNetworkStatus } from './useConnectionStatus';

// Re-export types that hooks use
export type {
  ConnectionState,
  ConnectionConfig,
  ConnectionMetrics,
  PresenceState,
  PresenceStatus,
  TypingIndicator,
  QueuedMessage,
  MessageDeliveryStatus
} from '../types/chat';