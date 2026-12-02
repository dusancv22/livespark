import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import type { QueuedMessage, ChatMessage } from '../../types/chat';

/**
 * MessageQueue keeps all of its state (queue, config, metrics, isProcessing,
 * flush interval) in static fields. To keep tests independent, every test gets
 * a freshly evaluated copy of the module via vi.resetModules() + dynamic import.
 */
type MessageQueueClass = typeof import('../../services/message-queue').MessageQueue;

/** Private members we need to stub so tests never hit the random/simulated network. */
interface MessageQueueInternals {
  simulateMessageSend: (message: QueuedMessage['message']) => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
}

type NewMessage = Omit<ChatMessage, 'id' | 'created_at'>;

const DEFAULT_STORAGE_KEY = 'livespark_message_queue';

const createMessage = (overrides: Partial<NewMessage> = {}): NewMessage => ({
  session_id: 'session-123',
  sender_type: 'visitor',
  sender_id: 'visitor-1',
  content: 'Hello, world!',
  message_type: 'text',
  metadata: {},
  ...overrides,
});

const createStoredMessage = (
  localId: string,
  timestamp: number,
  overrides: Partial<QueuedMessage> = {}
): [string, QueuedMessage] => [
  localId,
  {
    local_id: localId,
    message: { ...createMessage(), local_id: localId, delivery_status: 'pending' },
    timestamp,
    retry_count: 0,
    max_retries: 3,
    ...overrides,
  },
];

const createStorageMock = () => ({
  getItem: vi.fn<[string], string | null>(() => null),
  setItem: vi.fn<[string, string], void>(),
  removeItem: vi.fn<[string], void>(),
  clear: vi.fn<[], void>(),
});

describe('MessageQueue', () => {
  let MessageQueue: MessageQueueClass;
  let storage: ReturnType<typeof createStorageMock>;
  let consoleWarnSpy: MockInstance<Parameters<Console['warn']>, void>;
  let consoleErrorSpy: MockInstance<Parameters<Console['error']>, void>;

  const internals = () => MessageQueue as unknown as MessageQueueInternals;
  const mockSend = () => vi.spyOn(internals(), 'simulateMessageSend');
  const mockSleep = () => vi.spyOn(internals(), 'sleep').mockResolvedValue(undefined);

  beforeEach(async () => {
    storage = createStorageMock();
    vi.stubGlobal('localStorage', storage);

    vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.resetModules();
    ({ MessageQueue } = await import('../../services/message-queue'));

    vi.useFakeTimers();
  });

  afterEach(() => {
    MessageQueue.shutdown();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('Initialization', () => {
    it('should initialize with default configuration', () => {
      MessageQueue.initialize();

      const config = MessageQueue.getConfig();
      expect(config.maxRetries).toBe(3);
      expect(config.retryDelay).toBe(1000);
      expect(config.maxQueueSize).toBe(1000);
      expect(config.batchSize).toBe(10);
      expect(config.flushInterval).toBe(2000);
    });

    it('should initialize with custom configuration', () => {
      MessageQueue.initialize({
        maxRetries: 5,
        retryDelay: 2000,
        maxQueueSize: 500,
      });

      const config = MessageQueue.getConfig();
      expect(config.maxRetries).toBe(5);
      expect(config.retryDelay).toBe(2000);
      expect(config.maxQueueSize).toBe(500);
      expect(config.batchSize).toBe(10); // untouched default
    });

    it('should load messages from storage on initialization', () => {
      storage.getItem.mockReturnValue(JSON.stringify([createStoredMessage('local_123', Date.now())]));

      MessageQueue.initialize();

      expect(storage.getItem).toHaveBeenCalledWith(DEFAULT_STORAGE_KEY);
      const messages = MessageQueue.getAllMessages();
      expect(messages).toHaveLength(1);
      expect(messages[0].local_id).toBe('local_123');
    });

    it('should handle storage loading errors gracefully', () => {
      storage.getItem.mockReturnValue('invalid-json');

      MessageQueue.initialize();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to load message queue from storage'),
        expect.any(SyntaxError)
      );
      expect(MessageQueue.getAllMessages()).toHaveLength(0);
    });
  });

  describe('Message Enqueueing', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should enqueue a message and return local ID', () => {
      const localId = MessageQueue.enqueue(createMessage());

      expect(localId).toMatch(/^local_\d+_[a-z0-9]+$/);
      expect(MessageQueue.getAllMessages()).toHaveLength(1);

      const queuedMessage = MessageQueue.getQueuedMessage(localId);
      expect(queuedMessage).toBeDefined();
      expect(queuedMessage!.message.content).toBe('Hello, world!');
      expect(queuedMessage!.message.delivery_status).toBe('pending');
    });

    it('should apply custom max retries to message', () => {
      const localId = MessageQueue.enqueue(createMessage(), 5);

      expect(MessageQueue.getQueuedMessage(localId)!.max_retries).toBe(5);
    });

    it('should handle queue size limits', () => {
      MessageQueue.updateConfig({ maxQueueSize: 2 });

      const oldest = MessageQueue.enqueue(createMessage({ content: 'first' }));
      const second = MessageQueue.enqueue(createMessage({ content: 'second' }));
      // Queue is full: adding a third message must evict the oldest one
      const third = MessageQueue.enqueue(createMessage({ content: 'third' }));

      expect(MessageQueue.getAllMessages()).toHaveLength(2);
      expect(MessageQueue.getQueuedMessage(oldest)).toBeUndefined();
      expect(MessageQueue.getQueuedMessage(second)).toBeDefined();
      expect(MessageQueue.getQueuedMessage(third)).toBeDefined();
      expect(consoleWarnSpy).toHaveBeenCalledWith('Message queue full, removed oldest message');
    });

    it('should persist to storage after enqueueing', () => {
      const localId = MessageQueue.enqueue(createMessage());

      expect(storage.setItem).toHaveBeenCalledWith(DEFAULT_STORAGE_KEY, expect.any(String));
      const [, serialized] = storage.setItem.mock.calls[storage.setItem.mock.calls.length - 1];
      const persisted: [string, QueuedMessage][] = JSON.parse(serialized);
      expect(persisted.map(([id]) => id)).toEqual([localId]);
    });

    it('should update metrics on enqueue', () => {
      MessageQueue.enqueue(createMessage());

      const metrics = MessageQueue.getMetrics();
      expect(metrics.totalQueued).toBe(1);
      expect(metrics.currentQueueSize).toBe(1);
    });
  });

  describe('Message Dequeueing', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should remove message from queue', () => {
      const localId = MessageQueue.enqueue(createMessage());
      expect(MessageQueue.getAllMessages()).toHaveLength(1);

      MessageQueue.dequeue(localId);

      expect(MessageQueue.getAllMessages()).toHaveLength(0);
    });

    it('should persist to storage after dequeueing', () => {
      const localId = MessageQueue.enqueue(createMessage());
      storage.setItem.mockClear();

      MessageQueue.dequeue(localId);

      expect(storage.setItem).toHaveBeenCalledWith(DEFAULT_STORAGE_KEY, '[]');
    });

    it('should handle dequeueing non-existent message gracefully', () => {
      expect(() => MessageQueue.dequeue('non-existent')).not.toThrow();
    });
  });

  describe('Message Status Updates', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should update message delivery status', () => {
      const localId = MessageQueue.enqueue(createMessage());

      // 'failed' below max_retries is a non-terminal status: the message stays queued
      MessageQueue.updateMessageStatus(localId, 'failed');

      const queuedMessage = MessageQueue.getQueuedMessage(localId);
      expect(queuedMessage).toBeDefined();
      expect(queuedMessage!.message.delivery_status).toBe('failed');
    });

    it('should set server ID when message is sent', () => {
      const localId = MessageQueue.enqueue(createMessage());
      const queuedMessage = MessageQueue.getQueuedMessage(localId)!;

      MessageQueue.updateMessageStatus(localId, 'sent', 'server-123');

      expect((queuedMessage.message as Partial<ChatMessage>).id).toBe('server-123');
      // Successfully sent messages leave the queue
      expect(MessageQueue.getQueuedMessage(localId)).toBeUndefined();
      expect(MessageQueue.getMetrics().totalSent).toBe(1);
    });

    it('should increment retry count on failure', () => {
      const localId = MessageQueue.enqueue(createMessage());

      MessageQueue.updateMessageStatus(localId, 'failed');

      expect(MessageQueue.getQueuedMessage(localId)!.retry_count).toBe(1);
    });

    it('should dequeue message after max retries exceeded', () => {
      const localId = MessageQueue.enqueue(createMessage(), 2);

      MessageQueue.updateMessageStatus(localId, 'failed');
      expect(MessageQueue.getQueuedMessage(localId)).toBeDefined();

      MessageQueue.updateMessageStatus(localId, 'failed');
      expect(MessageQueue.getQueuedMessage(localId)).toBeUndefined();
      expect(MessageQueue.getMetrics().totalFailed).toBe(1);
    });

    it('should handle status update for non-existent message gracefully', () => {
      expect(() => MessageQueue.updateMessageStatus('non-existent', 'sent')).not.toThrow();
      expect(MessageQueue.getMetrics().totalSent).toBe(0);
    });
  });

  describe('Session Management', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should get messages for specific session', () => {
      MessageQueue.enqueue(createMessage({ session_id: 'session-123' }));
      MessageQueue.enqueue(createMessage({ session_id: 'session-456' }));
      MessageQueue.enqueue(createMessage({ session_id: 'session-123' }));

      const sessionMessages = MessageQueue.getSessionMessages('session-123');
      expect(sessionMessages).toHaveLength(2);
      expect(sessionMessages.every(msg => msg.message.session_id === 'session-123')).toBe(true);
    });

    it('should clear messages for specific session', () => {
      MessageQueue.enqueue(createMessage({ session_id: 'session-123' }));
      MessageQueue.enqueue(createMessage({ session_id: 'session-456' }));
      MessageQueue.enqueue(createMessage({ session_id: 'session-123' }));

      MessageQueue.clearSession('session-123');

      const remaining = MessageQueue.getAllMessages();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].message.session_id).toBe('session-456');
    });
  });

  describe('Message Processing', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should process pending messages on flush', async () => {
      const send = mockSend().mockResolvedValue(true);

      MessageQueue.enqueue(createMessage());
      MessageQueue.enqueue(createMessage());

      await MessageQueue.flush();

      expect(send).toHaveBeenCalledTimes(2);
      expect(MessageQueue.getAllMessages()).toHaveLength(0); // sent messages are dequeued
    });

    it('should respect batch size when processing', async () => {
      MessageQueue.updateConfig({ batchSize: 2 });
      const send = mockSend().mockResolvedValue(true);

      for (let i = 0; i < 5; i++) {
        MessageQueue.enqueue(createMessage({ content: `message ${i}` }));
      }

      await MessageQueue.flush();

      expect(send).toHaveBeenCalledTimes(2);
      expect(MessageQueue.getAllMessages()).toHaveLength(3);
    });

    it('should send the oldest pending messages first when the batch is limited', async () => {
      // Stored out of chronological order on purpose
      storage.getItem.mockReturnValue(
        JSON.stringify([
          createStoredMessage('local_newest', 3000),
          createStoredMessage('local_oldest', 1000),
          createStoredMessage('local_middle', 2000),
        ])
      );
      MessageQueue.initialize({ batchSize: 2 });
      const send = mockSend().mockResolvedValue(true);

      await MessageQueue.flush();

      expect(send.mock.calls.map(([message]) => message.local_id)).toEqual([
        'local_oldest',
        'local_middle',
      ]);
      expect(MessageQueue.getAllMessages().map(msg => msg.local_id)).toEqual(['local_newest']);
    });

    it('should not process if already processing', async () => {
      const send = mockSend().mockImplementation(() => new Promise<boolean>(() => {})); // never settles

      MessageQueue.enqueue(createMessage());

      // First flush stays in progress forever
      void MessageQueue.flush();

      // Second flush must return immediately without sending again
      await expect(MessageQueue.flush()).resolves.toBeUndefined();
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('should handle processing errors gracefully', async () => {
      mockSend().mockRejectedValue(new Error('Network error'));

      MessageQueue.enqueue(createMessage());

      await expect(MessageQueue.flush()).resolves.toBeUndefined();

      // Message stays queued, marked failed, with one retry consumed
      const messages = MessageQueue.getAllMessages();
      expect(messages).toHaveLength(1);
      expect(messages[0].message.delivery_status).toBe('failed');
      expect(messages[0].retry_count).toBe(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Error sending message'),
        expect.any(Error)
      );
    });

    it('should send message immediately when requested', async () => {
      const send = mockSend().mockResolvedValue(true);

      const localId = MessageQueue.enqueue(createMessage());

      await MessageQueue.sendImmediately(localId);

      expect(send).toHaveBeenCalledTimes(1);
      expect(MessageQueue.getQueuedMessage(localId)).toBeUndefined();
    });
  });

  describe('Retry Logic', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should retry failed messages until max retries is reached', async () => {
      const send = mockSend().mockResolvedValue(false); // always fail
      mockSleep();

      const localId = MessageQueue.enqueue(createMessage(), 3);

      await MessageQueue.flush(); // failure 1
      await MessageQueue.retryFailedMessages(); // failure 2
      expect(MessageQueue.getQueuedMessage(localId)!.retry_count).toBe(2);

      await MessageQueue.retryFailedMessages(); // failure 3 -> max reached

      expect(send).toHaveBeenCalledTimes(3);
      expect(MessageQueue.getQueuedMessage(localId)).toBeUndefined();
      expect(MessageQueue.getMetrics().totalFailed).toBe(1);
    });

    it('should retry failed messages with exponential backoff', async () => {
      mockSend().mockResolvedValue(false); // always fail
      const sleep = mockSleep();

      MessageQueue.enqueue(createMessage(), 3);

      await MessageQueue.flush(); // initial attempt fails
      await MessageQueue.retryFailedMessages(); // 1st retry
      await MessageQueue.retryFailedMessages(); // 2nd retry

      // 1st retry waits the base delay, each further retry doubles it
      expect(sleep.mock.calls).toEqual([[1000], [2000]]);
    });

    it('should not retry messages that have exceeded max retries', async () => {
      const send = mockSend().mockResolvedValue(false);
      mockSleep();

      const localId = MessageQueue.enqueue(createMessage(), 1);
      MessageQueue.updateMessageStatus(localId, 'failed'); // retry_count 1 === max_retries

      await MessageQueue.retryFailedMessages();

      expect(send).not.toHaveBeenCalled();
      expect(MessageQueue.getQueuedMessage(localId)).toBeUndefined();
    });
  });

  describe('Auto-flush', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should auto-flush at configured intervals', () => {
      const flush = vi.spyOn(MessageQueue, 'flush').mockResolvedValue();

      MessageQueue.initialize({ flushInterval: 1000 }); // restart with the new interval

      vi.advanceTimersByTime(999);
      expect(flush).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(flush).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(1000);
      expect(flush).toHaveBeenCalledTimes(2);
    });

    it('should stop auto-flush on shutdown', () => {
      const flush = vi.spyOn(MessageQueue, 'flush').mockResolvedValue();

      MessageQueue.shutdown();

      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(5000);
      expect(flush).not.toHaveBeenCalled();
    });
  });

  describe('Storage Persistence', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should persist to localStorage when enabled', () => {
      MessageQueue.updateConfig({ persistToStorage: true });

      MessageQueue.enqueue(createMessage());

      expect(storage.setItem).toHaveBeenCalledWith(DEFAULT_STORAGE_KEY, expect.any(String));
    });

    it('should not persist when disabled', () => {
      MessageQueue.updateConfig({ persistToStorage: false });
      storage.setItem.mockClear();

      MessageQueue.enqueue(createMessage());

      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it('should handle localStorage errors gracefully', () => {
      storage.setItem.mockImplementation(() => {
        throw new Error('Storage quota exceeded');
      });

      let localId = '';
      expect(() => {
        localId = MessageQueue.enqueue(createMessage());
      }).not.toThrow();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to persist message queue to storage'),
        expect.any(Error)
      );
      // The in-memory queue still holds the message
      expect(MessageQueue.getQueuedMessage(localId)).toBeDefined();
    });

    it('should use custom storage key', () => {
      MessageQueue.updateConfig({ storageKey: 'custom_queue_key' });

      MessageQueue.enqueue(createMessage());

      expect(storage.setItem).toHaveBeenCalledWith('custom_queue_key', expect.any(String));
    });
  });

  describe('Metrics', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should track queue metrics correctly', () => {
      MessageQueue.enqueue(createMessage());
      MessageQueue.enqueue(createMessage());

      const sentId = MessageQueue.enqueue(createMessage());
      MessageQueue.updateMessageStatus(sentId, 'sent');

      const failedId = MessageQueue.enqueue(createMessage(), 1);
      MessageQueue.updateMessageStatus(failedId, 'failed'); // dequeued: max retries reached

      const metrics = MessageQueue.getMetrics();
      expect(metrics.totalQueued).toBe(4);
      expect(metrics.totalSent).toBe(1);
      expect(metrics.totalFailed).toBe(1);
      expect(metrics.currentQueueSize).toBe(2);
    });

    it('should calculate oldest message age', () => {
      MessageQueue.enqueue(createMessage());

      vi.advanceTimersByTime(5000);

      expect(MessageQueue.getMetrics().oldestMessageAge).toBe(5000);
    });

    it('should calculate average retry count', () => {
      const localId1 = MessageQueue.enqueue(createMessage());
      const localId2 = MessageQueue.enqueue(createMessage());

      MessageQueue.updateMessageStatus(localId1, 'failed');
      MessageQueue.updateMessageStatus(localId2, 'failed');
      MessageQueue.updateMessageStatus(localId2, 'failed');

      expect(MessageQueue.getMetrics().averageRetryCount).toBe(1.5); // (1 + 2) / 2
    });
  });

  describe('Utility Functions', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should generate unique local IDs', () => {
      const id1 = MessageQueue.enqueue(createMessage());
      const id2 = MessageQueue.enqueue(createMessage());

      expect(id1).not.toBe(id2);
      expect(id1).toMatch(/^local_\d+_[a-z0-9]+$/);
      expect(id2).toMatch(/^local_\d+_[a-z0-9]+$/);
    });

    it('should clear entire queue', () => {
      MessageQueue.enqueue(createMessage());
      MessageQueue.enqueue(createMessage());

      MessageQueue.clear();

      expect(MessageQueue.getAllMessages()).toHaveLength(0);
    });

    it('should reorder messages by timestamp', () => {
      const first = MessageQueue.enqueue(createMessage());
      vi.advanceTimersByTime(100);
      const second = MessageQueue.enqueue(createMessage());

      // Make the second message older than the first
      const messages = MessageQueue.getAllMessages();
      messages[1].timestamp = messages[0].timestamp - 1000;

      MessageQueue.reorderMessages();

      expect(MessageQueue.getAllMessages().map(msg => msg.local_id)).toEqual([second, first]);
    });
  });

  describe('Error Handling', () => {
    beforeEach(() => {
      MessageQueue.initialize();
    });

    it('should handle localStorage unavailability gracefully', () => {
      vi.stubGlobal('localStorage', undefined);

      let localId = '';
      expect(() => {
        MessageQueue.initialize();
        localId = MessageQueue.enqueue(createMessage());
      }).not.toThrow();

      expect(MessageQueue.getQueuedMessage(localId)).toBeDefined();
    });

    it('should handle invalid stored data gracefully', () => {
      storage.getItem.mockReturnValue('{"invalid": "data"}');

      expect(() => MessageQueue.initialize()).not.toThrow();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to load message queue from storage'),
        expect.any(Error)
      );
      expect(MessageQueue.getAllMessages()).toHaveLength(0);
    });
  });

  describe('Configuration Management', () => {
    it('should update configuration correctly', () => {
      MessageQueue.updateConfig({
        maxRetries: 10,
        retryDelay: 5000,
        maxQueueSize: 2000,
      });

      const config = MessageQueue.getConfig();
      expect(config.maxRetries).toBe(10);
      expect(config.retryDelay).toBe(5000);
      expect(config.maxQueueSize).toBe(2000);
      // Other config values remain unchanged
      expect(config.batchSize).toBe(10);
    });

    it('should return defensive copy of configuration', () => {
      const config1 = MessageQueue.getConfig();
      const config2 = MessageQueue.getConfig();

      expect(config1).not.toBe(config2);
      expect(config1).toEqual(config2);

      // Mutating the returned copy must not leak into the queue's config
      config1.maxRetries = 99;
      expect(MessageQueue.getConfig().maxRetries).toBe(3);
    });
  });
});
