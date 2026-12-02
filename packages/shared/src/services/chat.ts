import { supabase } from '../utils/supabase';
import type { ChatSession, ChatMessage, CreateSessionRequest, SendMessageRequest, VisitorInfo } from '../types/chat';
import { validateMessageContent, messageRateLimit, sessionRateLimit } from '../utils/validation';
import { sanitizeMessage } from '../utils/sanitization';

export class ChatService {
  // Create a new chat session
  static async createSession(request: CreateSessionRequest): Promise<ChatSession> {
    // Rate limiting check
    const sessionKey = `session_${request.website_id}`;
    if (!sessionRateLimit.isAllowed(sessionKey)) {
      throw new Error('Too many session creation attempts. Please wait.');
    }

    const { data, error } = await supabase
      .from('chat_sessions')
      .insert({
        website_id: request.website_id,
        visitor_id: crypto.randomUUID(), // Generate visitor ID
        visitor_info: request.visitor_info || {},
        status: 'waiting',
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to create session: ${error.message}`);
    }

    return data;
  }

  // Get session by ID
  static async getSession(sessionId: string): Promise<ChatSession | null> {
    const { data, error } = await supabase
      .from('chat_sessions')
      .select(`
        *,
        messages:chat_messages(*)
      `)
      .eq('id', sessionId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null; // Not found
      throw new Error(`Failed to get session: ${error.message}`);
    }

    return data;
  }

  // Send a message
  static async sendMessage(request: SendMessageRequest): Promise<ChatMessage> {
    // Validate input
    if (!validateMessageContent(request.content)) {
      throw new Error('Invalid message content');
    }

    // Rate limiting check
    const messageKey = `message_${request.session_id}`;
    if (!messageRateLimit.isAllowed(messageKey)) {
      throw new Error('Too many messages. Please wait.');
    }

    // Sanitize content
    const sanitizedContent = sanitizeMessage(request.content);

    // Get current user to determine sender type
    const { data: { user } } = await supabase.auth.getUser();
    const senderType = user ? 'agent' : 'visitor';
    const senderId = user?.id || 'anonymous';

    const { data, error } = await supabase
      .from('chat_messages')
      .insert({
        session_id: request.session_id,
        sender_type: senderType,
        sender_id: senderId,
        content: sanitizedContent,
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
  }

  // Get messages for a session
  static async getMessages(sessionId: string, limit: number = 50): Promise<ChatMessage[]> {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) {
      throw new Error(`Failed to get messages: ${error.message}`);
    }

    return data || [];
  }

  // Update session status
  static async updateSessionStatus(
    sessionId: string, 
    status: 'waiting' | 'active' | 'closed',
    agentId?: string
  ): Promise<ChatSession> {
    const updateData: any = { status, updated_at: new Date().toISOString() };
    
    if (agentId) {
      updateData.agent_id = agentId;
    }
    
    if (status === 'closed') {
      updateData.ended_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('chat_sessions')
      .update(updateData)
      .eq('id', sessionId)
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to update session status: ${error.message}`);
    }

    return data;
  }

  // Get active sessions for an agent
  static async getAgentSessions(agentId: string): Promise<ChatSession[]> {
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('*')
      .eq('agent_id', agentId)
      .in('status', ['waiting', 'active'])
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to get agent sessions: ${error.message}`);
    }

    return data || [];
  }

  // Get waiting sessions for a website
  static async getWaitingSessions(websiteId: string): Promise<ChatSession[]> {
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('*')
      .eq('website_id', websiteId)
      .eq('status', 'waiting')
      .order('created_at', { ascending: true });

    if (error) {
      throw new Error(`Failed to get waiting sessions: ${error.message}`);
    }

    return data || [];
  }
}