import type { Visitor, VisitorRegistration } from '../../../../packages/shared/src/types/chat';
import { supabase, ensureVisitorAuth } from '../lib/supabase-client';

/**
 * VisitorService - Handles visitor registration and session management
 * 
 * Provides functionality for:
 * - Visitor registration
 * - Session cookie management
 * - Local storage persistence
 * - Integration with Supabase visitors table (when available)
 */
export class VisitorService {
  private static readonly STORAGE_KEY = 'livespark_visitor';
  private static readonly COOKIE_KEY = 'livespark_session';

  /**
   * Register a new visitor
   * @param data Visitor registration data (name and email)
   * @returns Promise<Visitor> The registered visitor data
   */
  static async registerVisitor(data: VisitorRegistration): Promise<Visitor> {
    try {
      // Validate input data
      if (!data.name?.trim()) {
        throw new Error('Name is required');
      }
      if (!data.email?.trim()) {
        throw new Error('Email is required');
      }

      // Generate session cookie
      const sessionCookie = this.generateSessionCookie();
      
      // Prepare visitor data
      const visitorData = {
        name: data.name.trim(),
        email: data.email.trim().toLowerCase(),
        session_cookie: sessionCookie,
        metadata: {
          user_agent: navigator.userAgent,
          page_url: window.location.href,
          page_title: document.title,
          referrer: document.referrer || null,
          registered_at: new Date().toISOString()
        }
      };

      console.log('📝 Registering visitor in database:', {
        name: visitorData.name,
        email: visitorData.email,
        session_cookie: sessionCookie.substring(0, 10) + '...'
      });

      // The visitor row belongs to this browser's anonymous session (auth.uid()),
      // which row-level security checks on insert and when the row is read back
      await ensureVisitorAuth();

      const { data: visitor, error } = await supabase
        .from('visitors')
        .insert(visitorData)
        .select('*')
        .single();

      if (error) {
        console.error('❌ Database insertion failed:', error);
        throw new Error(`Registration failed: ${error.message}`);
      }

      if (!visitor) {
        throw new Error('Registration failed: No visitor data returned');
      }

      // Store visitor data locally for offline access
      this.setStoredVisitor(visitor);

      // Set session cookie in browser
      this.setSessionCookie(sessionCookie);

      console.log('✅ Visitor registered successfully in database:', visitor.id);
      return visitor;

    } catch (error) {
      console.error('❌ Visitor registration failed:', error);
      
      // Enhanced error reporting
      if (error instanceof Error) {
        if (error.message.includes('duplicate key')) {
          throw new Error('This session is already registered. Please refresh the page.');
        } else if (error.message.includes('violates check constraint')) {
          throw new Error('Invalid registration data. Please check your name and email.');
        } else if (error.message.includes('network') || error.message.includes('connection')) {
          throw new Error('Network error. Please check your connection and try again.');
        }
      }
      
      throw error instanceof Error ? error : new Error('Registration failed');
    }
  }

  /**
   * Get stored visitor data from localStorage
   * @returns Visitor data or null if not found
   */
  static getStoredVisitor(): Visitor | null {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (!stored) return null;

      const visitor = JSON.parse(stored) as Visitor;
      
      // Validate stored data structure
      if (!visitor.id || !visitor.name || !visitor.email) {
        this.clearStoredVisitor();
        return null;
      }

      return visitor;
    } catch (error) {
      console.error('Failed to retrieve stored visitor:', error);
      this.clearStoredVisitor();
      return null;
    }
  }

  /**
   * Store visitor data in localStorage
   * @param visitor Visitor data to store
   */
  static setStoredVisitor(visitor: Visitor): void {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(visitor));
    } catch (error) {
      console.error('Failed to store visitor data:', error);
    }
  }

  /**
   * Clear stored visitor data from localStorage
   */
  static clearStoredVisitor(): void {
    try {
      localStorage.removeItem(this.STORAGE_KEY);
      this.clearSessionCookie();
    } catch (error) {
      console.error('Failed to clear stored visitor:', error);
    }
  }

  /**
   * Generate a unique session cookie
   * @returns Random session cookie string
   */
  static generateSessionCookie(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substr(2, 12);
    return `ls_${timestamp}_${random}`;
  }

  /**
   * Set session cookie in browser
   * @param cookie Session cookie value
   */
  private static setSessionCookie(cookie: string): void {
    try {
      // Set cookie with 30-day expiration
      const expirationDate = new Date();
      expirationDate.setDate(expirationDate.getDate() + 30);
      
      document.cookie = `${this.COOKIE_KEY}=${cookie}; expires=${expirationDate.toUTCString()}; path=/; SameSite=Lax`;
    } catch (error) {
      console.error('Failed to set session cookie:', error);
    }
  }

  /**
   * Get session cookie from browser
   * @returns Session cookie value or null
   */
  static getSessionCookie(): string | null {
    try {
      const cookieString = document.cookie
        .split('; ')
        .find(row => row.startsWith(`${this.COOKIE_KEY}=`));
      
      return cookieString ? cookieString.split('=')[1] : null;
    } catch (error) {
      console.error('Failed to get session cookie:', error);
      return null;
    }
  }

  /**
   * Clear session cookie from browser
   */
  private static clearSessionCookie(): void {
    try {
      document.cookie = `${this.COOKIE_KEY}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
    } catch (error) {
      console.error('Failed to clear session cookie:', error);
    }
  }

  /**
   * Check if visitor is registered
   * @returns boolean indicating if visitor has valid registration
   */
  static isVisitorRegistered(): boolean {
    const visitor = this.getStoredVisitor();
    const sessionCookie = this.getSessionCookie();
    
    return !!(visitor && sessionCookie && visitor.session_cookie === sessionCookie);
  }

  /**
   * Update visitor metadata
   * @param updates Partial visitor data to update
   */
  static updateVisitorMetadata(updates: Partial<Visitor['metadata']>): void {
    const visitor = this.getStoredVisitor();
    if (visitor) {
      visitor.metadata = { ...visitor.metadata, ...updates };
      visitor.updated_at = new Date().toISOString();
      this.setStoredVisitor(visitor);
    }
  }
}