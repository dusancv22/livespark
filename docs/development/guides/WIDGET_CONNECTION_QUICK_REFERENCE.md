# Widget Connection Quick Reference

## 🚨 Common Connection Issues - Quick Fixes

### Issue: "Connection error" in Widget

**Quick Check:**
```bash
# Check console for these errors:
# ❌ "sessionId is undefined"
# ❌ "unmatched topic"
# ❌ "Function not found"
```

**Quick Fixes:**
1. **Missing Database Function**
   ```sql
   CREATE OR REPLACE FUNCTION is_visitor_registered(p_visitor_id text)
   RETURNS boolean AS $$
   BEGIN
     RETURN EXISTS (SELECT 1 FROM visitors WHERE id = p_visitor_id);
   END;
   $$ LANGUAGE plpgsql SECURITY DEFINER;
   ```

2. **Wrong Channel Format**
   ```javascript
   // ❌ Wrong: `session:${sessionId}`
   // ✅ Correct: `chat-session-${sessionId}`
   ```

3. **Session State Check**
   ```javascript
   const store = window.__LIVESPARK_DEBUG_STORE__;
   console.log(store.sessionId === store.session?.id); // Should be true
   ```

## 🔧 Quick Debugging Commands

### Browser Console (F12)
```javascript
// Check widget state
const store = window.__LIVESPARK_DEBUG_STORE__;
console.log('Widget Status:', {
  connected: store.connectionStatus,
  sessionId: store.sessionId,
  hasSession: !!store.session
});

// Test database function
await supabase.rpc('is_visitor_registered', { p_visitor_id: 'test' });

// Test channel connection
supabase.channel('test').subscribe(status => console.log(status));
```

### Terminal Commands
```bash
# Check bundle size (must be <50KB)
pnpm build:widget && ls -lh apps/widget/dist/widget.js

# Start development
pnpm dev

# Check database functions
pnpm supabase db inspect
```

## ✅ Success Indicators

**Good Console Output:**
```
✅ Configuration validated
✅ Session created successfully: abc-123...
✅ Successfully connected to session: abc-123...
🔗 Channel status update: SUBSCRIBED
```

**Good Widget Behavior:**
- Shows "Connected" (not "Connection error")
- Messages send/receive in real-time
- No errors in browser console
- Connection established within 2 seconds

## 📋 Quick Test Checklist

- [ ] Widget loads without console errors
- [ ] Connection status shows "Connected"
- [ ] Session ID is valid UUID format
- [ ] Real-time messaging works both ways
- [ ] Bundle size < 50KB
- [ ] No memory leaks

## 🔗 Full Documentation Links

- [Complete Troubleshooting Guide](../database/troubleshooting/WIDGET_CONNECTION_TROUBLESHOOTING.md)
- [Integration Testing Guide](../development/testing/WIDGET_INTEGRATION_TESTING.md)
- [Main Project Documentation](../../CLAUDE.md#debugging-tips)
- [Realtime Fix Summary](../../REALTIME_FIX_SUMMARY.md)

## 🆘 Emergency Recovery

If widget is completely broken:

1. **Reset local database:**
   ```bash
   pnpm supabase db reset
   ```

2. **Clear browser cache and reload**

3. **Check git status for uncommitted changes:**
   ```bash
   git status
   git diff
   ```

4. **Revert to last known working commit:**
   ```bash
   git checkout HEAD~1 -- apps/widget/
   ```

5. **Re-apply fixes if needed**

---

*Last updated: August 14, 2024 - All major connection issues resolved* ✅