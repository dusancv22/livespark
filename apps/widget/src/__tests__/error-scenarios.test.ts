/**
 * @fileoverview Comprehensive error scenario tests for registration system
 * Tests network failures, browser limitations, edge cases, and recovery mechanisms
 *
 * Globals (localStorage, sessionStorage, navigator, window, document) are replaced with
 * vi.stubGlobal and restored by vi.unstubAllGlobals(), so nothing leaks between tests and
 * Vitest can tear the environment down cleanly.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { chatActions, chatStore } from '../store/lightweight-chat-store';
import { VisitorService } from '../services/visitor';
import { ChatService } from '../services/chat';
// Loaded up front so the store's dynamic imports of these modules resolve from the module
// cache, which keeps the fake-timer retry test deterministic
import '../lib/supabase-client';
import type { ChatSession } from '../services/chat';
import type { Visitor, VisitorRegistration } from '../../../../packages/shared/src/types/chat';
import {
  mockRegistrationData,
  createMockVisitor
} from '../../../../test/fixtures/mock-data';

// Mock services
vi.mock('../services/visitor');
vi.mock('../services/chat', () => ({
  ChatService: {
    createSession: vi.fn(),
    sendMessage: vi.fn(),
    sendMessageOptimistic: vi.fn(),
    getMessages: vi.fn(),
  },
}));
// Keep the real error mapping and retry helpers; stub what would reach Supabase
vi.mock('../lib/supabase-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/supabase-client')>()),
  hasVisitorAuth: vi.fn(async () => true),
  ensureVisitorAuth: vi.fn(async () => 'test-visitor-auth-id'),
  validateVisitorRegistration: vi.fn(async () => ({ isValid: true })),
}));

const mockVisitorService = vi.mocked(VisitorService);
const mockChatService = vi.mocked(ChatService);

const mockSession: ChatSession = {
  id: 'session-123',
  website_id: 'website-456',
  visitor_id: 'visitor-789',
  status: 'waiting',
  started_at: '2024-01-01T10:00:00.000Z',
  created_at: '2024-01-01T10:00:00.000Z',
  updated_at: '2024-01-01T10:00:00.000Z',
};

// Mock browser APIs for testing edge cases
const createMockStorage = (shouldThrow = false, throwMessage = 'Storage error') => ({
  getItem: vi.fn().mockImplementation(() => {
    if (shouldThrow) throw new Error(throwMessage);
    return null;
  }),
  setItem: vi.fn().mockImplementation(() => {
    if (shouldThrow) throw new Error(throwMessage);
  }),
  removeItem: vi.fn().mockImplementation(() => {
    if (shouldThrow) throw new Error(throwMessage);
  }),
  clear: vi.fn()
});

describe('Error Scenarios and Edge Cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();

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
      isRetrying: false,
      reconnectAttempts: 0,
    });

    // Setup default successful mocks
    mockVisitorService.registerVisitor.mockResolvedValue(createMockVisitor());
    mockVisitorService.getStoredVisitor.mockReturnValue(null);
    mockVisitorService.isVisitorRegistered.mockReturnValue(false);
    mockChatService.createSession.mockResolvedValue(mockSession);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('Network Failure Scenarios', () => {
    it('should retry a timed-out registration and then report a readable error', async () => {
      vi.useFakeTimers();
      mockVisitorService.registerVisitor.mockRejectedValue(new Error('Network timeout'));

      const registration = chatActions.registerVisitor(mockRegistrationData.valid);
      const outcome = registration.then(
        () => { throw new Error('registration should have failed'); },
        (error: Error) => error
      );

      // Timeouts are retryable: after the first failure the store hands the call to
      // withRetry(call, 2, 1500, 1.5), which tries again at once, after 1.5s and after 2.25s
      await vi.runAllTimersAsync();
      const error = await outcome;

      expect(mockVisitorService.registerVisitor).toHaveBeenCalledTimes(4);
      expect(error.message).toMatch(/^Request timed out\. Please try again\.\.? Retry failed\.$/);

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(state.registrationStep).toBe('required');
      expect(state.registrationError).toBe(error.message);
      expect(state.isRetrying).toBe(false);
    });

    it('should handle connection refused errors', async () => {
      const connectionError = new Error('Connection refused');
      mockVisitorService.registerVisitor.mockRejectedValue(connectionError);

      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Connection refused');

      const state = chatStore.getState();
      expect(state.registrationError).toBe('Connection refused');
    });

    it('should handle DNS resolution failures', async () => {
      const dnsError = new Error('DNS_PROBE_FINISHED_NXDOMAIN');
      mockVisitorService.registerVisitor.mockRejectedValue(dnsError);

      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('DNS_PROBE_FINISHED_NXDOMAIN');
    });

    it('should handle intermittent network failures with retry logic', async () => {
      // First call fails, second succeeds
      const mockVisitor = createMockVisitor();
      mockVisitorService.registerVisitor
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce(mockVisitor);

      // First attempt fails
      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Network error');

      // Retry succeeds
      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toEqual(mockVisitor);

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.registrationError).toBeNull();
    });

    it('should handle 500 server errors gracefully', async () => {
      const serverError = new Error('Internal Server Error (500)');
      mockVisitorService.registerVisitor.mockRejectedValue(serverError);

      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Internal Server Error (500)');

      const state = chatStore.getState();
      expect(state.registrationError).toBe('Internal Server Error (500)');
    });

    it('should handle 429 rate limiting errors', async () => {
      const rateLimitError = new Error('Too Many Requests (429)');
      mockVisitorService.registerVisitor.mockRejectedValue(rateLimitError);

      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Too Many Requests (429)');
    });
  });

  describe('Browser Storage Failures', () => {
    it('should handle localStorage quota exceeded', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Mock localStorage to throw quota exceeded error
      vi.stubGlobal('localStorage', createMockStorage(true, 'QuotaExceededError'));

      mockVisitorService.registerVisitor.mockImplementation(async (data: VisitorRegistration) => {
        const visitor = createMockVisitor({ name: data.name, email: data.email });
        // Simulate the service trying to store data and failing
        try {
          localStorage.setItem('test', JSON.stringify(visitor));
        } catch (error) {
          console.error('Failed to store visitor data:', error);
        }
        return visitor;
      });

      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);

      expect(visitor).toBeDefined();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to store visitor data:'),
        expect.any(Error)
      );
    });

    it('should handle private browsing mode restrictions', async () => {
      // Mock private browsing localStorage behavior
      vi.stubGlobal('localStorage', {
        setItem: vi.fn(() => {
          throw new Error('Failed to execute \'setItem\' on \'Storage\'');
        }),
        getItem: vi.fn(() => null),
        removeItem: vi.fn(),
        clear: vi.fn()
      });

      // Registration should still work even if storage fails
      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toBeDefined();
    });

    it('should handle corrupted localStorage data', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Mock corrupted data
      mockVisitorService.getStoredVisitor.mockImplementation(() => {
        try {
          const corrupted = 'invalid-json-data';
          JSON.parse(corrupted);
          return null;
        } catch (error) {
          console.error('Failed to retrieve stored visitor:', error);
          // Simulate clearing corrupted data
          localStorage.removeItem('livespark_visitor');
          return null;
        }
      });

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(state.isRegistered).toBe(false);
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('should handle missing localStorage API', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Remove localStorage entirely
      vi.stubGlobal('localStorage', undefined);

      mockVisitorService.getStoredVisitor.mockImplementation(() => {
        try {
          return localStorage.getItem('test') as unknown as Visitor | null;
        } catch (error) {
          console.error('localStorage not available:', error);
          return null;
        }
      });

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.visitor).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith('localStorage not available:', expect.any(TypeError));
    });

    it('should handle sessionStorage failures', async () => {
      // Mock sessionStorage failure
      vi.stubGlobal('sessionStorage', {
        setItem: vi.fn(() => { throw new Error('SessionStorage error'); }),
        getItem: vi.fn(() => null),
        removeItem: vi.fn(),
        clear: vi.fn()
      });

      // Should not prevent registration
      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toBeDefined();
    });
  });

  describe('Cookie and Session Management Failures', () => {
    it('should handle cookie write failures', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Mock document.cookie to throw when setting (restored by vi.restoreAllMocks)
      vi.spyOn(document, 'cookie', 'set').mockImplementation(() => {
        throw new Error('Cookie write denied');
      });

      mockVisitorService.registerVisitor.mockImplementation(async (data: VisitorRegistration) => {
        try {
          document.cookie = 'test=value';
        } catch (error) {
          console.error('Failed to set session cookie:', error);
        }
        return createMockVisitor({ name: data.name, email: data.email });
      });

      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toBeDefined();
      expect(consoleSpy).toHaveBeenCalledWith('Failed to set session cookie:', expect.any(Error));
    });

    it('should handle cookie read restrictions', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      mockVisitorService.getSessionCookie.mockImplementation(() => {
        try {
          return document.cookie.split('; ').find(row => row.startsWith('test=')) ?? null;
        } catch (error) {
          console.error('Failed to get session cookie:', error);
          return null;
        }
      });

      // Mock document.cookie to throw when reading (restored by vi.restoreAllMocks)
      vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
        throw new Error('Cookie read denied');
      });

      const cookie = mockVisitorService.getSessionCookie();
      expect(cookie).toBeNull();
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('should handle invalid session cookie formats', async () => {
      // Mock invalid cookie data
      mockVisitorService.getSessionCookie.mockReturnValue('invalid-cookie-format');
      mockVisitorService.isVisitorRegistered.mockReturnValue(false);

      await chatActions.loadStoredVisitor();

      const state = chatStore.getState();
      expect(state.isRegistered).toBe(false);
    });
  });

  describe('Data Validation Failures', () => {
    it('should handle malformed visitor data', async () => {
      const malformedData = {
        name: null,
        email: undefined
      } as any;

      mockVisitorService.registerVisitor.mockRejectedValue(
        new Error('Name is required')
      );

      await expect(chatActions.registerVisitor(malformedData))
        .rejects.toThrow('Name is required');
    });

    it('should handle XSS attempts in registration data', async () => {
      const xssData = {
        name: '<script>alert("xss")</script>',
        email: 'test@example.com'
      };

      mockVisitorService.registerVisitor.mockRejectedValue(
        new Error('Name can only contain letters, spaces, hyphens, and apostrophes')
      );

      await expect(chatActions.registerVisitor(xssData))
        .rejects.toThrow('Name can only contain letters');
    });

    it('should handle extremely long input values', async () => {
      const longData = {
        name: 'A'.repeat(1000),
        email: 'B'.repeat(1000) + '@example.com'
      };

      mockVisitorService.registerVisitor.mockRejectedValue(
        new Error('Name cannot exceed 50 characters')
      );

      await expect(chatActions.registerVisitor(longData))
        .rejects.toThrow('Name cannot exceed 50 characters');
    });

    it('should handle SQL injection attempts', async () => {
      const sqlInjectionData = {
        name: "'; DROP TABLE visitors; --",
        email: 'test@example.com'
      };

      mockVisitorService.registerVisitor.mockRejectedValue(
        new Error('Name can only contain letters, spaces, hyphens, and apostrophes')
      );

      await expect(chatActions.registerVisitor(sqlInjectionData))
        .rejects.toThrow('Name can only contain letters');
    });

    it('should handle empty and null values gracefully', async () => {
      const testCases = [
        { name: '', email: 'test@example.com' },
        { name: 'Test', email: '' },
        { name: null, email: 'test@example.com' },
        { name: 'Test', email: null },
        { name: undefined, email: 'test@example.com' },
        { name: 'Test', email: undefined }
      ];

      for (const testCase of testCases) {
        mockVisitorService.registerVisitor.mockRejectedValue(
          new Error('Name is required')
        );

        await expect(chatActions.registerVisitor(testCase as any))
          .rejects.toThrow();
      }
    });
  });

  describe('Session Creation Failures', () => {
    beforeEach(async () => {
      // Setup successful registration
      await chatActions.registerVisitor(mockRegistrationData.valid);
    });

    it('should handle session creation timeout', async () => {
      mockChatService.createSession.mockRejectedValue(
        new Error('Session creation timeout')
      );

      await expect(chatActions.createSession('website-456'))
        .rejects.toThrow('Session creation timeout');

      const state = chatStore.getState();
      expect(state.session).toBeNull();
      expect(state.sessionId).toBeNull();
      expect(state.error).toBe('Session creation timeout');
      expect(state.connectionStatus).toBe('error');
    });

    it('should handle database connection failures during session creation', async () => {
      mockChatService.createSession.mockRejectedValue(
        new Error('Database connection failed')
      );

      await expect(chatActions.createSession('website-456'))
        .rejects.toThrow('Database connection failed');
    });

    it('should handle invalid website_id during session creation', async () => {
      mockChatService.createSession.mockRejectedValue(
        new Error('Invalid website_id')
      );

      await expect(chatActions.createSession('invalid-website'))
        .rejects.toThrow('Invalid website_id');
    });

    it('should maintain visitor data when session creation fails', async () => {
      const mockVisitor = createMockVisitor();
      chatActions.completeRegistration(mockVisitor);

      mockChatService.createSession.mockRejectedValue(
        new Error('Session failed')
      );

      await expect(chatActions.createSession('website-456'))
        .rejects.toThrow('Session failed');

      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.session).toBeNull();
    });
  });

  describe('Message Sending Failures', () => {
    beforeEach(async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');
    });

    it('should handle message sending without session', async () => {
      // Clear session
      chatActions.endSession();

      await expect(chatActions.sendMessageOptimistic('Test message'))
        .rejects.toThrow('Session validation failed - please refresh and try again');
      expect(mockChatService.sendMessageOptimistic).not.toHaveBeenCalled();
    });

    it('should handle message sending with corrupted session state', async () => {
      // Corrupt session state
      chatStore.setState(state => ({
        ...state,
        session: null,
        sessionId: 'invalid-session-id'
      }));

      // Recovery drops the orphaned sessionId, leaving no session to send to
      await expect(chatActions.sendMessageOptimistic('Test message'))
        .rejects.toThrow('Session validation failed - please refresh and try again');
      expect(chatStore.getState().sessionId).toBeNull();
      expect(mockChatService.sendMessageOptimistic).not.toHaveBeenCalled();
    });

    it('should handle message content validation failures', async () => {
      mockChatService.sendMessageOptimistic.mockRejectedValue(
        new Error('Message content too long')
      );

      await expect(chatActions.sendMessageOptimistic('A'.repeat(10000)))
        .rejects.toThrow('Message content too long');
    });

    it('should handle rate limiting during message sending', async () => {
      mockChatService.sendMessageOptimistic.mockRejectedValue(
        new Error('Rate limit exceeded')
      );

      await expect(chatActions.sendMessageOptimistic('Test'))
        .rejects.toThrow('Rate limit exceeded');
    });
  });

  describe('Concurrent Operation Failures', () => {
    it('should handle simultaneous registration attempts', async () => {
      let resolveCount = 0;
      const mockVisitor = createMockVisitor();

      mockVisitorService.registerVisitor.mockImplementation(async () => {
        resolveCount++;
        if (resolveCount === 1) {
          throw new Error('First attempt failed');
        }
        return mockVisitor;
      });

      // Start two registrations simultaneously
      const promise1 = chatActions.registerVisitor(mockRegistrationData.valid);
      const promise2 = chatActions.registerVisitor(mockRegistrationData.valid);

      // First should fail, second should succeed
      await expect(promise1).rejects.toThrow('First attempt failed');
      const visitor = await promise2;
      expect(visitor).toEqual(mockVisitor);
    });

    it('should only link a session to the visitor once registration has completed', async () => {
      const mockVisitor = createMockVisitor();
      let resolveRegistration!: (visitor: Visitor) => void;
      mockVisitorService.registerVisitor.mockReturnValue(
        new Promise<Visitor>((resolve) => { resolveRegistration = resolve; })
      );

      // Start registration
      const registrationPromise = chatActions.registerVisitor(mockRegistrationData.valid);
      expect(chatStore.getState().registrationStep).toBe('in-progress');

      // A session requested before registration completes has no visitor to belong to, so
      // it is sent without visitor_uuid (row-level security rejects such an insert; the
      // widget itself only creates sessions for registered visitors, see App.tsx)
      await chatActions.createSession('website-456');
      expect(mockChatService.createSession).toHaveBeenLastCalledWith({
        website_id: 'website-456',
        visitor_info: undefined,
      });

      // Wait for registration to complete
      resolveRegistration(mockVisitor);
      await registrationPromise;

      // Now the session is linked to the registered visitor
      const session = await chatActions.createSession('website-456');
      expect(session).toEqual(mockSession);
      expect(mockChatService.createSession).toHaveBeenLastCalledWith(
        expect.objectContaining({ website_id: 'website-456', visitor_uuid: mockVisitor.id })
      );
    });

    it('should handle multiple message sending attempts', async () => {
      await chatActions.registerVisitor(mockRegistrationData.valid);
      await chatActions.createSession('website-456');

      const errorMessage = 'Send failed';
      mockChatService.sendMessageOptimistic
        .mockRejectedValueOnce(new Error(errorMessage))
        .mockRejectedValueOnce(new Error(errorMessage))
        .mockResolvedValue(undefined);

      // Multiple failed attempts
      await expect(chatActions.sendMessageOptimistic('Message 1'))
        .rejects.toThrow(errorMessage);
      await expect(chatActions.sendMessageOptimistic('Message 2'))
        .rejects.toThrow(errorMessage);

      // Finally succeeds
      await expect(chatActions.sendMessageOptimistic('Message 3')).resolves.toBeUndefined();
      expect(mockChatService.sendMessageOptimistic).toHaveBeenCalledTimes(3);
      expect(mockChatService.sendMessageOptimistic).toHaveBeenLastCalledWith(
        { session_id: mockSession.id, content: 'Message 3', message_type: 'text' },
        expect.any(Function),
        expect.any(Function),
        expect.any(Function)
      );
    });
  });

  describe('Browser Environment Edge Cases', () => {
    it('should handle missing navigator object', async () => {
      vi.stubGlobal('navigator', undefined);

      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toBeDefined();
    });

    it('should handle missing window object', async () => {
      vi.stubGlobal('window', undefined);

      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toBeDefined();
    });

    it('should handle missing document object', async () => {
      vi.stubGlobal('document', undefined);

      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
      expect(visitor).toBeDefined();
    });

    it('should handle iframe restrictions', async () => {
      // Mock iframe environment where certain APIs are restricted
      const originalTop = Object.getOwnPropertyDescriptor(window, 'top');
      Object.defineProperty(window, 'top', {
        get: () => { throw new Error('Access denied'); },
        configurable: true
      });

      try {
        const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);
        expect(visitor).toBeDefined();
      } finally {
        if (originalTop) Object.defineProperty(window, 'top', originalTop);
      }
    });
  });

  describe('Memory and Performance Edge Cases', () => {
    it('should handle out of memory scenarios', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});

      // Mock out of memory error
      mockVisitorService.registerVisitor.mockRejectedValue(
        new Error('Maximum call stack size exceeded')
      );

      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Maximum call stack size exceeded');
    });

    it('should handle extremely large data payloads', async () => {
      const largeMetadata = {
        huge_field: 'x'.repeat(1000000) // 1MB string
      };

      mockVisitorService.registerVisitor.mockRejectedValue(
        new Error('Payload too large')
      );

      await expect(chatActions.registerVisitor({
        name: 'Test',
        email: 'test@example.com',
        ...largeMetadata
      } as any)).rejects.toThrow('Payload too large');
    });

    it('should handle memory leaks in repeated operations', async () => {
      // Simulate many rapid registration attempts
      const attempts = 50;
      const errors: Error[] = [];

      for (let i = 0; i < attempts; i++) {
        try {
          if (i % 2 === 0) {
            mockVisitorService.registerVisitor.mockRejectedValue(
              new Error(`Attempt ${i} failed`)
            );
            await chatActions.registerVisitor(mockRegistrationData.valid);
          } else {
            mockVisitorService.registerVisitor.mockResolvedValue(
              createMockVisitor({ name: `User ${i}` })
            );
            await chatActions.registerVisitor(mockRegistrationData.valid);
          }
        } catch (error) {
          errors.push(error as Error);
        }
      }

      // Every failed attempt surfaced as an error and every successful one did not
      expect(errors).toHaveLength(attempts / 2);
      expect(chatStore.getState().isRegistered).toBe(true);
    });
  });

  describe('Error Recovery and State Consistency', () => {
    it('should maintain state consistency after multiple errors', async () => {
      // Initial state
      expect(chatStore.getState().visitor).toBeNull();

      // Registration fails
      mockVisitorService.registerVisitor.mockRejectedValue(new Error('First error'));
      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('First error');

      // Registration succeeds
      const mockVisitor = createMockVisitor();
      mockVisitorService.registerVisitor.mockResolvedValue(mockVisitor);
      await chatActions.registerVisitor(mockRegistrationData.valid);

      // Session creation fails
      mockChatService.createSession.mockRejectedValue(new Error('Session error'));
      await expect(chatActions.createSession('website-456'))
        .rejects.toThrow('Session error');

      // Final state should be consistent
      const state = chatStore.getState();
      expect(state.visitor).toEqual(mockVisitor);
      expect(state.isRegistered).toBe(true);
      expect(state.session).toBeNull();
      expect(state.registrationError).toBeNull(); // Should be cleared after successful registration
      expect(state.error).toBe('Session error');
    });

    it('should allow recovery from error states', async () => {
      // Put system in error state
      mockVisitorService.registerVisitor.mockRejectedValue(new Error('Network error'));
      await expect(chatActions.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Network error');

      let state = chatStore.getState();
      expect(state.registrationError).toBe('Network error');

      // Clear error and retry
      chatActions.setRegistrationError(null);
      mockVisitorService.registerVisitor.mockResolvedValue(createMockVisitor());

      const visitor = await chatActions.registerVisitor(mockRegistrationData.valid);

      state = chatStore.getState();
      expect(visitor).toBeDefined();
      expect(state.registrationError).toBeNull();
      expect(state.isRegistered).toBe(true);
    });

    it('should handle error state transitions correctly', async () => {
      vi.useFakeTimers();

      // Test all error state transitions
      expect(chatStore.getState().registrationStep).toBe('required');

      // Start registration
      mockVisitorService.registerVisitor.mockImplementation(() => {
        return new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Timeout')), 100);
        });
      });

      const registrationPromise = chatActions.registerVisitor(mockRegistrationData.valid);
      const failure = expect(registrationPromise).rejects.toThrow('Timeout');

      // Should be in progress
      expect(chatStore.getState().registrationStep).toBe('in-progress');

      // Wait for failure
      await vi.runAllTimersAsync();
      await failure;

      // Should be back to required
      expect(chatStore.getState().registrationStep).toBe('required');
      expect(chatStore.getState().registrationError).toBe('Timeout');
    });
  });
});
