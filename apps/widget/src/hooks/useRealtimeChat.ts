import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { supabase, withRetry, getHumanReadableError, isRetryableError } from '../lib/supabase-client';
import { useChatStore, chatStore } from '../store/lightweight-chat-store';
import type { ChatMessage, ChatSession, ConnectionStatus } from '../services/chat';
import type { RealtimeChannel } from '@supabase/supabase-js';

// UUID validation regex
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface UseRealtimeChatOptions {
  sessionId: string | null;
  enabled?: boolean;
}

interface UseRealtimeChatReturn {
  isConnected: boolean;
  connectionStatus: ConnectionStatus;
  isTyping: boolean;
  agentTyping: boolean;
  connectionError: string | null;
  reconnectAttempts: number;
  isReconnecting: boolean;
  sendTypingIndicator: (isTyping: boolean) => void;
  reconnect: () => void;
  cleanup: () => void;
}

/**
 * Validates session ID format and database existence
 */
const validateSessionForSubscription = async (sessionId: string): Promise<{
  isValid: boolean;
  error?: string;
}> => {
  // Validate UUID format first
  if (!UUID_REGEX.test(sessionId)) {
    console.error('❌ Invalid session ID format:', sessionId);
    return {
      isValid: false,
      error: 'Invalid session ID format'
    };
  }
  
  try {
    console.log('🔍 Validating session for subscription:', sessionId);
    
    // Check if session exists and is active in database
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('id, status, created_at')
      .eq('id', sessionId)
      .single();
      
    if (error) {
      console.error('❌ Session validation query failed:', error);
      return {
        isValid: false,
        error: 'Session not found or inaccessible'
      };
    }
    
    if (!data) {
      console.error('❌ Session not found in database:', sessionId);
      return {
        isValid: false,
        error: 'Session does not exist'
      };
    }
    
    // Check if session is closed
    if (data.status === 'closed') {
      console.error('❌ Session is closed:', sessionId);
      return {
        isValid: false,
        error: 'Session is no longer active'
      };
    }
    
    // Check if session is too old (older than 24 hours)
    const sessionAge = Date.now() - new Date(data.created_at).getTime();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    
    if (sessionAge > maxAge) {
      console.warn('⚠️ Session is very old:', {
        sessionId,
        ageHours: Math.round(sessionAge / (60 * 60 * 1000))
      });
      // Don't fail for old sessions, just warn
    }
    
    console.log('✅ Session validation passed:', {
      sessionId: sessionId.substring(0, 8) + '...',
      status: data.status,
      ageHours: Math.round(sessionAge / (60 * 60 * 1000))
    });
    
    return { isValid: true };
    
  } catch (error) {
    console.error('❌ Session validation error:', error);
    return {
      isValid: false,
      error: getHumanReadableError(error)
    };
  }
};

export function useRealtimeChat(options: UseRealtimeChatOptions): UseRealtimeChatReturn {
  const { sessionId, enabled = true } = options;
  
  // Store state and actions
  const store = useChatStore();
  const {
    addMessage,
    updateMessage,
    setConnectionStatus,
    setAgentTyping,
    setError,
    isTyping,
    agentTyping,
    connectionStatus
  } = store;

  // Local state
  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  const [isReconnecting, setIsReconnecting] = useState(false);
  
  const channelRef = useRef<RealtimeChannel | null>(null);
  const typingTimeoutRef = useRef<number>();
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const maxReconnectAttempts = 5;

  // Enhanced cleanup with comprehensive connection state management
  const cleanup = useCallback(() => {
    console.log('🧹 Cleaning up realtime subscriptions for session:', sessionId?.substring(0, 8) + '...');
    
    // Clear reconnection timeout
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    // Clean up channel subscription with retry for robustness
    if (channelRef.current) {
      try {
        console.log('🔌 Unsubscribing from channel...');
        
        // Attempt graceful unsubscribe first
        channelRef.current.unsubscribe();
        
        // Then remove from Supabase client
        supabase.removeChannel(channelRef.current);
        
        console.log('✅ Channel cleanup successful');
      } catch (error) {
        console.warn('⚠️ Error during channel cleanup (non-critical):', error);
      } finally {
        channelRef.current = null;
      }
    }
    
    // Clear typing indicator timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = undefined;
    }

    // Reset connection state
    setIsConnected(false);
    setIsReconnecting(false);
    setAgentTyping(false);
    setConnectionError(null);
    
    console.log('✅ Cleanup completed for session:', sessionId?.substring(0, 8) + '...');
  }, [sessionId]);

  // Enhanced typing indicator with comprehensive validation
  const sendTypingIndicator = useCallback(async (typing: boolean) => {
    if (!sessionId || !channelRef.current || !isConnected) {
      console.log('⌨️ Cannot send typing indicator: missing requirements', {
        hasSessionId: !!sessionId,
        hasChannel: !!channelRef.current,
        isConnected
      });
      return;
    }

    // Validate session before broadcasting
    try {
      const validation = await validateSessionForSubscription(sessionId);
      if (!validation.isValid) {
        console.warn('⌨️ Cannot send typing indicator: session validation failed:', validation.error);
        return;
      }
    } catch (error) {
      console.warn('⌨️ Session validation failed for typing indicator:', error);
      return; // Don't send if we can't validate
    }

    try {
      console.log(`⌨️ Sending typing indicator: ${typing}`);
      
      await withRetry(
        async () => {
          if (!channelRef.current) {
            throw new Error('Channel disconnected during typing indicator');
          }
          
          return await channelRef.current.send({
            type: 'broadcast',
            event: 'typing',
            payload: {
              session_id: sessionId,
              sender_type: 'visitor',
              is_typing: typing,
              timestamp: new Date().toISOString(),
              sender_id: 'visitor' // Add sender identification
            }
          });
        },
        2,
        500,
        1.5,
        'typing indicator'
      );
      
      console.log(`✅ Typing indicator sent successfully: ${typing}`);
      
    } catch (error) {
      console.error('❌ Failed to send typing indicator:', error);
      // Don't throw error - typing is not critical
    }
  }, [sessionId, isConnected]);

  // Enhanced message handling with validation
  const handleNewMessage = useCallback((payload: any) => {
    console.log('📨 New message received:', {
      event: payload.eventType,
      table: payload.table,
      hasNew: !!payload.new,
      sessionId: payload.new?.session_id?.substring(0, 8) + '...' || 'none'
    });
    
    if (!payload.new) {
      console.warn('⚠️ Message payload missing .new property');
      return;
    }
    
    const message = payload.new as ChatMessage;
    
    // Validate message structure
    if (!message.id || !message.content || !message.sender_type || !message.session_id) {
      console.warn('⚠️ Incomplete message structure:', message);
      return;
    }
    
    // Verify message belongs to current session
    const currentState = chatStore.getState();
    if (message.session_id !== currentState.sessionId) {
      console.warn('⚠️ Message received for different session:', {
        messageSessionId: message.session_id,
        currentSessionId: currentState.sessionId
      });
      return;
    }
    
    console.log('✅ Processing valid message:', {
      messageId: message.id.substring(0, 8) + '...',
      senderType: message.sender_type,
      contentLength: message.content.length
    });
    
    // Only add messages from agents (visitor messages are added optimistically)
    if (message.sender_type === 'agent') {
      addMessage(message);
      console.log('📥 Added agent message to store');
    } else {
      // Update optimistic messages with real data from server
      updateMessage(message.id, message);
      console.log('🔄 Updated optimistic visitor message');
    }
  }, [addMessage, updateMessage]);

  // Enhanced session update handling with validation
  const handleSessionUpdate = useCallback((payload: any) => {
    console.log('🎯 Session update received:', {
      event: payload.eventType,
      table: payload.table,
      hasNew: !!payload.new,
      sessionId: payload.new?.id?.substring(0, 8) + '...' || 'none'
    });
    
    if (!payload.new) {
      console.warn('⚠️ Session update payload missing .new property');
      return;
    }
    
    const session = payload.new as ChatSession;
    
    // Validate session update structure
    if (!session.id || !session.status) {
      console.warn('⚠️ Incomplete session update structure:', session);
      return;
    }
    
    // Verify session update is for current session
    const currentState = chatStore.getState();
    if (session.id !== currentState.sessionId) {
      console.warn('⚠️ Session update received for different session:', {
        updateSessionId: session.id,
        currentSessionId: currentState.sessionId
      });
      return;
    }
    
    console.log('✅ Processing valid session update:', {
      sessionId: session.id.substring(0, 8) + '...',
      status: session.status,
      oldStatus: currentState.session?.status
    });
    
    // Handle session closure
    if (session.status === 'closed') {
      console.log('🔴 Session was closed, cleaning up subscriptions...');
      setConnectionStatus('disconnected');
      cleanup();
      return;
    }
    
    // Update local session state when session changes (e.g., becomes 'active')
    const { updateSession } = store;
    updateSession(session);
    
    console.log('🎯 Session state updated successfully');
  }, [store, cleanup, setConnectionStatus]);

  // Enhanced typing indicator handling with validation
  const handleTypingIndicator = useCallback((payload: any) => {
    console.log('⌨️ Typing indicator received:', {
      hasPayload: !!payload.payload,
      senderType: payload.payload?.sender_type,
      sessionMatch: payload.payload?.session_id === sessionId
    });
    
    const typingData = payload.payload;
    
    // Validate typing data structure
    if (!typingData || typeof typingData !== 'object') {
      console.warn('⚠️ Invalid typing indicator payload structure');
      return;
    }
    
    // Validate required fields
    if (!typingData.session_id || 
        !typingData.sender_type || 
        typeof typingData.is_typing !== 'boolean') {
      console.warn('⚠️ Incomplete typing indicator data:', typingData);
      return;
    }
    
    // Only process typing indicators from agents for current session
    if (typingData.sender_type !== 'agent' || typingData.session_id !== sessionId) {
      console.log('🔄 Ignoring typing indicator:', {
        reason: typingData.sender_type !== 'agent' ? 'not from agent' : 'wrong session',
        senderType: typingData.sender_type,
        sessionMatch: typingData.session_id === sessionId
      });
      return;
    }
    
    // Verify session still matches current state
    const currentState = chatStore.getState();
    if (currentState.sessionId !== sessionId) {
      console.warn('⚠️ Typing indicator for outdated session, ignoring');
      return;
    }
    
    console.log(`⌨️ Processing agent typing indicator: ${typingData.is_typing}`);
    
    setAgentTyping(typingData.is_typing);
    
    // Clear typing indicator after timeout when typing starts
    if (typingData.is_typing) {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      
      typingTimeoutRef.current = window.setTimeout(() => {
        console.log('⌨️ Auto-clearing typing indicator after timeout');
        setAgentTyping(false);
      }, 3000); // 3 second timeout
    } else {
      // Typing stopped, clear timeout
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = undefined;
      }
    }
  }, [sessionId, setAgentTyping]);

  // Enhanced connection recovery logic
  const handleConnectionError = useCallback((error: any, _isInitialConnection = false) => {
    const errorMessage = getHumanReadableError(error);
    console.error('❌ Realtime connection error:', errorMessage);
    
    setConnectionError(errorMessage);
    setIsConnected(false);
    setConnectionStatus('error');
    setError(errorMessage);
    
    // Don't auto-reconnect if we're at max attempts or error is not retryable
    if (reconnectAttempts >= maxReconnectAttempts || !isRetryableError(error)) {
      console.error(`❌ Max reconnection attempts reached or non-retryable error`);
      setIsReconnecting(false);
      return;
    }
    
    // Implement exponential backoff reconnection
    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
    console.log(`🔄 Scheduling reconnection attempt ${reconnectAttempts + 1}/${maxReconnectAttempts} in ${delay}ms`);
    
    setIsReconnecting(true);
    
    reconnectTimeoutRef.current = setTimeout(async () => {
      try {
        setReconnectAttempts(prev => prev + 1);
        await setupSubscriptions();
      } catch (reconnectError) {
        handleConnectionError(reconnectError, false);
      }
    }, delay);
  }, [reconnectAttempts, maxReconnectAttempts, setConnectionStatus, setError]);

  // Enhanced subscription setup with comprehensive validation and error handling
  const setupSubscriptions = useCallback(async () => {
    if (!sessionId || !enabled) {
      console.log('⚠️ Skipping subscription setup:', {
        hasSessionId: !!sessionId,
        enabled,
        sessionIdType: typeof sessionId
      });
      return;
    }

    // Comprehensive session validation before creating subscription
    console.log('🔍 Validating session before subscription setup...');
    
    try {
      const validation = await validateSessionForSubscription(sessionId);
      
      if (!validation.isValid) {
        const errorMessage = `Invalid session: ${validation.error || 'Unknown validation error'}`;
        console.error('❌ Session validation failed:', errorMessage);
        
        setConnectionError(errorMessage);
        setConnectionStatus('error');
        setError('Invalid session. Please refresh and try again.');
        
        return;
      }
      
      console.log('✅ Session validation passed, proceeding with subscription setup');
      
    } catch (validationError) {
      console.error('❌ Session validation threw error:', validationError);
      const errorMessage = getHumanReadableError(validationError);
      
      setConnectionError(errorMessage);
      setConnectionStatus('error');
      setError('Session validation failed. Please refresh and try again.');
      
      return;
    }

    try {
      console.log(`🔗 Setting up realtime subscriptions for validated session: ${sessionId.substring(0, 8)}...`);
      
      // Set connecting status
      setConnectionStatus('connecting');
      setConnectionError(null);
      setIsReconnecting(false);
      
      // Clean up any existing subscriptions
      cleanup();

      // Hand the visitor's current session token to Realtime before joining. supabase-js
      // refreshes it in the background after sign-in, and a channel that joins first is
      // treated as the plain anon role, which row-level security gives no chat rows.
      await supabase.realtime.setAuth();

      // Create and configure channel with enhanced configuration
      const channelName = `chat-session-${sessionId}`;
      const channel = supabase.channel(channelName, {
        config: {
          presence: {
            key: `visitor-${Date.now()}` // Unique presence key
          },
          broadcast: {
            self: false // Don't receive our own broadcasts
          }
        }
      });
      
      console.log('📡 Configuring message subscription...');
      
      // Add postgres changes subscription for messages with validation
      channel.on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `session_id=eq.${sessionId}`
      }, (payload) => {
        try {
          console.log('📨 Raw message payload received:', payload);
          
          // Validate payload structure
          if (!payload.new || typeof payload.new !== 'object') {
            console.warn('⚠️ Invalid message payload structure:', payload);
            return;
          }
          
          // Double-check session ID matches
          if (payload.new.session_id !== sessionId) {
            console.warn('⚠️ Received message for different session:', {
              expected: sessionId,
              received: payload.new.session_id
            });
            return;
          }
          
          handleNewMessage(payload);
        } catch (error) {
          console.error('❌ Error handling new message:', error);
        }
      });
      
      console.log('🎯 Configuring session update subscription...');
      
      // Add postgres changes subscription for session updates
      channel.on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'chat_sessions',
        filter: `id=eq.${sessionId}`
      }, (payload) => {
        try {
          console.log('🎯 Session update payload received:', payload);
          
          // Validate payload
          if (!payload.new || payload.new.id !== sessionId) {
            console.warn('⚠️ Invalid session update payload:', payload);
            return;
          }
          
          handleSessionUpdate(payload);
        } catch (error) {
          console.error('❌ Error handling session update:', error);
        }
      });
      
      console.log('⌨️ Configuring typing indicator subscription...');
      
      // Add broadcast subscription for typing indicators with filtering
      channel.on('broadcast', {
        event: 'typing'
      }, (payload) => {
        try {
          console.log('⌨️ Typing indicator payload received:', payload);
          
          // Validate typing payload
          const typingData = payload.payload;
          if (!typingData || 
              typingData.session_id !== sessionId || 
              typingData.sender_type === 'visitor') {
            // Ignore our own typing indicators or invalid payloads
            return;
          }
          
          handleTypingIndicator(payload);
        } catch (error) {
          console.error('❌ Error handling typing indicator:', error);
        }
      });
      
      console.log('🔌 Subscribing to channel...');
      
      // Subscribe with enhanced status handling and validation
      channel.subscribe(async (status, err) => {
        console.log(`🔗 Channel status update: ${status}`, {
          error: err || 'none',
          sessionId: sessionId.substring(0, 8) + '...',
          timestamp: new Date().toISOString()
        });
        
        switch (status) {
          case 'SUBSCRIBED':
            // Verify subscription is still for the current session
            const currentState = chatStore.getState();
            if (currentState.sessionId !== sessionId) {
              console.warn('⚠️ Subscription succeeded but session ID changed, cleaning up...');
              cleanup();
              return;
            }
            
            setIsConnected(true);
            setConnectionStatus('connected');
            setConnectionError(null);
            setError(null);
            setReconnectAttempts(0);
            setIsReconnecting(false);
            
            console.log(`✅ Successfully subscribed to session: ${sessionId.substring(0, 8)}...`);
            break;
            
          case 'CHANNEL_ERROR':
            const channelError = err || new Error('Channel subscription failed');
            console.error('❌ Channel subscription error:', channelError);
            handleConnectionError(channelError, false);
            break;
            
          case 'CLOSED':
            console.log('🔄 Channel closed, checking connection state...');
            
            if (isConnected) {
              // Only treat as error if we were previously connected
              const disconnectionError = new Error('Real-time connection lost');
              handleConnectionError(disconnectionError, false);
            } else {
              setConnectionStatus('disconnected');
            }
            break;
            
          case 'TIMED_OUT':
            const timeoutError = new Error('Real-time connection timed out');
            console.error('❌ Channel subscription timed out');
            handleConnectionError(timeoutError, false);
            break;
            
          default:
            console.log(`ℹ️ Channel status: ${status}`);
        }
      });
      
      // Store channel reference
      channelRef.current = channel;
      
      console.log('🎉 Subscription setup completed successfully');

    } catch (error) {
      console.error('❌ Critical error during subscription setup:', error);
      const errorMessage = getHumanReadableError(error);
      
      setConnectionStatus('error');
      setConnectionError(errorMessage);
      setError('Failed to establish real-time connection. Please refresh and try again.');
      
      // Don't call handleConnectionError here to avoid infinite recursion
    }
  }, [sessionId, enabled]);

  // Enhanced manual reconnect function with validation
  const reconnect = useCallback(async () => {
    console.log('🔄 Manual reconnection triggered for session:', sessionId?.substring(0, 8) + '...');
    
    // Validate session exists before attempting reconnect
    if (!sessionId) {
      console.error('❌ Cannot reconnect: no session ID');
      setError('No active session to reconnect. Please refresh the page.');
      return;
    }
    
    // Pre-validate session before reconnecting
    try {
      console.log('🔍 Validating session before manual reconnect...');
      const validation = await validateSessionForSubscription(sessionId);
      
      if (!validation.isValid) {
        console.error('❌ Manual reconnect failed: invalid session:', validation.error);
        setConnectionError(`Reconnection failed: ${validation.error}`);
        setError('Session is no longer valid. Please refresh and try again.');
        setConnectionStatus('error');
        return;
      }
    } catch (error) {
      console.error('❌ Session validation failed during manual reconnect:', error);
      setConnectionError('Session validation failed');
      setError('Unable to validate session for reconnection. Please refresh and try again.');
      setConnectionStatus('error');
      return;
    }
    
    console.log('✅ Session validated, proceeding with manual reconnection...');
    
    // Clear any automatic reconnection attempts
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    // Reset reconnection state
    setReconnectAttempts(0);
    setIsReconnecting(true);
    setConnectionError('Reconnecting...');
    
    // Clean up existing connections
    cleanup();
    
    // Wait a moment then reconnect
    try {
      await new Promise(resolve => setTimeout(resolve, 500));
      await setupSubscriptions();
      console.log('✅ Manual reconnection completed successfully');
    } catch (reconnectError) {
      console.error('❌ Manual reconnection failed:', reconnectError);
      const errorMessage = getHumanReadableError(reconnectError);
      setConnectionError(errorMessage);
      setError('Reconnection failed. Please try again or refresh the page.');
      setConnectionStatus('error');
      setIsReconnecting(false);
    }
  }, [sessionId]);

  // Enhanced effect for subscription management with stable dependencies
  useEffect(() => {
    console.log(`🔄 useRealtimeChat effect triggered:`, {
      sessionId: sessionId ? sessionId.substring(0, 8) + '...' : 'null',
      enabled,
      sessionIdType: typeof sessionId,
      sessionIdLength: sessionId?.length || 0,
      isValidUUID: sessionId ? UUID_REGEX.test(sessionId) : false
    });
    
    // Handle disabled or missing session
    if (!sessionId || !enabled) {
      console.log('⏹️ Cleaning up subscriptions:', {
        reason: !sessionId ? 'no session ID' : 'disabled',
        willCleanup: true
      });
      
      cleanup();
      
      // Set appropriate status based on reason
      if (!enabled) {
        console.log('🚫 Setting status to disabled');
        setConnectionStatus('disconnected'); // Use 'disconnected' instead of 'disabled'
      } else if (!sessionId) {
        // Don't change status if just waiting for session - let it remain as is
        console.log('⏳ Waiting for session ID, keeping current status');
      }
      
      return;
    }
    
    // Pre-validation: Check UUID format before proceeding
    if (!UUID_REGEX.test(sessionId)) {
      console.error('❌ Invalid sessionId UUID format:', {
        sessionId: sessionId.substring(0, 16) + '...',
        length: sessionId.length,
        type: typeof sessionId
      });
      
      setConnectionStatus('error');
      setConnectionError('Invalid session ID format');
      setError('Invalid session format. Please refresh and try again.');
      
      return;
    }
    
    console.log(`🔗 Starting real-time subscription setup for: ${sessionId.substring(0, 8)}...`);
    
    // Reset connection state for fresh start
    setReconnectAttempts(0);
    setIsReconnecting(false);
    setConnectionError(null);
    
    // Setup subscriptions with error handling
    setupSubscriptions().catch(error => {
      console.error('❌ Setup subscriptions failed in useEffect:', error);
      // Error already handled in setupSubscriptions
    });
    
    // Cleanup function
    return () => {
      console.log('🧹 useEffect cleanup triggered for session:', sessionId?.substring(0, 8) + '...');
      cleanup();
    };
  }, [sessionId, enabled]); // Only depend on primitive values

  // Monitor typing state changes
  useEffect(() => {
    if (sessionId && isConnected) {
      sendTypingIndicator(isTyping);
    }
  }, [isTyping, sessionId, isConnected, sendTypingIndicator]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanup();
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [cleanup]);

  return {
    isConnected,
    connectionStatus,
    isTyping,
    agentTyping,
    connectionError,
    reconnectAttempts,
    isReconnecting,
    sendTypingIndicator,
    reconnect,
    cleanup
  };
}