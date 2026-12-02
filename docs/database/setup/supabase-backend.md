# LiveSpark Supabase Backend

This directory contains the complete Supabase backend infrastructure for LiveSpark, a real-time customer engagement platform.

## 📁 Directory Structure

```
supabase/
├── config.toml              # Supabase configuration
├── migrations/              # Database schema migrations
│   ├── 20240101000000_initial_schema.sql
│   ├── 20240102000000_performance_indexes.sql
│   ├── 20240103000000_presence_system.sql
│   ├── 20240104000000_message_queue.sql
│   ├── 20240105000000_storage_buckets.sql
│   └── 20240106000000_rate_limiting_notifications.sql
├── functions/               # Edge Functions
│   ├── common/
│   │   └── db-helpers.ts    # Shared utilities
│   ├── webhook-handler/     # Webhook delivery
│   ├── message-processor/   # Message processing
│   ├── visitor-tracking/    # Visitor analytics
│   ├── agent-notifications/ # Agent notifications
│   └── import_map.json     # Deno import mapping
├── seed.sql                # Sample development data
├── tests/
│   └── rls-policies.sql    # RLS security tests
└── README.md               # This file
```

## 🗄️ Database Schema Overview

### Core Tables

- **`websites`** - Customer websites with widget configuration
- **`agent_profiles`** - Agent information and preferences
- **`chat_sessions`** - Individual chat conversations
- **`chat_messages`** - Messages within chat sessions

### Advanced Features

- **`agent_presence`** - Real-time agent online/offline status
- **`visitor_presence`** - Visitor tracking and analytics
- **`typing_indicators`** - Real-time typing indicators
- **`message_queue`** - Background job processing
- **`notification_preferences`** - User notification settings
- **`webhook_endpoints`** - External integration endpoints
- **`file_uploads`** - File attachment management
- **`rate_limits`** - API rate limiting
- **`agent_notifications`** - In-app notification system

## 🔒 Security Features

### Row Level Security (RLS)

All tables implement comprehensive RLS policies:

- **Website Owners**: Can only access their own websites and related data
- **Agents**: Can access assigned chat sessions and messages
- **Visitors**: Anonymous access limited to their own sessions
- **Cross-User Access**: Prevented by default, explicit permissions required

### Rate Limiting

Built-in rate limiting system:
- Message sending: 30 messages/minute/session
- Widget initialization: 10 requests/minute/IP
- API endpoints: 100 requests/minute/user
- Webhook delivery: 100 requests/minute/IP

## 🚀 Edge Functions

### 1. Webhook Handler (`/webhook-handler`)
Delivers events to registered webhook endpoints with retry logic and failure tracking.

**Usage:**
```bash
POST /functions/v1/webhook-handler
Content-Type: application/json

{
  "event_type": "chat.started",
  "website_id": "uuid",
  "data": { ... }
}
```

### 2. Message Processor (`/message-processor`)
Processes queued messages and handles real-time message delivery.

**Endpoints:**
- `POST /process` - Process message queue
- `POST /send` - Send real-time message
- `POST /` - Process specific message

### 3. Visitor Tracking (`/visitor-tracking`)
Handles visitor presence, page tracking, and analytics.

**Endpoints:**
- `POST /presence` - Update visitor presence
- `GET /stats` - Get visitor statistics
- `POST /pageview` - Track page visits
- `POST /start-chat` - Initialize chat session

### 4. Agent Notifications (`/agent-notifications`)
Manages real-time notifications for agents.

**Endpoints:**
- `POST /send` - Send notification
- `PUT /preferences` - Update preferences
- `GET /preferences` - Get preferences
- `POST /mark-read` - Mark as read
- `GET /unread-count` - Get unread count

## 📊 Performance Optimizations

### Database Indexes
- Composite indexes for complex queries
- Partial indexes for active sessions only
- Full-text search indexes for message content
- Time-based indexes for recent data

### Real-time Optimizations
- WebSocket connection pooling (max 500 concurrent)
- Message batching and queuing
- Presence system with automatic cleanup
- Optimized RLS policies for minimal overhead

### Storage Configuration
- **Avatars**: Public bucket, 2MB limit, image files only
- **Attachments**: Private bucket, 10MB limit, multiple file types
- Automatic cleanup of old files (90+ days)

## 🧪 Development & Testing

### Running Locally

1. **Start Supabase:**
   ```bash
   supabase start
   ```

2. **Apply Migrations:**
   ```bash
   supabase db reset
   ```

3. **Load Seed Data:**
   ```bash
   supabase db seed
   ```

4. **Run Tests:**
   ```bash
   supabase test
   ```

### Testing RLS Policies

Run the comprehensive security test suite:

```bash
supabase db exec --file ./tests/rls-policies.sql
```

This validates:
- ✅ Users can only access their own data
- ✅ Agents can access assigned sessions
- ✅ Anonymous users have limited widget access
- ✅ Cross-user data access is prevented
- ✅ All security boundaries are enforced

### Seed Data

The seed data includes:
- 3 sample websites with different configurations
- 3 agent profiles with various statuses
- 4 chat sessions (active, waiting, closed)
- 11 realistic chat messages
- Presence data, notifications, and webhooks

## 🔧 Configuration

### Key Settings in `config.toml`

```toml
[api]
max_rows = 1000
cors_allowed_origins = ["*"]

[realtime]
max_connections = 500
heartbeat_interval = 30

[auth]
jwt_expiry = 7200  # 2 hours
enable_refresh_token_rotation = true

[storage]
file_size_limit = "50MiB"

[functions]
enabled = true
import_map = "./supabase/functions/import_map.json"
```

## 📈 Monitoring & Maintenance

### Health Check Function
```sql
SELECT get_system_health();
```

Returns real-time metrics:
- Active/waiting sessions count
- Online agents count
- Average wait time
- Queue backlog
- System load status

### Cleanup Tasks

Run periodically (recommended: hourly):

```sql
SELECT cleanup_expired_data();
```

This removes:
- Expired rate limit entries
- Old typing indicators
- Expired notifications
- Auto-closes abandoned sessions

## 🔗 Integration Examples

### Widget Integration
```javascript
// Initialize LiveSpark widget
window.LiveSpark.init({
  websiteId: 'your-website-id',
  supabaseUrl: 'your-supabase-url',
  supabaseAnonKey: 'your-anon-key'
});
```

### Dashboard Integration
```javascript
// Connect to real-time updates
const supabase = createClient(url, key);

supabase
  .channel('chat-updates')
  .on('postgres_changes', {
    event: 'INSERT',
    schema: 'public',
    table: 'chat_messages'
  }, handleNewMessage)
  .subscribe();
```

### Webhook Integration
```javascript
// Register webhook endpoint
await supabase
  .from('webhook_endpoints')
  .insert({
    website_id: 'uuid',
    name: 'My Integration',
    url: 'https://api.example.com/webhook',
    events: ['chat.started', 'message.created'],
    secret: 'webhook-secret'
  });
```

## 🚨 Production Considerations

### Security
- Use service role key only in Edge Functions
- Implement proper CORS policies
- Regular security audits of RLS policies
- Monitor for unusual access patterns

### Performance
- Connection pooling for high traffic
- CDN for Edge Functions
- Database query optimization
- Real-time connection limits

### Backup & Recovery
- Automated daily backups
- Point-in-time recovery capability
- Test restore procedures regularly
- Monitor backup success

### Scaling
- Horizontal scaling with read replicas
- Edge Function auto-scaling
- Database connection pooling
- CDN for global distribution

## 📞 Support & Documentation

For detailed API documentation, visit the [Supabase Dashboard](http://localhost:54323) when running locally.

For production deployment guides, see the main project documentation.

---

**LiveSpark Backend Infrastructure** - Built for scale, optimized for performance, secured by design.