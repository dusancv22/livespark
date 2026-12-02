import type { 
  QueuedMessage, 
  ChatMessage, 
  MessageDeliveryStatus,
  SendMessageRequest 
} from '../types/chat';

interface MessageQueueConfig {
  maxRetries: number;
  retryDelay: number;
  maxQueueSize: number;
  batchSize: number;
  flushInterval: number;
  persistToStorage: boolean;
  storageKey: string;
}

interface QueueMetrics {
  totalQueued: number;
  totalSent: number;
  totalFailed: number;
  currentQueueSize: number;
  averageRetryCount: number;
  oldestMessageAge: number;
}

export class MessageQueue {
  private static queue: Map<string, QueuedMessage> = new Map();
  private static flushInterval?: NodeJS.Timeout;
  private static isProcessing = false;
  private static metrics: QueueMetrics = {
    totalQueued: 0,
    totalSent: 0,
    totalFailed: 0,
    currentQueueSize: 0,
    averageRetryCount: 0,
    oldestMessageAge: 0
  };

  private static config: MessageQueueConfig = {
    maxRetries: 3,
    retryDelay: 1000,
    maxQueueSize: 1000,
    batchSize: 10,
    flushInterval: 2000, // 2 seconds
    persistToStorage: true,
    storageKey: 'livespark_message_queue'
  };

  // Initialize message queue
  static initialize(customConfig?: Partial<MessageQueueConfig>): void {
    if (customConfig) {
      this.config = { ...this.config, ...customConfig };
    }

    this.loadFromStorage();
    this.startAutoFlush();
  }

  // Add message to queue
  static enqueue(
    message: Omit<ChatMessage, 'id' | 'created_at'>,
    maxRetries?: number
  ): string {
    if (this.queue.size >= this.config.maxQueueSize) {
      // Remove oldest message if queue is full
      const oldestKey = Array.from(this.queue.keys())[0];
      this.queue.delete(oldestKey);
      console.warn('Message queue full, removed oldest message');
    }

    const localId = this.generateLocalId();
    const queuedMessage: QueuedMessage = {
      local_id: localId,
      message: {
        ...message,
        local_id: localId,
        delivery_status: 'pending'
      },
      timestamp: Date.now(),
      retry_count: 0,
      max_retries: maxRetries || this.config.maxRetries
    };

    this.queue.set(localId, queuedMessage);
    this.metrics.totalQueued++;
    this.persistToStorage();

    console.log(`Queued message ${localId} for session ${message.session_id}`);
    return localId;
  }

  // Remove message from queue
  static dequeue(localId: string): void {
    if (this.queue.delete(localId)) {
      this.persistToStorage();
    }
  }

  // Get queued message by local ID
  static getQueuedMessage(localId: string): QueuedMessage | undefined {
    return this.queue.get(localId);
  }

  // Get all queued messages for a session
  static getSessionMessages(sessionId: string): QueuedMessage[] {
    return Array.from(this.queue.values()).filter(
      msg => msg.message.session_id === sessionId
    );
  }

  // Update message delivery status
  static updateMessageStatus(
    localId: string, 
    status: MessageDeliveryStatus,
    serverId?: string
  ): void {
    const queuedMessage = this.queue.get(localId);
    if (queuedMessage) {
      queuedMessage.message.delivery_status = status;
      if (serverId) {
        queuedMessage.message.id = serverId;
      }

      if (status === 'sent' || status === 'delivered') {
        this.metrics.totalSent++;
        this.dequeue(localId);
      } else if (status === 'failed') {
        queuedMessage.retry_count++;
        if (queuedMessage.retry_count >= queuedMessage.max_retries) {
          this.metrics.totalFailed++;
          this.dequeue(localId);
        }
      }

      this.persistToStorage();
    }
  }

  // Retry failed messages
  static async retryFailedMessages(): Promise<void> {
    const failedMessages = Array.from(this.queue.values()).filter(
      msg => msg.message.delivery_status === 'failed' && 
             msg.retry_count < msg.max_retries
    );

    for (const queuedMessage of failedMessages) {
      // A failed message already has retry_count >= 1, so the first retry waits the base delay
      await this.sleep(this.config.retryDelay * Math.pow(2, Math.max(0, queuedMessage.retry_count - 1)));
      await this.processSingleMessage(queuedMessage);
    }
  }

  // Process all queued messages
  static async flush(): Promise<void> {
    if (this.isProcessing || this.queue.size === 0) {
      return;
    }

    this.isProcessing = true;

    try {
      const messages = Array.from(this.queue.values())
        .filter(msg => msg.message.delivery_status === 'pending')
        .sort((a, b) => a.timestamp - b.timestamp)
        .slice(0, this.config.batchSize);

      await this.processBatch(messages);
    } catch (error) {
      console.error('Error processing message queue:', error);
    } finally {
      this.isProcessing = false;
    }
  }

  // Process batch of messages
  private static async processBatch(messages: QueuedMessage[]): Promise<void> {
    const promises = messages.map(msg => this.processSingleMessage(msg));
    await Promise.allSettled(promises);
  }

  // Process single message
  private static async processSingleMessage(queuedMessage: QueuedMessage): Promise<void> {
    try {
      // This would typically call the chat service to send the message
      // For now, we'll simulate the API call
      const success = await this.simulateMessageSend(queuedMessage.message);
      
      if (success) {
        this.updateMessageStatus(queuedMessage.local_id, 'sent');
      } else {
        this.updateMessageStatus(queuedMessage.local_id, 'failed');
      }
    } catch (error) {
      console.error(`Error sending message ${queuedMessage.local_id}:`, error);
      this.updateMessageStatus(queuedMessage.local_id, 'failed');
    }
  }

  // Simulate message sending (to be replaced with actual API call)
  private static async simulateMessageSend(
    message: ChatMessage
  ): Promise<boolean> {
    // Simulate network delay
    await this.sleep(100 + Math.random() * 200);
    
    // Simulate 90% success rate
    return Math.random() > 0.1;
  }

  // Get queue metrics
  static getMetrics(): QueueMetrics {
    const messages = Array.from(this.queue.values());
    const now = Date.now();
    
    const oldestMessage = messages.reduce(
      (oldest, msg) => msg.timestamp < oldest ? msg.timestamp : oldest,
      now
    );

    const totalRetries = messages.reduce((sum, msg) => sum + msg.retry_count, 0);

    return {
      ...this.metrics,
      currentQueueSize: this.queue.size,
      averageRetryCount: messages.length > 0 ? totalRetries / messages.length : 0,
      oldestMessageAge: now - oldestMessage
    };
  }

  // Clear all queued messages
  static clear(): void {
    this.queue.clear();
    this.persistToStorage();
    console.log('Message queue cleared');
  }

  // Clear messages for specific session
  static clearSession(sessionId: string): void {
    const sessionMessages = this.getSessionMessages(sessionId);
    sessionMessages.forEach(msg => {
      this.dequeue(msg.local_id);
    });
    console.log(`Cleared ${sessionMessages.length} messages for session ${sessionId}`);
  }

  // Update configuration
  static updateConfig(newConfig: Partial<MessageQueueConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  static getConfig(): MessageQueueConfig {
    return { ...this.config };
  }

  // Persist queue to localStorage
  private static persistToStorage(): void {
    if (!this.config.persistToStorage || typeof localStorage === 'undefined') {
      return;
    }

    try {
      const queueData = Array.from(this.queue.entries());
      localStorage.setItem(this.config.storageKey, JSON.stringify(queueData));
    } catch (error) {
      console.error('Failed to persist message queue to storage:', error);
    }
  }

  // Load queue from localStorage
  private static loadFromStorage(): void {
    if (!this.config.persistToStorage || typeof localStorage === 'undefined') {
      return;
    }

    try {
      const stored = localStorage.getItem(this.config.storageKey);
      if (stored) {
        const queueData: [string, QueuedMessage][] = JSON.parse(stored);
        this.queue = new Map(queueData);
        console.log(`Loaded ${queueData.length} messages from storage`);
      }
    } catch (error) {
      console.error('Failed to load message queue from storage:', error);
      this.clear();
    }
  }

  // Start auto-flush interval
  private static startAutoFlush(): void {
    if (this.flushInterval) {
      clearInterval(this.flushInterval);
    }

    this.flushInterval = setInterval(() => {
      this.flush().catch(console.error);
    }, this.config.flushInterval);
  }

  // Stop auto-flush
  private static stopAutoFlush(): void {
    if (this.flushInterval) {
      clearInterval(this.flushInterval);
      this.flushInterval = undefined;
    }
  }

  // Generate unique local ID
  private static generateLocalId(): string {
    return `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // Sleep utility
  private static sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Shutdown message queue
  static shutdown(): void {
    this.stopAutoFlush();
    this.persistToStorage();
    this.queue.clear();
  }

  // Get all queued messages (for debugging)
  static getAllMessages(): QueuedMessage[] {
    return Array.from(this.queue.values());
  }

  // Force immediate send of specific message
  static async sendImmediately(localId: string): Promise<void> {
    const queuedMessage = this.queue.get(localId);
    if (queuedMessage && queuedMessage.message.delivery_status === 'pending') {
      await this.processSingleMessage(queuedMessage);
    }
  }

  // Reorder messages by priority (timestamp)
  static reorderMessages(): void {
    const messages = Array.from(this.queue.entries()).sort(
      ([, a], [, b]) => a.timestamp - b.timestamp
    );
    
    this.queue.clear();
    messages.forEach(([id, message]) => {
      this.queue.set(id, message);
    });
    
    this.persistToStorage();
  }
}