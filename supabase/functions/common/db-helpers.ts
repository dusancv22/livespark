/**
 * Database helper functions for Supabase Edge Functions
 * Provides common database operations and utilities
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.0'

// Rate limiting helper
export interface RateLimitOptions {
  windowMs: number
  maxRequests: number
  keyPrefix: string
}

export class RateLimiter {
  private supabase: any

  constructor(supabaseClient: any) {
    this.supabase = supabaseClient
  }

  async checkRateLimit(
    identifier: string, 
    options: RateLimitOptions
  ): Promise<{ allowed: boolean; remainingRequests: number; resetTime: number }> {
    const key = `${options.keyPrefix}:${identifier}`
    const now = Date.now()
    const windowStart = now - options.windowMs

    try {
      // Clean up old entries and count current requests
      const { data: rateLimitData } = await this.supabase.rpc('check_rate_limit', {
        p_key: key,
        p_window_start: new Date(windowStart).toISOString(),
        p_max_requests: options.maxRequests,
        p_window_ms: options.windowMs
      })

      if (!rateLimitData) {
        throw new Error('Rate limit check failed')
      }

      return {
        allowed: rateLimitData.allowed,
        remainingRequests: Math.max(0, options.maxRequests - rateLimitData.current_requests),
        resetTime: rateLimitData.reset_time
      }
    } catch (error) {
      console.error('Rate limit check error:', error)
      // Fail open - allow request if rate limiting service is down
      return {
        allowed: true,
        remainingRequests: options.maxRequests,
        resetTime: now + options.windowMs
      }
    }
  }
}

// Connection pool helper
export class ConnectionPool {
  private pools = new Map<string, any>()
  
  getConnection(connectionString: string) {
    if (!this.pools.has(connectionString)) {
      const client = createClient(
        connectionString.split('@')[1] || connectionString,
        connectionString.split('@')[0] || ''
      )
      this.pools.set(connectionString, client)
    }
    return this.pools.get(connectionString)
  }
  
  closeAll() {
    this.pools.clear()
  }
}

// Database transaction helper
export class DatabaseTransaction {
  private supabase: any
  private operations: Array<() => Promise<any>> = []

  constructor(supabaseClient: any) {
    this.supabase = supabaseClient
  }

  add(operation: () => Promise<any>) {
    this.operations.push(operation)
    return this
  }

  async execute() {
    const { data, error } = await this.supabase.rpc('execute_transaction', {
      operations: this.operations.map(op => op.toString())
    })

    if (error) {
      throw error
    }

    return data
  }
}

// Message queue helper
export class MessageQueueHelper {
  private supabase: any

  constructor(supabaseClient: any) {
    this.supabase = supabaseClient
  }

  async enqueue(
    messageType: string, 
    payload: any, 
    priority = 0, 
    scheduledFor?: Date,
    metadata = {}
  ) {
    const { data, error } = await this.supabase.rpc('enqueue_message', {
      p_message_type: messageType,
      p_payload: payload,
      p_priority: priority,
      p_scheduled_for: scheduledFor?.toISOString() || new Date().toISOString(),
      p_metadata: metadata
    })

    if (error) {
      throw error
    }

    return data
  }

  async getNext() {
    const { data, error } = await this.supabase.rpc('get_next_queue_message')
    
    if (error) {
      throw error
    }

    return data
  }

  async complete(messageId: string, success: boolean, errorMessage?: string) {
    const { error } = await this.supabase.rpc('complete_queue_message', {
      p_message_id: messageId,
      p_success: success,
      p_error_message: errorMessage
    })

    if (error) {
      throw error
    }

    return true
  }
}

// Presence helper
export class PresenceHelper {
  private supabase: any

  constructor(supabaseClient: any) {
    this.supabase = supabaseClient
  }

  async updateAgentPresence(userId: string, status?: string, metadata = {}) {
    const { data, error } = await this.supabase.rpc('update_agent_presence', {
      p_user_id: userId,
      p_status: status,
      p_metadata: metadata
    })

    if (error) {
      throw error
    }

    return data
  }

  async updateVisitorPresence(
    visitorId: string,
    websiteId: string,
    sessionId?: string,
    pageUrl?: string,
    userAgent?: string,
    ipAddress?: string,
    metadata = {}
  ) {
    const { data, error } = await this.supabase.rpc('update_visitor_presence', {
      p_visitor_id: visitorId,
      p_website_id: websiteId,
      p_session_id: sessionId,
      p_page_url: pageUrl,
      p_user_agent: userAgent,
      p_ip_address: ipAddress,
      p_metadata: metadata
    })

    if (error) {
      throw error
    }

    return data
  }

  async cleanupExpiredTypingIndicators() {
    const { data, error } = await this.supabase.rpc('cleanup_expired_typing_indicators')
    
    if (error) {
      throw error
    }

    return data
  }
}

// Webhook helper
export class WebhookHelper {
  async sendWebhook(url: string, payload: any, secret?: string, headers = {}) {
    try {
      const body = JSON.stringify(payload)
      const requestHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'LiveSpark-Webhook/1.0',
        ...headers
      }

      // Add signature if secret is provided
      if (secret) {
        const signature = await this.generateSignature(body, secret)
        requestHeaders['X-LiveSpark-Signature'] = signature
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: requestHeaders,
        body
      })

      return {
        success: response.ok,
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries())
      }
    } catch (error) {
      return {
        success: false,
        status: 0,
        statusText: error.message,
        headers: {}
      }
    }
  }

  private async generateSignature(body: string, secret: string): Promise<string> {
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    )
    
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(body))
    const hashArray = Array.from(new Uint8Array(signature))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
    
    return `sha256=${hashHex}`
  }
}

// Error handling helper
export class ErrorHandler {
  static handle(error: any, context = 'Unknown') {
    console.error(`[${context}] Error:`, error)
    
    if (error.message?.includes('rate limit')) {
      return new Response(
        JSON.stringify({ 
          error: 'Rate limit exceeded', 
          message: 'Too many requests. Please try again later.' 
        }),
        { 
          status: 429,
          headers: { 'Content-Type': 'application/json' }
        }
      )
    }

    if (error.message?.includes('unauthorized')) {
      return new Response(
        JSON.stringify({ 
          error: 'Unauthorized', 
          message: 'Invalid or missing authentication.' 
        }),
        { 
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        }
      )
    }

    return new Response(
      JSON.stringify({ 
        error: 'Internal server error', 
        message: 'An unexpected error occurred.' 
      }),
      { 
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  }
}

// Validation helper
export class Validator {
  static isValidUUID(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    return uuidRegex.test(uuid)
  }

  static isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    return emailRegex.test(email)
  }

  static isValidUrl(url: string): boolean {
    try {
      new URL(url)
      return true
    } catch {
      return false
    }
  }

  static sanitizeString(input: string): string {
    return input
      .replace(/[<>]/g, '')
      .trim()
      .substring(0, 1000) // Max length limit
  }

  static validateMessageContent(content: string): { valid: boolean; error?: string } {
    if (!content || content.trim().length === 0) {
      return { valid: false, error: 'Message content cannot be empty' }
    }

    if (content.length > 4000) {
      return { valid: false, error: 'Message content too long (max 4000 characters)' }
    }

    return { valid: true }
  }
}

export {
  createClient
}