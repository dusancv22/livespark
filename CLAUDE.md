# LiveSpark - AI Assistant Context

## Project Overview

LiveSpark is a real-time customer engagement platform (live chat service) similar to LiveChat.com, designed specifically for WordPress integration. It's built as a cost-effective, self-hostable solution using Supabase as the backend.

### Business Context
- **Target Market**: Small to medium businesses using WordPress
- **Pricing Goal**: $25-50/month operational cost on Supabase Pro
- **Key Differentiator**: Self-hostable, open architecture, WordPress-optimized
- **Primary Use Case**: Customer support and sales engagement via live chat

## Technical Architecture

### Monorepo Structure
```
LiveSpark/
├── apps/widget/        # Preact app (<50KB CRITICAL!)
├── apps/dashboard/     # React app for agents
├── packages/shared/    # Shared types and utilities
└── supabase/          # Backend configuration
```

### Tech Stack Reference

#### Widget (Customer-Facing)
- **Framework**: Preact 10.x (NOT React - size constraint!)
- **Language**: TypeScript 5.x (strict mode)
- **Bundler**: Vite 5.x
- **Styling**: Tailwind CSS 3.x (purged)
- **Size Limit**: <50KB compressed (CRITICAL REQUIREMENT)

#### Dashboard (Agent-Facing)
- **Framework**: React 18.x
- **Language**: TypeScript 5.x (strict mode)
- **Bundler**: Vite 5.x
- **UI Components**: shadcn/ui
- **State Management**: Zustand 4.x
- **Routing**: React Router 6.x
- **Styling**: Tailwind CSS 3.x

#### Backend (Supabase)
- **Database**: PostgreSQL 15
- **Real-time**: Supabase Realtime (WebSockets)
- **Auth**: Supabase Auth (JWT + refresh tokens)
- **Storage**: Supabase Storage
- **Edge Functions**: Deno runtime
- **Client**: @supabase/supabase-js 2.x

## Development Conventions

### File Structure
```typescript
// Component files: PascalCase
ChatWindow.tsx
MessageList.tsx

// Hook files: camelCase with 'use' prefix
useChatSession.ts
useRealtimeSubscription.ts

// Service files: camelCase
supabaseClient.ts
messageService.ts

// Type files: PascalCase
ChatTypes.ts
UserTypes.ts
```

### Component Patterns
```typescript
// Always use functional components with TypeScript
interface ChatMessageProps {
  message: Message;
  isOwn: boolean;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({ message, isOwn }) => {
  // Component logic
};
```

### State Management Patterns
```typescript
// Zustand store example
interface ChatStore {
  messages: Message[];
  addMessage: (message: Message) => void;
  clearMessages: () => void;
}

const useChatStore = create<ChatStore>((set) => ({
  messages: [],
  addMessage: (message) => set((state) => ({ 
    messages: [...state.messages, message] 
  })),
  clearMessages: () => set({ messages: [] })
}));
```

## Database Schema

### Critical Tables with RLS

```sql
-- Always check RLS is enabled!
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- Example RLS policy
CREATE POLICY "Agents can view their website sessions" ON chat_sessions
  FOR SELECT USING (
    website_id IN (
      SELECT id FROM websites WHERE owner_id = auth.uid()
    )
  );
```

### Key Relationships
- `websites` -> owned by `auth.users` (agents)
- `chat_sessions` -> belongs to `websites`
- `chat_messages` -> belongs to `chat_sessions`
- `agent_profiles` -> extends `auth.users`

## Supabase Patterns

### Real-time Subscription
```typescript
// ALWAYS clean up subscriptions!
useEffect(() => {
  const subscription = supabase
    .channel(`session:${sessionId}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'chat_messages',
      filter: `session_id=eq.${sessionId}`
    }, handleNewMessage)
    .subscribe();

  return () => {
    subscription.unsubscribe();
  };
}, [sessionId]);
```

### Connection Management
```typescript
// Implement retry logic for WebSocket
const connectWithRetry = async (retries = 3, delay = 1000) => {
  for (let i = 0; i < retries; i++) {
    try {
      await supabase.realtime.connect();
      break;
    } catch (error) {
      if (i === retries - 1) throw error;
      await new Promise(r => setTimeout(r, delay * Math.pow(2, i)));
    }
  }
};
```

## Security Requirements

### Input Validation
```typescript
// ALWAYS validate and sanitize user input
const sanitizeMessage = (input: string): string => {
  return DOMPurify.sanitize(input, { 
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a'],
    ALLOWED_ATTR: ['href']
  });
};
```

### Rate Limiting
- Widget: 10 initializations/minute/IP
- Messages: 30 messages/minute/session
- API: 100 requests/minute/user

### Authentication Flow
1. Agent login -> Supabase Auth -> JWT token
2. Token refresh every 30 minutes
3. Visitor: Anonymous with session cookie
4. Widget: Public anon key (read-only access)

## Performance Budgets

### Widget (CRITICAL)
- **Bundle Size**: <50KB compressed (use `vite-plugin-compression`)
- **Load Time**: <100ms
- **Memory**: <10MB
- **CPU**: <5% idle

### Dashboard
- **Bundle Size**: <500KB compressed
- **Initial Load**: <2 seconds
- **Route Change**: <100ms

### Monitoring Bundle Size
```bash
# Check widget bundle size
npm run build:widget
ls -lh apps/widget/dist/widget.js

# FAIL the build if >50KB!
```

## Testing Requirements

### Required Test Coverage
- Unit Tests: 80% minimum
- Critical Paths: 100% coverage
  - Message sending/receiving
  - Authentication
  - WebSocket reconnection

### Test Commands
```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# E2E tests
pnpm test:e2e

# Widget bundle size test
pnpm test:bundle-size
```

## Common Commands

### Development
```bash
# Start all services
pnpm dev

# Start widget only
pnpm dev:widget

# Start dashboard only
pnpm dev:dashboard

# Start Supabase locally
pnpm supabase:start
```

### Building
```bash
# Build all
pnpm build

# Build widget (<50KB check!)
pnpm build:widget

# Build dashboard
pnpm build:dashboard
```

### Database
```bash
# Create migration
pnpm supabase migration new <name>

# Apply migrations
pnpm supabase db push

# Reset database
pnpm supabase db reset
```

## Deployment Workflow

### Pre-deployment Checklist
- [ ] Widget bundle <50KB
- [ ] All tests passing
- [ ] Security scan clean
- [ ] RLS policies verified
- [ ] Environment variables set

### Deployment Commands
```bash
# Deploy widget to CDN
pnpm deploy:widget

# Deploy dashboard to Vercel
pnpm deploy:dashboard

# Deploy Supabase functions
pnpm supabase functions deploy
```

## Current Implementation Status

### Completed
- [x] Project setup and documentation
- [x] GitHub repository created
- [x] Tech stack decisions finalized

### In Progress
- [ ] Supabase project setup
- [ ] Database schema implementation
- [ ] Widget development

### Pending
- [ ] Dashboard development
- [ ] WordPress integration
- [ ] Production deployment

## Known Constraints

### Technical Limitations
1. **Widget Size**: MUST be <50KB - use Preact, not React
2. **Concurrent Connections**: 500 max on Supabase Pro
3. **Message Volume**: 5M messages/month included
4. **WordPress Compatibility**: Must work with WP 5.0+

### Business Constraints
1. **Budget**: $25-50/month operational cost
2. **Timeline**: 10-week development cycle
3. **Solo Development**: Optimized for single developer

## Error Handling Patterns

### Widget Errors
```typescript
// Graceful degradation for widget
try {
  await initializeChat();
} catch (error) {
  console.error('Chat initialization failed:', error);
  showOfflineMessage();
  // Widget should never break the host website!
}
```

### Dashboard Errors
```typescript
// Use error boundaries
class ChatErrorBoundary extends Component {
  componentDidCatch(error: Error) {
    Sentry.captureException(error);
    // Show user-friendly error message
  }
}
```

## Debugging Tips

### Common Issues
1. **Widget >50KB**: Check for accidental React import, remove unused deps
2. **WebSocket drops**: Implement exponential backoff reconnection
3. **RLS errors**: Check policies with `auth.uid()` context
4. **CORS issues**: Configure Supabase URL in allowed origins

### Widget Connection Issues

#### Symptom: Widget shows "Connection error" or "Failed to connect to chat service"

**Common Console Errors to Look For:**
```
WebSocket closed with code=1005
sessionId is undefined when setting up subscriptions  
Channel subscription failed with CHANNEL_ERROR
Creating session with undefined sessionId
Channel session:undefined subscription failed
```

**Diagnosis Steps:**

1. **Check Session Creation Flow**
   ```bash
   # Check browser console for session creation logs
   # Look for: "Creating session for website..." followed by session ID
   ```
   **Files to examine:**
   - `apps/widget/src/App.tsx` - Session initialization in `useEffect`
   - `apps/widget/src/store/lightweight-chat-store.ts` - Session state management

2. **Validate Database Functions**
   ```sql
   -- Check if visitor validation function exists
   SELECT proname FROM pg_proc WHERE proname = 'is_visitor_registered';
   
   -- Test the function manually
   SELECT is_visitor_registered('test-visitor-id');
   ```

3. **Verify RPC Function Availability**
   ```javascript
   // Test RPC call in browser console
   const { data, error } = await supabase.rpc('is_visitor_registered', {
     p_visitor_id: 'test-visitor-id'
   });
   console.log('RPC Result:', { data, error });
   ```

4. **Check Session State Synchronization**
   ```javascript
   // In browser console, check store state
   const store = window.__LIVESPARK_DEBUG_STORE__;
   console.log('Session State:', {
     sessionId: store.sessionId,
     session: store.session,
     matches: store.sessionId === store.session?.id
   });
   ```

**Common Fixes:**

1. **Missing RPC Function**
   ```sql
   -- Create the missing function
   CREATE OR REPLACE FUNCTION is_visitor_registered(p_visitor_id text)
   RETURNS boolean
   LANGUAGE plpgsql
   SECURITY DEFINER
   AS $$
   BEGIN
     RETURN EXISTS (
       SELECT 1 FROM visitors WHERE id = p_visitor_id
     );
   END;
   $$;
   ```

2. **Session State Mismatch**
   - Look for atomic session updates in `lightweight-chat-store.ts`
   - Ensure `sessionId` always matches `session.id`
   - Check for race conditions in session creation

3. **Channel Naming Issues**
   ```javascript
   // Correct channel format (after fix)
   const channelName = `chat-session-${sessionId}`;
   
   // Incorrect format (causes "unmatched topic" errors)
   const channelName = `session:${sessionId}`;
   ```

#### Symptom: Realtime subscriptions fail with "unmatched topic" errors

**Root Cause**: Incorrect channel naming format for Supabase realtime.

**Fix Applied**: Updated channel naming from `session:${sessionId}` to `chat-session-${sessionId}` in:
- `apps/widget/src/hooks/useRealtimeChat.ts`
- `apps/dashboard/src/store/chat-store.ts`

**Verification**:
```javascript
// Check channel naming in console
// Should see: "Creating channel: chat-session-[uuid]"
// Should NOT see: "Creating channel: session:[uuid]"
```

#### Symptom: RPC calls failing with "Function not found" errors

**Diagnosis**:
```bash
# Check Supabase function deployment
pnpm supabase functions list

# Check database functions
pnpm supabase db inspect
```

**Common Missing Functions:**
- `is_visitor_registered(p_visitor_id text)` - For visitor validation

#### Symptom: Connection drops frequently or fails to reconnect

**Check Error Handling Implementation:**
```javascript
// Look for exponential backoff in useRealtimeChat.ts
const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
```

**Verify Retry Logic:**
- Max 5 reconnection attempts
- Exponential backoff (1s, 2s, 4s, 8s, 16s)
- Graceful fallback to offline mode

### Error Recovery Patterns

#### RPC Call Error Handling
```typescript
// Pattern implemented in store actions
const withRPCRetry = async (rpcCall: () => Promise<any>, maxRetries = 3) => {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await rpcCall();
    } catch (error) {
      if (attempt === maxRetries - 1) throw error;
      
      const delay = Math.pow(2, attempt) * 1000;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
};
```

#### Session State Recovery
```typescript
// Atomic session state updates (implemented fix)
const updateSessionState = (session: ChatSession) => {
  // Validate session data integrity
  if (!session.id) {
    console.error('❌ Session missing ID, cannot update state');
    return;
  }
  
  // Atomic update to prevent mismatches
  setState(prev => ({
    ...prev,
    session,
    sessionId: session.id // Always keep in sync
  }));
};
```

#### Connection Failure Recovery
```typescript
// Enhanced cleanup and reconnection
const reconnectWithValidation = async () => {
  // 1. Clean up existing connections
  cleanup();
  
  // 2. Validate session still exists
  const isValid = await validateSessionForSubscription(sessionId);
  if (!isValid.isValid) {
    console.error('Session invalid, cannot reconnect');
    return;
  }
  
  // 3. Attempt reconnection with backoff
  await setupSubscriptionsWithRetry();
};
```

### Widget Connection Flow Verification

#### Complete Widget Connection Process:

1. **Widget Initialization**
   ```
   ✅ Widget loads and mounts
   ✅ Configuration validation passes
   ✅ Supabase client initializes
   ```

2. **Visitor Registration**
   ```
   ✅ Check if visitor is already registered
   ✅ Create visitor record if needed
   ✅ Store visitor info in session storage
   ```

3. **Session Creation**
   ```
   ✅ Create chat session with website ID
   ✅ Associate session with visitor
   ✅ Update store with session data (atomic)
   ```

4. **Realtime Subscription Setup**
   ```
   ✅ Validate session ID format (UUID)
   ✅ Confirm session exists in database
   ✅ Create channel with correct naming format
   ✅ Subscribe to postgres_changes events
   ```

5. **Connection Verification**
   ```
   ✅ Channel status becomes "SUBSCRIBED"
   ✅ Connection status shows "connected"
   ✅ Widget displays "Connected" indicator
   ```

### Debugging Console Commands

#### Widget State Inspection
```javascript
// Access widget state in browser console
const store = window.__LIVESPARK_DEBUG_STORE__;

// Check current state
console.log('Widget State:', {
  isOpen: store.isOpen,
  sessionId: store.sessionId,
  connectionStatus: store.connectionStatus,
  messageCount: store.messages.length,
  visitor: store.visitor
});
```

#### Session Validation
```javascript
// Validate session in console
const validateSession = async (sessionId) => {
  const { data, error } = await supabase
    .from('chat_sessions')
    .select('*')
    .eq('id', sessionId);
    
  console.log('Session:', data, error);
};
```

#### Realtime Connection Testing
```javascript
// Test realtime connection manually
const testChannel = supabase.channel('test-connection');
testChannel.subscribe((status) => {
  console.log('Test channel status:', status);
});
```

### Debug Commands
```bash
# Check bundle analysis
pnpm analyze:widget

# Monitor WebSocket connections
pnpm debug:realtime

# Check RLS policies
pnpm supabase inspect db

# Test widget locally
pnpm dev:widget

# Check database functions
psql -h localhost -p 54322 -d postgres -U postgres -c "\df+ is_visitor_registered"
```

### Performance Monitoring

#### Bundle Size Verification
```bash
# Critical: Widget must be <50KB
pnpm build:widget
ls -lh apps/widget/dist/widget.js

# Expected output should show <50KB
```

#### Connection Performance
```javascript
// Monitor connection establishment time
const startTime = Date.now();
channel.subscribe((status) => {
  if (status === 'SUBSCRIBED') {
    const connectionTime = Date.now() - startTime;
    console.log(`Connection established in ${connectionTime}ms`);
  }
});
```

## Important Notes

### Critical Requirements
- **Widget <50KB is NON-NEGOTIABLE** - affects SEO and user experience
- **Always implement WebSocket reconnection logic**
- **Never expose service_role key in frontend code**
- **Always validate and sanitize user input**
- **RLS policies must be enabled on all tables**

### Widget Connection Fix Implementation Status

#### ✅ Completed Fixes (August 2024)

1. **Database RPC Function Creation**
   - Created `is_visitor_registered(p_visitor_id text)` function
   - Migration: `20250814170000_add_visitor_validation_function.sql`
   - Function validates visitor registration status for widget initialization

2. **Session State Synchronization**
   - Implemented atomic session state updates in `lightweight-chat-store.ts`
   - Added validation to ensure `sessionId` always matches `session.id`
   - Fixed race conditions between session creation and realtime subscription setup
   - Added recovery mechanisms for state mismatches

3. **Comprehensive RPC Error Handling**
   - Implemented retry logic with exponential backoff for all RPC calls
   - Added user-friendly error messages for connection failures
   - Enhanced error reporting and logging throughout the widget
   - Added fallback mechanisms for network failures

4. **Enhanced Realtime Subscription Setup**
   - Added session ID validation before creating subscriptions
   - Fixed channel naming format: `chat-session-${sessionId}` (was `session:${sessionId}`)
   - Improved subscription error handling and recovery mechanisms
   - Added comprehensive connection monitoring and cleanup processes
   - Fixed "unmatched topic" errors that prevented realtime communication

5. **Widget-Dashboard Integration Verification**
   - Confirmed configuration alignment between widget and dashboard
   - Validated realtime communication channels work bidirectionally
   - Ensured proper RLS policies and permissions are in place
   - Verified message delivery and typing indicators function correctly

### Widget Functionality Verification Checklist

When testing widget functionality, verify these success criteria:

#### Connection Verification
- [ ] Widget loads without console errors related to session creation
- [ ] Browser console shows: `✅ Successfully connected to session: [uuid]`
- [ ] Connection status displays "Connected" (not "Connection error")
- [ ] No "unmatched topic" errors in WebSocket communication
- [ ] No "sessionId is undefined" errors during subscription setup

#### Database Function Verification
```sql
-- Verify RPC function exists and works
SELECT proname FROM pg_proc WHERE proname = 'is_visitor_registered';
SELECT is_visitor_registered('test-visitor-id');
```

#### Session State Verification
```javascript
// In browser console, verify session state consistency
const store = window.__LIVESPARK_DEBUG_STORE__;
console.log('Session consistency check:', {
  sessionId: store.sessionId,
  sessionFromObject: store.session?.id,
  matches: store.sessionId === store.session?.id // Should be true
});
```

#### Realtime Communication Verification
- [ ] Messages sent from widget appear in dashboard within 500ms
- [ ] Messages sent from dashboard appear in widget within 500ms
- [ ] Typing indicators work bidirectionally
- [ ] Connection remains stable during extended use
- [ ] Reconnection works after temporary network interruption

#### Error Handling Verification
- [ ] RPC failures trigger retry mechanism (check console logs)
- [ ] Connection failures show appropriate user messages
- [ ] Widget gracefully handles offline scenarios
- [ ] No widget crashes or frozen states under error conditions

### Post-Fix Architecture Notes

The widget now follows this reliable initialization sequence:

1. **Widget Mount** → Configuration validation
2. **Visitor Registration** → RPC call to `is_visitor_registered`
3. **Session Creation** → Atomic state update with session data
4. **Realtime Setup** → Channel creation with validated session ID
5. **Connection Success** → Widget shows "Connected" status

This sequence eliminates the race conditions that previously caused connection failures.

### Performance Tips
- Use Preact for widget (3KB vs React's 45KB)
- Lazy load dashboard features
- Implement virtual scrolling for long message lists
- Cache static assets aggressively
- Use CDN for widget distribution

### Security Reminders
- Rate limit all endpoints
- Implement CSRF protection
- Use CSP headers
- Validate webhook signatures
- Regular dependency updates
- Never trust client-side data

## Questions to Ask User

When implementing new features, always confirm:
1. Will this affect widget bundle size?
2. Does this require new RLS policies?
3. What's the expected message volume?
4. Should this work offline?
5. What's the WordPress version requirement?