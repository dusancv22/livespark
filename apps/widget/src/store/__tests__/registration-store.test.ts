/**
 * @fileoverview Comprehensive tests for registration-related store functionality
 * Tests the lightweight chat store's registration state management
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  chatActions,
  chatStore,
} from '../lightweight-chat-store';
import { VisitorService } from '../../services/visitor';
import { hasVisitorAuth } from '../../lib/supabase-client';
import type { ChatSession } from '../../services/chat';
import type { Visitor } from '../../../../../packages/shared/src/types/chat';
import {
  mockRegistrationData,
  createMockVisitor,
} from '../../../../../test/fixtures/mock-data';

const { mockCreateSession } = vi.hoisted(() => ({ mockCreateSession: vi.fn() }));

// Mock the VisitorService
vi.mock('../../services/visitor', () => ({
  VisitorService: {
    registerVisitor: vi.fn(),
    getStoredVisitor: vi.fn(),
    isVisitorRegistered: vi.fn(),
    setStoredVisitor: vi.fn(),
    clearStoredVisitor: vi.fn(),
    updateVisitorMetadata: vi.fn(),
  }
}));

// The browser holds the anonymous visitor session that owns stored visitors.
// The real error helpers (getHumanReadableError, isRetryableError, withRetry) are kept; the
// post-creation RLS check is stubbed so no request reaches the network.
vi.mock('../../lib/supabase-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/supabase-client')>()),
  hasVisitorAuth: vi.fn(async () => true),
  ensureVisitorAuth: vi.fn(async () => 'test-visitor-auth-id'),
  validateVisitorRegistration: vi.fn(async () => ({ isValid: true })),
}));

// Mock the ChatService for integrated tests
vi.mock('../../services/chat', () => ({
  ChatService: {
    createSession: mockCreateSession,
    sendMessage: vi.fn(),
    getMessages: vi.fn(),
  }
}));

const mockVisitorService = vi.mocked(VisitorService);

const mockSession: ChatSession = {
  id: 'session-123',
  website_id: 'website-456',
  visitor_id: 'visitor-789',
  status: 'waiting',
  started_at: '2024-01-01T10:00:00.000Z',
  created_at: '2024-01-01T10:00:00.000Z',
  updated_at: '2024-01-01T10:00:00.000Z',
};

describe('Registration Store', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    
    // Reset store to initial state
    chatStore.setState({
      isOpen: false,
      isMinimized: false,
      session: null,
      sessionId: null,
      websiteId: '',
      visitorInfo: null,
      messages: [],
      unreadCount: 0,
      connectionStatus: 'disconnected',
      isTyping: false,
      agentTyping: false,
      visitor: null,
      isRegistered: false,
      registrationStep: 'required',
      registrationError: null,
      error: null,
      reconnectAttempts: 0,
    });

    // Setup default mocks
    mockVisitorService.registerVisitor.mockResolvedValue(createMockVisitor());
    mockVisitorService.getStoredVisitor.mockReturnValue(null);
    mockVisitorService.isVisitorRegistered.mockReturnValue(false);
    vi.mocked(hasVisitorAuth).mockResolvedValue(true);
    mockCreateSession.mockResolvedValue(mockSession);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Initial Registration State', () => {
    it('should have correct initial registration state', () => {
      const state = chatStore.getState();
      
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
      expect(state.registrationError).toBeNull();
    });

    it('should maintain registration state independence from chat state', () => {
      const state = chatStore.getState();
      
      expect(state.registrationStep).toBe('required');
      expect(state.connectionStatus).toBe('disconnected');
      expect(state.isOpen).toBe(false);
    });
  });

  describe('registerVisitor Action', () => {
    it('should register visitor successfully', async () => {
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor({ 
        name: registrationData.name,
        email: registrationData.email 
      });
      
      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);

      const visitor = await chatActions.registerVisitor(registrationData);

      expect(mockVisitorService.registerVisitor).toHaveBeenCalledWith(registrationData);
      expect(visitor).toEqual(mockVisitor);

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.registrationStep).toBe('completed');
      expect(state.registrationError).toBeNull();
    });

    it('should set registration step to in-progress during registration', async () => {
      const registrationData = mockRegistrationData.valid;
      let resolveRegistration!: (visitor: Visitor) => void;

      const registrationPromise = new Promise<Visitor>((resolve) => {
        resolveRegistration = resolve;
      });
      
      mockVisitorService.registerVisitor.mockReturnValue(registrationPromise);

      const registerPromise = chatActions.registerVisitor(registrationData);

      // Check intermediate state
      const intermediateState = chatStore.getState();
      expect(intermediateState.registrationStep).toBe('in-progress');
      expect(intermediateState.registrationError).toBeNull();

      // Complete registration
      const mockVisitor = createMockVisitor();
      resolveRegistration(mockVisitor);
      await registerPromise;

      const finalState = chatStore.getState();
      expect(finalState.registrationStep).toBe('completed');
      expect(finalState.visitor).toEqual(mockVisitor);
    });

    it('should handle registration errors', async () => {
      const registrationData = mockRegistrationData.valid;
      const errorMessage = 'Registration failed: Network error';
      
      mockVisitorService.registerVisitor.mockRejectedValue(new Error(errorMessage));

      await expect(chatActions.registerVisitor(registrationData)).rejects.toThrow(errorMessage);

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
      expect(state.registrationError).toBe(errorMessage);
    });

    it('should handle non-Error rejection types', async () => {
      const registrationData = mockRegistrationData.valid;
      // getHumanReadableError() falls back to a generic message when there is no error message
      const genericMessage = 'An unexpected error occurred. Please try again.';

      mockVisitorService.registerVisitor.mockRejectedValue('String error');

      await expect(chatActions.registerVisitor(registrationData)).rejects.toThrow(genericMessage);

      const state = chatStore.getState();
      expect(state.registrationError).toBe(genericMessage);
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
    });

    it('should clear previous errors on new registration attempt', async () => {
      // First registration fails
      const registrationData = mockRegistrationData.valid;
      mockVisitorService.registerVisitor.mockRejectedValue(new Error('Network error'));
      
      await expect(chatActions.registerVisitor(registrationData)).rejects.toThrow();
      
      let state = chatStore.getState();
      expect(state.registrationError).toBe('Network error');

      // Second registration starts
      mockVisitorService.registerVisitor.mockResolvedValue(createMockVisitor());
      await chatActions.registerVisitor(registrationData);

      state = chatStore.getState();
      expect(state.registrationError).toBeNull();
    });
  });

  describe('loadStoredVisitor Action', () => {
    it('should load stored visitor when registered', async () => {
      const mockVisitor = createMockVisitor();
      mockVisitorService.getStoredVisitor.mockReturnValue(mockVisitor);
      mockVisitorService.isVisitorRegistered.mockReturnValue(true);

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.registrationStep).toBe('completed');
      expect(state.registrationError).toBeNull();
    });

    it('should reset state when no stored visitor', async () => {
      mockVisitorService.getStoredVisitor.mockReturnValue(null);
      mockVisitorService.isVisitorRegistered.mockReturnValue(false);

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
      expect(state.registrationError).toBeNull();
    });

    it('should reset state when visitor not properly registered', async () => {
      const mockVisitor = createMockVisitor();
      mockVisitorService.getStoredVisitor.mockReturnValue(mockVisitor);
      mockVisitorService.isVisitorRegistered.mockReturnValue(false); // Cookie mismatch

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
    });

    it('should require registration again when the browser no longer holds the visitor session', async () => {
      // The stored visitor and cookie look valid, but the anonymous Supabase session that owns
      // the visitor's database row is gone, so row-level security would reject this visitor
      const mockVisitor = createMockVisitor();
      mockVisitorService.getStoredVisitor.mockReturnValue(mockVisitor);
      mockVisitorService.isVisitorRegistered.mockReturnValue(true);
      vi.mocked(hasVisitorAuth).mockResolvedValue(false);

      await chatActions.loadStoredVisitor();

      expect(hasVisitorAuth).toHaveBeenCalledTimes(1);
      expect(mockVisitorService.clearStoredVisitor).toHaveBeenCalledTimes(1);

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
      expect(state.registrationError).toBeNull();
    });

    it('should keep the stored visitor when the browser still holds the visitor session', async () => {
      const mockVisitor = createMockVisitor();
      mockVisitorService.getStoredVisitor.mockReturnValue(mockVisitor);
      mockVisitorService.isVisitorRegistered.mockReturnValue(true);
      vi.mocked(hasVisitorAuth).mockResolvedValue(true);

      await chatActions.loadStoredVisitor();

      expect(mockVisitorService.clearStoredVisitor).not.toHaveBeenCalled();
      expect(chatStore.getState().isRegistered).toBe(true);
    });

    it('should not check the visitor session when nothing is stored', async () => {
      mockVisitorService.getStoredVisitor.mockReturnValue(null);

      await chatActions.loadStoredVisitor();

      expect(hasVisitorAuth).not.toHaveBeenCalled();
      expect(mockVisitorService.clearStoredVisitor).not.toHaveBeenCalled();
      expect(chatStore.getState().isRegistered).toBe(false);
    });

    it('should handle loading errors gracefully', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockVisitorService.getStoredVisitor.mockImplementation(() => {
        throw new Error('Storage error');
      });

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
      expect(consoleSpy).toHaveBeenCalledWith('Failed to load stored visitor:', expect.any(Error));
      
      consoleSpy.mockRestore();
    });
  });

  describe('Registration State Management Actions', () => {
    it('should set registration step', () => {
      chatActions.setRegistrationStep('in-progress');
      
      const state = chatStore.getState();
      expect(state.registrationStep).toBe('in-progress');
    });

    it('should set registration error', () => {
      const errorMessage = 'Test error';
      chatActions.setRegistrationError(errorMessage);
      
      const state = chatStore.getState();
      expect(state.registrationError).toBe(errorMessage);
    });

    it('should clear registration error', () => {
      // Set error first
      chatActions.setRegistrationError('Test error');
      expect(chatStore.getState().registrationError).toBe('Test error');
      
      // Clear error
      chatActions.setRegistrationError(null);
      expect(chatStore.getState().registrationError).toBeNull();
    });

    it('should clear visitor data', () => {
      // Set visitor first
      const mockVisitor = createMockVisitor();
      chatActions.completeRegistration(mockVisitor);
      
      let state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      
      // Clear visitor
      chatActions.clearVisitor();
      
      state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
      expect(state.registrationError).toBeNull();
    });

    it('should complete registration', () => {
      const mockVisitor = createMockVisitor();
      
      chatActions.completeRegistration(mockVisitor);
      
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.registrationStep).toBe('completed');
      expect(state.registrationError).toBeNull();
    });
  });

  describe('Integrated Registration and Session Creation', () => {
    it('should register visitor and create session', async () => {
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor({
        name: registrationData.name,
        email: registrationData.email
      });

      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);

      const result = await chatActions.registerVisitorAndCreateSession(registrationData, 'website-456');

      expect(result.visitor).toEqual(mockVisitor);
      expect(result.session).toEqual(mockSession);
      
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.session).toEqual(mockSession);
      expect(state.sessionId).toBe(mockSession.id);
    });

    it('should create session with visitor data in visitor_info', async () => {
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor({
        name: registrationData.name,
        email: registrationData.email
      });
      
      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);

      await chatActions.registerVisitorAndCreateSession(registrationData, 'website-456');

      // The session is linked to the registered visitor (row-level security requires
      // visitor_uuid) and carries the visitor and page details
      expect(mockCreateSession).toHaveBeenCalledWith({
        website_id: 'website-456',
        visitor_uuid: mockVisitor.id,
        visitor_info: expect.objectContaining({
          name: mockVisitor.name,
          email: mockVisitor.email,
          visitor_uuid: mockVisitor.id,
          page_url: window.location.href,
          page_title: document.title,
          referrer: document.referrer,
          user_agent: navigator.userAgent,
        })
      });
    });

    it('should handle registration failure in integrated flow', async () => {
      const registrationData = mockRegistrationData.valid;
      mockVisitorService.registerVisitor.mockRejectedValue(new Error('Registration failed'));

      await expect(
        chatActions.registerVisitorAndCreateSession(registrationData, 'website-456')
      ).rejects.toThrow('Registration failed');

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.session).toBeNull();
      expect(state.registrationStep).toBe('required');
    });

    it('should handle session creation failure after successful registration', async () => {
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor();
      
      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);
      mockCreateSession.mockRejectedValue(new Error('Session creation failed'));

      await expect(
        chatActions.registerVisitorAndCreateSession(registrationData, 'website-456')
      ).rejects.toThrow('Session creation failed');

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor); // Visitor registration succeeded
      expect(state.isRegistered).toBe(true);
      expect(state.session).toBeNull(); // Session creation failed
      expect(state.sessionId).toBeNull();
      expect(state.error).toBe('Session creation failed');
      expect(state.connectionStatus).toBe('error');
    });
  });

  describe('Session Creation with Registered Visitor', () => {
    it('should include visitor_uuid in session creation when visitor is registered', async () => {
      const mockVisitor = createMockVisitor();
      
      // Set up registered visitor state
      chatActions.completeRegistration(mockVisitor);
      
      await chatActions.createSession('website-456', {
        page_url: 'https://example.com/test',
        page_title: 'Test Page'
      });

      expect(mockCreateSession).toHaveBeenCalledWith({
        website_id: 'website-456',
        visitor_uuid: mockVisitor.id,
        visitor_info: expect.objectContaining({
          page_url: 'https://example.com/test',
          page_title: 'Test Page',
          visitor_uuid: mockVisitor.id,
          name: mockVisitor.name,
          email: mockVisitor.email,
        })
      });
    });

    it('should create session without visitor_uuid when not registered', async () => {
      await chatActions.createSession('website-456', {
        page_url: 'https://example.com/test',
        page_title: 'Test Page'
      });

      expect(mockCreateSession).toHaveBeenCalledWith({
        website_id: 'website-456',
        visitor_info: {
          page_url: 'https://example.com/test',
          page_title: 'Test Page'
        }
      });
    });
  });

  describe('State Persistence and Consistency', () => {
    it('should maintain visitor state across store operations', async () => {
      const mockVisitor = createMockVisitor();
      
      // Complete registration
      chatActions.completeRegistration(mockVisitor);
      
      // Perform other store operations
      chatActions.openWidget();
      chatActions.setConnectionStatus('connected');
      chatActions.addMessage({
        id: 'msg-1',
        session_id: 'session-123',
        sender_type: 'visitor',
        sender_id: 'visitor-123',
        content: 'Hello',
        message_type: 'text',
        created_at: new Date().toISOString(),
      });
      
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.registrationStep).toBe('completed');
    });

    it('should reset registration state when ending session', () => {
      const mockVisitor = createMockVisitor();
      chatActions.completeRegistration(mockVisitor);
      
      // End session (but this shouldn't clear visitor)
      chatActions.endSession();
      
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor); // Visitor should persist
      expect(state.isRegistered).toBe(true);
      expect(state.session).toBeNull();
      expect(state.sessionId).toBeNull();
    });
  });

  describe('Error State Management', () => {
    it('should not clear registration errors when other errors occur', () => {
      chatActions.setRegistrationError('Registration error');
      chatActions.setError('Connection error');
      
      const state = chatStore.getState();
      expect(state.registrationError).toBe('Registration error');
      expect(state.error).toBe('Connection error');
    });

    it('should clear registration error on successful registration', async () => {
      // Set initial error
      chatActions.setRegistrationError('Previous error');
      
      const registrationData = mockRegistrationData.valid;
      const mockVisitor = createMockVisitor();
      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);
      
      await chatActions.registerVisitor(registrationData);
      
      const state = chatStore.getState();
      expect(state.registrationError).toBeNull();
    });
  });

  describe('Multiple Registration Scenarios', () => {
    it('should handle multiple registration attempts', async () => {
      const registrationData1 = mockRegistrationData.valid;
      const registrationData2 = {
        name: 'Jane Smith',
        email: 'jane@example.com'
      };
      
      const mockVisitor1 = createMockVisitor({ 
        name: registrationData1.name,
        email: registrationData1.email 
      });
      const mockVisitor2 = createMockVisitor({ 
        name: registrationData2.name,
        email: registrationData2.email 
      });
      
      // First registration
      mockVisitorService.registerVisitor.mockResolvedValueOnce(mockVisitor1);
      await chatActions.registerVisitor(registrationData1);
      
      let state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor1);
      
      // Second registration (overrides first)
      mockVisitorService.registerVisitor.mockResolvedValueOnce(mockVisitor2);
      await chatActions.registerVisitor(registrationData2);
      
      state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor2);
    });

    it('should handle registration after clear', async () => {
      // Initial registration
      const mockVisitor1 = createMockVisitor();
      chatActions.completeRegistration(mockVisitor1);
      
      // Clear visitor
      chatActions.clearVisitor();
      
      let state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      
      // New registration
      const registrationData = mockRegistrationData.valid;
      const mockVisitor2 = createMockVisitor({ name: 'New User' });
      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor2);
      
      await chatActions.registerVisitor(registrationData);
      
      state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor2);
      expect(state.isRegistered).toBe(true);
    });
  });
});