import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import type {
  ChatMessage,
  ChatSession,
  ConnectionState,
  PresenceState,
  TypingIndicator,
} from '../../types/chat';

/**
 * Supabase mock. Created with vi.hoisted() because vi.mock factories are hoisted
 * above regular top-level variables. Every supabase.channel() call returns a new
 * mock channel so tests can tell old and new subscriptions apart.
 */
const mocks = vi.hoisted(() => {
  const createMockChannel = (name: string) => {
    const channel = {
      name,
      on: vi.fn(),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      track: vi.fn(() => Promise.resolve('ok')),
      send: vi.fn(() => Promise.resolve('ok')),
      presenceState: vi.fn((): Record<string, unknown[]> => ({})),
    };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockReturnValue(channel);
    return channel;
  };

  const channels: ReturnType<typeof createMockChannel>[] = [];

  const supabase = {
    channel: vi.fn(),
    removeChannel: vi.fn(),
    realtime: {
      isConnected: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(),
      onOpen: vi.fn(),
      onClose: vi.fn(),
      onError: vi.fn(),
    },
  };

  /** Restore default behaviour; implementations survive vi.clearAllMocks(). */
  const reset = () => {
    channels.length = 0;
    supabase.channel.mockReset().mockImplementation((name: string) => {
      const channel = createMockChannel(name);
      channels.push(channel);
      return channel;
    });
    supabase.removeChannel.mockReset();
    supabase.realtime.isConnected.mockReset().mockReturnValue(true);
    supabase.realtime.connect.mockReset().mockResolvedValue(undefined);
    supabase.realtime.disconnect.mockReset().mockResolvedValue(undefined);
    supabase.realtime.onOpen.mockReset();
    supabase.realtime.onClose.mockReset();
    supabase.realtime.onError.mockReset();
  };

  return { supabase, channels, reset };
});

vi.mock('../../utils/supabase', () => ({
  supabase: mocks.supabase,
}));

type RealtimeServiceClass = typeof import('../../services/realtime').RealtimeService;
type MockChannel = (typeof mocks.channels)[number];

const { supabase: mockSupabase, channels: createdChannels } = mocks;
const mockRealtime = mockSupabase.realtime;

const lastChannel = (): MockChannel => {
  const channel = createdChannels[createdChannels.length - 1];
  if (!channel) throw new Error('No channel has been created');
  return channel;
};

/** Handler registered via channel.on(event, filter, handler) for the given event type. */
const getEventHandler = (channel: MockChannel, event: string) => {
  const call = channel.on.mock.calls.find(([registeredEvent]) => registeredEvent === event);
  if (!call) throw new Error(`No "${event}" handler registered on ${channel.name}`);
  return call[2] as (payload: any) => void;
};

/** Status callback passed to channel.subscribe(callback). */
const getStatusHandler = (channel: MockChannel) =>
  channel.subscribe.mock.calls[0][0] as (status: string) => void;

const createChatMessage = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'msg-1',
  session_id: 'session-123',
  sender_type: 'visitor',
  sender_id: 'visitor-789',
  content: 'Hello!',
  message_type: 'text',
  metadata: {},
  created_at: '2024-01-01T10:00:00.000Z',
  ...overrides,
});

describe('RealtimeService', () => {
  let RealtimeService: RealtimeServiceClass;
  let consoleErrorSpy: MockInstance<Parameters<Console['error']>, void>;

  beforeEach(async () => {
    mocks.reset();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // RealtimeService keeps its state in static fields: load a fresh copy per test
    vi.resetModules();
    ({ RealtimeService } = await import('../../services/realtime'));

    // Reconnects and heartbeats use timers; keep them under test control
    vi.useFakeTimers();
  });

  afterEach(() => {
    RealtimeService.shutdown();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('Message Subscriptions', () => {
    it('should subscribe to messages for a session', () => {
      const sessionId = 'session-123';

      const unsubscribe = RealtimeService.subscribeToMessages(sessionId, vi.fn(), vi.fn());

      expect(mockSupabase.channel).toHaveBeenCalledWith(`messages:${sessionId}`);
      const channel = lastChannel();
      expect(channel.on).toHaveBeenCalledWith(
        'postgres_changes',
        expect.objectContaining({
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `session_id=eq.${sessionId}`,
        }),
        expect.any(Function)
      );
      expect(channel.subscribe).toHaveBeenCalledWith(expect.any(Function));

      expect(typeof unsubscribe).toBe('function');
      unsubscribe();
      expect(mockSupabase.removeChannel).toHaveBeenCalledWith(channel);
    });

    it('should handle incoming messages correctly', () => {
      const onMessage = vi.fn();
      const message = createChatMessage();

      RealtimeService.subscribeToMessages('session-123', onMessage);
      getEventHandler(lastChannel(), 'postgres_changes')({ new: message });

      expect(onMessage).toHaveBeenCalledWith(message);
    });

    it('should track message metrics', () => {
      RealtimeService.subscribeToMessages('session-123', vi.fn());

      getEventHandler(lastChannel(), 'postgres_changes')({ new: createChatMessage() });

      expect(RealtimeService.getMetrics().messagesReceived).toBe(1);
    });

    it('should handle subscription errors with reconnection', () => {
      const sessionId = 'session-123';
      const onError = vi.fn();
      const config = RealtimeService.getConfig();

      RealtimeService.subscribeToMessages(sessionId, vi.fn(), onError);
      const failedChannel = lastChannel();

      getStatusHandler(failedChannel)('CHANNEL_ERROR');

      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: `Failed to subscribe to messages for session ${sessionId}`,
        })
      );

      // Reconnect is scheduled after the base delay, not immediately
      vi.advanceTimersByTime(config.baseReconnectDelay - 1);
      expect(mockSupabase.channel).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(1);
      expect(mockSupabase.channel).toHaveBeenCalledTimes(2);
      expect(mockSupabase.channel).toHaveBeenLastCalledWith(`messages:${sessionId}`);
      expect(mockSupabase.removeChannel).toHaveBeenCalledWith(failedChannel);
    });

    it('should remove existing subscription when subscribing again', () => {
      RealtimeService.subscribeToMessages('session-123', vi.fn());
      const firstChannel = lastChannel();

      RealtimeService.subscribeToMessages('session-123', vi.fn());

      expect(mockSupabase.removeChannel).toHaveBeenCalledTimes(1);
      expect(mockSupabase.removeChannel).toHaveBeenCalledWith(firstChannel);
      expect(RealtimeService.getMetrics().activeChannels).toBe(1);
    });
  });

  describe('Session Subscriptions', () => {
    it('should subscribe to session updates', () => {
      const sessionId = 'session-123';

      const unsubscribe = RealtimeService.subscribeToSession(sessionId, vi.fn());

      expect(mockSupabase.channel).toHaveBeenCalledWith(`session:${sessionId}`);
      expect(lastChannel().on).toHaveBeenCalledWith(
        'postgres_changes',
        expect.objectContaining({
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_sessions',
          filter: `id=eq.${sessionId}`,
        }),
        expect.any(Function)
      );
      expect(typeof unsubscribe).toBe('function');
    });

    it('should handle session updates correctly', () => {
      const sessionId = 'session-123';
      const onSessionUpdate = vi.fn();
      const session: ChatSession = {
        id: sessionId,
        website_id: 'website-456',
        visitor_id: 'visitor-789',
        agent_id: 'agent-123',
        status: 'active',
        visitor_info: {
          name: 'John Doe',
          page_url: 'https://example.com',
        },
        started_at: '2024-01-01T10:00:00.000Z',
        created_at: '2024-01-01T10:00:00.000Z',
        updated_at: '2024-01-01T10:05:00.000Z',
      };

      RealtimeService.subscribeToSession(sessionId, onSessionUpdate);
      getEventHandler(lastChannel(), 'postgres_changes')({ new: session });

      expect(onSessionUpdate).toHaveBeenCalledWith(session);
    });
  });

  describe('New Session Subscriptions', () => {
    it('should subscribe to new sessions for a website', () => {
      const websiteId = 'website-456';

      const unsubscribe = RealtimeService.subscribeToNewSessions(websiteId, vi.fn());

      expect(mockSupabase.channel).toHaveBeenCalledWith(`new-sessions:${websiteId}`);
      expect(lastChannel().on).toHaveBeenCalledWith(
        'postgres_changes',
        expect.objectContaining({
          event: 'INSERT',
          schema: 'public',
          table: 'chat_sessions',
          filter: `website_id=eq.${websiteId}`,
        }),
        expect.any(Function)
      );
      expect(typeof unsubscribe).toBe('function');
    });
  });

  describe('Connection Management', () => {
    it('should return correct connection status', () => {
      mockRealtime.isConnected.mockReturnValue(true);
      expect(RealtimeService.isConnected()).toBe(true);
      expect(RealtimeService.getConnectionStatus()).toBe('connected');

      mockRealtime.isConnected.mockReturnValue(false);
      expect(RealtimeService.isConnected()).toBe(false);
      expect(RealtimeService.getConnectionStatus()).toBe('disconnected');
    });

    it('should handle forced reconnection', async () => {
      const states: ConnectionState['status'][] = [];
      RealtimeService.onConnectionStateChange(state => states.push(state.status));

      await RealtimeService.reconnect();

      expect(mockRealtime.disconnect).toHaveBeenCalledTimes(1);
      expect(mockRealtime.connect).toHaveBeenCalledTimes(1);
      // Must tear down the old socket before opening a new one
      expect(mockRealtime.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
        mockRealtime.connect.mock.invocationCallOrder[0]
      );
      expect(states).toEqual(['disconnected', 'connecting', 'connected']);
      expect(RealtimeService.getMetrics().reconnectCount).toBe(1);
    });

    it('should handle reconnection errors', async () => {
      const error = new Error('Connection failed');
      mockRealtime.connect.mockRejectedValue(error);
      const callback = vi.fn();
      RealtimeService.onConnectionStateChange(callback);

      await expect(RealtimeService.reconnect()).rejects.toThrow(error);

      expect(callback).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'error', lastError: error })
      );
    });

    it('should track connection state changes', async () => {
      const callback = vi.fn();

      const unsubscribe = RealtimeService.onConnectionStateChange(callback);

      // Called immediately with the current state
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'disconnected',
          reconnectAttempts: 0,
          channels: [],
        })
      );

      // No further notifications once unsubscribed
      unsubscribe();
      await RealtimeService.reconnect();
      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe('Channel Management', () => {
    it('should unsubscribe from specific channels', () => {
      const sessionId = 'session-123';
      RealtimeService.subscribeToMessages(sessionId, vi.fn());
      const channel = lastChannel();

      RealtimeService.unsubscribe(`messages:${sessionId}`);

      expect(mockSupabase.removeChannel).toHaveBeenCalledWith(channel);
      expect(RealtimeService.getMetrics().activeChannels).toBe(0);
    });

    it('should unsubscribe from all channels', () => {
      RealtimeService.subscribeToMessages('session-123', vi.fn());
      RealtimeService.subscribeToMessages('session-456', vi.fn());
      const [first, second] = createdChannels;

      RealtimeService.unsubscribeAll();

      expect(mockSupabase.removeChannel).toHaveBeenCalledTimes(2);
      expect(mockSupabase.removeChannel).toHaveBeenCalledWith(first);
      expect(mockSupabase.removeChannel).toHaveBeenCalledWith(second);
      expect(RealtimeService.getMetrics().activeChannels).toBe(0);
    });

    it('should handle unsubscribing from non-existent channels gracefully', () => {
      expect(() => RealtimeService.unsubscribe('non-existent-channel')).not.toThrow();
      expect(mockSupabase.removeChannel).not.toHaveBeenCalled();
    });
  });

  describe('Configuration Management', () => {
    it('should update configuration', () => {
      RealtimeService.updateConfig({
        maxReconnectAttempts: 10,
        heartbeatInterval: 60000,
      });

      const config = RealtimeService.getConfig();
      expect(config.maxReconnectAttempts).toBe(10);
      expect(config.heartbeatInterval).toBe(60000);
      expect(config.baseReconnectDelay).toBe(1000); // untouched default
    });

    it('should return current configuration', () => {
      const config = RealtimeService.getConfig();

      expect(config).toHaveProperty('maxReconnectAttempts');
      expect(config).toHaveProperty('baseReconnectDelay');
      expect(config).toHaveProperty('heartbeatInterval');
      expect(config).toHaveProperty('maxChannels');
      expect(config).toHaveProperty('connectionTimeout');
    });
  });

  describe('Metrics', () => {
    it('should track and return metrics', () => {
      const metrics = RealtimeService.getMetrics();

      expect(metrics).toHaveProperty('totalConnections');
      expect(metrics).toHaveProperty('activeChannels');
      expect(metrics).toHaveProperty('messagesReceived');
      expect(metrics).toHaveProperty('messagesSent');
      expect(metrics).toHaveProperty('reconnectCount');
      expect(metrics).toHaveProperty('averageLatency');
      expect(metrics).toHaveProperty('uptime');
    });

    it('should reset metrics', async () => {
      // Generate some activity first
      RealtimeService.subscribeToMessages('session-123', vi.fn());
      getEventHandler(lastChannel(), 'postgres_changes')({ new: createChatMessage() });
      await RealtimeService.reconnect();
      expect(RealtimeService.getMetrics().messagesReceived).toBe(1);
      expect(RealtimeService.getMetrics().reconnectCount).toBe(1);

      RealtimeService.resetMetrics();

      const metrics = RealtimeService.getMetrics();
      expect(metrics.messagesReceived).toBe(0);
      expect(metrics.messagesSent).toBe(0);
      expect(metrics.reconnectCount).toBe(0);
    });

    it('should update active channels count', () => {
      RealtimeService.subscribeToMessages('session-123', vi.fn());
      RealtimeService.subscribeToMessages('session-456', vi.fn());

      expect(RealtimeService.getMetrics().activeChannels).toBe(2);
    });
  });

  describe('Presence Tracking', () => {
    it('should subscribe to presence changes', () => {
      const channelName = 'presence-test';

      const unsubscribe = RealtimeService.subscribeToPresence(channelName, vi.fn());

      expect(mockSupabase.channel).toHaveBeenCalledWith(channelName, {
        config: {
          presence: {
            key: 'user_id',
          },
        },
      });
      const channel = lastChannel();
      expect(channel.on).toHaveBeenCalledWith('presence', { event: 'sync' }, expect.any(Function));
      expect(channel.on).toHaveBeenCalledWith('presence', { event: 'join' }, expect.any(Function));
      expect(channel.on).toHaveBeenCalledWith('presence', { event: 'leave' }, expect.any(Function));
      expect(typeof unsubscribe).toBe('function');
    });

    it('should report the flattened presence state on sync', () => {
      const onPresenceChange = vi.fn();
      const agent: PresenceState = { user_id: 'agent-1', status: 'online', last_seen: '2024-01-01T10:00:00.000Z' };
      const visitor: PresenceState = { user_id: 'visitor-1', status: 'away', last_seen: '2024-01-01T10:01:00.000Z' };

      RealtimeService.subscribeToPresence('presence-test', onPresenceChange);
      const channel = lastChannel();
      channel.presenceState.mockReturnValue({ 'agent-1': [agent], 'visitor-1': [visitor] });

      getEventHandler(channel, 'presence')({});

      expect(onPresenceChange).toHaveBeenCalledWith([agent, visitor]);
    });

    it('should update presence data', async () => {
      const channelName = 'presence-test';
      const presence: Omit<PresenceState, 'last_seen'> = {
        user_id: 'user-123',
        status: 'online',
        metadata: { session_id: 'session-123' },
      };

      RealtimeService.subscribeToPresence(channelName, vi.fn());
      await RealtimeService.updatePresence(channelName, presence);

      expect(lastChannel().track).toHaveBeenCalledWith({
        ...presence,
        last_seen: expect.any(String),
      });
    });
  });

  describe('Typing Indicators', () => {
    it('should subscribe to typing indicators', () => {
      const sessionId = 'session-123';

      const unsubscribe = RealtimeService.subscribeToTyping(sessionId, vi.fn());

      expect(mockSupabase.channel).toHaveBeenCalledWith(`typing:${sessionId}`);
      expect(lastChannel().on).toHaveBeenCalledWith('broadcast', { event: 'typing' }, expect.any(Function));
      expect(typeof unsubscribe).toBe('function');
    });

    it('should send typing indicators', async () => {
      const sessionId = 'session-123';
      const indicator: Omit<TypingIndicator, 'started_at'> = {
        session_id: sessionId,
        user_id: 'user-123',
        sender_type: 'visitor',
        is_typing: true,
      };

      RealtimeService.subscribeToTyping(sessionId, vi.fn());
      await RealtimeService.sendTypingIndicator(sessionId, indicator);

      expect(lastChannel().send).toHaveBeenCalledWith({
        type: 'broadcast',
        event: 'typing',
        payload: {
          ...indicator,
          started_at: expect.any(String),
        },
      });
    });

    it('should handle typing indicator callbacks', () => {
      const sessionId = 'session-123';
      const onTypingChange = vi.fn();
      const typingIndicator: TypingIndicator = {
        session_id: sessionId,
        user_id: 'user-123',
        sender_type: 'visitor',
        is_typing: true,
        started_at: '2024-01-01T10:00:00.000Z',
      };

      RealtimeService.subscribeToTyping(sessionId, onTypingChange);
      getEventHandler(lastChannel(), 'broadcast')({ payload: typingIndicator });

      expect(onTypingChange).toHaveBeenCalledWith(typingIndicator);
    });
  });

  describe('Initialization and Shutdown', () => {
    it('should initialize connection with event listeners', async () => {
      await RealtimeService.initialize();

      expect(mockRealtime.onOpen).toHaveBeenCalledWith(expect.any(Function));
      expect(mockRealtime.onClose).toHaveBeenCalledWith(expect.any(Function));
      expect(mockRealtime.onError).toHaveBeenCalledWith(expect.any(Function));
      expect(mockRealtime.connect).toHaveBeenCalledTimes(1);
    });

    it('should handle initialization errors', async () => {
      const error = new Error('Initialization failed');
      mockRealtime.connect.mockRejectedValue(error);

      await expect(RealtimeService.initialize()).rejects.toThrow(error);
    });

    it('should properly shutdown', () => {
      RealtimeService.subscribeToMessages('session-123', vi.fn());
      const channel = lastChannel();

      RealtimeService.shutdown();

      expect(mockSupabase.removeChannel).toHaveBeenCalledWith(channel);
      expect(mockRealtime.disconnect).toHaveBeenCalled();
      expect(RealtimeService.getMetrics().activeChannels).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle channel errors gracefully', () => {
      const sessionId = 'session-123';
      const channelName = `messages:${sessionId}`;
      const { maxReconnectAttempts, baseReconnectDelay } = RealtimeService.getConfig();

      RealtimeService.subscribeToMessages(sessionId, vi.fn());

      // Each failed channel triggers one reconnect, until the limit is reached
      for (let attempt = 0; attempt < maxReconnectAttempts; attempt++) {
        getStatusHandler(lastChannel())('CHANNEL_ERROR');
        vi.advanceTimersByTime(baseReconnectDelay * Math.pow(2, attempt));
      }
      expect(mockSupabase.channel).toHaveBeenCalledTimes(maxReconnectAttempts + 1);

      // One more failure: give up, log it, and schedule nothing further
      getStatusHandler(lastChannel())('CHANNEL_ERROR');

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        `Max reconnection attempts reached for ${channelName}`
      );
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should handle missing channel gracefully in presence updates', async () => {
      const presence: Omit<PresenceState, 'last_seen'> = {
        user_id: 'user-123',
        status: 'online',
      };

      await expect(RealtimeService.updatePresence('non-existent', presence)).resolves.toBeUndefined();
    });

    it('should handle missing channel gracefully in typing indicators', async () => {
      const indicator: Omit<TypingIndicator, 'started_at'> = {
        session_id: 'session-123',
        user_id: 'user-123',
        sender_type: 'visitor',
        is_typing: true,
      };

      await expect(
        RealtimeService.sendTypingIndicator('session-123', indicator)
      ).resolves.toBeUndefined();
    });
  });

  describe('Reconnection Logic', () => {
    it('should implement exponential backoff for reconnection', () => {
      const { baseReconnectDelay } = RealtimeService.getConfig();
      const expectedDelays = [baseReconnectDelay, baseReconnectDelay * 2, baseReconnectDelay * 4];

      RealtimeService.subscribeToMessages('session-123', vi.fn());

      expectedDelays.forEach((delay, attempt) => {
        const channelsBefore = createdChannels.length;
        getStatusHandler(lastChannel())('CHANNEL_ERROR');

        vi.advanceTimersByTime(delay - 1);
        expect(createdChannels.length, `attempt ${attempt + 1} fired before ${delay}ms`).toBe(
          channelsBefore
        );

        vi.advanceTimersByTime(1);
        expect(createdChannels.length, `attempt ${attempt + 1} did not fire at ${delay}ms`).toBe(
          channelsBefore + 1
        );
      });
    });
  });
});
