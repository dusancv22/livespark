/**
 * @fileoverview Comprehensive tests for VisitorService
 * Tests all visitor registration, storage, and session management functionality
 *
 * The visitor row is inserted through the widget's Supabase client after the browser has
 * signed in anonymously (ensureVisitorAuth), so both are mocked at the supabase-client
 * boundary. localStorage is replaced per test with vi.stubGlobal (restored afterwards) and
 * cookies use jsdom's real cookie jar.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { VisitorService } from '../visitor';
import type { Visitor } from '../../../../../packages/shared/src/types/chat';
import {
  mockRegistrationData,
  invalidRegistrationData,
  createMockVisitor,
} from '../../../../../test/fixtures/mock-data';

const db = vi.hoisted(() => ({
  ensureVisitorAuth: vi.fn(),
  from: vi.fn(),
  insert: vi.fn(),
  select: vi.fn(),
  single: vi.fn(),
}));

vi.mock('../../lib/supabase-client', () => ({
  supabase: { from: db.from },
  ensureVisitorAuth: db.ensureVisitorAuth,
}));

const STORAGE_KEY = 'livespark_visitor';
const COOKIE_NAME = 'livespark_session';
const DB_NOW = '2024-01-01T10:00:00.000Z';

const mockLocalStorage = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};

/** The row VisitorService passed to supabase.from('visitors').insert() in call `n`. */
const insertedRow = (n = 0) => db.insert.mock.calls[n][0];

/** Every value written to document.cookie during the test. */
let cookieWrites: string[];

const clearCookies = () => {
  for (const name of [COOKIE_NAME, 'other', 'another', 'different']) {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
};

describe('VisitorService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCookies();
    document.title = 'Test Page';

    // localStorage: a mock per test, restored by vi.unstubAllGlobals()
    mockLocalStorage.getItem.mockReturnValue(null);
    mockLocalStorage.setItem.mockImplementation(() => {});
    mockLocalStorage.removeItem.mockImplementation(() => {});
    vi.stubGlobal('localStorage', mockLocalStorage);

    // Supabase: anonymous sign-in succeeds and the insert returns the stored row
    db.ensureVisitorAuth.mockResolvedValue('anon-user-id');
    db.from.mockImplementation(() => ({ insert: db.insert }));
    db.insert.mockImplementation(() => ({ select: db.select }));
    db.select.mockImplementation(() => ({ single: db.single }));
    db.single.mockImplementation(async () => ({
      data: {
        id: `visitor-uuid-${db.single.mock.calls.length}`,
        ...db.insert.mock.calls[db.single.mock.calls.length - 1][0],
        created_at: DB_NOW,
        updated_at: DB_NOW,
      },
      error: null,
    }));

    // Record cookie writes while still letting jsdom store them
    cookieWrites = [];
    const cookieDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!;
    vi.spyOn(document, 'cookie', 'set').mockImplementation((value: string) => {
      cookieWrites.push(value);
      cookieDescriptor.set!.call(document, value);
    });

    // Mock Date.now / Math.random for predictable session cookies
    vi.spyOn(Date, 'now').mockReturnValue(1640995200000); // 2022-01-01T00:00:00Z
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearCookies();
  });

  describe('registerVisitor', () => {
    it('should register a visitor with valid data', async () => {
      const registrationData = mockRegistrationData.valid;

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(db.from).toHaveBeenCalledWith('visitors');
      expect(db.insert).toHaveBeenCalledTimes(1);
      expect(insertedRow()).toEqual({
        name: registrationData.name,
        email: registrationData.email.toLowerCase(),
        session_cookie: expect.stringMatching(/^ls_[a-z0-9]+_[a-z0-9]+$/),
        metadata: {
          user_agent: navigator.userAgent,
          page_url: window.location.href,
          page_title: 'Test Page',
          referrer: null,
          registered_at: expect.any(String)
        }
      });
      expect(db.select).toHaveBeenCalledWith('*');

      // The visitor is the row returned by the database
      expect(visitor).toEqual({
        id: 'visitor-uuid-1',
        ...insertedRow(),
        created_at: DB_NOW,
        updated_at: DB_NOW,
      });
    });

    it('should sign the visitor in anonymously before inserting the visitor row', async () => {
      await VisitorService.registerVisitor(mockRegistrationData.valid);

      expect(db.ensureVisitorAuth).toHaveBeenCalledTimes(1);
      // Row-level security checks auth.uid() on insert, so the sign-in must come first
      expect(db.ensureVisitorAuth.mock.invocationCallOrder[0])
        .toBeLessThan(db.insert.mock.invocationCallOrder[0]);
    });

    it('should not register the visitor when the anonymous sign-in fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const signInError = new Error('Could not start a visitor session: Anonymous sign-ins are disabled');
      db.ensureVisitorAuth.mockRejectedValue(signInError);

      await expect(VisitorService.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Could not start a visitor session: Anonymous sign-ins are disabled');

      expect(db.insert).not.toHaveBeenCalled();
      expect(mockLocalStorage.setItem).not.toHaveBeenCalled();
      expect(VisitorService.getSessionCookie()).toBeNull();
    });

    it('should normalize email to lowercase', async () => {
      const registrationData = mockRegistrationData.withMixedCase;

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(insertedRow().email).toBe(registrationData.email.toLowerCase());
      expect(visitor.email).toBe(registrationData.email.toLowerCase());
    });

    it('should trim whitespace from name and email', async () => {
      const registrationData = mockRegistrationData.withSpaces;

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(insertedRow()).toMatchObject({
        name: registrationData.name.trim(),
        email: registrationData.email.trim().toLowerCase(),
      });
      expect(visitor.name).toBe(registrationData.name.trim());
      expect(visitor.email).toBe(registrationData.email.trim().toLowerCase());
    });

    it('should generate unique session cookie', async () => {
      const registrationData = mockRegistrationData.valid;

      const visitor1 = await VisitorService.registerVisitor(registrationData);

      // Change mock values for second registration
      vi.spyOn(Date, 'now').mockReturnValue(1640995260000); // Different timestamp
      vi.spyOn(Math, 'random').mockReturnValue(0.7);

      const visitor2 = await VisitorService.registerVisitor({
        ...registrationData,
        email: 'different@example.com'
      });

      expect(visitor1.session_cookie).not.toBe(visitor2.session_cookie);
    });

    it('should store visitor data in localStorage', async () => {
      const registrationData = mockRegistrationData.valid;

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        STORAGE_KEY,
        JSON.stringify(visitor)
      );
    });

    it('should set a 30-day session cookie in document', async () => {
      const registrationData = mockRegistrationData.valid;
      const before = new Date();

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(cookieWrites).toHaveLength(1);
      const [written] = cookieWrites;
      expect(written).toMatch(new RegExp(`^${COOKIE_NAME}=${visitor.session_cookie}; `));
      expect(written).toContain('path=/');
      expect(written).toContain('SameSite=Lax');

      // Expires 30 calendar days from now (allowing an hour either way for DST changes)
      const expires = new Date(/expires=([^;]+)/.exec(written)![1]).getTime();
      const thirtyDays = 30 * 24 * 60 * 60 * 1000;
      const hour = 60 * 60 * 1000;
      expect(expires - before.getTime()).toBeGreaterThan(thirtyDays - hour - 1000);
      expect(expires - before.getTime()).toBeLessThan(thirtyDays + hour + 1000);

      // jsdom accepted it, so the service can read it back
      expect(VisitorService.getSessionCookie()).toBe(visitor.session_cookie);
    });

    it('should include page metadata', async () => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://google.com');
      const registrationData = mockRegistrationData.valid;

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(visitor.metadata).toEqual({
        user_agent: navigator.userAgent,
        page_url: window.location.href,
        page_title: 'Test Page',
        referrer: 'https://google.com',
        registered_at: expect.any(String)
      });
      expect(new Date(visitor.metadata?.registered_at).toISOString()).toBe(visitor.metadata?.registered_at);
    });

    it('should handle null referrer gracefully', async () => {
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('');
      const registrationData = mockRegistrationData.valid;

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(visitor.metadata?.referrer).toBeNull();
    });

    it('should throw error for empty name', async () => {
      const registrationData = invalidRegistrationData.emptyName;

      await expect(VisitorService.registerVisitor(registrationData))
        .rejects.toThrow('Name is required');
      // Validation happens before any sign-in or database call
      expect(db.ensureVisitorAuth).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
    });

    it('should throw error for whitespace-only name', async () => {
      const registrationData = invalidRegistrationData.onlySpaces;

      await expect(VisitorService.registerVisitor(registrationData))
        .rejects.toThrow('Name is required');
      expect(db.insert).not.toHaveBeenCalled();
    });

    it('should throw error for empty email', async () => {
      const registrationData = invalidRegistrationData.emptyEmail;

      await expect(VisitorService.registerVisitor(registrationData))
        .rejects.toThrow('Email is required');
      expect(db.ensureVisitorAuth).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
    });

    it('should throw error for whitespace-only email', async () => {
      await expect(VisitorService.registerVisitor({ name: 'John Doe', email: '   ' }))
        .rejects.toThrow('Email is required');
      expect(db.insert).not.toHaveBeenCalled();
    });

    it('should handle localStorage errors gracefully', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockLocalStorage.setItem.mockImplementation(() => {
        throw new Error('Storage quota exceeded');
      });

      const registrationData = mockRegistrationData.valid;

      // Should still complete registration even if localStorage fails
      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(visitor).toMatchObject({ id: 'visitor-uuid-1', name: registrationData.name });
      expect(consoleSpy).toHaveBeenCalledWith('Failed to store visitor data:', expect.any(Error));
    });

    it('should report database errors and store nothing', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      db.single.mockResolvedValue({ data: null, error: { message: 'new row violates row-level security policy' } });

      await expect(VisitorService.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Registration failed: new row violates row-level security policy');

      expect(mockLocalStorage.setItem).not.toHaveBeenCalled();
      expect(cookieWrites).toHaveLength(0);
    });

    it('should fail when the database returns no visitor', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      db.single.mockResolvedValue({ data: null, error: null });

      await expect(VisitorService.registerVisitor(mockRegistrationData.valid))
        .rejects.toThrow('Registration failed: No visitor data returned');
      expect(mockLocalStorage.setItem).not.toHaveBeenCalled();
    });

    it.each([
      ['duplicate key value violates unique constraint', 'This session is already registered. Please refresh the page.'],
      ['new row violates check constraint "visitors_email_check"', 'Invalid registration data. Please check your name and email.'],
      ['network request failed', 'Network error. Please check your connection and try again.'],
    ])('should turn the database error "%s" into a readable message', async (dbMessage, expected) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      db.single.mockResolvedValue({ data: null, error: { message: dbMessage } });

      await expect(VisitorService.registerVisitor(mockRegistrationData.valid)).rejects.toThrow(expected);
    });
  });

  describe('getStoredVisitor', () => {
    it('should return stored visitor data', () => {
      const mockVisitor = createMockVisitor();
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockVisitor));

      const visitor = VisitorService.getStoredVisitor();

      expect(visitor).toEqual(mockVisitor);
      expect(mockLocalStorage.getItem).toHaveBeenCalledWith(STORAGE_KEY);
    });

    it('should return null when no data is stored', () => {
      mockLocalStorage.getItem.mockReturnValue(null);

      const visitor = VisitorService.getStoredVisitor();

      expect(visitor).toBeNull();
    });

    it('should handle corrupted data gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockLocalStorage.getItem.mockReturnValue('invalid-json');

      const visitor = VisitorService.getStoredVisitor();

      expect(visitor).toBeNull();
      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith(STORAGE_KEY);
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('should validate stored data structure', () => {
      const incompleteVisitor = { id: 'test', name: 'John' }; // Missing email
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(incompleteVisitor));

      const visitor = VisitorService.getStoredVisitor();

      expect(visitor).toBeNull();
      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith(STORAGE_KEY);
    });

    it('should clear corrupted data automatically', () => {
      const incompleteData = { id: 'test' }; // Missing required fields
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(incompleteData));

      VisitorService.getStoredVisitor();

      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith(STORAGE_KEY);
    });
  });

  describe('setStoredVisitor', () => {
    it('should store visitor data in localStorage', () => {
      const mockVisitor = createMockVisitor();

      VisitorService.setStoredVisitor(mockVisitor);

      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        STORAGE_KEY,
        JSON.stringify(mockVisitor)
      );
    });

    it('should handle storage errors gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockLocalStorage.setItem.mockImplementation(() => {
        throw new Error('Storage error');
      });

      const mockVisitor = createMockVisitor();

      // Should not throw
      expect(() => VisitorService.setStoredVisitor(mockVisitor)).not.toThrow();
      expect(consoleSpy).toHaveBeenCalledWith('Failed to store visitor data:', expect.any(Error));
    });
  });

  describe('clearStoredVisitor', () => {
    it('should remove visitor data from localStorage', () => {
      VisitorService.clearStoredVisitor();

      expect(mockLocalStorage.removeItem).toHaveBeenCalledWith(STORAGE_KEY);
    });

    it('should clear session cookie', () => {
      document.cookie = `${COOKIE_NAME}=ls_existing_cookie; path=/`;
      expect(VisitorService.getSessionCookie()).toBe('ls_existing_cookie');
      cookieWrites = [];

      VisitorService.clearStoredVisitor();

      expect(cookieWrites).toEqual([`${COOKIE_NAME}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`]);
      expect(VisitorService.getSessionCookie()).toBeNull();
    });

    it('should handle errors gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockLocalStorage.removeItem.mockImplementation(() => {
        throw new Error('Storage error');
      });

      expect(() => VisitorService.clearStoredVisitor()).not.toThrow();
      expect(consoleSpy).toHaveBeenCalled();
    });
  });

  describe('generateSessionCookie', () => {
    it('should generate session cookie with correct format', () => {
      const cookie = VisitorService.generateSessionCookie();

      expect(cookie).toMatch(/^ls_[a-z0-9]+_[a-z0-9]+$/);
    });

    it('should generate unique cookies', () => {
      const cookie1 = VisitorService.generateSessionCookie();

      // Change mock values
      vi.spyOn(Date, 'now').mockReturnValue(1640995260000);
      vi.spyOn(Math, 'random').mockReturnValue(0.7);

      const cookie2 = VisitorService.generateSessionCookie();

      expect(cookie1).not.toBe(cookie2);
    });
  });

  describe('getSessionCookie', () => {
    it('should extract session cookie from document.cookie', () => {
      document.cookie = 'other=value; path=/';
      document.cookie = `${COOKIE_NAME}=test_cookie; path=/`;
      document.cookie = 'another=value; path=/';

      const cookie = VisitorService.getSessionCookie();

      expect(cookie).toBe('test_cookie');
    });

    it('should return null when cookie is not found', () => {
      document.cookie = 'other=value; path=/';
      document.cookie = 'different=cookie; path=/';

      const cookie = VisitorService.getSessionCookie();

      expect(cookie).toBeNull();
    });

    it('should return null when document.cookie is empty', () => {
      expect(document.cookie).toBe('');

      const cookie = VisitorService.getSessionCookie();

      expect(cookie).toBeNull();
    });

    it('should handle cookie parsing errors', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Mock a scenario where cookie access is denied
      vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
        throw new Error('Cookie access denied');
      });

      const cookie = VisitorService.getSessionCookie();

      expect(cookie).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith('Failed to get session cookie:', expect.any(Error));
    });
  });

  describe('isVisitorRegistered', () => {
    it('should return true when visitor and session cookie match', () => {
      const mockVisitor = createMockVisitor();
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockVisitor));
      document.cookie = `${COOKIE_NAME}=${mockVisitor.session_cookie}; path=/`;

      const isRegistered = VisitorService.isVisitorRegistered();

      expect(isRegistered).toBe(true);
    });

    it('should return false when no stored visitor', () => {
      mockLocalStorage.getItem.mockReturnValue(null);
      document.cookie = `${COOKIE_NAME}=some_cookie; path=/`;

      const isRegistered = VisitorService.isVisitorRegistered();

      expect(isRegistered).toBe(false);
    });

    it('should return false when no session cookie', () => {
      const mockVisitor = createMockVisitor();
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockVisitor));

      const isRegistered = VisitorService.isVisitorRegistered();

      expect(isRegistered).toBe(false);
    });

    it('should return false when cookies do not match', () => {
      const mockVisitor = createMockVisitor();
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockVisitor));
      document.cookie = `${COOKIE_NAME}=different_cookie; path=/`;

      const isRegistered = VisitorService.isVisitorRegistered();

      expect(isRegistered).toBe(false);
    });

    it('should handle corrupted visitor data', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockLocalStorage.getItem.mockReturnValue('invalid-json');
      document.cookie = `${COOKIE_NAME}=some_cookie; path=/`;

      const isRegistered = VisitorService.isVisitorRegistered();

      expect(isRegistered).toBe(false);
    });
  });

  describe('updateVisitorMetadata', () => {
    it('should update visitor metadata and timestamp', () => {
      const mockVisitor = createMockVisitor();
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockVisitor));

      const updates = {
        last_page_url: 'https://example.com/new-page',
        session_duration: 300
      };

      VisitorService.updateVisitorMetadata(updates);

      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        STORAGE_KEY,
        expect.stringContaining('"last_page_url":"https://example.com/new-page"')
      );
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        STORAGE_KEY,
        expect.stringContaining('"session_duration":300')
      );
    });

    it('should update updated_at timestamp', () => {
      const mockVisitor = createMockVisitor({ updated_at: '2024-01-01T10:00:00.000Z' });
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockVisitor));

      VisitorService.updateVisitorMetadata({ test: 'value' });

      const storedData = mockLocalStorage.setItem.mock.calls[0][1];
      const updatedVisitor = JSON.parse(storedData);

      expect(updatedVisitor.updated_at).not.toBe(mockVisitor.updated_at);
      expect(new Date(updatedVisitor.updated_at).getTime()).toBeGreaterThan(
        new Date(mockVisitor.updated_at).getTime()
      );
    });

    it('should do nothing when no visitor is stored', () => {
      mockLocalStorage.getItem.mockReturnValue(null);

      VisitorService.updateVisitorMetadata({ test: 'value' });

      expect(mockLocalStorage.setItem).not.toHaveBeenCalled();
    });

    it('should preserve existing metadata', () => {
      const mockVisitor: Visitor = { ...createMockVisitor(), metadata: { existing: 'data', keep: 'this' } };
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockVisitor));

      VisitorService.updateVisitorMetadata({ new: 'value' });

      const storedData = mockLocalStorage.setItem.mock.calls[0][1];
      const updatedVisitor = JSON.parse(storedData);

      expect(updatedVisitor.metadata).toEqual({
        existing: 'data',
        keep: 'this',
        new: 'value'
      });
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle missing browser APIs gracefully', () => {
      // Temporarily remove localStorage (restored by vi.unstubAllGlobals in afterEach)
      vi.stubGlobal('localStorage', undefined);

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      expect(() => VisitorService.getStoredVisitor()).not.toThrow();
      expect(VisitorService.getStoredVisitor()).toBeNull();
      expect(() => VisitorService.clearStoredVisitor()).not.toThrow();
      expect(consoleSpy).toHaveBeenCalled();
    });

    it('should handle private browsing mode', async () => {
      // Simulate private browsing where localStorage throws
      mockLocalStorage.setItem.mockImplementation(() => {
        throw new Error('Failed to execute \'setItem\' on \'Storage\'');
      });

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      // Registration still succeeds and the session cookie is still set
      const visitor = await VisitorService.registerVisitor(mockRegistrationData.valid);

      expect(visitor).toMatchObject({ id: 'visitor-uuid-1', email: mockRegistrationData.valid.email });
      expect(VisitorService.getSessionCookie()).toBe(visitor.session_cookie);
      expect(consoleSpy).toHaveBeenCalledWith('Failed to store visitor data:', expect.any(Error));
    });

    it('should handle extreme input values', async () => {
      const registrationData = {
        name: mockRegistrationData.maximum.name,
        email: mockRegistrationData.maximum.email
      };

      const visitor = await VisitorService.registerVisitor(registrationData);

      expect(insertedRow()).toMatchObject({
        name: registrationData.name,
        email: registrationData.email.toLowerCase(),
      });
      expect(visitor.name).toBe(registrationData.name);
      expect(visitor.email).toBe(registrationData.email.toLowerCase());
    });

    it('should handle empty page metadata gracefully', async () => {
      document.title = '';
      vi.spyOn(document, 'referrer', 'get').mockReturnValue('');

      const visitor = await VisitorService.registerVisitor(mockRegistrationData.valid);

      expect(visitor.metadata).toMatchObject({
        page_title: '',
        referrer: null,
        user_agent: navigator.userAgent,
        page_url: window.location.href,
      });
    });
  });

  describe('Performance and Memory', () => {
    it('should not leak memory in repeated operations', async () => {
      // Test repeated registrations don't accumulate memory
      for (let i = 0; i < 100; i++) {
        await VisitorService.registerVisitor({
          name: `User ${i}`,
          email: `user${i}@example.com`
        });
      }

      // Should only call localStorage.setItem for each registration
      expect(mockLocalStorage.setItem).toHaveBeenCalledTimes(100);
      expect(db.insert).toHaveBeenCalledTimes(100);
    });

    it('should handle rapid successive calls', async () => {
      const registrationData = mockRegistrationData.valid;

      const promises = Array(10).fill(null).map((_, i) =>
        VisitorService.registerVisitor({
          ...registrationData,
          email: `user${i}@example.com`
        })
      );

      const visitors = await Promise.all(promises);

      expect(visitors).toHaveLength(10);
      visitors.forEach((visitor, i) => {
        expect(visitor.email).toBe(`user${i}@example.com`);
      });
    });
  });
});
