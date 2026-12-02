# Widget Integration Testing Guide

## Overview

This guide provides comprehensive testing procedures to verify the widget connection fixes are working correctly and to prevent regression of the connection issues resolved in August 2024.

## Pre-Test Setup

### 1. Environment Verification
```bash
# Ensure all services are running
pnpm dev  # Starts both widget and dashboard

# Verify services are accessible
curl http://localhost:4005  # Widget
curl http://localhost:4001  # Dashboard
```

### 2. Database Function Verification
```sql
-- Connect to your Supabase database
-- Verify required functions exist
SELECT proname, proargnames, prosrc 
FROM pg_proc 
WHERE proname = 'is_visitor_registered';
```

Expected result: Function should exist and return visitor registration status.

### 3. Test Data Preparation
```sql
-- Clean up any test sessions (optional)
DELETE FROM chat_messages WHERE session_id LIKE 'test-%';
DELETE FROM chat_sessions WHERE id LIKE 'test-%';
DELETE FROM visitors WHERE id LIKE 'test-%';
```

## Core Connection Tests

### Test 1: Basic Widget Load and Connection

**Objective**: Verify widget loads and establishes connection successfully.

**Steps**:
1. Open `http://localhost:4005` in browser
2. Open browser developer tools (F12)
3. Watch console output during widget load

**Expected Results**:
```
✅ Configuration validated
✅ Supabase client initialized  
✅ Visitor registered successfully
✅ Session created successfully: [session-id]
✅ Successfully connected to session: [session-id]
```

**Pass Criteria**:
- [ ] No console errors during load
- [ ] Widget shows "Connected" status (not "Connection error")
- [ ] Session ID is valid UUID format
- [ ] Connection established within 2 seconds

**Fail Criteria**:
- [ ] Console shows `sessionId is undefined`
- [ ] Console shows `unmatched topic` errors
- [ ] Widget displays "Connection error"
- [ ] Connection takes longer than 5 seconds

### Test 2: Session State Consistency

**Objective**: Verify session state remains consistent throughout connection process.

**Steps**:
1. Load widget and wait for connection
2. Open browser console
3. Run session consistency check:

```javascript
const store = window.__LIVESPARK_DEBUG_STORE__;
console.log('Session Consistency Check:', {
  hasSession: !!store.session,
  hasSessionId: !!store.sessionId,
  sessionIdFormat: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(store.sessionId),
  idsMatch: store.sessionId === store.session?.id,
  sessionStatus: store.session?.status
});
```

**Expected Results**:
```javascript
{
  hasSession: true,
  hasSessionId: true,
  sessionIdFormat: true,
  idsMatch: true,
  sessionStatus: 'active'
}
```

**Pass Criteria**:
- [ ] All values return `true`
- [ ] Session ID matches session object ID
- [ ] Session status is 'active'

### Test 3: Database Function Integration

**Objective**: Verify RPC functions work correctly from widget.

**Steps**:
1. Open browser console on widget page
2. Test visitor registration function:

```javascript
// Test RPC call directly
const testVisitorRegistration = async () => {
  const testVisitorId = 'test-visitor-' + Date.now();
  
  try {
    // Test function exists and works
    const { data, error } = await supabase.rpc('is_visitor_registered', {
      p_visitor_id: testVisitorId
    });
    
    console.log('RPC Test Results:', {
      success: !error,
      data: data,
      error: error
    });
    
    return !error;
  } catch (err) {
    console.error('RPC Test Failed:', err);
    return false;
  }
};

await testVisitorRegistration();
```

**Expected Results**:
```javascript
{
  success: true,
  data: false, // Visitor doesn't exist yet
  error: null
}
```

**Pass Criteria**:
- [ ] RPC call completes without errors
- [ ] Function returns boolean result
- [ ] No "Function not found" errors

### Test 4: Realtime Channel Subscription

**Objective**: Verify realtime subscriptions use correct channel naming.

**Steps**:
1. Load widget and establish connection
2. Monitor console for channel creation logs
3. Verify channel naming format

**Expected Console Output**:
```
🎯 Creating channel: chat-session-[session-id]
📤 Sending join message to channel: chat-session-[session-id]
📩 Received phx_reply: {status: "ok"}
✅ Channel successfully subscribed
```

**Pass Criteria**:
- [ ] Channel name uses `chat-session-` prefix (not `session:`)
- [ ] Channel subscription succeeds (status: "ok")
- [ ] No "unmatched topic" errors

**Manual Channel Test**:
```javascript
// Test channel creation manually
const testChannel = supabase.channel('test-widget-channel');
testChannel.subscribe((status) => {
  console.log('Test channel status:', status);
});

// Should show: SUBSCRIBED
```

## Error Handling Tests

### Test 5: RPC Error Recovery

**Objective**: Verify error handling and retry logic for RPC failures.

**Steps**:
1. Load widget
2. Simulate RPC failure in console:

```javascript
// Override RPC to simulate failures
const originalRpc = supabase.rpc;
let callCount = 0;

supabase.rpc = function(funcName, params) {
  callCount++;
  if (callCount <= 2) {
    // Fail first 2 calls
    return Promise.reject(new Error('Simulated RPC failure'));
  }
  // Succeed on 3rd call
  return originalRpc.call(this, funcName, params);
};

// Test retry mechanism
const testRetryLogic = async () => {
  try {
    const result = await supabase.rpc('is_visitor_registered', {
      p_visitor_id: 'test-visitor'
    });
    console.log('✅ Retry logic worked, call succeeded on attempt:', callCount);
  } catch (error) {
    console.log('❌ Retry logic failed:', error.message);
  }
};

await testRetryLogic();

// Restore original function
supabase.rpc = originalRpc;
```

**Expected Results**:
- RPC call should eventually succeed after retries
- Console should show retry attempts with delays
- No infinite retry loops

**Pass Criteria**:
- [ ] Failed RPC calls trigger retry logic
- [ ] Exponential backoff delays are applied
- [ ] Eventually succeeds or fails gracefully

### Test 6: Connection Recovery

**Objective**: Verify reconnection logic handles network interruptions.

**Steps**:
1. Establish widget connection
2. Simulate network interruption:

```javascript
// Disconnect WebSocket
supabase.realtime.disconnect();

// Monitor reconnection
const monitorReconnection = () => {
  const store = window.__LIVESPARK_DEBUG_STORE__;
  console.log('Connection Status:', store.connectionStatus);
  
  // Check again in 2 seconds
  setTimeout(monitorReconnection, 2000);
};

monitorReconnection();
```

**Expected Behavior**:
1. Connection status changes to "disconnected"
2. Widget shows "Reconnecting..." message
3. Automatic reconnection attempts begin
4. Connection re-establishes within 30 seconds

**Pass Criteria**:
- [ ] Disconnection is detected
- [ ] Reconnection attempts are made
- [ ] Connection is restored automatically
- [ ] Widget returns to "Connected" state

## Real-time Communication Tests

### Test 7: Widget to Dashboard Messaging

**Objective**: Verify messages sent from widget appear in dashboard.

**Prerequisites**: Dashboard must be running and connected to same session.

**Steps**:
1. Open widget (`localhost:4005`) and dashboard (`localhost:4001`)
2. Accept chat in dashboard to connect to same session
3. Send message from widget
4. Verify message appears in dashboard within 500ms

**Pass Criteria**:
- [ ] Message appears in dashboard immediately
- [ ] Message content matches exactly
- [ ] Timestamp is current
- [ ] No console errors in either app

### Test 8: Dashboard to Widget Messaging

**Objective**: Verify messages sent from dashboard appear in widget.

**Steps**:
1. Ensure both widget and dashboard are connected
2. Send message from dashboard
3. Verify message appears in widget within 500ms

**Pass Criteria**:
- [ ] Message appears in widget immediately
- [ ] Message formatting is correct
- [ ] Sender identification is accurate

### Test 9: Typing Indicators

**Objective**: Verify typing indicators work bidirectionally.

**Steps**:
1. Connect widget and dashboard to same session
2. Start typing in widget message input
3. Verify typing indicator appears in dashboard
4. Stop typing and verify indicator disappears
5. Repeat test in opposite direction

**Pass Criteria**:
- [ ] Typing indicator appears within 200ms
- [ ] Indicator shows correct user identification
- [ ] Indicator disappears when typing stops
- [ ] Works in both directions

## Performance Tests

### Test 10: Bundle Size Verification

**Objective**: Ensure widget remains under 50KB limit.

**Steps**:
```bash
# Build widget for production
pnpm build:widget

# Check bundle size
ls -lh apps/widget/dist/widget.js

# Or use analysis tool
pnpm analyze:widget
```

**Expected Result**: Bundle size < 50KB compressed

**Pass Criteria**:
- [ ] Bundle size is under 50KB
- [ ] No unnecessary dependencies included
- [ ] Build completes without warnings

### Test 11: Connection Performance

**Objective**: Verify connection establishes quickly.

**Steps**:
1. Clear browser cache and reload widget
2. Measure time from page load to "Connected" status:

```javascript
const performanceTest = () => {
  const startTime = performance.now();
  
  const checkConnection = () => {
    const store = window.__LIVESPARK_DEBUG_STORE__;
    if (store.connectionStatus === 'connected') {
      const connectionTime = performance.now() - startTime;
      console.log(`✅ Connection established in ${connectionTime.toFixed(2)}ms`);
    } else {
      setTimeout(checkConnection, 50);
    }
  };
  
  checkConnection();
};

performanceTest();
```

**Pass Criteria**:
- [ ] Connection established in < 2000ms
- [ ] No performance warnings in console
- [ ] Memory usage remains stable

### Test 12: Memory Leak Testing

**Objective**: Verify no memory leaks during extended use.

**Steps**:
1. Open browser dev tools Performance tab
2. Start recording
3. Open/close widget multiple times
4. Send several messages
5. Let widget run for 5 minutes
6. Stop recording and analyze

**Pass Criteria**:
- [ ] Memory usage remains stable
- [ ] No growing heap size
- [ ] Event listeners are properly cleaned up

## Regression Prevention Tests

### Test 13: Session State Race Condition

**Objective**: Ensure session state race conditions don't reoccur.

**Steps**:
1. Modify widget code to delay session creation:

```javascript
// Temporary test modification in App.tsx
const delayedSessionCreation = async () => {
  console.log('Testing race condition prevention...');
  
  // Attempt to setup realtime before session exists
  const realtimeHook = useRealtimeChat({ sessionId: null });
  
  // Wait 1 second, then create session
  setTimeout(async () => {
    await createChatSession();
  }, 1000);
};
```

2. Monitor console for proper handling

**Expected Behavior**:
- Realtime setup should wait for valid session ID
- No "undefined sessionId" errors
- Connection succeeds after session creation

**Pass Criteria**:
- [ ] No race condition errors
- [ ] Proper sequencing maintained
- [ ] Connection succeeds eventually

### Test 14: Channel Naming Regression

**Objective**: Ensure channel naming format remains correct.

**Steps**:
1. Monitor WebSocket traffic in Network tab
2. Look for channel join messages
3. Verify format matches `chat-session-[uuid]`

**Pass Criteria**:
- [ ] Channel names use correct format
- [ ] No legacy `session:` format present
- [ ] All subscriptions succeed

## Automated Test Suite

### Integration Test Script

Create this test file for automation:

```javascript
// test-widget-integration.js
const testSuite = {
  async runAllTests() {
    const results = {};
    
    results.basicConnection = await this.testBasicConnection();
    results.sessionState = await this.testSessionState();
    results.rpcFunctions = await this.testRpcFunctions();
    results.realtimeSubscription = await this.testRealtimeSubscription();
    results.errorRecovery = await this.testErrorRecovery();
    
    this.reportResults(results);
    return results;
  },
  
  async testBasicConnection() {
    // Implementation for basic connection test
  },
  
  // ... other test implementations
  
  reportResults(results) {
    console.log('🧪 Widget Integration Test Results:');
    Object.entries(results).forEach(([test, result]) => {
      const status = result.passed ? '✅' : '❌';
      console.log(`${status} ${test}: ${result.message}`);
    });
  }
};

// Run tests
testSuite.runAllTests();
```

## Continuous Integration

### Pre-commit Tests
```bash
# Add to package.json scripts
"test:widget-connection": "node scripts/test-widget-integration.js",
"test:bundle-size": "node scripts/check-bundle-size.js"
```

### CI Pipeline Integration
```yaml
# .github/workflows/widget-tests.yml
- name: Test Widget Connection
  run: pnpm test:widget-connection
  
- name: Verify Bundle Size
  run: pnpm test:bundle-size
```

## Test Results Documentation

After running tests, document results in format:

```markdown
## Test Run Results - [Date]

### Environment
- Browser: Chrome 120.0.0
- Widget Version: 1.2.0
- Database: Supabase Cloud

### Test Results
- ✅ Basic Connection: Passed (1.2s connection time)
- ✅ Session State: Passed (consistent state maintained)
- ✅ RPC Functions: Passed (all functions accessible)
- ✅ Realtime Subscription: Passed (correct channel naming)
- ✅ Error Recovery: Passed (retry logic working)
- ✅ Bundle Size: Passed (47KB < 50KB limit)

### Issues Found
None

### Recommendations
Continue monitoring connection performance in production.
```

## Related Documentation

- [WIDGET_CONNECTION_TROUBLESHOOTING.md](../database/troubleshooting/WIDGET_CONNECTION_TROUBLESHOOTING.md) - Detailed troubleshooting guide
- [CLAUDE.md](../../CLAUDE.md) - Project documentation and debugging tips
- [TESTING.md](./TESTING.md) - General testing guidelines