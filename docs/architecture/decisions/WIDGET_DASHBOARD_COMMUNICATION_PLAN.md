# LiveSpark Widget-Dashboard Communication Implementation Plan

## Executive Summary

This document provides a comprehensive implementation plan for establishing real-time communication between the LiveSpark widget (customer-facing Preact app) and dashboard (agent-facing React app) using Supabase as the backend infrastructure. The plan ensures the widget remains under 50KB while providing robust, scalable real-time messaging capabilities.

**Timeline**: 3 weeks  
**Priority**: Critical - Core functionality  
**Dependencies**: Supabase project setup, basic UI components  

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Agent Delegation Matrix](#agent-delegation-matrix)
3. [Technical Specifications](#technical-specifications)
4. [Implementation Phases](#implementation-phases)
5. [Database Schema](#database-schema)
6. [Security & RLS Policies](#security--rls-policies)
7. [Code Examples](#code-examples)
8. [Testing Strategy](#testing-strategy)
9. [Deployment Plan](#deployment-plan)
10. [Troubleshooting Guide](#troubleshooting-guide)

## Architecture Overview

### System Components

```
┌─────────────────────────────────────────────────────────────┐
│                        LIVESPARK SYSTEM                      │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌──────────────┐      ┌─────────────┐      ┌─────────────┐│
│  │   WIDGET     │◄────►│  SUPABASE   │◄────►│  DASHBOARD  ││
│  │  (Preact)    │      │  REALTIME   │      │   (React)   ││
│  │   <50KB      │      │             │      │             ││
│  └──────────────┘      └─────────────┘      └─────────────┘│
│         ▲                     ▲                     ▲        │
│         │                     │                     │        │
│    [Customers]          [PostgreSQL]           [Agents]      │
│                         [Auth/RLS]                           │
└─────────────────────────────────────────────────────────────┘
```

### Communication Flow

```
1. Widget Initialization
   ├── Generate session ID
   ├── Establish WebSocket connection
   └── Subscribe to session channel

2. Message Flow
   ├── Customer sends message
   ├── Widget publishes to Supabase
   ├── Supabase broadcasts to channel
   └── Dashboard receives real-time update

3. Agent Response
   ├── Agent types response
   ├── Dashboard publishes to Supabase
   ├── Supabase broadcasts to channel
   └── Widget receives and displays
```

### Progressive Enhancement Strategy

```
Level 1: REST API (Fallback)
├── Poll every 5 seconds
├── Basic message sending
└── Works without WebSocket

Level 2: WebSocket (Primary)
├── Real-time messaging
├── Presence detection
└── Typing indicators

Level 3: Full Real-time (Enhanced)
├── Multi-session management
├── File uploads
└── Rich interactions
```

## Agent Delegation Matrix

### Phase 1: Foundation (Week 1)

| Task | Agent | Deliverables | Priority |
|------|-------|--------------|----------|
| Database Schema Setup | `supabase-livespark-manager` | Tables, migrations, RLS policies | Critical |
| Widget Messaging Core | `code-writer` | Message sending, receiving hooks | Critical |
| Dashboard Integration | `code-writer` | Real-time store, message components | Critical |
| UI Components | `ui-ux-designer` | Chat interface, message bubbles | High |
| Unit Test Foundation | `test-writer` | Test harness, initial coverage | High |

### Phase 2: Real-time Features (Week 2)

| Task | Agent | Deliverables | Priority |
|------|-------|--------------|----------|
| WebSocket Integration | `code-writer` | Connection management, channels | Critical |
| Presence System | `code-writer` | Online status, typing indicators | High |
| Error Recovery | `debugger` | Reconnection logic, fallbacks | Critical |
| E2E Testing | `browser-testing` | Real-time test scenarios | High |
| Performance Optimization | `code-reviewer` | Bundle size validation | Critical |

### Phase 3: Advanced & Polish (Week 3)

| Task | Agent | Deliverables | Priority |
|------|-------|--------------|----------|
| Multi-session Management | `code-writer` + `debugger` | Agent can handle multiple chats | High |
| Production Hardening | `debugger` | Rate limiting, monitoring | Critical |
| Comprehensive Testing | `test-writer` + `browser-testing` | Full test coverage | Critical |
| Documentation | `documentation-writer` | API docs, integration guide | Medium |
| Deployment Pipeline | `git-manager` | CI/CD, automated checks | High |

## Technical Specifications

### Widget Requirements

```typescript
// Maximum bundle size: 50KB compressed
// Dependencies to use:
- Preact: ~3KB
- Minimal Supabase client: ~3KB (custom build)
- State management: Custom lightweight store <1KB
- Total overhead: <10KB, leaving 40KB for features
```

### Dashboard Requirements

```typescript
// No strict size limit
// Full feature set:
- React 18.x
- Zustand for state management
- Full Supabase client
- shadcn/ui components
- React Router for navigation
```

### Connection Strategies

#### Widget Connection

```typescript
interface WidgetConnectionConfig {
  // REST fallback for unreliable connections
  restEndpoint: 'https://your-project-ref.supabase.co/rest/v1';
  restPollInterval: 5000; // 5 seconds
  
  // WebSocket primary connection
  wsEndpoint: 'wss://your-project-ref.supabase.co/realtime/v1';
  wsReconnectDelay: [1000, 2000, 4000, 8000, 16000]; // Exponential backoff
  wsMaxReconnectAttempts: 5;
  
  // Channel configuration
  channelPrefix: 'session:';
  presencePrefix: 'presence:';
  
  // Performance
  messageBufferSize: 100; // Max messages in memory
  compressionEnabled: true;
}
```

#### Dashboard Connection

```typescript
interface DashboardConnectionConfig {
  // Multi-session support
  maxConcurrentSessions: 10;
  sessionTimeout: 3600000; // 1 hour
  
  // Presence broadcasting
  presenceBroadcastInterval: 30000; // 30 seconds
  typingIndicatorTimeout: 3000; // 3 seconds
  
  // Performance
  messagePageSize: 50;
  lazyLoadThreshold: 20; // Messages from bottom
}
```

## Implementation Phases

### Phase 1: Foundation Implementation (Days 1-5)

#### Day 1-2: Database Setup
**Agent**: `supabase-livespark-manager`

```sql
-- Create enhanced chat_messages table
CREATE TABLE chat_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('visitor', 'agent')),
  sender_id UUID,
  message TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  INDEX idx_session_created (session_id, created_at)
);

-- Create presence tracking
CREATE TABLE presence_status (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID,
  session_id UUID,
  status TEXT CHECK (status IN ('online', 'away', 'offline')),
  last_seen TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB DEFAULT '{}'
);

-- Create typing indicators
CREATE TABLE typing_indicators (
  session_id UUID NOT NULL,
  user_id UUID,
  is_typing BOOLEAN DEFAULT false,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (session_id, user_id)
);
```

#### Day 3-4: Widget Core Implementation
**Agent**: `code-writer`

```typescript
// apps/widget/src/services/messaging.ts
export class MinimalMessagingService {
  private sessionId: string;
  private channel: RealtimeChannel | null = null;
  private restFallback: boolean = false;
  
  async initialize(websiteId: string): Promise<void> {
    this.sessionId = this.generateSessionId();
    
    try {
      await this.connectWebSocket();
    } catch (error) {
      console.warn('WebSocket failed, falling back to REST');
      this.restFallback = true;
      this.startPolling();
    }
  }
  
  private async connectWebSocket(): Promise<void> {
    const supabase = createMinimalClient();
    
    this.channel = supabase
      .channel(`session:${this.sessionId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `session_id=eq.${this.sessionId}`
      }, this.handleNewMessage)
      .subscribe();
  }
  
  async sendMessage(text: string): Promise<void> {
    if (this.restFallback) {
      return this.sendViaRest(text);
    }
    
    await this.channel?.send({
      type: 'broadcast',
      event: 'new_message',
      payload: { text, sessionId: this.sessionId }
    });
  }
}
```

#### Day 5: Dashboard Integration
**Agent**: `code-writer`

```typescript
// apps/dashboard/src/store/realtime-store.ts
interface RealtimeStore {
  sessions: Map<string, ChatSession>;
  activeSessionId: string | null;
  
  connectToSession: (sessionId: string) => void;
  disconnectFromSession: (sessionId: string) => void;
  sendMessage: (sessionId: string, text: string) => Promise<void>;
  setTypingStatus: (sessionId: string, isTyping: boolean) => void;
}

export const useRealtimeStore = create<RealtimeStore>((set, get) => ({
  sessions: new Map(),
  activeSessionId: null,
  
  connectToSession: async (sessionId) => {
    const channel = supabase
      .channel(`session:${sessionId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'chat_messages',
        filter: `session_id=eq.${sessionId}`
      }, (payload) => {
        set(state => {
          const session = state.sessions.get(sessionId);
          if (session) {
            session.messages.push(payload.new);
          }
          return { sessions: new Map(state.sessions) };
        });
      })
      .subscribe();
    
    // Store channel reference for cleanup
    set(state => {
      const sessions = new Map(state.sessions);
      sessions.set(sessionId, { ...session, channel });
      return { sessions };
    });
  }
}));
```

### Phase 2: Real-time Enhancement (Days 6-10)

#### Day 6-7: Typing Indicators
**Agent**: `code-writer`

```typescript
// Widget implementation
interface TypingIndicator {
  showTyping: boolean;
  typingTimeout: NodeJS.Timeout | null;
}

const useTypingIndicator = (sessionId: string) => {
  const [typing, setTyping] = useState<TypingIndicator>({
    showTyping: false,
    typingTimeout: null
  });
  
  const handleTyping = () => {
    // Clear existing timeout
    if (typing.typingTimeout) {
      clearTimeout(typing.typingTimeout);
    }
    
    // Send typing status
    channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { sessionId, isTyping: true }
    });
    
    // Auto-clear after 3 seconds
    const timeout = setTimeout(() => {
      channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { sessionId, isTyping: false }
      });
    }, 3000);
    
    setTyping({ showTyping: true, typingTimeout: timeout });
  };
  
  return { typing: typing.showTyping, handleTyping };
};
```

#### Day 8-9: Presence Management
**Agent**: `code-writer`

```typescript
// Dashboard presence tracking
interface PresenceState {
  onlineAgents: Set<string>;
  visitorSessions: Map<string, VisitorPresence>;
}

const usePresence = () => {
  const [presence, setPresence] = useState<PresenceState>({
    onlineAgents: new Set(),
    visitorSessions: new Map()
  });
  
  useEffect(() => {
    const channel = supabase
      .channel('presence:global')
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        
        setPresence({
          onlineAgents: new Set(
            Object.values(state)
              .filter(p => p.type === 'agent')
              .map(p => p.id)
          ),
          visitorSessions: new Map(
            Object.values(state)
              .filter(p => p.type === 'visitor')
              .map(p => [p.sessionId, p])
          )
        });
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            type: 'agent',
            id: userId,
            online_at: new Date().toISOString()
          });
        }
      });
    
    return () => {
      channel.unsubscribe();
    };
  }, []);
  
  return presence;
};
```

#### Day 10: Connection Resilience
**Agent**: `debugger`

```typescript
// Reconnection manager
class ConnectionManager {
  private reconnectAttempts = 0;
  private maxAttempts = 5;
  private baseDelay = 1000;
  
  async handleDisconnect(): Promise<void> {
    while (this.reconnectAttempts < this.maxAttempts) {
      const delay = this.baseDelay * Math.pow(2, this.reconnectAttempts);
      
      await new Promise(resolve => setTimeout(resolve, delay));
      
      try {
        await this.reconnect();
        this.reconnectAttempts = 0;
        return;
      } catch (error) {
        this.reconnectAttempts++;
        console.warn(`Reconnect attempt ${this.reconnectAttempts} failed`);
      }
    }
    
    // Fall back to REST polling
    this.enableRestFallback();
  }
  
  private async reconnect(): Promise<void> {
    const health = await this.checkHealth();
    if (!health.ok) throw new Error('Service unavailable');
    
    await this.establishConnection();
    await this.resubscribeChannels();
    await this.syncMissedMessages();
  }
}
```

### Phase 3: Advanced Features (Days 11-15)

#### Day 11-12: Multi-session Management
**Agent**: `code-writer` + `debugger`

```typescript
// Dashboard multi-session handler
class MultiSessionManager {
  private sessions: Map<string, SessionConnection> = new Map();
  private maxSessions = 10;
  
  async addSession(sessionId: string): Promise<void> {
    if (this.sessions.size >= this.maxSessions) {
      // Remove least recently used
      const lru = this.findLRUSession();
      await this.removeSession(lru);
    }
    
    const connection = new SessionConnection(sessionId);
    await connection.initialize();
    
    this.sessions.set(sessionId, connection);
    
    // Set up auto-cleanup
    connection.on('idle', () => {
      if (this.sessions.size > 5) {
        this.removeSession(sessionId);
      }
    });
  }
  
  async removeSession(sessionId: string): Promise<void> {
    const connection = this.sessions.get(sessionId);
    if (connection) {
      await connection.cleanup();
      this.sessions.delete(sessionId);
    }
  }
  
  switchActiveSession(sessionId: string): void {
    this.sessions.forEach((conn, id) => {
      conn.setActive(id === sessionId);
    });
  }
}
```

#### Day 13: Rate Limiting
**Agent**: `code-writer`

```typescript
// Rate limiter implementation
class RateLimiter {
  private buckets: Map<string, TokenBucket> = new Map();
  
  constructor(
    private maxTokens: number = 30,
    private refillRate: number = 1000 // ms per token
  ) {}
  
  async checkLimit(identifier: string): Promise<boolean> {
    let bucket = this.buckets.get(identifier);
    
    if (!bucket) {
      bucket = new TokenBucket(this.maxTokens, this.refillRate);
      this.buckets.set(identifier, bucket);
    }
    
    return bucket.consume();
  }
}

class TokenBucket {
  private tokens: number;
  private lastRefill: number;
  
  constructor(
    private capacity: number,
    private refillRate: number
  ) {
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }
  
  consume(): boolean {
    this.refill();
    
    if (this.tokens > 0) {
      this.tokens--;
      return true;
    }
    
    return false;
  }
  
  private refill(): void {
    const now = Date.now();
    const timePassed = now - this.lastRefill;
    const tokensToAdd = Math.floor(timePassed / this.refillRate);
    
    this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }
}
```

#### Day 14-15: Testing & Optimization
**Agent**: `test-writer` + `browser-testing`

## Database Schema

### Complete Schema Definition

```sql
-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm"; -- For text search

-- Main tables
CREATE TABLE websites (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  domain TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES auth.users(id),
  api_key UUID DEFAULT gen_random_uuid(),
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE chat_sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  website_id UUID NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  visitor_id TEXT NOT NULL,
  visitor_metadata JSONB DEFAULT '{}',
  assigned_agent_id UUID REFERENCES auth.users(id),
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'closed', 'archived')),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  INDEX idx_website_status (website_id, status),
  INDEX idx_agent_sessions (assigned_agent_id, status)
);

CREATE TABLE chat_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('visitor', 'agent', 'system')),
  sender_id TEXT,
  message TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  INDEX idx_session_created (session_id, created_at),
  INDEX idx_unread (session_id, read_at) WHERE read_at IS NULL
);

CREATE TABLE agent_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id),
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  status TEXT DEFAULT 'offline' CHECK (status IN ('online', 'away', 'offline')),
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Real-time specific tables
CREATE TABLE presence_status (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_type TEXT NOT NULL CHECK (user_type IN ('agent', 'visitor')),
  user_id TEXT NOT NULL,
  session_id UUID REFERENCES chat_sessions(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'online' CHECK (status IN ('online', 'away', 'offline')),
  last_seen TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB DEFAULT '{}',
  UNIQUE(user_type, user_id, session_id)
);

CREATE TABLE typing_indicators (
  session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  user_type TEXT NOT NULL CHECK (user_type IN ('agent', 'visitor')),
  user_id TEXT NOT NULL,
  is_typing BOOLEAN DEFAULT false,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (session_id, user_type, user_id)
);

-- Performance optimization indexes
CREATE INDEX idx_messages_search ON chat_messages USING GIN (message gin_trgm_ops);
CREATE INDEX idx_sessions_recent ON chat_sessions (started_at DESC);
CREATE INDEX idx_presence_active ON presence_status (status, last_seen) WHERE status = 'online';
```

## Security & RLS Policies

### Row Level Security Policies

```sql
-- Enable RLS on all tables
ALTER TABLE websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE presence_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE typing_indicators ENABLE ROW LEVEL SECURITY;

-- Websites policies
CREATE POLICY "Owners can manage their websites" ON websites
  FOR ALL USING (owner_id = auth.uid());

CREATE POLICY "Public can read website basic info" ON websites
  FOR SELECT USING (true)
  WITH CHECK (false);

-- Chat sessions policies
CREATE POLICY "Agents can view their website sessions" ON chat_sessions
  FOR SELECT USING (
    website_id IN (
      SELECT id FROM websites WHERE owner_id = auth.uid()
    ) OR
    assigned_agent_id = auth.uid()
  );

CREATE POLICY "Visitors can view their own sessions" ON chat_sessions
  FOR SELECT USING (
    visitor_id = current_setting('app.visitor_id', true)
  );

CREATE POLICY "Agents can update assigned sessions" ON chat_sessions
  FOR UPDATE USING (
    assigned_agent_id = auth.uid() OR
    website_id IN (
      SELECT id FROM websites WHERE owner_id = auth.uid()
    )
  );

-- Messages policies
CREATE POLICY "Users can view session messages" ON chat_messages
  FOR SELECT USING (
    session_id IN (
      SELECT id FROM chat_sessions WHERE
        visitor_id = current_setting('app.visitor_id', true) OR
        assigned_agent_id = auth.uid() OR
        website_id IN (
          SELECT id FROM websites WHERE owner_id = auth.uid()
        )
    )
  );

CREATE POLICY "Users can send messages to their sessions" ON chat_messages
  FOR INSERT WITH CHECK (
    (sender_type = 'visitor' AND 
     session_id IN (
       SELECT id FROM chat_sessions WHERE 
       visitor_id = current_setting('app.visitor_id', true)
     )) OR
    (sender_type = 'agent' AND 
     session_id IN (
       SELECT id FROM chat_sessions WHERE 
       assigned_agent_id = auth.uid()
     ))
  );

-- Presence policies
CREATE POLICY "Users can view presence" ON presence_status
  FOR SELECT USING (true);

CREATE POLICY "Users can update own presence" ON presence_status
  FOR INSERT WITH CHECK (
    (user_type = 'agent' AND user_id = auth.uid()::text) OR
    (user_type = 'visitor' AND user_id = current_setting('app.visitor_id', true))
  );

CREATE POLICY "Users can update own presence" ON presence_status
  FOR UPDATE USING (
    (user_type = 'agent' AND user_id = auth.uid()::text) OR
    (user_type = 'visitor' AND user_id = current_setting('app.visitor_id', true))
  );

-- Typing indicators policies
CREATE POLICY "Users can view typing status" ON typing_indicators
  FOR SELECT USING (
    session_id IN (
      SELECT id FROM chat_sessions WHERE
        visitor_id = current_setting('app.visitor_id', true) OR
        assigned_agent_id = auth.uid()
    )
  );

CREATE POLICY "Users can update own typing status" ON typing_indicators
  FOR ALL USING (
    (user_type = 'agent' AND user_id = auth.uid()::text) OR
    (user_type = 'visitor' AND user_id = current_setting('app.visitor_id', true))
  );
```

## Code Examples

### Widget Hook Implementation

```typescript
// apps/widget/src/hooks/useChat.ts
import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { MinimalSupabaseClient } from '../lib/minimal-supabase';

interface UseChatOptions {
  websiteId: string;
  visitorId?: string;
  metadata?: Record<string, any>;
}

interface ChatState {
  messages: Message[];
  isConnected: boolean;
  isTyping: boolean;
  error: Error | null;
  sendMessage: (text: string) => Promise<void>;
  setTyping: (typing: boolean) => void;
}

export function useChat(options: UseChatOptions): ChatState {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  
  const clientRef = useRef<MinimalSupabaseClient>();
  const channelRef = useRef<RealtimeChannel>();
  const sessionIdRef = useRef<string>();
  
  // Initialize connection
  useEffect(() => {
    const initializeChat = async () => {
      try {
        // Create minimal client
        clientRef.current = new MinimalSupabaseClient({
          url: process.env.VITE_SUPABASE_URL!,
          anonKey: process.env.VITE_SUPABASE_ANON_KEY!,
        });
        
        // Create or get session
        const session = await createSession(options);
        sessionIdRef.current = session.id;
        
        // Subscribe to channel
        channelRef.current = clientRef.current
          .channel(`session:${session.id}`)
          .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages',
            filter: `session_id=eq.${session.id}`
          }, handleNewMessage)
          .on('presence', { event: 'sync' }, handlePresenceSync)
          .on('broadcast', { event: 'typing' }, handleTypingIndicator)
          .subscribe((status) => {
            setIsConnected(status === 'SUBSCRIBED');
          });
        
        // Load existing messages
        const existingMessages = await loadMessages(session.id);
        setMessages(existingMessages);
        
      } catch (err) {
        setError(err as Error);
        // Fallback to REST polling
        startRestPolling();
      }
    };
    
    initializeChat();
    
    // Cleanup
    return () => {
      channelRef.current?.unsubscribe();
      stopRestPolling();
    };
  }, [options.websiteId]);
  
  // Send message function
  const sendMessage = useCallback(async (text: string) => {
    if (!sessionIdRef.current) {
      throw new Error('Chat not initialized');
    }
    
    // Optimistic update
    const optimisticMessage: Message = {
      id: `temp-${Date.now()}`,
      session_id: sessionIdRef.current,
      sender_type: 'visitor',
      sender_id: options.visitorId || 'anonymous',
      message: text,
      created_at: new Date().toISOString(),
      metadata: {},
    };
    
    setMessages(prev => [...prev, optimisticMessage]);
    
    try {
      // Send via channel or REST
      if (isConnected && channelRef.current) {
        await channelRef.current.send({
          type: 'broadcast',
          event: 'new_message',
          payload: {
            session_id: sessionIdRef.current,
            message: text,
            sender_type: 'visitor',
          }
        });
      } else {
        // REST fallback
        await sendMessageViaRest(sessionIdRef.current, text);
      }
    } catch (err) {
      // Remove optimistic message on error
      setMessages(prev => prev.filter(m => m.id !== optimisticMessage.id));
      throw err;
    }
  }, [isConnected, options.visitorId]);
  
  // Set typing indicator
  const setTyping = useCallback((typing: boolean) => {
    if (!channelRef.current || !sessionIdRef.current) return;
    
    channelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: {
        session_id: sessionIdRef.current,
        user_type: 'visitor',
        is_typing: typing,
      }
    });
  }, []);
  
  return {
    messages,
    isConnected,
    isTyping,
    error,
    sendMessage,
    setTyping,
  };
}
```

### Dashboard Store Implementation

```typescript
// apps/dashboard/src/store/chat-store.ts
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { supabase } from '../lib/supabase';

interface ChatSession {
  id: string;
  visitor_id: string;
  messages: Message[];
  isTyping: boolean;
  lastActivity: Date;
  channel?: RealtimeChannel;
}

interface ChatStore {
  sessions: Map<string, ChatSession>;
  activeSessionId: string | null;
  agentStatus: 'online' | 'away' | 'offline';
  
  // Actions
  loadSessions: () => Promise<void>;
  connectToSession: (sessionId: string) => Promise<void>;
  disconnectFromSession: (sessionId: string) => void;
  sendMessage: (sessionId: string, text: string) => Promise<void>;
  setActiveSession: (sessionId: string | null) => void;
  setAgentStatus: (status: 'online' | 'away' | 'offline') => void;
}

export const useChatStore = create<ChatStore>()(
  subscribeWithSelector((set, get) => ({
    sessions: new Map(),
    activeSessionId: null,
    agentStatus: 'online',
    
    loadSessions: async () => {
      try {
        // Load active sessions for this agent
        const { data: sessions, error } = await supabase
          .from('chat_sessions')
          .select(`
            id,
            visitor_id,
            visitor_metadata,
            started_at,
            chat_messages (
              id,
              sender_type,
              sender_id,
              message,
              created_at,
              read_at
            )
          `)
          .eq('assigned_agent_id', (await supabase.auth.getUser()).data.user?.id)
          .eq('status', 'active')
          .order('started_at', { ascending: false });
        
        if (error) throw error;
        
        // Convert to Map structure
        const sessionMap = new Map<string, ChatSession>();
        
        for (const session of sessions || []) {
          sessionMap.set(session.id, {
            id: session.id,
            visitor_id: session.visitor_id,
            messages: session.chat_messages || [],
            isTyping: false,
            lastActivity: new Date(session.started_at),
          });
          
          // Auto-connect to each session
          await get().connectToSession(session.id);
        }
        
        set({ sessions: sessionMap });
        
      } catch (error) {
        console.error('Failed to load sessions:', error);
      }
    },
    
    connectToSession: async (sessionId: string) => {
      const sessions = get().sessions;
      const session = sessions.get(sessionId);
      
      if (!session) {
        console.warn(`Session ${sessionId} not found`);
        return;
      }
      
      // Create channel for this session
      const channel = supabase
        .channel(`session:${sessionId}`)
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `session_id=eq.${sessionId}`
        }, (payload) => {
          // Add new message to session
          set(state => {
            const sessions = new Map(state.sessions);
            const session = sessions.get(sessionId);
            
            if (session && payload.new) {
              session.messages.push(payload.new as Message);
              session.lastActivity = new Date();
            }
            
            return { sessions };
          });
        })
        .on('broadcast', {
          event: 'typing'
        }, (payload) => {
          // Update typing status
          if (payload.payload.user_type === 'visitor') {
            set(state => {
              const sessions = new Map(state.sessions);
              const session = sessions.get(sessionId);
              
              if (session) {
                session.isTyping = payload.payload.is_typing;
              }
              
              return { sessions };
            });
          }
        })
        .subscribe();
      
      // Store channel reference
      session.channel = channel;
      sessions.set(sessionId, session);
      set({ sessions: new Map(sessions) });
    },
    
    disconnectFromSession: (sessionId: string) => {
      const sessions = get().sessions;
      const session = sessions.get(sessionId);
      
      if (session?.channel) {
        session.channel.unsubscribe();
        delete session.channel;
      }
      
      sessions.delete(sessionId);
      set({ sessions: new Map(sessions) });
    },
    
    sendMessage: async (sessionId: string, text: string) => {
      const session = get().sessions.get(sessionId);
      if (!session) throw new Error('Session not found');
      
      // Optimistic update
      const optimisticMessage: Message = {
        id: `temp-${Date.now()}`,
        session_id: sessionId,
        sender_type: 'agent',
        sender_id: (await supabase.auth.getUser()).data.user?.id || '',
        message: text,
        created_at: new Date().toISOString(),
      };
      
      session.messages.push(optimisticMessage);
      set({ sessions: new Map(get().sessions) });
      
      try {
        // Insert message to database
        const { data, error } = await supabase
          .from('chat_messages')
          .insert({
            session_id: sessionId,
            sender_type: 'agent',
            sender_id: (await supabase.auth.getUser()).data.user?.id,
            message: text,
          })
          .select()
          .single();
        
        if (error) throw error;
        
        // Replace optimistic message with real one
        const messageIndex = session.messages.findIndex(
          m => m.id === optimisticMessage.id
        );
        
        if (messageIndex !== -1) {
          session.messages[messageIndex] = data;
          set({ sessions: new Map(get().sessions) });
        }
        
      } catch (error) {
        // Remove optimistic message on error
        session.messages = session.messages.filter(
          m => m.id !== optimisticMessage.id
        );
        set({ sessions: new Map(get().sessions) });
        throw error;
      }
    },
    
    setActiveSession: (sessionId: string | null) => {
      set({ activeSessionId: sessionId });
    },
    
    setAgentStatus: async (status: 'online' | 'away' | 'offline') => {
      set({ agentStatus: status });
      
      // Update presence in database
      await supabase
        .from('agent_profiles')
        .update({ status })
        .eq('id', (await supabase.auth.getUser()).data.user?.id);
    },
  }))
);

// Subscribe to agent status changes
useChatStore.subscribe(
  (state) => state.agentStatus,
  async (status) => {
    // Broadcast presence to all connected sessions
    const sessions = useChatStore.getState().sessions;
    
    for (const [sessionId, session] of sessions) {
      if (session.channel) {
        await session.channel.track({
          online_at: new Date().toISOString(),
          status,
        });
      }
    }
  }
);
```

### Connection Health Monitoring

```typescript
// packages/shared/src/connection-health.ts
export class ConnectionHealthMonitor {
  private pingInterval: NodeJS.Timer | null = null;
  private lastPong: number = Date.now();
  private healthCheckInterval = 30000; // 30 seconds
  private unhealthyThreshold = 60000; // 1 minute
  
  constructor(
    private channel: RealtimeChannel,
    private onUnhealthy: () => void
  ) {}
  
  start(): void {
    this.pingInterval = setInterval(() => {
      this.performHealthCheck();
    }, this.healthCheckInterval);
  }
  
  stop(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }
  
  private async performHealthCheck(): Promise<void> {
    const pingTime = Date.now();
    
    try {
      // Send ping via channel
      await this.channel.send({
        type: 'broadcast',
        event: 'ping',
        payload: { timestamp: pingTime }
      });
      
      // Wait for pong (with timeout)
      const pongReceived = await this.waitForPong(5000);
      
      if (pongReceived) {
        this.lastPong = Date.now();
      } else {
        this.checkHealthStatus();
      }
      
    } catch (error) {
      console.error('Health check failed:', error);
      this.checkHealthStatus();
    }
  }
  
  private waitForPong(timeout: number): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve(false);
      }, timeout);
      
      const handler = (payload: any) => {
        if (payload.event === 'pong') {
          clearTimeout(timer);
          resolve(true);
        }
      };
      
      this.channel.on('broadcast', { event: 'pong' }, handler);
    });
  }
  
  private checkHealthStatus(): void {
    const timeSinceLastPong = Date.now() - this.lastPong;
    
    if (timeSinceLastPong > this.unhealthyThreshold) {
      this.onUnhealthy();
    }
  }
}
```

## Testing Strategy

### Unit Tests

```typescript
// apps/widget/src/services/__tests__/messaging.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MinimalMessagingService } from '../messaging';

describe('MinimalMessagingService', () => {
  let service: MinimalMessagingService;
  let mockSupabase: any;
  
  beforeEach(() => {
    mockSupabase = {
      channel: vi.fn().mockReturnThis(),
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockResolvedValue({ status: 'SUBSCRIBED' }),
      send: vi.fn().mockResolvedValue({ status: 'ok' }),
    };
    
    service = new MinimalMessagingService(mockSupabase);
  });
  
  describe('initialize', () => {
    it('should generate session ID', async () => {
      await service.initialize('website-123');
      expect(service.sessionId).toBeDefined();
      expect(service.sessionId).toMatch(/^[a-f0-9-]{36}$/);
    });
    
    it('should subscribe to session channel', async () => {
      await service.initialize('website-123');
      
      expect(mockSupabase.channel).toHaveBeenCalledWith(
        expect.stringMatching(/^session:/)
      );
      expect(mockSupabase.subscribe).toHaveBeenCalled();
    });
    
    it('should fall back to REST on WebSocket failure', async () => {
      mockSupabase.subscribe.mockRejectedValue(new Error('Connection failed'));
      
      await service.initialize('website-123');
      
      expect(service.restFallback).toBe(true);
      expect(service.pollingInterval).toBeDefined();
    });
  });
  
  describe('sendMessage', () => {
    it('should send via WebSocket when connected', async () => {
      await service.initialize('website-123');
      await service.sendMessage('Hello');
      
      expect(mockSupabase.send).toHaveBeenCalledWith({
        type: 'broadcast',
        event: 'new_message',
        payload: expect.objectContaining({
          text: 'Hello',
          sessionId: service.sessionId,
        }),
      });
    });
    
    it('should send via REST when in fallback mode', async () => {
      service.restFallback = true;
      const fetchSpy = vi.spyOn(global, 'fetch');
      
      await service.sendMessage('Hello');
      
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/chat_messages'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('Hello'),
        })
      );
    });
  });
});
```

### Integration Tests

```typescript
// apps/dashboard/src/store/__tests__/chat-store.integration.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { useChatStore } from '../chat-store';

describe('ChatStore Integration', () => {
  let supabase: any;
  let testSessionId: string;
  
  beforeAll(async () => {
    supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    );
    
    // Create test session
    const { data } = await supabase
      .from('chat_sessions')
      .insert({
        website_id: 'test-website',
        visitor_id: 'test-visitor',
      })
      .select()
      .single();
    
    testSessionId = data.id;
  });
  
  afterAll(async () => {
    // Cleanup
    await supabase
      .from('chat_sessions')
      .delete()
      .eq('id', testSessionId);
  });
  
  it('should load and connect to sessions', async () => {
    const store = useChatStore.getState();
    
    await store.loadSessions();
    
    expect(store.sessions.size).toBeGreaterThan(0);
    expect(store.sessions.get(testSessionId)).toBeDefined();
  });
  
  it('should receive real-time messages', async () => {
    const store = useChatStore.getState();
    await store.connectToSession(testSessionId);
    
    // Send message from another client
    await supabase
      .from('chat_messages')
      .insert({
        session_id: testSessionId,
        sender_type: 'visitor',
        message: 'Test message',
      });
    
    // Wait for real-time update
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    const session = store.sessions.get(testSessionId);
    expect(session?.messages).toContainEqual(
      expect.objectContaining({
        message: 'Test message',
      })
    );
  });
});
```

### E2E Tests

```typescript
// e2e/chat-flow.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Chat Widget E2E', () => {
  test('visitor can send and receive messages', async ({ page }) => {
    // Load page with widget
    await page.goto('http://localhost:3001/test');
    
    // Wait for widget to load
    await page.waitForSelector('[data-testid="chat-widget"]');
    
    // Open chat
    await page.click('[data-testid="chat-toggle"]');
    
    // Type message
    await page.fill('[data-testid="message-input"]', 'Hello, I need help');
    await page.press('[data-testid="message-input"]', 'Enter');
    
    // Verify message appears
    await expect(page.locator('[data-testid="message-bubble"]'))
      .toContainText('Hello, I need help');
    
    // Wait for agent response (mocked)
    await expect(page.locator('[data-testid="agent-message"]'))
      .toBeVisible({ timeout: 5000 });
  });
  
  test('typing indicators work', async ({ page, context }) => {
    // Open widget page
    const widgetPage = await context.newPage();
    await widgetPage.goto('http://localhost:3001/test');
    
    // Open dashboard page
    const dashboardPage = await context.newPage();
    await dashboardPage.goto('http://localhost:3000');
    
    // Start typing in widget
    await widgetPage.fill('[data-testid="message-input"]', 'Typing...');
    
    // Verify typing indicator in dashboard
    await expect(dashboardPage.locator('[data-testid="typing-indicator"]'))
      .toBeVisible({ timeout: 2000 });
    
    // Stop typing
    await widgetPage.fill('[data-testid="message-input"]', '');
    
    // Verify typing indicator disappears
    await expect(dashboardPage.locator('[data-testid="typing-indicator"]'))
      .toBeHidden({ timeout: 4000 });
  });
});
```

### Performance Tests

```typescript
// performance/bundle-size.test.ts
import { describe, it, expect } from 'vitest';
import { statSync } from 'fs';
import { join } from 'path';
import { gzipSync } from 'zlib';

describe('Bundle Size', () => {
  it('widget bundle should be under 50KB', () => {
    const widgetPath = join(__dirname, '../apps/widget/dist/widget.js');
    const stats = statSync(widgetPath);
    const content = readFileSync(widgetPath);
    const gzipped = gzipSync(content);
    
    console.log(`Widget size: ${stats.size} bytes`);
    console.log(`Gzipped size: ${gzipped.length} bytes`);
    
    expect(gzipped.length).toBeLessThan(50 * 1024); // 50KB
  });
});

// performance/websocket-load.test.ts
describe('WebSocket Load Test', () => {
  it('should handle 100 concurrent connections', async () => {
    const connections = [];
    
    for (let i = 0; i < 100; i++) {
      const client = createClient(
        process.env.SUPABASE_URL!,
        process.env.SUPABASE_ANON_KEY!
      );
      
      const channel = client
        .channel(`session:test-${i}`)
        .subscribe();
      
      connections.push({ client, channel });
    }
    
    // Wait for all to connect
    await Promise.all(
      connections.map(c => 
        new Promise(resolve => {
          c.channel.on('system', { event: 'connected' }, resolve);
        })
      )
    );
    
    // Send messages
    const start = Date.now();
    
    await Promise.all(
      connections.map(c =>
        c.channel.send({
          type: 'broadcast',
          event: 'test',
          payload: { timestamp: Date.now() }
        })
      )
    );
    
    const duration = Date.now() - start;
    
    console.log(`100 messages sent in ${duration}ms`);
    expect(duration).toBeLessThan(5000); // 5 seconds
    
    // Cleanup
    connections.forEach(c => c.channel.unsubscribe());
  });
});
```

## Deployment Plan

### Pre-deployment Checklist

```markdown
## Widget Deployment Checklist

- [ ] Bundle size verified (<50KB)
- [ ] All unit tests passing
- [ ] E2E tests passing
- [ ] Performance benchmarks met
- [ ] Security scan completed
- [ ] CORS configured correctly
- [ ] Environment variables set
- [ ] CDN cache headers configured
- [ ] Monitoring alerts configured

## Dashboard Deployment Checklist

- [ ] Build successful
- [ ] Environment variables configured
- [ ] Authentication tested
- [ ] Real-time connections verified
- [ ] Error tracking enabled
- [ ] Performance monitoring active
- [ ] SSL certificates valid
- [ ] Backup strategy confirmed

## Database Deployment Checklist

- [ ] Migrations tested in staging
- [ ] RLS policies verified
- [ ] Indexes optimized
- [ ] Backup schedule configured
- [ ] Connection pooling configured
- [ ] Monitoring dashboards ready
- [ ] Rollback plan documented
- [ ] Performance baseline established
```

### CI/CD Pipeline

```yaml
# .github/workflows/deploy.yml
name: Deploy LiveSpark

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node
        uses: actions/setup-node@v3
        with:
          node-version: '18'
          
      - name: Install dependencies
        run: pnpm install
        
      - name: Run tests
        run: pnpm test
        
      - name: Check bundle size
        run: |
          pnpm build:widget
          SIZE=$(stat -c%s apps/widget/dist/widget.js)
          if [ $SIZE -gt 51200 ]; then
            echo "Widget bundle too large: $SIZE bytes"
            exit 1
          fi

  deploy-widget:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Build widget
        run: |
          pnpm install
          pnpm build:widget
          
      - name: Deploy to CDN
        uses: aws-actions/configure-aws-credentials@v2
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
          
      - run: |
          aws s3 sync apps/widget/dist s3://livespark-widget \
            --cache-control "public, max-age=31536000, immutable" \
            --content-encoding gzip
          
          aws cloudfront create-invalidation \
            --distribution-id ${{ secrets.CF_DISTRIBUTION_ID }} \
            --paths "/widget.js"

  deploy-dashboard:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Deploy to Vercel
        uses: vercel/action@v2
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          working-directory: apps/dashboard

  deploy-database:
    needs: [deploy-widget, deploy-dashboard]
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Deploy migrations
        run: |
          pnpm supabase db push --project-ref ${{ secrets.SUPABASE_PROJECT_REF }}
```

### Rollback Procedures

```bash
#!/bin/bash
# rollback.sh

ENVIRONMENT=$1
VERSION=$2

case $ENVIRONMENT in
  widget)
    echo "Rolling back widget to version $VERSION"
    aws s3 cp s3://livespark-widget-versions/$VERSION/widget.js \
              s3://livespark-widget/widget.js
    aws cloudfront create-invalidation \
      --distribution-id $CF_DISTRIBUTION_ID \
      --paths "/widget.js"
    ;;
    
  dashboard)
    echo "Rolling back dashboard to version $VERSION"
    vercel rollback $VERSION --project=livespark-dashboard
    ;;
    
  database)
    echo "Rolling back database migrations"
    supabase db reset --project-ref $SUPABASE_PROJECT_REF
    supabase db push --project-ref $SUPABASE_PROJECT_REF \
                     --version $VERSION
    ;;
    
  *)
    echo "Unknown environment: $ENVIRONMENT"
    exit 1
    ;;
esac
```

## Troubleshooting Guide

### Common Issues

#### 1. Widget Exceeds 50KB

**Symptoms**: Build fails with size error

**Solutions**:
```bash
# Analyze bundle
pnpm analyze:widget

# Common fixes:
1. Remove unused imports
2. Use dynamic imports for non-critical features
3. Minify and compress aggressively
4. Use Preact instead of React
5. Custom build Supabase client with only needed features
```

#### 2. WebSocket Connection Drops

**Symptoms**: Messages stop appearing, connection indicator red

**Solutions**:
```typescript
// Implement exponential backoff
const reconnect = async (attempt = 0) => {
  const maxAttempts = 5;
  const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
  
  if (attempt >= maxAttempts) {
    // Fall back to REST
    enableRestPolling();
    return;
  }
  
  await wait(delay);
  
  try {
    await connect();
  } catch (error) {
    reconnect(attempt + 1);
  }
};
```

#### 3. RLS Policy Violations

**Symptoms**: 403 errors, "row level security" errors

**Debug Steps**:
```sql
-- Check current user
SELECT auth.uid();

-- Test policy
SET LOCAL app.visitor_id = 'test-visitor';
SELECT * FROM chat_messages WHERE session_id = 'test-session';

-- View policy definitions
SELECT * FROM pg_policies WHERE tablename = 'chat_messages';
```

#### 4. Message Delivery Delays

**Symptoms**: Messages take >1 second to appear

**Performance Checks**:
```bash
# Check Supabase metrics
supabase inspect db --project-ref $PROJECT_REF

# Monitor WebSocket latency
curl -w "@curl-format.txt" -o /dev/null -s \
  "https://$PROJECT_REF.supabase.co/realtime/v1/websocket"

# Check database query performance
EXPLAIN ANALYZE
SELECT * FROM chat_messages 
WHERE session_id = 'test' 
ORDER BY created_at DESC 
LIMIT 50;
```

### Debug Tools

```typescript
// packages/shared/src/debug.ts
export class ChatDebugger {
  private logs: DebugLog[] = [];
  
  constructor(private enabled = false) {
    if (this.enabled) {
      this.attachListeners();
    }
  }
  
  private attachListeners(): void {
    // Intercept WebSocket
    const originalSend = WebSocket.prototype.send;
    WebSocket.prototype.send = function(...args) {
      console.debug('[WS SEND]', args[0]);
      return originalSend.apply(this, args);
    };
    
    // Log Supabase operations
    window.addEventListener('supabase.event', (e: any) => {
      this.log('supabase', e.detail);
    });
  }
  
  log(category: string, data: any): void {
    const entry: DebugLog = {
      timestamp: Date.now(),
      category,
      data,
      stackTrace: new Error().stack,
    };
    
    this.logs.push(entry);
    
    if (this.logs.length > 1000) {
      this.logs.shift();
    }
    
    console.debug(`[${category}]`, data);
  }
  
  exportLogs(): string {
    return JSON.stringify(this.logs, null, 2);
  }
  
  getMetrics(): DebugMetrics {
    return {
      totalLogs: this.logs.length,
      errors: this.logs.filter(l => l.category === 'error').length,
      avgLatency: this.calculateAvgLatency(),
      memoryUsage: performance.memory?.usedJSHeapSize || 0,
    };
  }
}

// Enable in development
if (import.meta.env.DEV) {
  window.chatDebugger = new ChatDebugger(true);
}
```

### Performance Monitoring

```typescript
// monitoring/performance.ts
export class PerformanceMonitor {
  private metrics: Map<string, PerformanceEntry[]> = new Map();
  
  measureOperation(name: string, fn: () => Promise<any>): Promise<any> {
    const startMark = `${name}-start`;
    const endMark = `${name}-end`;
    
    performance.mark(startMark);
    
    return fn().finally(() => {
      performance.mark(endMark);
      performance.measure(name, startMark, endMark);
      
      const measure = performance.getEntriesByName(name)[0];
      this.recordMetric(name, measure);
      
      // Clean up
      performance.clearMarks(startMark);
      performance.clearMarks(endMark);
      performance.clearMeasures(name);
    });
  }
  
  private recordMetric(name: string, entry: PerformanceEntry): void {
    if (!this.metrics.has(name)) {
      this.metrics.set(name, []);
    }
    
    this.metrics.get(name)!.push(entry);
    
    // Send to monitoring service
    if (entry.duration > 1000) {
      this.reportSlowOperation(name, entry);
    }
  }
  
  private reportSlowOperation(name: string, entry: PerformanceEntry): void {
    // Send to Sentry or other monitoring service
    console.warn(`Slow operation detected: ${name} took ${entry.duration}ms`);
  }
  
  getStats(operation: string): PerformanceStats {
    const entries = this.metrics.get(operation) || [];
    
    if (entries.length === 0) {
      return { count: 0, avg: 0, min: 0, max: 0, p95: 0 };
    }
    
    const durations = entries.map(e => e.duration).sort((a, b) => a - b);
    
    return {
      count: entries.length,
      avg: durations.reduce((a, b) => a + b, 0) / durations.length,
      min: durations[0],
      max: durations[durations.length - 1],
      p95: durations[Math.floor(durations.length * 0.95)],
    };
  }
}
```

## Success Criteria

### Functional Requirements
- ✅ Real-time messaging between widget and dashboard
- ✅ Typing indicators visible to both parties
- ✅ Presence detection (online/offline status)
- ✅ Message history persistence
- ✅ Multi-session support for agents
- ✅ Fallback to REST when WebSocket unavailable

### Performance Requirements
- ✅ Widget bundle <50KB compressed
- ✅ Message delivery <500ms P95
- ✅ WebSocket reconnection <5 seconds
- ✅ Support 500 concurrent connections
- ✅ <100ms UI response time

### Security Requirements
- ✅ All tables have RLS policies
- ✅ Rate limiting implemented
- ✅ Input sanitization
- ✅ CORS properly configured
- ✅ No sensitive data in client bundles

### Quality Requirements
- ✅ 80% test coverage minimum
- ✅ E2E tests for critical paths
- ✅ Performance tests automated
- ✅ Documentation complete
- ✅ Error tracking configured

## Conclusion

This comprehensive plan provides everything needed to implement robust real-time communication between the LiveSpark widget and dashboard. The phased approach ensures systematic development with proper testing and validation at each stage.

Key success factors:
1. Maintaining widget bundle size under 50KB
2. Implementing robust reconnection strategies
3. Proper agent delegation for parallel development
4. Comprehensive testing at all levels
5. Production-ready deployment pipeline

The plan can be executed by following the agent delegation matrix, ensuring each specialized agent handles their designated tasks for optimal results.