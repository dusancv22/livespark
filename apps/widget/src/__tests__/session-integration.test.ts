/**
 * @fileoverview Session integration tests with visitor registration
 * Tests session creation, message delivery, and real-time functionality with registered visitors
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { chatActions, chatStore } from '../store/lightweight-chat-store';
import { VisitorService } from '../services/visitor';
import { ChatService } from '../services/chat';
import type { ChatSession, ChatMessage, SendMessageRequest } from '../services/chat';
import type { Visitor } from '../../../../packages/shared/src/types/chat';
import {
  mockRegistrationData,
  createMockVisitor,
} from '../../../../test/fixtures/mock-data';

// Mock the services
vi.mock('../services/visitor');
vi.mock('../services/chat', () => ({
  ChatService: {
    createSession: vi.fn(),
    sendMessage: vi.fn(),
    sendMessageOptimistic: vi.fn(),
    getMessages: vi.fn(),
  },
}));
// Keep the real error helpers; stub everything that would reach Supabase
vi.mock('../lib/supabase-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/supabase-client')>()),
  hasVisitorAuth: vi.fn(async () => true),
  ensureVisitorAuth: vi.fn(async () => 'test-visitor-auth-id'),
  validateVisitorRegistration: vi.fn(async () => ({ isValid: true })),
}));

const mockVisitorService = vi.mocked(VisitorService);
const mockChatService = vi.mocked(ChatService);

const NOW = '2024-01-01T10:00:00.000Z';

const makeSession = (overrides: Partial<ChatSession> = {}): ChatSession => ({
  id: 'session-123',
  website_id: 'website-456',
  visitor_id: 'visitor-789',
  status: 'waiting',
  started_at: NOW,
  created_at: NOW,
  updated_at: NOW,
  ...overrides,
});

const makeMessage = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'msg-1',
  session_id: 'session-123',
  sender_type: 'visitor',
  sender_id: 'anonymous',
  content: 'Hello',
  message_type: 'text',
  created_at: NOW,
  ...overrides,
});

/**
 * Behaves like ChatService.sendMessageOptimistic: adds a pending message, then reports
 * success with the stored message (or failure). It resolves to void, like the real one.
 */
const simulateOptimisticSend = (outcome: { fail?: Error } = {}) =>
  async (
    request: SendMessageRequest,
    onOptimisticAdd: (message: ChatMessage) => void,
    onSuccess: (tempId: string, realMessage: ChatMessage) => void,
    onError: (tempId: string, error: Error) => void
  ): Promise<void> => {
    const optimistic = makeMessage({
      id: 'temp-1',
      session_id: request.session_id,
      content: request.content,
      delivery_status: 'pending',
    });
    onOptimisticAdd(optimistic);
    if (outcome.fail) {
      onError(optimistic.id, outcome.fail);
    } else {
      onSuccess(optimistic.id, { ...optimistic, id: 'msg-stored', delivery_status: undefined });
    }
  };

describe('Session Integration with Visitor Registration', () => {
  let mockVisitor: Visitor;
  let mockSession: ChatSession;

  beforeEach(() => {
    vi.clearAllMocks();

    // Create consistent mock data
    mockVisitor = createMockVisitor({
      name: 'John Doe',
      email: 'john@example.com'
    });

    mockSession = makeSession({
      visitor_uuid: mockVisitor.id,
      visitor_info: {
        visitor_uuid: mockVisitor.id,
        name: mockVisitor.name,
        email: mockVisitor.email,
      },
    });

    // Reset store state
    chatStore.setState({
      isOpen: false,
      isMinimized: false,
      session: null,
      sessionId: null,
      websiteId: 'website-456',
      visitorInfo: null,
      messages: [],
      unreadCount: 0,
      pendingMessages: [],
      connectionStatus: 'disconnected',
      isTyping: false,
      agentTyping: false,
      visitor: null,
      isRegistered: false,
      registrationStep: 'required',
      registrationError: null,
      error: null,
      lastError: null,
      connectionError: null,
      reconnectAttempts: 0,
    });

    // Setup default mocks
    mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);
    mockVisitorService.getStoredVisitor.mockReturnValue(null);
    mockVisitorService.isVisitorRegistered.mockReturnValue(false);

    mockChatService.createSession.mockResolvedValue(mockSession);
    mockChatService.getMessages.mockResolvedValue([]);
    mockChatService.sendMessageOptimistic.mockImplementation(simulateOptimisticSend());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Session Creation with Visitor', () => {
    it('should create session with visitor_uuid when visitor is registered', async () => {
      // Register visitor first
      await chatActions.registerVisitor(mockRegistrationData.valid);

      // Create session with the page details the widget collects (see App.tsx)
      const pageInfo = {
        page_url: 'https://example.com/test-page',
        page_title: 'Test Page',
        referrer: 'https://google.com',
        user_agent: 'Mozilla/5.0 (Test Browser)',
      };
      const session = await chatActions.createSession('website-456', pageInfo);

      expect(mockChatService.createSession).toHaveBeenCalledWith({
        website_id: 'website-456',
        visitor_uuid: mockVisitor.id,
        visitor_info: {
          ...pageInfo,
          visitor_uuid: mockVisitor.id,
          name: mockVisitor.name,
          email: mockVisitor.email,
        }
      });

      expect(session).toEqual(mockSession);

      const state = chatStore.getState();
      expect(state.session).toEqual(mockSession);
      expect(state.sessionId).toBe(mockSession.id);
    });

    it('should create session without visitor_uuid when visitor is not registered', async () => {
      const visitorInfo = {
        page_url: 'https://example.com/test',
        page_title: 'Test Page'
      };

      await chatActions.createSession('website-456', visitorInfo);

      // Without a visitor_uuid, row-level security rejects the insert in Supabase
      expect(mockChatService.createSession).toHaveBeenCalledWith({
        website_id: 'website-456',
        visitor_info: visitorInfo
      });
    });

    it('should include all visitor metadata in session creation', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);

      const customVisitorInfo = {
        page_url: 'https://example.com/custom',
        page_title: 'Custom Page',
        custom_field: 'custom_value'
      };

      await chatActions.createSession('website-456', customVisitorInfo);

      expect(mockChatService.createSession).toHaveBeenCalledWith({
        website_id: 'website-456',
        visitor_uuid: mockVisitor.id,
        visitor_info: expect.objectContaining({
          visitor_uuid: mockVisitor.id,
          name: mockVisitor.name,
          email: mockVisitor.email,
          page_url: 'https://example.com/custom',
          page_title: 'Custom Page',
          custom_field: 'custom_value'
        })
      });
    });

    it('should handle session creation errors gracefully', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);

      const errorMessage = 'Session creation failed';
      mockChatService.createSession.mockRejectedValue(new Error(errorMessage));

      await expect(chatActions.createSession('website-456')).rejects.toThrow(errorMessage);

      const state = chatStore.getState();
      expect(state.session).toBeNull();
      expect(state.sessionId).toBeNull();
      expect(state.error).toBe(errorMessage);
      expect(state.connectionStatus).toBe('error');
    });

    it('should maintain state consistency during session creation', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);

      const session = await chatActions.createSession('website-456');

      const state = chatStore.getState();
      expect(state.session).toEqual(session);
      expect(state.sessionId).toBe(session.id);
      expect(state.connectionStatus).toBe('connected');
      expect(state.error).toBeNull();

      // Visitor data should persist
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
    });
  });

  describe('Message Sending with Session', () => {
    beforeEach(async () => {
      // Setup registered visitor and session
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');
    });

    it('should send messages with correct session_id', async () => {
      const messageContent = 'Hello, I need help!';

      await chatActions.sendMessageOptimistic(messageContent);

      expect(mockChatService.sendMessageOptimistic).toHaveBeenCalledWith(
        {
          session_id: mockSession.id,
          content: messageContent,
          message_type: 'text'
        },
        expect.any(Function), // addOptimisticMessage
        expect.any(Function), // replaceOptimisticMessage
        expect.any(Function)  // onError
      );

      // The optimistic message was replaced by the stored one
      const { messages } = chatStore.getState();
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        id: 'msg-stored',
        session_id: mockSession.id,
        content: messageContent,
        delivery_status: 'sent',
      });
    });

    it('should handle message sending errors', async () => {
      const messageContent = 'Test message';
      const errorMessage = 'Message sending failed';

      mockChatService.sendMessageOptimistic.mockRejectedValue(new Error(errorMessage));

      await expect(chatActions.sendMessageOptimistic(messageContent)).rejects.toThrow(errorMessage);
    });

    it('should mark the message as failed when delivery fails', async () => {
      const deliveryError = new Error('Failed to send message: network down');
      mockChatService.sendMessageOptimistic.mockImplementation(simulateOptimisticSend({ fail: deliveryError }));

      await chatActions.sendMessageOptimistic('Test message');

      const state = chatStore.getState();
      expect(state.messages).toHaveLength(1);
      expect(state.messages[0]).toMatchObject({ id: 'temp-1', delivery_status: 'failed' });
      expect(state.error).toBe(deliveryError.message);
    });

    it('should prevent message sending without session', async () => {
      // Clear session
      chatActions.endSession();

      const messageContent = 'Test message';

      await expect(chatActions.sendMessageOptimistic(messageContent))
        .rejects.toThrow('Session validation failed - please refresh and try again');
      expect(mockChatService.sendMessageOptimistic).not.toHaveBeenCalled();
    });

    it('should handle sessionId synchronization issues', async () => {
      // Simulate state where session exists but sessionId is missing
      chatStore.setState(state => ({
        ...state,
        session: mockSession,
        sessionId: null // Missing sessionId
      }));

      const messageContent = 'Test message';

      // Should auto-sync sessionId and succeed
      await chatActions.sendMessageOptimistic(messageContent);

      expect(mockChatService.sendMessageOptimistic).toHaveBeenCalledWith(
        expect.objectContaining({ session_id: mockSession.id, content: messageContent }),
        expect.any(Function),
        expect.any(Function),
        expect.any(Function)
      );

      const state = chatStore.getState();
      expect(state.sessionId).toBe(mockSession.id);
    });
  });

  describe('Message Loading and History', () => {
    beforeEach(async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');
    });

    it('should load messages for session', async () => {
      const mockMessages = [
        makeMessage({
          id: 'msg-1',
          session_id: mockSession.id,
          content: 'Hello',
          sender_type: 'visitor',
          sender_id: mockVisitor.id
        }),
        makeMessage({
          id: 'msg-2',
          session_id: mockSession.id,
          content: 'Hi there! How can I help?',
          sender_type: 'agent',
          sender_id: 'agent-123'
        })
      ];

      mockChatService.getMessages.mockResolvedValue(mockMessages);

      const messages = await chatActions.loadMessages(mockSession.id);

      expect(mockChatService.getMessages).toHaveBeenCalledWith(mockSession.id);
      expect(messages).toEqual(mockMessages);

      const state = chatStore.getState();
      expect(state.messages).toEqual(mockMessages);
    });

    it('should handle message loading errors', async () => {
      const errorMessage = 'Failed to load messages';
      mockChatService.getMessages.mockRejectedValue(new Error(errorMessage));

      const messages = await chatActions.loadMessages(mockSession.id);

      expect(messages).toEqual([]);

      const state = chatStore.getState();
      expect(state.error).toBe(errorMessage);
      expect(state.messages).toEqual([]);
    });

    it('should add new messages without duplicates', () => {
      const existingMessage = makeMessage({ id: 'msg-1' });
      const newMessage = makeMessage({ id: 'msg-2' });
      const duplicateMessage = makeMessage({ id: 'msg-1' }); // Same ID

      // Add initial message
      chatActions.addMessage(existingMessage);
      expect(chatStore.getState().messages).toHaveLength(1);

      // Add new message
      chatActions.addMessage(newMessage);
      expect(chatStore.getState().messages).toHaveLength(2);

      // Try to add duplicate
      chatActions.addMessage(duplicateMessage);
      expect(chatStore.getState().messages).toHaveLength(2); // Should not increase
    });
  });

  describe('Real-time Integration', () => {
    beforeEach(async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');
    });

    it('should maintain connection status during real-time operations', () => {
      chatActions.setConnectionStatus('connecting');
      expect(chatStore.getState().connectionStatus).toBe('connecting');

      chatActions.setConnectionStatus('connected');
      expect(chatStore.getState().connectionStatus).toBe('connected');

      chatActions.setConnectionStatus('disconnected');
      expect(chatStore.getState().connectionStatus).toBe('disconnected');
    });

    it('should handle typing indicators', () => {
      chatActions.setIsTyping(true);
      expect(chatStore.getState().isTyping).toBe(true);

      chatActions.setAgentTyping(true);
      expect(chatStore.getState().agentTyping).toBe(true);

      chatActions.setIsTyping(false);
      chatActions.setAgentTyping(false);

      const state = chatStore.getState();
      expect(state.isTyping).toBe(false);
      expect(state.agentTyping).toBe(false);
    });

    it('should track reconnection attempts', () => {
      expect(chatStore.getState().reconnectAttempts).toBe(0);

      chatActions.incrementReconnectAttempts();
      expect(chatStore.getState().reconnectAttempts).toBe(1);

      chatActions.incrementReconnectAttempts();
      expect(chatStore.getState().reconnectAttempts).toBe(2);

      chatActions.resetReconnectAttempts();
      expect(chatStore.getState().reconnectAttempts).toBe(0);
    });

    it('should keep loaded messages when a realtime session update has no messages', () => {
      const history = [makeMessage({ id: 'msg-1' }), makeMessage({ id: 'msg-2', sender_type: 'agent' })];
      chatActions.addMessages(history);

      // Session rows from Realtime carry no messages, e.g. an agent picking up the chat
      chatActions.updateSession(makeSession({
        id: mockSession.id,
        status: 'active',
        agent_id: 'agent-123',
        visitor_uuid: mockVisitor.id,
      }));

      const state = chatStore.getState();
      expect(state.session?.status).toBe('active');
      expect(state.session?.agent_id).toBe('agent-123');
      expect(state.sessionId).toBe(mockSession.id);
      expect(state.messages).toEqual(history);
    });

    it('should use the messages of an updated session when it includes them', () => {
      chatActions.addMessages([makeMessage({ id: 'msg-old' })]);
      const freshMessages = [makeMessage({ id: 'msg-new' })];

      chatActions.updateSession(makeSession({ id: mockSession.id, messages: freshMessages }));

      expect(chatStore.getState().messages).toEqual(freshMessages);
    });
  });

  describe('Session Persistence and Recovery', () => {
    it('should maintain visitor and session relationship', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      const session = await chatActions.createSession('website-456');

      const state = chatStore.getState();
      expect(state.visitor?.id).toBe(mockVisitor.id);
      expect(state.session?.visitor_uuid).toBe(mockVisitor.id);
      expect(state.sessionId).toBe(session.id);
    });

    it('should preserve visitor data when session ends', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');

      // End session
      chatActions.endSession();

      const state = chatStore.getState();
      expect(state.session).toBeNull();
      expect(state.sessionId).toBeNull();
      expect(state.messages).toEqual([]);
      expect(state.isOpen).toBe(false);

      // Visitor data should persist
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
    });

    it('should allow creating new session with same visitor', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);

      // Create first session
      const session1 = await chatActions.createSession('website-456');
      expect(session1.visitor_uuid).toBe(mockVisitor.id);

      // End session
      chatActions.endSession();

      // Create second session
      const newMockSession = makeSession({ id: 'session-789', visitor_uuid: mockVisitor.id });
      mockChatService.createSession.mockResolvedValue(newMockSession);

      const session2 = await chatActions.createSession('website-456');
      expect(session2.visitor_uuid).toBe(mockVisitor.id);
      expect(session2.id).toBe('session-789');
      expect(mockChatService.createSession).toHaveBeenLastCalledWith(
        expect.objectContaining({ visitor_uuid: mockVisitor.id })
      );
    });
  });

  describe('Optimistic Message Updates', () => {
    beforeEach(async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');
    });

    it('should handle optimistic message lifecycle', () => {
      const tempMessage = makeMessage({
        id: 'temp-123',
        content: 'Test message',
        delivery_status: 'pending'
      });

      const realMessage = makeMessage({
        id: 'real-456',
        content: 'Test message',
        delivery_status: 'sent'
      });

      // Add optimistic message
      chatActions.addOptimisticMessage(tempMessage);
      let state = chatStore.getState();
      expect(state.messages).toHaveLength(1);
      expect(state.messages[0].delivery_status).toBe('pending');

      // Replace with real message
      chatActions.replaceOptimisticMessage('temp-123', realMessage);
      state = chatStore.getState();
      expect(state.messages).toHaveLength(1);
      expect(state.messages[0].id).toBe('real-456');
      expect(state.messages[0].delivery_status).toBe('sent');
    });

    it('should handle failed message delivery', () => {
      const tempMessage = makeMessage({
        id: 'temp-123',
        content: 'Failed message'
      });

      chatActions.addOptimisticMessage(tempMessage);
      chatActions.markMessageFailed('temp-123');

      const state = chatStore.getState();
      expect(state.messages[0].delivery_status).toBe('failed');
    });

    it('should remove optimistic messages when needed', () => {
      const tempMessage = makeMessage({ id: 'temp-123' });

      chatActions.addOptimisticMessage(tempMessage);
      expect(chatStore.getState().messages).toHaveLength(1);

      chatActions.removeOptimisticMessage('temp-123');
      expect(chatStore.getState().messages).toHaveLength(0);
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should maintain visitor registration state during session errors', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);

      // Session creation fails
      mockChatService.createSession.mockRejectedValue(new Error('Session failed'));

      await expect(chatActions.createSession('website-456')).rejects.toThrow();

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.session).toBeNull();
      expect(state.error).toBe('Session failed');
    });

    it('should handle connection errors without affecting visitor state', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');

      chatActions.setConnectionStatus('error');
      chatActions.setError('Connection failed');

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.connectionStatus).toBe('error');
      expect(state.error).toBe('Connection failed');
    });

    it('should clear connection errors when reconnecting', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');

      // Set error state
      chatActions.setConnectionStatus('error');
      chatActions.setError('Connection failed');

      // Reconnect
      chatActions.setConnectionStatus('connected');

      const state = chatStore.getState();
      expect(state.connectionStatus).toBe('connected');
      expect(state.error).toBeNull(); // Error should be cleared
    });
  });

  describe('Integrated Workflow Tests', () => {
    it('should complete full registration to message sending workflow', async () => {
      // Step 1: Register visitor
      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toEqual(mockVisitor);

      // Step 2: Create session
      const session = await chatActions.createSession('website-456');
      expect(session.visitor_uuid).toBe(mockVisitor.id);

      // Step 3: Send message
      const messageContent = 'Hello, world!';
      await chatActions.sendMessageOptimistic(messageContent);

      // Verify complete state
      const state = chatStore.getState();
      expect(state.messages).toHaveLength(1);
      expect(state.messages[0]).toMatchObject({
        content: messageContent,
        session_id: session.id,
        delivery_status: 'sent',
      });
      expect(state.visitor?.id).toBe(mockVisitor.id);
      expect(state.session?.id).toBe(session.id);
      expect(state.isRegistered).toBe(true);
      expect(state.connectionStatus).toBe('connected');
    });

    it('should handle complex error scenarios gracefully', async () => {
      // Registration succeeds
      await chatActions.registerVisitor(mockRegistrationData.valid);

      // Session creation fails
      mockChatService.createSession.mockRejectedValue(new Error('Session failed'));
      await expect(chatActions.createSession('website-456')).rejects.toThrow();

      // Retry session creation succeeds
      mockChatService.createSession.mockResolvedValue(mockSession);
      const session = await chatActions.createSession('website-456');

      // Message sending fails
      mockChatService.sendMessageOptimistic.mockRejectedValue(new Error('Send failed'));
      await expect(chatActions.sendMessageOptimistic('Test')).rejects.toThrow();

      // Final state should be recoverable
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.session).toEqual(session);
      expect(state.isRegistered).toBe(true);
    });
  });
});
