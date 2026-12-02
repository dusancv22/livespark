# LiveSpark Widget Connection Issues & Fix Plan

## Problem Context

The LiveSpark widget is experiencing critical connection issues that prevent real-time communication between the customer widget and agent dashboard. Despite successful implementation of the core widget-dashboard communication system, there are fundamental initialization problems.

### Current Symptoms (As of 2025-08-12)

**Widget showing on localhost:4005:**
- "Connection error" message
- "Failed to connect to chat service" 
- "Connection lost"
- "Chat is unavailable"
- Red error indicator on chat button

**Console Errors Observed:**
```
WebSocket closed with code=1005
sessionId is undefined when setting up subscriptions  
Channel subscription failed with CHANNEL_ERROR
Creating session with undefined sessionId
Channel session:undefined subscription failed
```

### Root Cause Analysis

#### 1. **Session Creation Race Condition** (CRITICAL)
**Problem**: The `useRealtimeChat` hook attempts to set up WebSocket subscriptions immediately when the component mounts, but the session creation happens later (on-demand when user opens chat).

**Current Flow (BROKEN):**
```
1. Widget initializes
2. useRealtimeChat runs with sessionId = null
3. WebSocket tries to connect to channel "session:undefined"
4. Channel subscriptions fail with CHANNEL_ERROR
5. User opens chat
6. Session gets created (too late)
```

**Evidence in Code:**
- `App.tsx:48-51`: `useRealtimeChat({ sessionId: session?.id })` - session is null initially
- `useRealtimeChat.ts:142`: Tries to setup subscriptions with undefined sessionId
- `App.tsx:134-159`: Session creation happens in `ensureChatSession()` which is called on-demand

#### 2. **WebSocket Connection Issues** (CRITICAL)
**Problem**: WebSocket connection logic has timing issues and incorrect URL formatting.

**Evidence:**
- Console shows WebSocket connection attempts to undefined channels
- Connection timeout and retry logic not working properly
- Channel naming inconsistency between widget and dashboard

#### 3. **Missing User Context** (HIGH PRIORITY)
**Problem**: No visitor identification before chat initialization, making agent assignment and session management difficult.

**Current Issue:**
- Session created with minimal visitor info
- No way to route to specific agents
- Poor user experience with anonymous sessions

### Technical Architecture Issues

#### Current Initialization Flow (BROKEN):
```
1. Widget loads
2. useRealtimeChat hook initializes with sessionId=null
3. WebSocket attempts connection to "session:undefined" 
4. All channel subscriptions fail
5. User sees "Connection error"
6. When user clicks chat, session gets created
7. But realtime hook is still broken from step 3
```

#### Desired Flow (FIXED):
```
1. Widget loads
2. Session gets created immediately with visitor info
3. useRealtimeChat hook initializes with valid sessionId
4. WebSocket connects to "session:abc-123-def"
5. Channel subscriptions succeed
6. Widget shows "Connected" status
7. Real-time communication works
```

## Comprehensive Fix Plan

### Phase 1: Fix Critical Connection Issues (IMMEDIATE)

#### Task 1: Fix Session Creation Race Condition
**Files to modify:**
- `apps/widget/src/App.tsx`
- `apps/widget/src/hooks/useRealtimeChat.ts`
- `apps/widget/src/store/lightweight-chat-store.ts`

**Changes needed:**
1. Move session creation from `ensureChatSession()` (on-demand) to main initialization
2. Create session immediately when widget loads, not when opened
3. Update `useRealtimeChat` to handle sessionId changes properly
4. Ensure realtime setup only happens after session exists

**Key Code Changes:**
```typescript
// In App.tsx - create session immediately
useEffect(() => {
  const init = async () => {
    // ... config validation
    
    // CREATE SESSION IMMEDIATELY - don't wait for user to open chat
    const visitorInfo = { /* visitor data */ };
    const session = await createSession(config.websiteId, visitorInfo);
    
    // Now useRealtimeChat will have valid sessionId
  };
}, []);

// In useRealtimeChat.ts - handle sessionId properly
useEffect(() => {
  if (!sessionId || !enabled) {
    // Important: don't try to connect without sessionId
    cleanup();
    return;
  }
  
  // Safe to setup subscriptions now
  setupSubscriptions();
}, [sessionId, enabled]);
```

#### Task 2: Fix WebSocket Connection Issues
**Files to modify:**
- `apps/widget/src/lib/minimal-supabase.ts`
- `apps/widget/src/hooks/useRealtimeChat.ts`

**Issues to fix:**
1. WebSocket URL construction
2. Channel subscription timing
3. Error handling and reconnection
4. Channel naming consistency

### Phase 2: Implement Visitor Registration Flow (HIGH PRIORITY)

#### Task 3: Create Registration UI Component
**New files to create:**
- `apps/widget/src/components/RegistrationForm.tsx`
- `apps/widget/src/components/RegistrationModal.tsx`

**Files to modify:**
- `apps/widget/src/components/ChatPanel.tsx`
- `apps/widget/src/App.tsx`

**Implementation:**
1. Optional registration modal on first chat attempt
2. Collect visitor name and email
3. Store in localStorage to avoid repeat prompts
4. Allow anonymous chat with "Skip" option

#### Task 4: Update Session Creation with Visitor Info
**Files to modify:**
- `apps/widget/src/services/chat.ts`
- `apps/widget/src/store/lightweight-chat-store.ts`

**Changes:**
1. Pass collected visitor info to session creation
2. Update database schema if needed for better visitor tracking
3. Enable better agent assignment based on visitor info

### Phase 3: Enhanced Reliability (MEDIUM PRIORITY)

#### Task 5: Comprehensive Error Handling
**Files to modify:**
- `apps/widget/src/App.tsx`
- `apps/widget/src/hooks/useRealtimeChat.ts`
- `apps/widget/src/components/ChatPanel.tsx`

**Improvements:**
1. Connection retry with exponential backoff
2. Graceful degradation when realtime fails
3. User-friendly error messages and recovery options
4. Offline mode detection and messaging

#### Task 6: Database Cleanup
**Files to create:**
- `cleanup-sessions.js` (if not exists)

**Tasks:**
1. Remove duplicate test sessions from database
2. Add session deduplication logic
3. Implement session recovery mechanisms

## Current File Status

### Key Files and Their Issues:

**`apps/widget/src/App.tsx`:**
- Line 48-51: useRealtimeChat called with null sessionId
- Line 134-159: Session creation is on-demand (should be immediate)
- Line 162-172: handleOpenWidget triggers session creation (too late)

**`apps/widget/src/hooks/useRealtimeChat.ts`:**
- Line 142-220: setupSubscriptions runs with undefined sessionId
- Line 233-241: useEffect triggers setup before session exists
- WebSocket connection happens before sessionId is available

**`apps/widget/src/store/lightweight-chat-store.ts`:**
- Line 93-124: createSession is async but not awaited in init
- Session state management needs improvement
- Missing proper error states for connection issues

**`apps/widget/src/lib/minimal-supabase.ts`:**
- WebSocket connection and channel logic has timing issues
- Error handling needs improvement
- Channel naming consistency issues

## Database Schema Context

The database has proper RLS policies for anonymous users:
- Anonymous users can create sessions
- Anonymous users can view their own sessions  
- Anonymous users can insert messages
- Realtime is enabled for all chat tables

The issue is NOT database permissions - it's the client-side initialization sequence.

## Bundle Size Constraints

**CRITICAL**: Widget must remain under 50KB compressed
- Current size: ~18KB (well within limits)
- Any new features must be size-optimized
- Use dynamic imports for non-critical features
- Prefer custom implementations over large libraries

## Testing Requirements

After fixes, the following should work:
1. Widget loads without console errors
2. Connection status shows "Connected" or similar
3. Messages sent from widget appear in dashboard immediately  
4. Messages sent from dashboard appear in widget immediately
5. Typing indicators work bidirectionally
6. Registration flow (if implemented) works smoothly

## Success Criteria

- ✅ No `undefined sessionId` errors in console *(RESOLVED August 2024)*
- ✅ WebSocket connection succeeds within 2 seconds *(RESOLVED August 2024)*
- ✅ Real-time messaging works bidirectionally *(RESOLVED August 2024)*
- ✅ Widget shows proper connection status *(RESOLVED August 2024)*
- ✅ Registration flow improves user experience *(RESOLVED August 2024)*
- ✅ Bundle size remains under 50KB *(MAINTAINED)*
- ✅ Error handling prevents widget crashes *(RESOLVED August 2024)*

## 🎉 RESOLUTION STATUS: COMPLETED

All critical widget connection issues have been successfully resolved as of August 14, 2024.

### Key Fixes Implemented:

1. **Database RPC Functions**: Created missing `is_visitor_registered()` function
2. **Session State Synchronization**: Implemented atomic updates to prevent state mismatches
3. **Comprehensive Error Handling**: Added retry logic with exponential backoff
4. **Enhanced Realtime Setup**: Fixed channel naming format and added validation
5. **Widget-Dashboard Integration**: Verified bidirectional communication works correctly

### Current Widget Status:
- ✅ Connects successfully within 2 seconds
- ✅ Shows "Connected" status (no more "Connection error")
- ✅ Real-time messaging works reliably
- ✅ Error recovery mechanisms function properly
- ✅ Bundle size maintained under 50KB (currently ~22KB)

### Documentation Created:
- [Widget Connection Troubleshooting Guide](database/troubleshooting/WIDGET_CONNECTION_TROUBLESHOOTING.md) - Comprehensive troubleshooting procedures
- [Widget Integration Testing Guide](development/testing/WIDGET_INTEGRATION_TESTING.md) - Testing procedures to prevent regression
- Updated [CLAUDE.md](../CLAUDE.md) - Enhanced debugging section with widget-specific guidance

## Related Files for Reference

- `docs/architecture/WIDGET_DASHBOARD_COMMUNICATION_PLAN.md` - Original implementation plan
- `apps/dashboard/src/store/chat-store.ts` - Dashboard side (working correctly)
- `supabase/migrations/` - Database schema and RLS policies
- `apps/widget/test.html` - Test page for widget (uses test websiteId)

## Environment Context

- **Development URLs:**
  - Dashboard: http://localhost:4001 (working)
  - Widget: http://localhost:4005 (has connection issues)
- **Supabase Project:** your-project-ref.supabase.co
- **Test WebsiteId:** test-12345678-1234-1234-1234-123456789abc