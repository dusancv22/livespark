import { supabase } from '../lib/supabase-client';

// Types matching the mock interface but connected to real Supabase
export type MessageType = 'text' | 'image' | 'file';
export type SenderType = 'visitor' | 'agent';
export type ChatStatus = 'waiting' | 'active' | 'closed';
export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface ChatMessage {
  id: string;
  session_id: string;
  sender_type: SenderType;
  sender_id: string;
  content: string;
  message_type: MessageType;
  metadata?: Record<string, any> | null;
  created_at: string;
  delivery_status?: 'pending' | 'sent' | 'delivered' | 'failed';
}

export interface ChatSession {
  id: string;
  website_id: string;
  visitor_id: string;
  visitor_uuid?: string | null;
  agent_id?: string | null;
  status: ChatStatus;
  visitor_info?: VisitorInfo;
  started_at: string;
  ended_at?: string | null;
  created_at: string;
  updated_at: string;
  messages?: ChatMessage[];
}

export interface VisitorInfo {
  name?: string;
  email?: string;
  location?: string;
  user_agent?: string;
  referrer?: string;
  page_url?: string;
  page_title?: string;
  ip_address?: string;
  // Registered visitor this session belongs to (also stored in chat_sessions.visitor_uuid)
  visitor_uuid?: string;
}

export interface CreateSessionRequest {
  website_id: string;
  visitor_info?: VisitorInfo;
  visitor_uuid?: string;
}

export interface SendMessageRequest {
  session_id: string;
  content: string;
  message_type?: MessageType;
  metadata?: Record<string, any>;
}

// Rate limiting for widget (simple client-side)
const createRateLimit = (maxRequests: number, windowMs: number) => {
  const requestsByKey = new Map<string, number[]>();
  return {
    isAllowed: (key: string): boolean => {
      const now = Date.now();
      const resolvedKey = key || 'global';
      const requests = requestsByKey.get(resolvedKey) || [];
      // Clean old requests
      while (requests.length > 0 && requests[0] < now - windowMs) {
        requests.shift();
      }
      // Check if under limit
      if (requests.length >= maxRequests) {
        requestsByKey.set(resolvedKey, requests);
        return false;
      }
      requests.push(now);
      requestsByKey.set(resolvedKey, requests);
      return true;
    }
  };
};

const messageRateLimit = createRateLimit(30, 60000); // 30 messages per minute
const sessionRateLimit = createRateLimit(5, 60000); // 5 sessions per minute

// Real ChatService connected to Supabase
export class ChatService {
  static async createSession(request: CreateSessionRequest): Promise<ChatSession> {
    // Client-side rate limiting
    if (!sessionRateLimit.isAllowed(`session_${request.website_id}`)) {
      throw new Error('Too many session attempts. Please wait.');
    }

    try {
      // Use visitor_uuid if provided (for registered visitors), otherwise generate visitor_id
      const visitorId = request.visitor_uuid || `visitor_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Ensure visitor_info is valid JSON (not undefined/null)
      const visitorInfo = request.visitor_info || {};
      
      console.log('📋 Creating session with payload:', {
        website_id: request.website_id,
        visitor_id: visitorId,
        visitor_info: visitorInfo,
        visitor_uuid: request.visitor_uuid || null,
        status: 'waiting'
      });

      const { data, error } = await supabase
        .from('chat_sessions')
        .insert({
          website_id: request.website_id,
          visitor_id: visitorId,
          visitor_info: visitorInfo,
          visitor_uuid: request.visitor_uuid || null,
          status: 'waiting',
        })
        .select('*')
        .single();

      if (error) {
        console.error('❌ Session creation error:', error);
        throw new Error(`Failed to create session: ${error.message}`);
      }

      console.log('✅ Session created successfully:', data.id);
      return data;
    } catch (error) {
      console.error('❌ Session creation failed:', error);
      const originalError = error instanceof Error ? error : new Error('Unknown error');
      
      // Provide more specific error messages based on error type
      if (originalError.message.includes('network') || originalError.message.includes('fetch')) {
        throw new Error('Connection failed while starting chat. Please check your internet connection.');
      } else if (originalError.message.includes('timeout')) {
        throw new Error('Chat session creation timed out. Please try again.');
      } else if (originalError.message.includes('rate limit')) {
        throw new Error('Too many session attempts. Please wait a moment and try again.');
      } else if (originalError.message.includes('database') || originalError.message.includes('INSERT')) {
        throw new Error('Service temporarily unavailable. Please try again in a few moments.');
      } else {
        throw new Error(`Unable to start chat session: ${originalError.message}`);
      }
    }
  }

  static async getMessages(sessionId: string): Promise<ChatMessage[]> {
    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true })
        .limit(50);

      if (error) {
        console.error('❌ Failed to load messages:', error);
        throw new Error(`Failed to load messages: ${error.message}`);
      }

      console.log(`✅ Loaded ${data?.length || 0} messages for session ${sessionId}`);
      return data || [];
    } catch (error) {
      console.error('❌ Message loading error:', error);
      const originalError = error instanceof Error ? error : new Error('Unknown error');
      
      // For message loading, we can be more graceful - return empty array but throw with context
      if (originalError.message.includes('network') || originalError.message.includes('fetch')) {
        throw new Error('Connection lost while loading messages. Using cached messages.');
      } else if (originalError.message.includes('timeout')) {
        throw new Error('Message loading timed out. Some messages may not be visible.');
      } else {
        throw new Error(`Unable to load chat history: ${originalError.message}`);
      }
    }
  }

  static async sendMessage(request: SendMessageRequest): Promise<ChatMessage> {
    // Rate limiting
    if (!messageRateLimit.isAllowed(`message_${request.session_id}`)) {
      throw new Error('Please slow down your messages.');
    }

    // Store the text as typed. The widget (renderSafeText) and the dashboard (React text) both
    // escape it when showing it; escaping here as well showed people entity codes like &amp;
    const content = request.content;
    
    if (!content.trim()) {
      throw new Error('Message cannot be empty.');
    }

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .insert({
          session_id: request.session_id,
          sender_type: 'visitor',
          sender_id: 'anonymous',
          content,
          message_type: request.message_type || 'text',
          metadata: request.metadata || null,
        })
        .select('*')
        .single();

      if (error) {
        throw new Error(`Failed to send message: ${error.message}`);
      }

      // Update session timestamp
      await supabase
        .from('chat_sessions')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', request.session_id);

      return data;
    } catch (error) {
      // Preserve original error for better error handling upstream
      const originalError = error instanceof Error ? error : new Error('Unknown error');
      
      // Add context while preserving the original error
      if (originalError.message.includes('network') || originalError.message.includes('fetch')) {
        throw new Error('Connection lost while sending message. Please check your internet connection.');
      } else if (originalError.message.includes('timeout')) {
        throw new Error('Message sending timed out. Please try again.');
      } else if (originalError.message.includes('rate limit') || originalError.message.includes('slow down')) {
        throw originalError; // Keep the original rate limit message
      } else {
        throw new Error(`Failed to send message: ${originalError.message}`);
      }
    }
  }

  // Create optimistic message for immediate UI feedback
  static createOptimisticMessage(request: SendMessageRequest): ChatMessage {
    return {
      id: `temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      session_id: request.session_id,
      sender_type: 'visitor',
      sender_id: 'anonymous',
      content: request.content,
      message_type: request.message_type || 'text',
      metadata: request.metadata || null,
      created_at: new Date().toISOString(),
      delivery_status: 'pending'
    };
  }

  // Send message with optimistic update
  static async sendMessageOptimistic(
    request: SendMessageRequest,
    onOptimisticAdd: (message: ChatMessage) => void,
    onSuccess: (tempId: string, realMessage: ChatMessage) => void,
    onError: (tempId: string, error: Error) => void
  ): Promise<void> {
    // Create optimistic message
    const optimisticMessage = this.createOptimisticMessage(request);
    onOptimisticAdd(optimisticMessage);

    try {
      // Send real message
      const realMessage = await this.sendMessage(request);
      onSuccess(optimisticMessage.id, realMessage);
    } catch (error) {
      onError(optimisticMessage.id, error as Error);
    }
  }

  static async updateSessionStatus(sessionId: string, status: ChatStatus): Promise<void> {
    try {
      const updateData: any = { 
        status, 
        updated_at: new Date().toISOString() 
      };
      
      if (status === 'closed') {
        updateData.ended_at = new Date().toISOString();
      }

      const { error } = await supabase
        .from('chat_sessions')
        .update(updateData)
        .eq('id', sessionId);

      if (error) {
        throw new Error(`Failed to update session: ${error.message}`);
      }
    } catch (error) {
      // Silent fail for widget
      console.error('Failed to update session status:', error);
    }
  }
}
