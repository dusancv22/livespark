# Visitor API Reference

## Overview

The LiveSpark Visitor API provides endpoints for managing visitor registration, authentication, and data access. This RESTful API is built on Supabase Edge Functions and follows OpenAPI 3.0 specifications.

## Table of Contents

- [Authentication](#authentication)
- [Base URLs](#base-urls)
- [Rate Limiting](#rate-limiting)
- [Error Handling](#error-handling)
- [Visitor Endpoints](#visitor-endpoints)
- [Data Models](#data-models)
- [Code Examples](#code-examples)
- [SDKs and Libraries](#sdks-and-libraries)

## Authentication

### Authentication Methods

| Method | Usage | Token Type | Expiration |
|--------|-------|------------|------------|
| **Anonymous** | Widget registration | `anon` key | No expiration |
| **Agent JWT** | Dashboard access | Bearer token | 1 hour |
| **Session Cookie** | Visitor data access | HTTP cookie | 30 days |

### Authentication Headers

```http
# Anonymous access (widget)
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
apikey: your-anon-key

# Agent access (dashboard)
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# Session-based access (visitor)
Cookie: livespark_session=ls_1691234567_abc123def456
```

## Base URLs

| Environment | Base URL | Purpose |
|-------------|----------|---------|
| **Production** | `https://your-project.supabase.co/functions/v1` | Live API |
| **Staging** | `https://staging-project.supabase.co/functions/v1` | Testing |
| **Development** | `http://localhost:54321/functions/v1` | Local development |

## Rate Limiting

### Rate Limits by Endpoint

| Endpoint | Anonymous | Authenticated | Window |
|----------|-----------|---------------|--------|
| `POST /visitor-registration` | 10 req/hour/IP | N/A | 1 hour |
| `GET /visitor-info` | 60 req/hour | 300 req/hour | 1 hour |
| `PUT /visitor-update` | 30 req/hour | 100 req/hour | 1 hour |
| `DELETE /visitor-delete` | 5 req/hour | 20 req/hour | 1 hour |

### Rate Limit Headers

```http
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 45
X-RateLimit-Reset: 1691234567
X-RateLimit-Window: 3600
```

### Rate Limit Exceeded Response

```http
HTTP/1.1 429 Too Many Requests
Content-Type: application/json

{
  "error": "rate_limit_exceeded",
  "message": "Too many requests. Please try again later.",
  "retry_after": 3600,
  "limit": 60,
  "window": 3600
}
```

## Error Handling

### Error Response Format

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

### Standard Error Codes

| HTTP Status | Error Code | Description |
|-------------|------------|-------------|
| 400 | `invalid_request` | Invalid request format or parameters |
| 401 | `unauthorized` | Missing or invalid authentication |
| 403 | `forbidden` | Insufficient permissions |
| 404 | `not_found` | Resource not found |
| 409 | `conflict` | Resource already exists (email conflict) |
| 422 | `validation_error` | Input validation failed |
| 429 | `rate_limit_exceeded` | Too many requests |
| 500 | `internal_error` | Internal server error |

## Visitor Endpoints

### Register Visitor

Register a new visitor with name and email.

```http
POST /visitor-registration
```

#### Request

```json
{
  "name": "John Doe",
  "email": "john.doe@example.com",
  "metadata": {
    "page_url": "https://example.com/contact",
    "page_title": "Contact Us - Example",
    "referrer": "https://google.com/search",
    "user_agent": "Mozilla/5.0...",
    "ip_address": "192.168.1.1"
  }
}
```

#### Response

```http
HTTP/1.1 201 Created
Content-Type: application/json
Set-Cookie: livespark_session=ls_1691234567_abc123; Max-Age=2592000; Path=/; SameSite=Lax

{
  "visitor": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "John Doe",
    "email": "john.doe@example.com",
    "session_cookie": "ls_1691234567_abc123def456",
    "metadata": {
      "page_url": "https://example.com/contact",
      "page_title": "Contact Us - Example",
      "referrer": "https://google.com/search",
      "user_agent": "Mozilla/5.0...",
      "ip_address": "192.168.1.1",
      "registered_at": "2024-01-15T10:30:00Z"
    },
    "created_at": "2024-01-15T10:30:00Z",
    "updated_at": "2024-01-15T10:30:00Z"
  },
  "session_cookie": "ls_1691234567_abc123def456"
}
```

#### Error Responses

```json
// Email already exists
{
  "error": "conflict",
  "message": "Email address already registered",
  "details": {
    "field": "email",
    "code": "duplicate_email"
  }
}

// Validation error
{
  "error": "validation_error",
  "message": "Invalid input data",
  "details": {
    "name": "Name must be at least 2 characters",
    "email": "Please enter a valid email address"
  }
}
```

### Get Visitor Information

Retrieve visitor information by session cookie or ID.

```http
GET /visitor-info
```

#### Request Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `session_cookie` | string | No* | Visitor session cookie |
| `visitor_id` | UUID | No* | Visitor ID (agents only) |

*One parameter required

#### Request Examples

```http
# By session cookie (visitor access)
GET /visitor-info?session_cookie=ls_1691234567_abc123

# By visitor ID (agent access)
GET /visitor-info?visitor_id=550e8400-e29b-41d4-a716-446655440000
```

#### Response

```json
{
  "visitor": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "John Doe",
    "email": "john.doe@example.com",
    "session_cookie": "ls_1691234567_abc123def456",
    "metadata": {
      "page_url": "https://example.com/contact",
      "page_title": "Contact Us - Example",
      "referrer": "https://google.com/search",
      "registered_at": "2024-01-15T10:30:00Z",
      "last_active": "2024-01-15T11:45:00Z"
    },
    "created_at": "2024-01-15T10:30:00Z",
    "updated_at": "2024-01-15T11:45:00Z"
  },
  "sessions": [
    {
      "id": "660e8400-e29b-41d4-a716-446655440001",
      "website_id": "770e8400-e29b-41d4-a716-446655440002",
      "status": "active",
      "started_at": "2024-01-15T10:35:00Z",
      "message_count": 5
    }
  ]
}
```

### Update Visitor Information

Update visitor name or email address.

```http
PUT /visitor-update
```

#### Request

```json
{
  "visitor_id": "550e8400-e29b-41d4-a716-446655440000",
  "name": "John Smith",
  "email": "john.smith@example.com"
}
```

#### Response

```json
{
  "visitor": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "John Smith",
    "email": "john.smith@example.com",
    "session_cookie": "ls_1691234567_abc123def456",
    "updated_at": "2024-01-15T12:00:00Z"
  },
  "changes": {
    "name": {
      "old": "John Doe",
      "new": "John Smith"
    },
    "email": {
      "old": "john.doe@example.com",
      "new": "john.smith@example.com"
    }
  }
}
```

### Delete Visitor Data

Delete all visitor data (GDPR Right to Erasure).

```http
DELETE /visitor-delete
```

#### Request

```json
{
  "visitor_id": "550e8400-e29b-41d4-a716-446655440000",
  "deletion_reason": "user_request",
  "confirmation": "I understand this action cannot be undone"
}
```

#### Response

```json
{
  "success": true,
  "deleted_data": {
    "visitor_record": true,
    "chat_sessions": 3,
    "chat_messages": 47,
    "audit_records": 12
  },
  "deletion_reference": "del_1691234567_abc123",
  "deleted_at": "2024-01-15T12:30:00Z"
}
```

### Export Visitor Data

Export all visitor data (GDPR Right to Access).

```http
GET /visitor-export
```

#### Request Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `visitor_id` | UUID | Yes | Visitor ID to export |
| `format` | string | No | Export format (`json`, `csv`) Default: `json` |
| `include_metadata` | boolean | No | Include technical metadata. Default: `true` |

#### Response

```json
{
  "export": {
    "visitor_id": "550e8400-e29b-41d4-a716-446655440000",
    "export_date": "2024-01-15T12:45:00Z",
    "data_categories": {
      "personal_information": {
        "name": "John Doe",
        "email": "john.doe@example.com",
        "registration_date": "2024-01-15T10:30:00Z"
      },
      "technical_information": {
        "session_cookies": ["ls_1691234567_abc123def456"],
        "ip_addresses": ["192.168.1.1", "192.168.1.2"],
        "user_agents": ["Mozilla/5.0..."]
      },
      "chat_history": [
        {
          "session_id": "660e8400-e29b-41d4-a716-446655440001",
          "started_at": "2024-01-15T10:35:00Z",
          "ended_at": "2024-01-15T11:45:00Z",
          "message_count": 5,
          "messages": [
            {
              "timestamp": "2024-01-15T10:35:00Z",
              "sender": "visitor",
              "content": "Hello, I need help with my order"
            }
          ]
        }
      ]
    },
    "processing_purposes": [
      "Customer support via live chat",
      "Service improvement analytics"
    ],
    "retention_period": "2 years from last activity"
  }
}
```

### Link Visitor to Session

Associate a visitor with a chat session.

```http
POST /visitor-session-link
```

#### Request

```json
{
  "visitor_id": "550e8400-e29b-41d4-a716-446655440000",
  "session_id": "660e8400-e29b-41d4-a716-446655440001"
}
```

#### Response

```json
{
  "success": true,
  "session": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "visitor_id": "550e8400-e29b-41d4-a716-446655440000",
    "linked_at": "2024-01-15T10:35:00Z"
  }
}
```

### Verify Session Cookie

Validate a visitor session cookie.

```http
POST /visitor-session-verify
```

#### Request

```json
{
  "session_cookie": "ls_1691234567_abc123def456"
}
```

#### Response

```json
{
  "valid": true,
  "visitor": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "John Doe",
    "email": "john.doe@example.com"
  },
  "expires_at": "2024-02-14T10:30:00Z",
  "created_at": "2024-01-15T10:30:00Z"
}
```

## Data Models

### Visitor Model

```typescript
interface Visitor {
  id: string;                    // UUID v4
  name: string;                  // 2-50 characters
  email: string;                 // Valid email, max 100 chars
  session_cookie?: string;       // Format: ls_{timestamp}_{random}
  metadata?: VisitorMetadata;    // Additional data
  created_at: string;            // ISO 8601 timestamp
  updated_at: string;            // ISO 8601 timestamp
}
```

### Visitor Metadata Model

```typescript
interface VisitorMetadata {
  // Page information
  page_url?: string;            // Current page URL
  page_title?: string;          // Current page title
  referrer?: string;            // HTTP referrer
  
  // Technical information
  user_agent?: string;          // Browser user agent
  ip_address?: string;          // Visitor IP address
  screen_resolution?: string;   // Screen dimensions
  timezone?: string;            // Visitor timezone
  language?: string;            // Browser language
  
  // Tracking information
  registered_at: string;        // Registration timestamp
  last_active?: string;         // Last activity timestamp
  session_count?: number;       // Number of chat sessions
  
  // Custom fields
  [key: string]: any;           // Extensible for custom data
}
```

### Session Cookie Model

```typescript
interface SessionCookie {
  value: string;                // Cookie value
  format: 'ls_{timestamp}_{random}';
  max_age: 2592000;            // 30 days in seconds
  secure: boolean;             // HTTPS only
  same_site: 'Lax';           // CSRF protection
  http_only: false;            // Accessible to JavaScript
}
```

### Error Model

```typescript
interface APIError {
  error: string;               // Error code
  message: string;             // Human-readable message
  details?: Record<string, string>; // Field-specific errors
  timestamp: string;           // ISO 8601 timestamp
  request_id: string;          // Unique request identifier
}
```

### Validation Rules

```typescript
interface ValidationRules {
  name: {
    required: true;
    minLength: 2;
    maxLength: 50;
    pattern: /^[a-zA-Z\s\-']+$/;
  };
  
  email: {
    required: true;
    maxLength: 100;
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    unique: true;              // Per website
  };
  
  session_cookie: {
    pattern: /^ls_[0-9a-z]+_[0-9a-z]+$/;
    maxAge: 2592000;           // 30 days
  };
}
```

## Code Examples

### JavaScript/TypeScript

#### Registration with Error Handling

```typescript
class VisitorAPIClient {
  private apiUrl: string;
  private apiKey: string;
  
  constructor(apiUrl: string, apiKey: string) {
    this.apiUrl = apiUrl;
    this.apiKey = apiKey;
  }
  
  async registerVisitor(data: {
    name: string;
    email: string;
    metadata?: Record<string, any>;
  }): Promise<{ visitor: Visitor; sessionCookie: string }> {
    try {
      const response = await fetch(`${this.apiUrl}/visitor-registration`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
          'apikey': this.apiKey
        },
        body: JSON.stringify({
          name: data.name.trim(),
          email: data.email.trim().toLowerCase(),
          metadata: {
            ...data.metadata,
            page_url: window.location.href,
            page_title: document.title,
            referrer: document.referrer || null,
            user_agent: navigator.userAgent,
            timestamp: new Date().toISOString()
          }
        })
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new APIError(error.error, error.message, error.details);
      }
      
      const result = await response.json();
      
      // Store session cookie
      this.setSessionCookie(result.session_cookie);
      
      return result;
      
    } catch (error) {
      if (error instanceof APIError) {
        throw error;
      }
      throw new APIError('network_error', 'Failed to connect to API');
    }
  }
  
  async getVisitorInfo(sessionCookie?: string): Promise<Visitor> {
    const cookie = sessionCookie || this.getSessionCookie();
    if (!cookie) {
      throw new APIError('no_session', 'No valid session found');
    }
    
    const response = await fetch(
      `${this.apiUrl}/visitor-info?session_cookie=${encodeURIComponent(cookie)}`,
      {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'apikey': this.apiKey
        }
      }
    );
    
    if (!response.ok) {
      const error = await response.json();
      throw new APIError(error.error, error.message);
    }
    
    const { visitor } = await response.json();
    return visitor;
  }
  
  private setSessionCookie(cookie: string): void {
    const expires = new Date();
    expires.setDate(expires.getDate() + 30);
    
    document.cookie = [
      `livespark_session=${cookie}`,
      `expires=${expires.toUTCString()}`,
      'path=/',
      'SameSite=Lax'
    ].join('; ');
  }
  
  private getSessionCookie(): string | null {
    const match = document.cookie.match(/livespark_session=([^;]+)/);
    return match ? match[1] : null;
  }
}

class APIError extends Error {
  constructor(
    public code: string,
    message: string,
    public details?: Record<string, string>
  ) {
    super(message);
    this.name = 'APIError';
  }
}

// Usage example
const client = new VisitorAPIClient(
  'https://your-project.supabase.co/functions/v1',
  'your-anon-key'
);

try {
  const { visitor } = await client.registerVisitor({
    name: 'John Doe',
    email: 'john@example.com'
  });
  
  console.log('Registration successful:', visitor.id);
  
} catch (error) {
  if (error instanceof APIError) {
    switch (error.code) {
      case 'conflict':
        console.error('Email already registered');
        break;
      case 'validation_error':
        console.error('Validation failed:', error.details);
        break;
      default:
        console.error('Registration failed:', error.message);
    }
  }
}
```

### React Hook

```typescript
import { useState, useCallback } from 'react';

interface UseVisitorAPI {
  visitor: Visitor | null;
  loading: boolean;
  error: string | null;
  registerVisitor: (data: { name: string; email: string }) => Promise<void>;
  getVisitorInfo: () => Promise<void>;
}

export function useVisitorAPI(apiUrl: string, apiKey: string): UseVisitorAPI {
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const client = useMemo(
    () => new VisitorAPIClient(apiUrl, apiKey),
    [apiUrl, apiKey]
  );
  
  const registerVisitor = useCallback(async (data: { name: string; email: string }) => {
    setLoading(true);
    setError(null);
    
    try {
      const { visitor } = await client.registerVisitor(data);
      setVisitor(visitor);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }, [client]);
  
  const getVisitorInfo = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      const visitorInfo = await client.getVisitorInfo();
      setVisitor(visitorInfo);
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Failed to get visitor info');
    } finally {
      setLoading(false);
    }
  }, [client]);
  
  return {
    visitor,
    loading,
    error,
    registerVisitor,
    getVisitorInfo
  };
}

// Usage in component
function RegistrationForm() {
  const { visitor, loading, error, registerVisitor } = useVisitorAPI(
    process.env.REACT_APP_SUPABASE_URL!,
    process.env.REACT_APP_SUPABASE_ANON_KEY!
  );
  
  const handleSubmit = async (formData: { name: string; email: string }) => {
    await registerVisitor(formData);
  };
  
  if (visitor) {
    return <ChatInterface visitor={visitor} />;
  }
  
  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error">{error}</div>}
      {/* Form fields */}
      <button type="submit" disabled={loading}>
        {loading ? 'Registering...' : 'Start Chat'}
      </button>
    </form>
  );
}
```

### Python Client

```python
import requests
import json
from typing import Dict, Any, Optional
from datetime import datetime, timedelta

class VisitorAPIClient:
    def __init__(self, api_url: str, api_key: str):
        self.api_url = api_url.rstrip('/')
        self.api_key = api_key
        self.session = requests.Session()
        self.session.headers.update({
            'Authorization': f'Bearer {api_key}',
            'apikey': api_key,
            'Content-Type': 'application/json'
        })
    
    def register_visitor(
        self, 
        name: str, 
        email: str, 
        metadata: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """Register a new visitor."""
        payload = {
            'name': name.strip(),
            'email': email.strip().lower(),
            'metadata': {
                **(metadata or {}),
                'registered_at': datetime.utcnow().isoformat() + 'Z'
            }
        }
        
        response = self.session.post(
            f'{self.api_url}/visitor-registration',
            data=json.dumps(payload)
        )
        
        if response.status_code == 201:
            return response.json()
        elif response.status_code == 409:
            raise ValueError('Email address already registered')
        elif response.status_code == 422:
            error_data = response.json()
            raise ValueError(f"Validation error: {error_data.get('message')}")
        else:
            response.raise_for_status()
    
    def get_visitor_info(
        self, 
        visitor_id: Optional[str] = None,
        session_cookie: Optional[str] = None
    ) -> Dict[str, Any]:
        """Get visitor information."""
        params = {}
        if visitor_id:
            params['visitor_id'] = visitor_id
        elif session_cookie:
            params['session_cookie'] = session_cookie
        else:
            raise ValueError('Either visitor_id or session_cookie is required')
        
        response = self.session.get(
            f'{self.api_url}/visitor-info',
            params=params
        )
        
        if response.status_code == 200:
            return response.json()
        elif response.status_code == 404:
            raise ValueError('Visitor not found')
        else:
            response.raise_for_status()
    
    def export_visitor_data(self, visitor_id: str, format: str = 'json') -> Dict[str, Any]:
        """Export all visitor data (GDPR compliance)."""
        params = {
            'visitor_id': visitor_id,
            'format': format,
            'include_metadata': True
        }
        
        response = self.session.get(
            f'{self.api_url}/visitor-export',
            params=params
        )
        
        if response.status_code == 200:
            return response.json()
        else:
            response.raise_for_status()

# Usage example
client = VisitorAPIClient(
    'https://your-project.supabase.co/functions/v1',
    'your-anon-key'
)

try:
    # Register visitor
    result = client.register_visitor(
        name='John Doe',
        email='john@example.com',
        metadata={
            'source': 'website',
            'page_url': 'https://example.com/contact'
        }
    )
    
    visitor = result['visitor']
    print(f"Visitor registered: {visitor['id']}")
    
    # Get visitor info
    info = client.get_visitor_info(visitor_id=visitor['id'])
    print(f"Visitor info: {info['visitor']['name']}")
    
except ValueError as e:
    print(f"Error: {e}")
except requests.HTTPError as e:
    print(f"HTTP Error: {e}")
```

## SDKs and Libraries

### Official SDKs

#### JavaScript/TypeScript SDK
```bash
npm install @livespark/visitor-api
```

```typescript
import { VisitorAPI } from '@livespark/visitor-api';

const api = new VisitorAPI({
  apiUrl: 'https://your-project.supabase.co/functions/v1',
  apiKey: 'your-anon-key'
});
```

#### React SDK
```bash
npm install @livespark/react-visitor
```

```typescript
import { VisitorProvider, useVisitor } from '@livespark/react-visitor';

function App() {
  return (
    <VisitorProvider apiUrl="..." apiKey="...">
      <RegistrationForm />
    </VisitorProvider>
  );
}
```

### Community Libraries

| Language | Library | Repository |
|----------|---------|------------|
| Python | `livespark-python` | [GitHub](https://github.com/livespark/python-sdk) |
| PHP | `livespark-php` | [GitHub](https://github.com/livespark/php-sdk) |
| Ruby | `livespark-ruby` | [GitHub](https://github.com/livespark/ruby-sdk) |
| Go | `livespark-go` | [GitHub](https://github.com/livespark/go-sdk) |

### Webhook Integration

#### Webhook Events

```typescript
interface WebhookEvent {
  event: 'visitor.registered' | 'visitor.updated' | 'visitor.deleted';
  data: {
    visitor: Visitor;
    website_id: string;
    timestamp: string;
  };
  webhook_id: string;
  signature: string;  // HMAC-SHA256 signature
}
```

#### Webhook Verification

```typescript
import crypto from 'crypto';

function verifyWebhookSignature(
  payload: string,
  signature: string,
  secret: string
): boolean {
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
    
  return crypto.timingSafeEqual(
    Buffer.from(signature, 'hex'),
    Buffer.from(expectedSignature, 'hex')
  );
}
```

---

*Last Updated: August 13, 2025*  
*API Version: 1.0*  
*OpenAPI Spec: [Download](https://api.livespark.com/openapi.json)*