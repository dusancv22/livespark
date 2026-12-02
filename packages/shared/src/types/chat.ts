export type ChatStatus = 'waiting' | 'active' | 'closed';
export type MessageType = 'text' | 'image' | 'file';
export type SenderType = 'visitor' | 'agent';
export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';
export type MessageDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'failed';
export type PresenceStatus = 'online' | 'offline' | 'away';

export interface ChatMessage {
  id: string;
  session_id: string;
  sender_type: SenderType;
  sender_id: string;
  content: string;
  message_type: MessageType;
  metadata?: Record<string, any> | null;
  created_at: string;
  delivery_status?: MessageDeliveryStatus;
  retry_count?: number;
  local_id?: string; // For offline queuing
}

export interface ChatSession {
  id: string;
  website_id: string;
  visitor_id: string;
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
  visitor_uuid?: string; // New field to link to visitors table
}

// New visitor interfaces for registration feature
export interface Visitor {
  id: string;
  name: string;
  email: string;
  session_cookie?: string;
  metadata?: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface VisitorRegistration {
  name: string;
  email: string;
}

export interface SendMessageRequest {
  session_id: string;
  content: string;
  message_type?: MessageType;
  metadata?: Record<string, any>;
}

export interface CreateSessionRequest {
  website_id: string;
  visitor_info?: VisitorInfo;
}

// Real-time connection types
export interface ConnectionState {
  status: ConnectionStatus;
  reconnectAttempts: number;
  lastConnected?: Date;
  lastError?: Error;
  channels: string[];
}

// Presence types
export interface PresenceState {
  user_id: string;
  status: PresenceStatus;
  last_seen: string;
  metadata?: {
    session_id?: string;
    website_id?: string;
    user_agent?: string;
  };
}

// Typing indicator types
export interface TypingIndicator {
  session_id: string;
  user_id: string;
  sender_type: SenderType;
  is_typing: boolean;
  started_at: string;
}

// Message queue types
export interface QueuedMessage {
  local_id: string;
  message: Omit<ChatMessage, 'id' | 'created_at'>;
  timestamp: number;
  retry_count: number;
  max_retries: number;
}

// Connection manager types
export interface ConnectionConfig {
  maxReconnectAttempts: number;
  baseReconnectDelay: number;
  heartbeatInterval: number;
  maxChannels: number;
  connectionTimeout: number;
}

// Real-time events
export interface RealtimeEvent<T = any> {
  type: string;
  payload: T;
  timestamp: string;
  metadata?: Record<string, any>;
}

// Metrics types
export interface ConnectionMetrics {
  totalConnections: number;
  activeChannels: number;
  messagesReceived: number;
  messagesSent: number;
  reconnectCount: number;
  averageLatency: number;
  uptime: number;
}