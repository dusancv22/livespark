# Widget Connection Troubleshooting Guide

## Overview

This guide provides step-by-step troubleshooting procedures for resolving LiveSpark widget connection issues. It covers the most common problems and their solutions based on the fixes implemented in August 2024.

## Quick Diagnosis Checklist

Before diving into detailed troubleshooting, check these common issues:

- [ ] Widget bundle size is under 50KB
- [ ] Browser console shows no JavaScript errors
- [ ] Supabase database functions are deployed
- [ ] RLS policies allow anonymous access
- [ ] Session creation completes successfully
- [ ] Realtime subscriptions use correct channel naming

## Common Connection Issues

### Issue 1: Widget Shows "Connection Error"

**Symptoms:**
- Widget displays "Connection error" message
- Red error indicator on chat button
- Console shows WebSocket connection failures

**Console Error Patterns:**
```
WebSocket closed with code=1005
sessionId is undefined when setting up subscriptions
Channel subscription failed with CHANNEL_ERROR
Creating session with undefined sessionId
```

**Diagnostic Steps:**

1. **Check Session Creation**
   ```javascript
   // Open browser console and look for these logs
   console.log('Creating session for website...');
   console.log('✅ Session created successfully:', sessionId);
   ```

2. **Verify Session State**
   ```javascript
   // In browser console
   const store = window.__LIVESPARK_DEBUG_STORE__;
   console.log('Session State Check:', {
     sessionId: store.sessionId,
     sessionObject: store.session,
     isConsistent: store.sessionId === store.session?.id
   });
   ```

**Solutions:**

1. **Session Creation Race Condition**
   - **Root Cause**: Realtime subscriptions attempted before session creation
   - **Fix**: Ensure session creation happens in widget initialization
   - **Files**: `apps/widget/src/App.tsx`, `apps/widget/src/store/lightweight-chat-store.ts`

2. **Missing Database Functions**
   - **Check Function Exists**:
     ```sql
     SELECT proname FROM pg_proc WHERE proname = 'is_visitor_registered';
     ```
   - **Create Function** (if missing):
     ```sql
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

### Issue 2: "Unmatched Topic" Errors

**Symptoms:**
- Console shows "unmatched topic" errors
- WebSocket connections fail during channel subscription
- Realtime messaging doesn't work

**Console Error Pattern:**
```
Phoenix channel join failed: unmatched topic
Channel subscription failed for: session:abc-123-def
```

**Root Cause:**
Incorrect channel naming format for Supabase realtime subscriptions.

**Solution:**
Update channel naming format in both widget and dashboard:

**Before (Incorrect):**
```javascript
const channelName = `session:${sessionId}`;
```

**After (Correct):**
```javascript
const channelName = `chat-session-${sessionId}`;
```

**Files to Update:**
- `apps/widget/src/hooks/useRealtimeChat.ts`
- `apps/dashboard/src/store/chat-store.ts`

**Verification:**
```javascript
// Check console logs for correct channel naming
// Should see: "Creating channel: chat-session-[uuid]"
// Should NOT see: "Creating channel: session:[uuid]"
```

### Issue 3: RPC Function Not Found Errors

**Symptoms:**
- Console shows "Function not found" errors
- Widget fails during visitor registration
- Session creation fails

**Console Error Pattern:**
```
RPC call failed: function is_visitor_registered(text) does not exist
```

**Diagnostic Steps:**

1. **Check Database Function Deployment**
   ```bash
   pnpm supabase db inspect
   ```

2. **Test Function Manually**
   ```sql
   SELECT is_visitor_registered('test-visitor-id');
   ```

3. **Test RPC Call from Browser**
   ```javascript
   const { data, error } = await supabase.rpc('is_visitor_registered', {
     p_visitor_id: 'test-visitor-id'
   });
   console.log('RPC Test Result:', { data, error });
   ```

**Solution:**
Deploy missing database functions using migration:

```sql
-- Create migration file: add_visitor_validation_function.sql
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

### Issue 4: Session State Inconsistency

**Symptoms:**
- Session ID doesn't match session object ID
- Widget state becomes corrupted
- Random connection failures

**Diagnostic Check:**
```javascript
const store = window.__LIVESPARK_DEBUG_STORE__;
const isInconsistent = store.sessionId !== store.session?.id;
console.log('State Inconsistency Detected:', isInconsistent);
```

**Solution:**
Ensure atomic session state updates:

```typescript
// Implemented fix in lightweight-chat-store.ts
const updateSessionState = (session: ChatSession) => {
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

### Issue 5: Connection Drops and Reconnection Failures

**Symptoms:**
- Frequent WebSocket disconnections
- Failed reconnection attempts
- Widget gets stuck in "Reconnecting..." state

**Diagnostic Steps:**

1. **Check Reconnection Logic**
   ```javascript
   // Look for exponential backoff implementation
   const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
   ```

2. **Monitor Connection Attempts**
   ```javascript
   console.log('🔄 Connection attempt #' + attempt);
   console.log('⏱️ Waiting ' + delay + 'ms before retry');
   ```

**Solution:**
Verify enhanced reconnection logic is implemented:

```typescript
// Enhanced reconnection with validation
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

## Complete Connection Flow Verification

### Step 1: Widget Initialization
**Expected Console Output:**
```
🔧 Initializing LiveSpark widget...
✅ Configuration validated
✅ Supabase client initialized
```

**Verification:**
- Widget loads without errors
- Configuration object is valid
- Supabase URL and anon key are correct

### Step 2: Visitor Registration
**Expected Console Output:**
```
🔍 Checking visitor registration status...
📝 Creating visitor record...
✅ Visitor registered successfully
```

**Verification:**
```javascript
// Test RPC function
const { data, error } = await supabase.rpc('is_visitor_registered', {
  p_visitor_id: 'test-visitor-id'
});
console.log('Visitor check result:', data, error);
```

### Step 3: Session Creation
**Expected Console Output:**
```
🚀 Creating chat session...
✅ Session created successfully: abc-123-def-456
📋 Session state updated atomically
```

**Verification:**
```javascript
const store = window.__LIVESPARK_DEBUG_STORE__;
console.log('Session Verification:', {
  hasSession: !!store.session,
  hasSessionId: !!store.sessionId,
  idsMatch: store.sessionId === store.session?.id
});
```

### Step 4: Realtime Subscription
**Expected Console Output:**
```
🔗 Setting up realtime subscriptions...
🎯 Creating channel: chat-session-abc-123-def-456
📤 Sending join message to channel
📩 Received phx_reply: {status: "ok"}
✅ Channel successfully subscribed
```

**Verification:**
```javascript
// Check channel status
const channel = supabase.channel('test-connection');
channel.subscribe((status) => {
  console.log('Test channel status:', status);
  // Should show: SUBSCRIBED
});
```

### Step 5: Connection Success
**Expected Console Output:**
```
🔗 Channel status update: SUBSCRIBED
✅ Successfully connected to session: abc-123-def-456
🎉 Widget ready for real-time communication
```

**Verification:**
- Widget displays "Connected" status
- No error indicators visible
- Message sending/receiving works

## Database Troubleshooting

### Check RLS Policies
```sql
-- Verify RLS policies for anonymous users
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual
FROM pg_policies 
WHERE tablename IN ('chat_sessions', 'chat_messages', 'visitors');
```

### Check Realtime Publication
```sql
-- Verify tables are enabled for realtime
SELECT * FROM pg_publication_tables 
WHERE pubname = 'supabase_realtime';
```

### Test Database Permissions
```sql
-- Test anonymous user can create sessions
SET ROLE anon;
SELECT auth.uid(); -- Should return null for anonymous
INSERT INTO chat_sessions (website_id, visitor_name) 
VALUES ('test-website', 'Test Visitor');
```

## Performance Diagnostics

### Bundle Size Check
```bash
# Critical: Widget must be under 50KB
pnpm build:widget
ls -lh apps/widget/dist/widget.js

# Should show: < 50KB compressed
```

### Connection Performance
```javascript
// Monitor connection establishment time
const startTime = Date.now();
channel.subscribe((status) => {
  if (status === 'SUBSCRIBED') {
    const connectionTime = Date.now() - startTime;
    console.log(`✅ Connection established in ${connectionTime}ms`);
    // Should be < 2000ms
  }
});
```

## Error Recovery Testing

### Test RPC Error Handling
```javascript
// Simulate RPC failure
const testRPCRecovery = async () => {
  try {
    // This should trigger retry logic
    await supabase.rpc('non_existent_function');
  } catch (error) {
    console.log('RPC error handled gracefully:', error.message);
  }
};
```

### Test Connection Recovery
```javascript
// Test reconnection after network interruption
const testConnectionRecovery = () => {
  // Simulate network interruption
  supabase.realtime.disconnect();
  
  // Should automatically reconnect
  setTimeout(() => {
    console.log('Connection status:', store.connectionStatus);
    // Should show: "reconnecting" then "connected"
  }, 5000);
};
```

## Environment-Specific Issues

### Local Development
- **Port Conflicts**: Ensure widget runs on port 4005
- **CORS Issues**: Check Supabase allowed origins
- **Local Database**: Verify local Supabase is running

### Production Deployment
- **CDN Issues**: Verify widget is accessible from CDN
- **Environment Variables**: Check all keys are properly set
- **Rate Limiting**: Ensure production limits aren't exceeded

## Getting Help

If issues persist after following this guide:

1. **Check Recent Changes**: Review git commits for breaking changes
2. **Console Logs**: Capture complete browser console output
3. **Network Tab**: Check for failed HTTP/WebSocket requests
4. **Database Logs**: Check Supabase dashboard for database errors
5. **Bundle Analysis**: Verify no unexpected dependencies were added

## Success Criteria

A fully functional widget should demonstrate:

- ✅ Loads without console errors
- ✅ Shows "Connected" status within 2 seconds
- ✅ Messages send/receive in real-time (< 500ms)
- ✅ Typing indicators work bidirectionally
- ✅ Handles network interruptions gracefully
- ✅ Bundle size remains under 50KB
- ✅ No memory leaks or performance issues

## Related Documentation

- [CLAUDE.md](../../CLAUDE.md) - Main project documentation
- [WIDGET_CONNECTION_FIXES.md](../WIDGET_CONNECTION_FIXES.md) - Detailed fix documentation
- [REALTIME_FIX_SUMMARY.md](../../REALTIME_FIX_SUMMARY.md) - Channel naming fix details
- [WEBSOCKET_STABILITY_GUIDE.md](../WEBSOCKET_STABILITY_GUIDE.md) - WebSocket best practices