/**
 * @fileoverview End-to-end registration flow integration tests
 * Tests the complete user journey from widget opening to successful chat after registration
 *
 * The real App, store, components and realtime hook run here; the services and the Supabase
 * client are mocked at their module boundaries. Notes:
 * - A <script data-website-id> tag provides the widget config, as on a real host page,
 *   otherwise App's initialisation stops at config validation.
 * - The widget is opened by clicking the chat button, so App's open handler runs.
 * - Session ids are UUIDs: the realtime hook refuses to subscribe to anything else.
 * - Tests wait for the registration form's delayed auto-focus before typing, and wait for
 *   pending registrations to settle before finishing, so no async work leaks into the next test.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, waitFor } from './utils/render';
import { App } from '../App';
import { chatActions, chatStore } from '../store/lightweight-chat-store';
import { VisitorService } from '../services/visitor';
import { ChatService } from '../services/chat';
import type { ChatSession, ChatMessage, SendMessageRequest } from '../services/chat';
import { hasVisitorAuth, connectWithRetry, supabase } from '../lib/supabase-client';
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

/** A Realtime channel that joins successfully. */
const createChannel = () => {
  const channel = {
    on: vi.fn((): unknown => channel),
    subscribe: vi.fn((callback?: (status: string, error?: Error) => void): unknown => {
      queueMicrotask(() => callback?.('SUBSCRIBED'));
      return channel;
    }),
    unsubscribe: vi.fn(async () => 'ok'),
    send: vi.fn(async () => 'ok'),
  };
  return channel;
};

/** Answers the realtime hook's "does this session exist?" query. */
const createSessionQuery = () => {
  const query = {
    select: vi.fn((): unknown => query),
    eq: vi.fn((): unknown => query),
    single: vi.fn(async () => ({
      data: { id: chatStore.getState().sessionId, status: 'waiting', created_at: new Date().toISOString() },
      error: null,
    })),
  };
  return query;
};

// Keep the real error helpers; replace the client and everything that talks to Supabase
vi.mock('../lib/supabase-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/supabase-client')>()),
  supabase: {
    auth: {},
    realtime: { setAuth: vi.fn(async () => {}) },
    from: vi.fn(() => createSessionQuery()),
    rpc: vi.fn(async () => ({ data: true, error: null })),
    channel: vi.fn(() => createChannel()),
    removeChannel: vi.fn(async () => 'ok'),
  },
  hasVisitorAuth: vi.fn(async () => true),
  ensureVisitorAuth: vi.fn(async () => 'test-visitor-auth-id'),
  connectWithRetry: vi.fn(async () => ({ success: true, latency: 1, attempts: 1 })),
  validateVisitorRegistration: vi.fn(async () => ({ isValid: true })),
  healthCheck: vi.fn(async () => ({ isHealthy: true, latency: 1 })),
}));

const mockVisitorService = vi.mocked(VisitorService);
const mockChatService = vi.mocked(ChatService);

const WEBSITE_ID = 'test-website-id';
const SESSION_ID = '123e4567-e89b-42d3-a456-426614174000';
const TEST_USER_AGENT = 'Mozilla/5.0 (Test Browser)';
const TEST_REFERRER = 'https://google.com';

const makeSession = (overrides: Partial<ChatSession> = {}): ChatSession => ({
  id: SESSION_ID,
  website_id: WEBSITE_ID,
  visitor_id: 'visitor-789',
  status: 'waiting',
  started_at: '2024-01-01T10:00:00.000Z',
  created_at: '2024-01-01T10:00:00.000Z',
  updated_at: '2024-01-01T10:00:00.000Z',
  ...overrides,
});

/** Behaves like ChatService.sendMessageOptimistic: pending message first, then the stored one. */
const simulateOptimisticSend = async (
  request: SendMessageRequest,
  onOptimisticAdd: (message: ChatMessage) => void,
  onSuccess: (tempId: string, realMessage: ChatMessage) => void,
): Promise<void> => {
  const optimistic: ChatMessage = {
    id: 'temp-1',
    session_id: request.session_id,
    sender_type: 'visitor',
    sender_id: 'anonymous',
    content: request.content,
    message_type: request.message_type ?? 'text',
    created_at: new Date().toISOString(),
    delivery_status: 'pending',
  };
  onOptimisticAdd(optimistic);
  onSuccess(optimistic.id, { ...optimistic, id: 'msg-123' });
};

/** Creates a promise that the test resolves later, e.g. to hold a registration in flight. */
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

describe('Registration Flow Integration', () => {
  let user: ReturnType<typeof userEvent.setup>;
  let configScript: HTMLScriptElement;

  const startYourChatHeading = () => screen.queryByRole('heading', { level: 2, name: /Start Your Chat/ });
  /** The chat message box (MessageInput's textarea); only rendered once the chat view is shown. */
  const messageBox = () => document.querySelector('textarea');

  /** Waits until registration, session creation, history loading and the realtime join are done. */
  const waitForChatReady = () => waitFor(() => {
    const state = chatStore.getState();
    expect(state.sessionId).toBe(SESSION_ID);
    expect(state.registrationStep).toBe('completed');
    expect(state.connectionStatus).toBe('connected');
    expect(mockChatService.getMessages).toHaveBeenCalledWith(SESSION_ID);
    expect(supabase.channel).toHaveBeenCalled();
  });

  /** Renders the widget and waits for its initialisation (config, stored visitor, connectivity). */
  const renderApp = async () => {
    render(<App />);
    await waitFor(() => expect(connectWithRetry).toHaveBeenCalled());
    await waitFor(() => expect(chatStore.getState().connectionStatus).toBe('connected'));
  };

  /** Opens the widget the way a visitor does: by clicking the chat button. */
  const openWidget = async () => {
    await user.click(screen.getByRole('button', { name: 'Open chat' }));
  };

  /** Waits for the registration form, including its delayed auto-focus of the name field. */
  const getRegistrationForm = async () => {
    const nameInput = (await screen.findByLabelText(/^Name/)) as HTMLInputElement;
    const emailInput = screen.getByLabelText(/^Email/) as HTMLInputElement;
    await waitFor(() => expect(nameInput).toHaveFocus());
    return { nameInput, emailInput };
  };

  /** Fills in the registration form and submits it with the Start Chat button. */
  const register = async (data: { name: string; email: string } = mockRegistrationData.valid) => {
    const { nameInput, emailInput } = await getRegistrationForm();
    await user.type(nameInput, data.name);
    await user.type(emailInput, data.email);
    const submitButton = await screen.findByRole('button', { name: 'Start Chat' });
    expect(submitButton).toBeEnabled();
    await user.click(submitButton);
    return { nameInput, emailInput, submitButton };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // The browser still holds the anonymous visitor session that owns the stored visitor
    vi.mocked(hasVisitorAuth).mockResolvedValue(true);

    // Widget configuration, as provided by the embed script on a host page
    configScript = document.createElement('script');
    configScript.dataset.websiteId = WEBSITE_ID;
    document.head.appendChild(configScript);

    // Page details collected for the session
    document.title = 'Test Page';
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(TEST_REFERRER);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(TEST_USER_AGENT);

    // Reset store state
    chatStore.setState({
      isOpen: false,
      isMinimized: false,
      session: null,
      sessionId: null,
      websiteId: WEBSITE_ID,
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
      isRetrying: false,
      reconnectAttempts: 0,
    });

    // Setup default mocks
    mockVisitorService.getStoredVisitor.mockReturnValue(null);
    mockVisitorService.isVisitorRegistered.mockReturnValue(false);
    mockVisitorService.registerVisitor.mockResolvedValue(createMockVisitor());

    mockChatService.createSession.mockResolvedValue(makeSession());
    mockChatService.getMessages.mockResolvedValue([]);
    mockChatService.sendMessageOptimistic.mockImplementation(simulateOptimisticSend);

    user = userEvent.setup({ delay: null });
  });

  afterEach(() => {
    configScript.remove();
    vi.restoreAllMocks();
  });

  describe('Complete Registration Flow', () => {
    it('should show registration form when widget opens and user is not registered', async () => {
      await renderApp();

      await openWidget();

      const { nameInput, emailInput } = await getRegistrationForm();
      expect(startYourChatHeading()).toBeInTheDocument();
      expect(nameInput).toBeInTheDocument();
      expect(emailInput).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Please fill all fields' })).toBeDisabled();

      // An unregistered visitor gets no chat session and no message box
      expect(mockChatService.createSession).not.toHaveBeenCalled();
      expect(messageBox()).not.toBeInTheDocument();
    });

    it('should complete full registration to chat flow', async () => {
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor({
        name: registrationData.name,
        email: registrationData.email
      });

      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);
      mockChatService.createSession.mockResolvedValue(makeSession({ visitor_uuid: mockVisitor.id }));

      await renderApp();
      await openWidget();

      await register(registrationData);

      // Verify registration was called
      await waitFor(() => {
        expect(mockVisitorService.registerVisitor).toHaveBeenCalledWith({
          name: registrationData.name,
          email: registrationData.email.toLowerCase()
        });
      });

      // Verify session creation was called
      await waitFor(() => {
        expect(mockChatService.createSession).toHaveBeenCalledWith(
          expect.objectContaining({
            website_id: WEBSITE_ID,
            visitor_uuid: mockVisitor.id,
            visitor_info: expect.objectContaining({
              name: mockVisitor.name,
              email: mockVisitor.email,
              visitor_uuid: mockVisitor.id
            })
          })
        );
      });

      // Verify chat interface appears and history is loaded
      await waitForChatReady();
      expect(startYourChatHeading()).not.toBeInTheDocument();
      expect(messageBox()).toBeInTheDocument();
      expect(await screen.findByPlaceholderText('Type your message to start chatting...')).toBeEnabled();
    });

    it('should handle registration errors gracefully', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockVisitorService.registerVisitor.mockRejectedValue(new Error('Registration failed: Network error'));

      await renderApp();
      await openWidget();

      await register();

      // App shows a generic message rather than the raw error
      expect(await screen.findByRole('alert')).toHaveTextContent('Failed to start chat. Please try again.');

      // Form should still be visible, and no session was created
      expect(startYourChatHeading()).toBeInTheDocument();
      expect(screen.getByLabelText(/^Name/)).toBeInTheDocument();
      expect(screen.getByLabelText(/^Email/)).toBeInTheDocument();
      expect(mockChatService.createSession).not.toHaveBeenCalled();
      expect(chatStore.getState().isRegistered).toBe(false);
    });

    it('should show loading state during registration', async () => {
      const registration = deferred<Visitor>();
      mockVisitorService.registerVisitor.mockReturnValue(registration.promise);

      await renderApp();
      await openWidget();

      const { nameInput, emailInput } = await register();

      // Verify loading state
      const loadingButton = await screen.findByRole('button', { name: /Starting Chat.../ });
      expect(loadingButton).toBeDisabled();
      expect(loadingButton.querySelector('.animate-spin')).toBeInTheDocument(); // Loading spinner

      // Form fields should be disabled
      expect(nameInput).toBeDisabled();
      expect(emailInput).toBeDisabled();

      // Complete registration
      registration.resolve(createMockVisitor());

      await waitForChatReady();
      expect(screen.queryByRole('button', { name: /Starting Chat.../ })).not.toBeInTheDocument();
    });

    it('should persist visitor data after registration', async () => {
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor({
        name: registrationData.name,
        email: registrationData.email
      });

      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);

      await renderApp();
      await openWidget();

      await register(registrationData);

      // Verify store state is updated
      await waitForChatReady();
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.registrationStep).toBe('completed');
      expect(state.registrationError).toBeNull();
    });
  });

  describe('Session Creation After Registration', () => {
    it('should create session with visitor data', async () => {
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor({
        name: registrationData.name,
        email: registrationData.email
      });

      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);

      await renderApp();
      await openWidget();

      await register(registrationData);

      // Verify session creation includes visitor data
      await waitFor(() => {
        expect(mockChatService.createSession).toHaveBeenCalledWith({
          website_id: WEBSITE_ID,
          visitor_uuid: mockVisitor.id,
          visitor_info: {
            name: mockVisitor.name,
            email: mockVisitor.email,
            visitor_uuid: mockVisitor.id,
            page_url: window.location.href,
            page_title: 'Test Page',
            referrer: TEST_REFERRER,
            user_agent: TEST_USER_AGENT,
          }
        });
      });
      await waitForChatReady();
    });

    it('should handle session creation failure after successful registration', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const mockVisitor = createMockVisitor();

      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);
      mockChatService.createSession.mockRejectedValue(new Error('Session creation failed'));

      await renderApp();
      await openWidget();

      await register();

      // Should show error state (App shows a generic message)
      expect(await screen.findByRole('alert')).toHaveTextContent('Failed to start chat. Please try again.');

      // Visitor should still be registered
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.session).toBeNull();
      expect(state.error).toBe('Session creation failed');
    });
  });

  describe('Message Sending After Registration', () => {
    it('should allow message sending after successful registration and session creation', async () => {
      const mockVisitor = createMockVisitor();
      const mockSession = makeSession({ visitor_uuid: mockVisitor.id });

      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);
      mockChatService.createSession.mockResolvedValue(mockSession);

      await renderApp();
      await openWidget();

      // Complete registration flow
      await register();

      // Wait for the chat interface to be ready (realtime subscribed, input enabled)
      await waitForChatReady();
      const messageInput = await screen.findByPlaceholderText('Type your message to start chatting...');
      expect(messageInput).toBeEnabled();

      // Send a message
      await user.type(messageInput, 'Hello, I need help!');
      await user.click(screen.getByRole('button', { name: 'Send message' }));

      // Verify message was sent with correct session ID
      await waitFor(() => {
        expect(mockChatService.sendMessageOptimistic).toHaveBeenCalledWith(
          {
            session_id: mockSession.id,
            content: 'Hello, I need help!',
            message_type: 'text'
          },
          expect.any(Function),
          expect.any(Function),
          expect.any(Function)
        );
      });

      // The message shows up in the conversation
      expect(await screen.findByText('Hello, I need help!')).toBeInTheDocument();
      expect(chatStore.getState().messages).toEqual([
        expect.objectContaining({ id: 'msg-123', session_id: mockSession.id, delivery_status: 'sent' }),
      ]);
    });

    it('should prevent message sending without session', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockVisitorService.registerVisitor.mockResolvedValue(createMockVisitor());
      mockChatService.createSession.mockRejectedValue(new Error('Session failed'));

      await renderApp();
      await openWidget();

      // Complete registration (but session creation fails)
      await register();

      // Should show error, not chat interface
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(messageBox()).not.toBeInTheDocument();
      expect(mockChatService.sendMessageOptimistic).not.toHaveBeenCalled();
    });
  });

  describe('Returning User Flow', () => {
    it('should skip registration for returning registered users', async () => {
      const mockVisitor = createMockVisitor();

      // Mock returning user
      mockVisitorService.getStoredVisitor.mockReturnValue(mockVisitor);
      mockVisitorService.isVisitorRegistered.mockReturnValue(true);
      mockChatService.createSession.mockResolvedValue(makeSession({ visitor_uuid: mockVisitor.id }));

      // App initialisation loads the stored visitor and creates the session straight away
      await renderApp();
      await waitFor(() => {
        expect(mockChatService.createSession).toHaveBeenCalledWith(
          expect.objectContaining({
            website_id: WEBSITE_ID,
            visitor_uuid: mockVisitor.id
          })
        );
      });

      await openWidget();

      // Should skip the registration form and go directly to the chat
      expect(await screen.findByPlaceholderText(/Type your message/)).toBeInTheDocument();
      expect(startYourChatHeading()).not.toBeInTheDocument();
      expect(mockVisitorService.registerVisitor).not.toHaveBeenCalled();
      await waitFor(() => expect(supabase.channel).toHaveBeenCalledWith(`chat-session-${SESSION_ID}`, expect.any(Object)));
    });

    it('should show registration form for users with invalid stored data', async () => {
      // Mock user with stored data but invalid registration
      mockVisitorService.getStoredVisitor.mockReturnValue(createMockVisitor());
      mockVisitorService.isVisitorRegistered.mockReturnValue(false); // Cookie mismatch

      await renderApp();
      await openWidget();

      // Should show registration form
      await getRegistrationForm();
      expect(startYourChatHeading()).toBeInTheDocument();
      expect(mockChatService.createSession).not.toHaveBeenCalled();
    });

    it('should ask a returning visitor to register again when their visitor session is gone', async () => {
      // The stored visitor and cookie match, but the anonymous Supabase session that owns
      // the visitor row no longer exists in this browser
      mockVisitorService.getStoredVisitor.mockReturnValue(createMockVisitor());
      mockVisitorService.isVisitorRegistered.mockReturnValue(true);
      vi.mocked(hasVisitorAuth).mockResolvedValue(false);

      await renderApp();
      await openWidget();

      await getRegistrationForm();
      expect(startYourChatHeading()).toBeInTheDocument();
      expect(mockVisitorService.clearStoredVisitor).toHaveBeenCalled();
      expect(mockChatService.createSession).not.toHaveBeenCalled();
      expect(messageBox()).not.toBeInTheDocument();
    });
  });

  describe('Page Refresh and Persistence', () => {
    it('should maintain registration state after page refresh simulation', async () => {
      const mockVisitor = createMockVisitor();

      // Simulate user registering
      chatActions.completeRegistration(mockVisitor);

      // Simulate page refresh by checking if stored visitor loads correctly
      mockVisitorService.getStoredVisitor.mockReturnValue(mockVisitor);
      mockVisitorService.isVisitorRegistered.mockReturnValue(true);

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.registrationStep).toBe('completed');
    });

    it('should handle corrupted stored data after page refresh', async () => {
      // Simulate corrupted data
      mockVisitorService.getStoredVisitor.mockReturnValue(null);
      mockVisitorService.isVisitorRegistered.mockReturnValue(false);

      await renderApp();
      await openWidget();

      // Should show registration form again
      await getRegistrationForm();
      expect(startYourChatHeading()).toBeInTheDocument();
    });
  });

  describe('Edge Cases and Error Recovery', () => {
    it('should handle network errors during registration', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});

      // First attempt fails
      mockVisitorService.registerVisitor
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce(createMockVisitor());

      await renderApp();
      await openWidget();

      // First attempt
      await register();

      // Should show error
      expect(await screen.findByRole('alert')).toHaveTextContent('Failed to start chat. Please try again.');

      // Retry should work
      const submitButton = await screen.findByRole('button', { name: 'Start Chat' });
      await user.click(submitButton);

      await waitForChatReady();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(mockVisitorService.registerVisitor).toHaveBeenCalledTimes(2);
      expect(messageBox()).toBeInTheDocument();
    });

    it('should handle rapid form submissions', async () => {
      const registration = deferred<Visitor>();
      mockVisitorService.registerVisitor.mockReturnValue(registration.promise);

      await renderApp();
      await openWidget();

      // First submission
      const { submitButton } = await register();
      await waitFor(() => expect(submitButton).toBeDisabled());

      // Rapid further clicks while the first registration is in flight
      await user.click(submitButton);
      await user.click(submitButton);

      // Should only call registration once
      expect(mockVisitorService.registerVisitor).toHaveBeenCalledTimes(1);

      // Complete registration
      registration.resolve(createMockVisitor());
      await waitForChatReady();
      expect(mockVisitorService.registerVisitor).toHaveBeenCalledTimes(1);
      expect(mockChatService.createSession).toHaveBeenCalledTimes(1);
    });

    it('should handle widget close during registration', async () => {
      const registration = deferred<Visitor>();
      mockVisitorService.registerVisitor.mockReturnValue(registration.promise);

      await renderApp();
      await openWidget();

      // Start registration
      await register();
      await waitFor(() => expect(chatStore.getState().registrationStep).toBe('in-progress'));

      // Close widget during registration
      chatActions.closeWidget();
      await waitFor(() => expect(startYourChatHeading()).not.toBeInTheDocument());

      // Complete registration (should still work)
      registration.resolve(createMockVisitor());

      await waitForChatReady();
      expect(chatStore.getState().isRegistered).toBe(true);
      expect(chatStore.getState().isOpen).toBe(false);
    });
  });
});
