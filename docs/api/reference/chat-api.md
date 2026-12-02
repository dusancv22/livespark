# Chat API Reference

## Overview

The LiveSpark Chat API provides endpoints for managing chat sessions, messages, and visitor interactions. This RESTful API integrates with the visitor registration system to provide personalized chat experiences with lead qualification.

## Table of Contents

- [Authentication](#authentication)
- [Base URLs](#base-urls)
- [Rate Limiting](#rate-limiting)
- [Chat Session Endpoints](#chat-session-endpoints)
- [Message Endpoints](#message-endpoints)
- [Visitor Integration](#visitor-integration)
- [Real-time Events](#real-time-events)
- [Error Handling](#error-handling)
- [Code Examples](#code-examples)

## Authentication

### Authentication Methods

| Method | Usage | Token Type | Scope |
|--------|-------|------------|-------|
| **Anonymous** | Widget/Visitor | `anon` key | Read/write own data |
| **Agent JWT** | Dashboard | Bearer token | Website-specific access |
| **Session Cookie** | Visitor sessions | HTTP cookie | Visitor data access |

### Authentication Headers

```http
# Widget/Visitor requests
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
apikey: your-anon-key
Cookie: livespark_session=ls_1691234567_abc123

# Agent requests
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

## Base URLs

| Environment | Base URL |
|-------------|----------|
| **Production** | `https://your-project.supabase.co/functions/v1` |
| **Staging** | `https://staging-project.supabase.co/functions/v1` |
| **Development** | `http://localhost:54321/functions/v1` |

## Rate Limiting

### Chat-Specific Limits

| Endpoint | Anonymous | Authenticated | Window |
|----------|-----------|---------------|--------|
| `POST /chat-sessions` | 5 req/hour | 60 req/hour | 1 hour |
| `POST /messages` | 30 req/hour | 300 req/hour | 1 hour |
| `GET /sessions/{id}` | 60 req/hour | 600 req/hour | 1 hour |
| `GET /messages` | 100 req/hour | 1000 req/hour | 1 hour |

## Chat Session Endpoints

### Create Chat Session

Create a new chat session, optionally linking to a registered visitor.

```http
POST /chat-sessions
```

#### Request

```json
{
  "website_id": "550e8400-e29b-41d4-a716-446655440000",
  "visitor_uuid": "660e8400-e29b-41d4-a716-446655440001",
  "initial_message": "Hello, I need help with my order",
  "metadata": {
    "page_url": "https://example.com/contact",
    "page_title": "Contact Us - Example",
    "referrer": "https://google.com/search",
    "user_agent": "Mozilla/5.0..."
  }
}
```

#### Response

```http
HTTP/1.1 201 Created
Content-Type: application/json

{
  "session": {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "website_id": "550e8400-e29b-41d4-a716-446655440000",
    "visitor_uuid": "660e8400-e29b-41d4-a716-446655440001",
    "status": "waiting",
    "started_at": "2024-01-15T10:35:00Z",
    "metadata": {
      "page_url": "https://example.com/contact",
      "page_title": "Contact Us - Example",
      "referrer": "https://google.com/search",
      "user_agent": "Mozilla/5.0...",
      "visitor_name": "John Doe",
      "visitor_email": "john@example.com"
    }
  },
  "visitor": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "name": "John Doe",
    "email": "john@example.com",
    "is_registered": true,
    "lead_score": 75
  }
}
```

#### Error Responses

```json
// Missing website_id
{
  "error": "validation_error",
  "message": "website_id is required"
}

// Invalid visitor_uuid
{
  "error": "not_found",
  "message": "Visitor not found"
}

// Website not found or access denied
{
  "error": "forbidden",
  "message": "Access denied to website"
}
```

### Get Chat Session

Retrieve chat session details including visitor information.

```http
GET /chat-sessions/{session_id}
```

#### Response

```json
{
  "session": {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "website_id": "550e8400-e29b-41d4-a716-446655440000",
    "visitor_uuid": "660e8400-e29b-41d4-a716-446655440001",
    "agent_id": "880e8400-e29b-41d4-a716-446655440003",
    "status": "active",
    "started_at": "2024-01-15T10:35:00Z",
    "ended_at": null,
    "message_count": 5,
    "metadata": {
      "page_url": "https://example.com/contact",
      "visitor_name": "John Doe",
      "visitor_email": "john@example.com",
      "initial_message": "Hello, I need help with my order"
    }
  },
  "visitor": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "name": "John Doe",
    "email": "john@example.com",
    "is_registered": true,
    "session_count": 3,
    "last_active": "2024-01-15T10:35:00Z",
    "lead_score": 75,
    "email_domain": "example.com"
  },
  "agent": {
    "id": "880e8400-e29b-41d4-a716-446655440003",
    "name": "Agent Smith",
    "status": "online"
  }
}
```

### Update Chat Session

Update session status, assign agent, or modify metadata.

```http
PUT /chat-sessions/{session_id}
```

#### Request

```json
{
  "status": "active",
  "agent_id": "880e8400-e29b-41d4-a716-446655440003",
  "metadata": {
    "notes": "Customer inquiry about order #12345",
    "priority": "high"
  }
}
```

#### Response

```json
{
  "session": {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "status": "active",
    "agent_id": "880e8400-e29b-41d4-a716-446655440003",
    "updated_at": "2024-01-15T10:40:00Z"
  }
}
```

### End Chat Session

Mark a chat session as completed.

```http
POST /chat-sessions/{session_id}/end
```

#### Request

```json
{
  "reason": "resolved",
  "notes": "Customer issue resolved successfully",
  "satisfaction_rating": 5
}
```

#### Response

```json
{
  "session": {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "status": "ended",
    "ended_at": "2024-01-15T11:00:00Z",
    "duration_seconds": 1500,
    "message_count": 12,
    "resolution": {
      "reason": "resolved",
      "notes": "Customer issue resolved successfully",
      "satisfaction_rating": 5
    }
  }
}
```

## Message Endpoints

### Send Message

Send a message in a chat session.

```http
POST /messages
```

#### Request

```json
{
  "session_id": "770e8400-e29b-41d4-a716-446655440002",
  "content": "Thank you for contacting us! How can I help you today?",
  "sender_type": "agent",
  "sender_id": "880e8400-e29b-41d4-a716-446655440003",
  "metadata": {
    "message_type": "text",
    "is_internal": false
  }
}
```

#### Response

```json
{
  "message": {
    "id": "990e8400-e29b-41d4-a716-446655440004",
    "session_id": "770e8400-e29b-41d4-a716-446655440002",
    "content": "Thank you for contacting us! How can I help you today?",
    "sender_type": "agent",
    "sender_id": "880e8400-e29b-41d4-a716-446655440003",
    "created_at": "2024-01-15T10:36:00Z",
    "metadata": {
      "message_type": "text",
      "is_internal": false
    }
  },
  "session_updated": {
    "message_count": 6,
    "last_message_at": "2024-01-15T10:36:00Z"
  }
}
```

### Get Messages

Retrieve messages for a chat session with pagination.

```http
GET /messages?session_id={session_id}&limit=20&offset=0
```

#### Query Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `session_id` | UUID | Yes | Chat session ID |
| `limit` | integer | No | Number of messages to return (max 100) |
| `offset` | integer | No | Number of messages to skip |
| `since` | ISO date | No | Only messages after this timestamp |

#### Response

```json
{
  "messages": [
    {
      "id": "990e8400-e29b-41d4-a716-446655440004",
      "session_id": "770e8400-e29b-41d4-a716-446655440002",
      "content": "Hello, I need help with my order",
      "sender_type": "visitor",
      "sender_id": "660e8400-e29b-41d4-a716-446655440001",
      "created_at": "2024-01-15T10:35:00Z",
      "sender_name": "John Doe"
    },
    {
      "id": "aa0e8400-e29b-41d4-a716-446655440005",
      "session_id": "770e8400-e29b-41d4-a716-446655440002",
      "content": "Thank you for contacting us! How can I help you today?",
      "sender_type": "agent",
      "sender_id": "880e8400-e29b-41d4-a716-446655440003",
      "created_at": "2024-01-15T10:36:00Z",
      "sender_name": "Agent Smith"
    }
  ],
  "pagination": {
    "total": 12,
    "limit": 20,
    "offset": 0,
    "has_more": false
  }
}
```

### Update Message

Update or edit a message (limited time window).

```http
PUT /messages/{message_id}
```

#### Request

```json
{
  "content": "Thank you for contacting us! How can I assist you today?",
  "metadata": {
    "edited": true,
    "edit_reason": "typo_correction"
  }
}
```

#### Response

```json
{
  "message": {
    "id": "990e8400-e29b-41d4-a716-446655440004",
    "content": "Thank you for contacting us! How can I assist you today?",
    "updated_at": "2024-01-15T10:37:00Z",
    "metadata": {
      "edited": true,
      "edit_reason": "typo_correction",
      "original_content": "Thank you for contacting us! How can I help you today?"
    }
  }
}
```

## Visitor Integration

### Link Visitor to Session

Associate a visitor with an existing chat session.

```http
POST /chat-sessions/{session_id}/link-visitor
```

#### Request

```json
{
  "visitor_uuid": "660e8400-e29b-41d4-a716-446655440001"
}
```

#### Response

```json
{
  "session": {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "visitor_uuid": "660e8400-e29b-41d4-a716-446655440001",
    "updated_at": "2024-01-15T10:37:00Z"
  },
  "visitor": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "name": "John Doe",
    "email": "john@example.com",
    "is_registered": true
  }
}
```

### Get Visitor Sessions

Retrieve all chat sessions for a visitor.

```http
GET /visitors/{visitor_id}/sessions
```

#### Response

```json
{
  "visitor": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "name": "John Doe",
    "email": "john@example.com"
  },
  "sessions": [
    {
      "id": "770e8400-e29b-41d4-a716-446655440002",
      "website_id": "550e8400-e29b-41d4-a716-446655440000",
      "status": "ended",
      "started_at": "2024-01-15T10:35:00Z",
      "ended_at": "2024-01-15T11:00:00Z",
      "message_count": 12,
      "agent_name": "Agent Smith"
    },
    {
      "id": "bb0e8400-e29b-41d4-a716-446655440006",
      "website_id": "550e8400-e29b-41d4-a716-446655440000",
      "status": "active",
      "started_at": "2024-01-16T09:15:00Z",
      "message_count": 3,
      "agent_name": null
    }
  ],
  "stats": {
    "total_sessions": 2,
    "total_messages": 15,
    "average_session_duration": 1200,
    "satisfaction_ratings": [5, null]
  }
}
```

## Real-time Events

### WebSocket Connection

Connect to real-time updates for chat sessions and messages.

```typescript
// Establish WebSocket connection
const channel = supabase
  .channel('chat-updates')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'chat_messages',
    filter: `session_id=eq.${sessionId}`
  }, handleMessageUpdate)
  .on('postgres_changes', {
    event: 'UPDATE',
    schema: 'public', 
    table: 'chat_sessions',
    filter: `id=eq.${sessionId}`
  }, handleSessionUpdate)
  .subscribe();
```

### Event Types

#### Message Events

```json
{
  "event": "INSERT",
  "table": "chat_messages",
  "schema": "public",
  "new": {
    "id": "990e8400-e29b-41d4-a716-446655440004",
    "session_id": "770e8400-e29b-41d4-a716-446655440002",
    "content": "New message content",
    "sender_type": "visitor",
    "created_at": "2024-01-15T10:36:00Z"
  },
  "old": null
}
```

#### Session Events

```json
{
  "event": "UPDATE",
  "table": "chat_sessions",
  "schema": "public",
  "new": {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "status": "active",
    "agent_id": "880e8400-e29b-41d4-a716-446655440003",
    "updated_at": "2024-01-15T10:40:00Z"
  },
  "old": {
    "status": "waiting",
    "agent_id": null
  }
}
```

#### Visitor Events

```json
{
  "event": "UPDATE",
  "table": "visitors",
  "schema": "public",
  "new": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "name": "John Updated Doe",
    "updated_at": "2024-01-15T10:45:00Z"
  },
  "old": {
    "name": "John Doe"
  }
}
```

### Typing Indicators

```http
POST /chat-sessions/{session_id}/typing
```

#### Request

```json
{
  "is_typing": true,
  "sender_type": "agent",
  "sender_id": "880e8400-e29b-41d4-a716-446655440003"
}
```

#### Real-time Event

```json
{
  "event": "typing_update",
  "session_id": "770e8400-e29b-41d4-a716-446655440002",
  "sender_type": "agent",
  "sender_id": "880e8400-e29b-41d4-a716-446655440003",
  "sender_name": "Agent Smith",
  "is_typing": true,
  "timestamp": "2024-01-15T10:41:00Z"
}
```

## Error Handling

### Standard Error Format

```json
{
  "error": "error_code",
  "message": "Human-readable error description",
  "details": {
    "field": "Specific field error",
    "code": "validation_error"
  },
  "timestamp": "2024-01-15T10:30:00Z",
  "request_id": "req_abc123def456"
}
```

### Chat-Specific Error Codes

| HTTP Status | Error Code | Description |
|-------------|------------|-------------|
| 400 | `invalid_session_state` | Session in invalid state for operation |
| 403 | `session_access_denied` | No access to chat session |
| 404 | `session_not_found` | Chat session does not exist |
| 409 | `session_already_ended` | Cannot modify ended session |
| 422 | `message_too_long` | Message exceeds maximum length |
| 429 | `message_rate_limit` | Too many messages sent |

## Code Examples

### JavaScript/TypeScript Client

```typescript
class ChatAPIClient {
  private apiUrl: string;
  private apiKey: string;
  private sessionCookie?: string;

  constructor(apiUrl: string, apiKey: string, sessionCookie?: string) {
    this.apiUrl = apiUrl;
    this.apiKey = apiKey;
    this.sessionCookie = sessionCookie;
  }

  async createSession(data: {
    website_id: string;
    visitor_uuid?: string;
    initial_message?: string;
  }): Promise<ChatSession> {
    const response = await fetch(`${this.apiUrl}/chat-sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
        'apikey': this.apiKey,
        ...(this.sessionCookie && { 'Cookie': `livespark_session=${this.sessionCookie}` })
      },
      body: JSON.stringify({
        ...data,
        metadata: {
          page_url: window.location.href,
          page_title: document.title,
          referrer: document.referrer || null,
          user_agent: navigator.userAgent
        }
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Failed to create session');
    }

    return response.json();
  }

  async sendMessage(data: {
    session_id: string;
    content: string;
    sender_type: 'visitor' | 'agent';
    sender_id?: string;
  }): Promise<ChatMessage> {
    const response = await fetch(`${this.apiUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
        'apikey': this.apiKey,
        ...(this.sessionCookie && { 'Cookie': `livespark_session=${this.sessionCookie}` })
      },
      body: JSON.stringify(data)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Failed to send message');
    }

    return response.json();
  }

  async getMessages(sessionId: string, options?: {
    limit?: number;
    offset?: number;
    since?: string;
  }): Promise<{ messages: ChatMessage[]; pagination: any }> {
    const params = new URLSearchParams();
    params.set('session_id', sessionId);
    
    if (options?.limit) params.set('limit', options.limit.toString());
    if (options?.offset) params.set('offset', options.offset.toString());
    if (options?.since) params.set('since', options.since);

    const response = await fetch(`${this.apiUrl}/messages?${params}`, {
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'apikey': this.apiKey,
        ...(this.sessionCookie && { 'Cookie': `livespark_session=${this.sessionCookie}` })
      }
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Failed to get messages');
    }

    return response.json();
  }

  // Real-time message subscription
  subscribeToMessages(sessionId: string, callback: (message: ChatMessage) => void): () => void {
    const channel = supabase
      .channel(`session-${sessionId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `session_id=eq.${sessionId}`
      }, (payload) => {
        callback(payload.new as ChatMessage);
      })
      .subscribe();

    return () => channel.unsubscribe();
  }
}

// Usage example
const chatClient = new ChatAPIClient(
  'https://your-project.supabase.co/functions/v1',
  'your-anon-key',
  'ls_1691234567_abc123'
);

// Create session with visitor
const session = await chatClient.createSession({
  website_id: 'website-uuid',
  visitor_uuid: 'visitor-uuid',
  initial_message: 'Hello, I need help!'
});

// Send message
await chatClient.sendMessage({
  session_id: session.session.id,
  content: 'Thank you for your message!',
  sender_type: 'agent',
  sender_id: 'agent-uuid'
});

// Subscribe to real-time messages
const unsubscribe = chatClient.subscribeToMessages(
  session.session.id,
  (message) => {
    console.log('New message:', message);
  }
);
```

### React Chat Hook

```typescript
interface UseChatResult {
  session: ChatSession | null;
  messages: ChatMessage[];
  isConnected: boolean;
  sendMessage: (content: string) => Promise<void>;
  startSession: (websiteId: string, visitorId?: string) => Promise<void>;
  endSession: () => Promise<void>;
}

export function useChat(apiClient: ChatAPIClient): UseChatResult {
  const [session, setSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isConnected, setIsConnected] = useState(false);

  const startSession = useCallback(async (websiteId: string, visitorId?: string) => {
    try {
      const newSession = await apiClient.createSession({
        website_id: websiteId,
        visitor_uuid: visitorId
      });
      
      setSession(newSession.session);
      
      // Load initial messages
      const { messages: initialMessages } = await apiClient.getMessages(newSession.session.id);
      setMessages(initialMessages);
      
      // Subscribe to real-time updates
      const unsubscribe = apiClient.subscribeToMessages(
        newSession.session.id,
        (newMessage) => {
          setMessages(prev => [...prev, newMessage]);
        }
      );

      setIsConnected(true);
      
      // Store unsubscribe function for cleanup
      return () => {
        unsubscribe();
        setIsConnected(false);
      };
      
    } catch (error) {
      console.error('Failed to start chat session:', error);
      throw error;
    }
  }, [apiClient]);

  const sendMessage = useCallback(async (content: string) => {
    if (!session) throw new Error('No active session');

    try {
      await apiClient.sendMessage({
        session_id: session.id,
        content,
        sender_type: 'visitor'
      });
      
      // Message will be added via real-time subscription
    } catch (error) {
      console.error('Failed to send message:', error);
      throw error;
    }
  }, [apiClient, session]);

  const endSession = useCallback(async () => {
    if (!session) return;

    try {
      await fetch(`${apiClient.apiUrl}/chat-sessions/${session.id}/end`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiClient.apiKey}`,
          'Content-Type': 'application/json'
        }
      });
      
      setSession(null);
      setMessages([]);
      setIsConnected(false);
    } catch (error) {
      console.error('Failed to end session:', error);
      throw error;
    }
  }, [apiClient, session]);

  return {
    session,
    messages,
    isConnected,
    sendMessage,
    startSession,
    endSession
  };
}
```

---

*Last Updated: August 14, 2025*  
*API Version: 2.0*  
*Visitor Integration: Complete*