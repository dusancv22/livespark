/**
 * Lightweight chat store implementation
 * Replaces Zustand with minimal custom state management
 */

import { createStore, useStore } from './simple-store';
import type { 
  ChatMessage, 
  ChatSession, 
  ConnectionStatus,
  VisitorInfo 
} from '../services/chat';
import type { Visitor, VisitorRegistration } from '../../../../packages/shared/src/types/chat';

interface ChatState {
  // UI State
  isOpen: boolean;
  isMinimized: boolean;
  
  // Session
  session: ChatSession | null;
  sessionId: string | null;
  websiteId: string;
  visitorInfo: VisitorInfo | null;
  
  // Messages
  messages: ChatMessage[];
  unreadCount: number;
  pendingMessages: ChatMessage[]; // Messages queued for retry
  
  // Connection
  connectionStatus: ConnectionStatus;
  isTyping: boolean;
  agentTyping: boolean;
  
  // Registration State
  visitor: Visitor | null;
  isRegistered: boolean;
  registrationStep: 'required' | 'in-progress' | 'completed';
  registrationError: string | null;
  
  // Enhanced Error handling
  error: string | null;
  lastError: string | null;
  connectionError: string | null;
  isRetrying: boolean;
  reconnectAttempts: number;
  
  // Offline support
  isOffline: boolean;
  lastOnlineAt: Date | null;
}

const DEFAULT_STATE: ChatState = {
  isOpen: false,
  isMinimized: false,
  session: null,
  sessionId: null,
  websiteId: '',
  visitorInfo: null,
  messages: [],
  unreadCount: 0,
  pendingMessages: [],
  connectionStatus: 'connecting',
  isTyping: false,
  agentTyping: false,
  visitor: null,
  isRegistered: false,
  registrationStep: 'required',
  registrationError: null,
  error: null,
  lastError: null,
  connectionError: null,
  isRetrying: false,
  reconnectAttempts: 0,
  isOffline: false,
  lastOnlineAt: null,
};

// Create the store
const chatStore = createStore<ChatState>(DEFAULT_STATE);

// Export store for direct access when needed
export { chatStore };

// Session state validation and recovery utilities
const validateSessionState = (state: ChatState): boolean => {
  // Both null is valid (no session)
  if (!state.session && !state.sessionId) {
    return true;
  }
  
  // Both must exist and match
  if (state.session && state.sessionId) {
    return state.session.id === state.sessionId;
  }
  
  // Only one exists - invalid state
  return false;
};

const logSessionState = (operation: string, state: ChatState) => {
  if (process.env.NODE_ENV === 'development') {
    console.log(`🔍 ${operation}:`, {
      session: !!state.session,
      sessionId: state.sessionId ? 'valid' : 'null',
      valid: validateSessionState(state)
    });
  }
};

const recoverSessionState = (state: ChatState): Partial<ChatState> => {
  if (process.env.NODE_ENV === 'development') console.warn('🔧 Recovering session state');
  
  // If session exists but sessionId doesn't, sync it
  if (state.session && !state.sessionId) {
    return { sessionId: state.session.id };
  }
  
  // If sessionId exists but session doesn't, clear sessionId
  if (state.sessionId && !state.session) {
    return { sessionId: null };
  }
  
  // If both exist but don't match, use session as source of truth
  if (state.session && state.sessionId && state.session.id !== state.sessionId) {
    return { sessionId: state.session.id };
  }
  
  return {};
};

const setSessionStateAtomic = (session: ChatSession | null, additionalUpdates: Partial<ChatState> = {}) => {
  const updates: Partial<ChatState> = {
    session,
    sessionId: session?.id || null,
    ...additionalUpdates
  };
  
  chatStore.setState(updates);
  
  // Immediate validation
  const newState = chatStore.getState();
  if (!validateSessionState(newState)) {
    console.error('❌ Session state validation failed');
    logSessionState('ATOMIC_UPDATE_FAILED', newState);
    
    // Force recovery
    const recovery = recoverSessionState(newState);
    if (Object.keys(recovery).length > 0) {
      chatStore.setState(recovery);
      if (process.env.NODE_ENV === 'development') console.log('✅ State recovered');
    }
  }
};

// Enhanced RPC call handler with comprehensive error handling
const handleRPCCall = async <T>(
  rpcCall: () => Promise<T>,
  errorContext: string,
  showUserError = true
): Promise<T | null> => {
  const state = chatStore.getState();
  
  try {
    chatStore.setState({ 
      isRetrying: false, 
      connectionError: null,
      error: showUserError ? null : state.error
    });
    
    const result = await rpcCall();
    
    // Success - clear error states
    chatStore.setState({
      error: null,
      lastError: null,
      connectionError: null,
      isRetrying: false,
      isOffline: false,
      lastOnlineAt: new Date()
    });
    
    return result;
    
  } catch (error) {
    console.error(`❌ ${errorContext} failed:`, error);
    
    // Import error utilities
    const { getHumanReadableError, isRetryableError, withRetry } = await import('../lib/supabase-client');
    
    const errorMessage = getHumanReadableError(error);
    const canRetry = isRetryableError(error);
    
    const errorState: Partial<ChatState> = {
      lastError: `${errorContext}: ${errorMessage}`,
      isRetrying: canRetry,
      isOffline: errorMessage.includes('Connection lost') || errorMessage.includes('network')
    };
    
    if (showUserError) {
      errorState.error = errorMessage;
      errorState.connectionError = errorMessage;
    }
    
    chatStore.setState(errorState);
    
    // Attempt retry for retryable errors
    if (canRetry && state.reconnectAttempts < 3) {
      try {
        console.log(`🔄 Retrying ${errorContext}...`);
        chatStore.setState({ reconnectAttempts: state.reconnectAttempts + 1 });
        
        const retryResult = await withRetry(
          rpcCall,
          2,
          1500,
          1.5,
          errorContext
        );
        
        // Retry succeeded
        chatStore.setState({
          error: null,
          connectionError: null,
          isRetrying: false,
          reconnectAttempts: 0,
          isOffline: false,
          lastOnlineAt: new Date()
        });
        
        return retryResult;
        
      } catch (retryError) {
        const retryErrorMessage = getHumanReadableError(retryError);
        console.error(`❌ ${errorContext} retry failed:`, retryError);
        
        chatStore.setState({
          error: showUserError ? `${errorMessage}. Retry failed.` : state.error,
          connectionError: retryErrorMessage,
          isRetrying: false
        });
      }
    }
    
    return null;
  }
};

// Queue message for later sending when connection is restored
const queueMessageForLater = (message: ChatMessage) => {
  const { pendingMessages } = chatStore.getState();
  chatStore.setState({
    pendingMessages: [...pendingMessages, message],
    isOffline: true
  });
  console.log(`📫 Queued message for later delivery:`, message.id);
};

// Process pending messages when connection is restored
const processPendingMessages = async () => {
  const { pendingMessages } = chatStore.getState();
  
  if (pendingMessages.length === 0) return;
  
  console.log(`📫 Processing ${pendingMessages.length} pending messages...`);
  
  for (const message of pendingMessages) {
    try {
      // Import ChatService and send the message
      const { ChatService } = await import('../services/chat');
      await ChatService.sendMessage({
        session_id: message.session_id,
        content: message.content,
        message_type: message.message_type
      });
      
      console.log(`✅ Sent pending message:`, message.id);
    } catch (error) {
      console.error(`❌ Failed to send pending message:`, error);
      // Keep message in queue for next attempt
      continue;
    }
  }
  
  // Clear successfully sent messages
  chatStore.setState({ pendingMessages: [] });
};

// Offline mode enabler
const enableOfflineMode = (reason = 'Connection lost') => {
  chatStore.setState({
    isOffline: true,
    connectionError: `${reason}. Messages will be sent when connection is restored.`,
    connectionStatus: 'disconnected'
  });
  console.log(`📵 Offline mode enabled: ${reason}`);
};

// Store actions with enhanced error handling
export const chatActions = {
  // UI Actions
  openWidget: () => chatStore.setState(() => ({ 
    isOpen: true, 
    isMinimized: false,
    unreadCount: 0 
  })),
  
  closeWidget: () => chatStore.setState({ isOpen: false }),
  
  toggleWidget: () => chatStore.setState((state) => ({
    isOpen: !state.isOpen,
    unreadCount: state.isOpen ? state.unreadCount : 0
  })),
  
  minimizeWidget: () => chatStore.setState({ isMinimized: true }),
  
  clearUnreadCount: () => chatStore.setState({ unreadCount: 0 }),
  
  // Session Actions
  initializeSession: (websiteId: string, visitorInfo?: VisitorInfo) => chatStore.setState({
    websiteId,
    visitorInfo: visitorInfo || null,
    error: null,
    connectionStatus: 'connecting'
  }),
  
  updateSession: (session: ChatSession) => {
    if (process.env.NODE_ENV === 'development') console.log('🔄 Updating session:', session.id);
    
    // Validate session input
    if (!session || !session.id || typeof session.id !== 'string') {
      console.error('❌ Invalid session');
      return;
    }
    
    // Log current state before update
    const currentState = chatStore.getState();
    logSessionState('BEFORE_UPDATE', currentState);
    
    // Atomic session state update. Session rows from Realtime carry no messages, so keep
    // the messages already loaded instead of wiping the conversation on every status change.
    setSessionStateAtomic(session, {
      messages: session.messages ?? currentState.messages,
      connectionStatus: 'connected',
      error: null // Clear any previous errors
    });
    
    // Log state after update
    const updatedState = chatStore.getState();
    logSessionState('AFTER_UPDATE', updatedState);
    
    // Validate final state
    if (!validateSessionState(updatedState)) {
      console.error('❌ Session state validation failed after update');
      const recovery = recoverSessionState(updatedState);
      if (Object.keys(recovery).length > 0) {
        chatStore.setState(recovery);
        console.log('✅ Session state recovered after validation failure');
      }
    } else {
      if (process.env.NODE_ENV === 'development') console.log('✅ Session validated:', session.id);
    }
    
    // Validate visitor registration for RLS policies (non-blocking)
    import('../lib/supabase-client').then(({ validateVisitorRegistration }) => {
      validateVisitorRegistration(session.id).then(isValid => {
        if (!isValid) {
          console.warn('⚠️ Visitor registration validation failed - messages may not work');
        }
      }).catch(error => {
        console.warn('⚠️ Non-critical error during visitor validation:', error);
      });
    }).catch(error => {
      console.warn('⚠️ Failed to import visitor validation:', error);
    });
  },

  createSession: async (websiteId: string, visitorInfo?: VisitorInfo): Promise<ChatSession> => {
    // Import ChatService dynamically to avoid circular dependency
    const { ChatService } = await import('../services/chat');
    
    try {
      if (process.env.NODE_ENV === 'development') console.log('🏗️ Creating session for:', websiteId);
      chatStore.setState({ 
        error: null, 
        connectionStatus: 'connecting' 
      });
      
      const state = chatStore.getState();
      const sessionRequest: any = {
        website_id: websiteId,
        visitor_info: visitorInfo
      };
      
      // If visitor is registered, use visitor_uuid in session creation
      if (state.visitor) {
        console.log('👤 Using registered visitor data in session creation:', state.visitor.id);
        sessionRequest.visitor_uuid = state.visitor.id;
        // Merge visitor data into visitor_info
        sessionRequest.visitor_info = {
          ...visitorInfo,
          visitor_uuid: state.visitor.id,
          name: state.visitor.name,
          email: state.visitor.email
        };
      } else {
        console.log('👤 Creating session for anonymous visitor');
      }
      
      console.log('📋 Session request payload:', sessionRequest);
      const session = await ChatService.createSession(sessionRequest);
      
      if (process.env.NODE_ENV === 'development') console.log('✅ Session created:', session.id);
      
      // Log current state before session creation update
      const currentState = chatStore.getState();
      logSessionState('BEFORE_CREATE_UPDATE', currentState);
      
      // Atomic session state update for newly created session
      setSessionStateAtomic(session, {
        messages: [],
        connectionStatus: 'connected',
        error: null
      });
      
      // Validate visitor registration for RLS policies (non-blocking)
      try {
        const { validateVisitorRegistration } = await import('../lib/supabase-client');
        const isValid = await validateVisitorRegistration(session.id);
        if (!isValid) {
          console.warn('⚠️ Visitor registration validation failed - messages may not work');
          // Don't throw error, just log warning
        }
      } catch (error) {
        console.warn('⚠️ Non-critical error validating visitor registration:', error);
      }
      
      // Comprehensive state validation after session creation
      const newState = chatStore.getState();
      logSessionState('AFTER_CREATE_UPDATE', newState);
      
      if (!validateSessionState(newState)) {
        console.error('❌ CRITICAL: Session state validation failed after creation!');
        
        // Attempt recovery
        const recovery = recoverSessionState(newState);
        if (Object.keys(recovery).length > 0) {
          chatStore.setState(recovery);
          
          // Re-validate after recovery
          const recoveredState = chatStore.getState();
          if (validateSessionState(recoveredState)) {
            console.log('✅ Session state recovered successfully after creation');
          } else {
            console.error('❌ CRITICAL: Session state recovery failed - manual intervention required');
            throw new Error('Session state corruption detected after creation');
          }
        } else {
          console.error('❌ CRITICAL: No recovery possible for corrupted session state');
          throw new Error('Irrecoverable session state corruption');
        }
      } else {
        if (process.env.NODE_ENV === 'development') console.log('✅ Session created and validated:', session.id);
      }
      
      return session;
    } catch (error) {
      console.error('❌ Session creation failed:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to create session';
      chatStore.setState({
        error: errorMessage,
        connectionStatus: 'error'
      });
      throw error;
    }
  },

  loadMessages: async (sessionId: string): Promise<ChatMessage[]> => {
    // Import ChatService dynamically to avoid circular dependency
    const { ChatService } = await import('../services/chat');
    
    try {
      const messages = await ChatService.getMessages(sessionId);
      chatStore.setState({ messages });
      return messages;
    } catch (error) {
      chatStore.setState({
        error: error instanceof Error ? error.message : 'Failed to load messages'
      });
      return [];
    }
  },
  
  endSession: () => {
    if (process.env.NODE_ENV === 'development') console.log('🏁 Ending session');
    const currentState = chatStore.getState();
    logSessionState('BEFORE_END_SESSION', currentState);
    
    // Atomic session cleanup
    setSessionStateAtomic(null, {
      messages: [],
      isOpen: false,
      connectionStatus: 'disconnected'
    });
    
    const endedState = chatStore.getState();
    logSessionState('AFTER_END_SESSION', endedState);
    
    if (!validateSessionState(endedState)) {
      console.warn('⚠️ Session state invalid after ending - this should not happen');
      // Force clear state
      chatStore.setState({ session: null, sessionId: null });
    }
  },
  
  // Message Actions
  addMessage: (message: ChatMessage) => chatStore.setState((state) => {
    const exists = state.messages.some(m => m.id === message.id);
    if (exists) return {};
    
    return {
      messages: [...state.messages, message],
      unreadCount: state.isOpen ? 0 : state.unreadCount + 1
    };
  }),

  addOptimisticMessage: (message: ChatMessage) => chatStore.setState((state) => ({
    messages: [...state.messages, { ...message, delivery_status: 'pending' }],
    unreadCount: state.isOpen ? 0 : state.unreadCount + 1
  })),

  replaceOptimisticMessage: (tempId: string, realMessage: ChatMessage) => chatStore.setState((state) => ({
    messages: state.messages.map(msg => 
      msg.id === tempId ? { ...realMessage, delivery_status: 'sent' } : msg
    )
  })),

  removeOptimisticMessage: (tempId: string) => chatStore.setState((state) => ({
    messages: state.messages.filter(msg => msg.id !== tempId)
  })),

  markMessageFailed: (tempId: string) => chatStore.setState((state) => ({
    messages: state.messages.map(msg => 
      msg.id === tempId ? { ...msg, delivery_status: 'failed' } : msg
    )
  })),
  
  updateMessage: (messageId: string, updates: Partial<ChatMessage>) => chatStore.setState((state) => ({
    messages: state.messages.map(msg => 
      msg.id === messageId ? { ...msg, ...updates } : msg
    )
  })),
  
  addMessages: (messages: ChatMessage[]) => chatStore.setState((state) => {
    const existingIds = new Set(state.messages.map(m => m.id));
    const newMessages = messages.filter(m => !existingIds.has(m.id));
    
    return {
      messages: [...state.messages, ...newMessages],
      unreadCount: state.isOpen ? 0 : state.unreadCount + newMessages.length
    };
  }),
  
  clearMessages: () => chatStore.setState({ messages: [] }),
  
  // Enhanced Connection Actions
  setConnectionStatus: (connectionStatus: ConnectionStatus) => {
    const currentState = chatStore.getState();
    const updates: Partial<ChatState> = { connectionStatus };
    
    if (connectionStatus === 'connected') {
      updates.error = null;
      updates.connectionError = null;
      updates.isRetrying = false;
      updates.isOffline = false;
      updates.lastOnlineAt = new Date();
      updates.reconnectAttempts = 0;
      
      // Process any pending messages
      if (currentState.pendingMessages.length > 0) {
        processPendingMessages().catch(error => {
          console.error('Error processing pending messages:', error);
        });
      }
    } else if (connectionStatus === 'error' || connectionStatus === 'disconnected') {
      updates.isOffline = connectionStatus === 'disconnected';
    }
    
    chatStore.setState(updates);
  },
  
  incrementReconnectAttempts: () => chatStore.setState((state) => ({
    reconnectAttempts: state.reconnectAttempts + 1
  })),
  
  resetReconnectAttempts: () => chatStore.setState({ reconnectAttempts: 0 }),
  
  // Typing Actions
  setIsTyping: (isTyping: boolean) => chatStore.setState({ isTyping }),
  setAgentTyping: (agentTyping: boolean) => chatStore.setState({ agentTyping }),
  
  // Enhanced Error Actions
  setError: (error: string | null) => chatStore.setState({ 
    error, 
    lastError: error || chatStore.getState().lastError 
  }),
  
  setConnectionError: (error: string | null) => chatStore.setState({ connectionError: error }),
  
  clearError: () => chatStore.setState({ 
    error: null, 
    connectionError: null, 
    isRetrying: false 
  }),
  
  clearAllErrors: () => chatStore.setState({
    error: null,
    lastError: null,
    connectionError: null,
    registrationError: null,
    isRetrying: false
  }),
  
  // Retry last failed operation
  retryLastOperation: async () => {
    const state = chatStore.getState();
    if (!state.lastError) {
      console.log('No failed operation to retry');
      return;
    }
    
    console.log('🔄 Retrying last failed operation...');
    chatStore.setState({ isRetrying: true, error: null });
    
    // This is a placeholder - specific retry logic would be implemented per operation type
    // For now, we'll clear the error state and let the user try again
    setTimeout(() => {
      chatStore.setState({
        isRetrying: false,
        lastError: null
      });
    }, 1000);
  },

  // Registration Actions
  registerVisitor: async (data: VisitorRegistration): Promise<Visitor> => {
    chatStore.setState({ 
      registrationStep: 'in-progress',
      registrationError: null 
    });
    
    const result = await handleRPCCall(
      async () => {
        const { VisitorService } = await import('../services/visitor');
        return await VisitorService.registerVisitor(data);
      },
      'Visitor registration',
      true
    );
    
    if (result) {
      chatStore.setState({
        visitor: result,
        isRegistered: true,
        registrationStep: 'completed',
        registrationError: null
      });
      return result;
    } else {
      const state = chatStore.getState();
      const errorMessage = state.error || 'Registration failed';
      chatStore.setState({
        registrationStep: 'required',
        registrationError: errorMessage
      });
      throw new Error(errorMessage);
    }
  },

  setRegistrationStep: (step: 'required' | 'in-progress' | 'completed') => {
    chatStore.setState({ registrationStep: step });
  },

  setRegistrationError: (error: string | null) => {
    chatStore.setState({ registrationError: error });
  },

  loadStoredVisitor: async () => {
    try {
      const { VisitorService } = await import('../services/visitor');
      const { hasVisitorAuth } = await import('../lib/supabase-client');
      const visitor = VisitorService.getStoredVisitor();
      // A stored visitor is only usable while this browser still holds the anonymous
      // session that owns the visitor's database row; otherwise ask them to register again
      const ownsVisitorRow = visitor ? await hasVisitorAuth() : false;
      if (visitor && !ownsVisitorRow) {
        VisitorService.clearStoredVisitor();
      }

      if (visitor && ownsVisitorRow && VisitorService.isVisitorRegistered()) {
        chatStore.setState({
          visitor,
          isRegistered: true,
          registrationStep: 'completed',
          registrationError: null
        });
      } else {
        chatStore.setState({
          visitor: null,
          isRegistered: false,
          registrationStep: 'required',
          registrationError: null
        });
      }
    } catch (error) {
      console.error('Failed to load stored visitor:', error);
      chatStore.setState({
        visitor: null,
        isRegistered: false,
        registrationStep: 'required',
        registrationError: null
      });
    }
  },

  clearVisitor: () => {
    chatStore.setState({
      visitor: null,
      isRegistered: false,
      registrationStep: 'required',
      registrationError: null
    });
  },

  completeRegistration: (visitor: Visitor) => {
    chatStore.setState({
      visitor,
      isRegistered: true,
      registrationStep: 'completed',
      registrationError: null
    });
  },

  // Combined registration and session creation workflow
  registerVisitorAndCreateSession: async (data: VisitorRegistration, websiteId: string): Promise<{ visitor: Visitor; session: ChatSession }> => {
    try {
      // Register visitor first
      const visitor = await chatActions.registerVisitor(data);
      
      // Create session with visitor data
      const visitorInfo = {
        name: visitor.name,
        email: visitor.email,
        visitor_uuid: visitor.id,
        page_url: window.location.href,
        page_title: document.title,
        referrer: document.referrer,
        user_agent: navigator.userAgent,
      };
      
      const session = await chatActions.createSession(websiteId, visitorInfo);
      
      return { visitor, session };
    } catch (error) {
      // Registration or session creation failed
      throw error;
    }
  },

  // Optimistic message sending with enhanced session validation
  sendMessageOptimistic: async (content: string) => {
    const state = chatStore.getState();
    
    // Comprehensive session state validation
    logSessionState('BEFORE_SEND_MESSAGE', state);
    
    if (!validateSessionState(state)) {
      console.warn('⚠️ Invalid session state detected before sending message');
      
      // Attempt recovery
      const recovery = recoverSessionState(state);
      if (Object.keys(recovery).length > 0) {
        chatStore.setState(recovery);
        if (process.env.NODE_ENV === 'development') console.log('✅ State recovered');
      } else {
        const errorDetails = {
          hasSession: !!state.session,
          sessionObj: state.session?.id || 'none',
          sessionId: state.sessionId || 'none',
          isRegistered: state.isRegistered,
          registrationStep: state.registrationStep,
          connectionStatus: state.connectionStatus
        };
        
        console.error('❌ No valid session:', errorDetails);
        throw new Error('No active session - please refresh and try again');
      }
    }
    
    // Get updated state after potential recovery
    const updatedState = chatStore.getState();
    const sessionId = updatedState.sessionId;
    
    if (!sessionId || !updatedState.session) {
      console.error('❌ Session validation failed');
      throw new Error('Session validation failed - please refresh and try again');
    }

    if (process.env.NODE_ENV === 'development') console.log('📤 Sending message:', sessionId);

    const { ChatService } = await import('../services/chat');
    
    const request = {
      session_id: sessionId,
      content,
      message_type: 'text' as const
    };

    return ChatService.sendMessageOptimistic(
      request,
      chatActions.addOptimisticMessage,
      chatActions.replaceOptimisticMessage,
      (tempId, error) => {
        console.error('❌ Message sending failed:', error);
        chatActions.markMessageFailed(tempId);
        chatActions.setError(error.message);
      }
    );
  },
  
  // Retry failed messages
  retryFailedMessages: async () => {
    const state = chatStore.getState();
    const failedMessages = state.messages.filter(m => m.delivery_status === 'failed');
    
    if (failedMessages.length === 0) {
      console.log('No failed messages to retry');
      return;
    }
    
    console.log(`🔄 Retrying ${failedMessages.length} failed messages...`);
    
    for (const message of failedMessages) {
      try {
        const { ChatService } = await import('../services/chat');
        const realMessage = await ChatService.sendMessage({
          session_id: message.session_id,
          content: message.content,
          message_type: message.message_type
        });
        
        // Replace failed message with successful one
        chatActions.replaceOptimisticMessage(message.id, realMessage);
        console.log(`✅ Retried message successfully:`, message.id);
      } catch (error) {
        console.error(`❌ Failed to retry message ${message.id}:`, error);
        // Leave as failed for manual retry later
      }
    }
  },
  
  // Manual retry for specific operations
  retryConnection: async () => {
    console.log('🔄 Manual connection retry triggered');
    chatStore.setState({ 
      isRetrying: true,
      error: null,
      connectionError: null
    });
    
    try {
      const { connectWithRetry } = await import('../lib/supabase-client');
      const result = await connectWithRetry(3, 1000);
      
      if (result.success) {
        chatStore.setState({
          connectionStatus: 'connected',
          isRetrying: false,
          error: null,
          connectionError: null,
          isOffline: false,
          lastOnlineAt: new Date(),
          reconnectAttempts: 0
        });
        
        // Process pending messages
        await processPendingMessages();
      } else {
        chatStore.setState({
          connectionStatus: 'error',
          isRetrying: false,
          connectionError: result.error || 'Connection failed',
          error: result.error || 'Failed to reconnect'
        });
      }
    } catch (error) {
      console.error('Manual retry failed:', error);
      chatStore.setState({
        isRetrying: false,
        connectionError: 'Retry failed',
        error: 'Failed to reconnect. Please try again later.'
      });
    }
  },
  
  // Utility actions for error recovery
  enableOfflineMode: () => enableOfflineMode(),
  
  processPendingMessages: () => processPendingMessages(),
  
  queueMessageForRetry: (message: ChatMessage) => queueMessageForLater(message),
  
  // Get detailed connection health
  getConnectionHealth: async () => {
    try {
      const { healthCheck } = await import('../lib/supabase-client');
      return await healthCheck();
    } catch (error) {
      return {
        isHealthy: false,
        error: 'Health check failed',
        latency: undefined
      };
    }
  }
};

// Enhanced session state validation hook
export const validateCurrentSessionState = (): boolean => {
  const state = chatStore.getState();
  const isValid = validateSessionState(state);
  
  if (!isValid) {
    console.warn('⚠️ Session state validation failed');
    logSessionState('VALIDATION_CHECK', state);
    
    // Attempt automatic recovery
    const recovery = recoverSessionState(state);
    if (Object.keys(recovery).length > 0) {
      chatStore.setState(recovery);
      if (process.env.NODE_ENV === 'development') console.log('✅ State auto-recovered');
      return validateSessionState(chatStore.getState());
    }
  }
  
  return isValid;
};

// Get session ID with validation
export const getValidatedSessionId = (): string | null => {
  const state = chatStore.getState();
  
  if (!validateSessionState(state)) {
    console.warn('⚠️ Invalid session state');
    return null;
  }
  
  return state.sessionId;
};

// Force session state synchronization
export const forceSynchronizeSessionState = (): void => {
  const state = chatStore.getState();
  
  if (!validateSessionState(state)) {
    if (process.env.NODE_ENV === 'development') console.log('🔧 Force sync');
    const recovery = recoverSessionState(state);
    
    if (Object.keys(recovery).length > 0) {
      chatStore.setState(recovery);
      if (process.env.NODE_ENV === 'development') console.log('✅ Force sync complete');
    } else {
      console.warn('⚠️ No recovery possible');
    }
  }
};

// Custom hooks for components with enhanced error state
export const useChatStore = () => {
  const state = useStore(chatStore);
  return Object.assign({}, state, chatActions) as ChatState & typeof chatActions;
};

// Enhanced selectors for optimized re-renders
export const useMessages = () => useStore(chatStore, state => state.messages);
export const usePendingMessages = () => useStore(chatStore, state => state.pendingMessages);
export const useConnectionStatus = () => useStore(chatStore, state => state.connectionStatus);
export const useIsOpen = () => useStore(chatStore, state => state.isOpen);
export const useUnreadCount = () => useStore(chatStore, state => state.unreadCount);
export const useSession = () => useStore(chatStore, state => state.session);
export const useError = () => useStore(chatStore, state => state.error);
export const useConnectionError = () => useStore(chatStore, state => state.connectionError);
export const useIsRetrying = () => useStore(chatStore, state => state.isRetrying);
export const useIsOffline = () => useStore(chatStore, state => state.isOffline);
export const useLastError = () => useStore(chatStore, state => state.lastError);

// Registration selectors
export const useVisitor = () => useStore(chatStore, state => state.visitor);
export const useIsRegistered = () => useStore(chatStore, state => state.isRegistered);
export const useRegistrationStep = () => useStore(chatStore, state => state.registrationStep);
export const useRegistrationError = () => useStore(chatStore, state => state.registrationError);

// Error state helpers
export const useHasErrors = () => useStore(chatStore, state => 
  !!(state.error || state.connectionError || state.registrationError)
);

export const useCanRetry = () => useStore(chatStore, state => {
  const hasRetryableError = state.connectionError && !state.isRetrying;
  const hasFailedMessages = state.messages.some(m => m.delivery_status === 'failed');
  const hasPendingMessages = state.pendingMessages.length > 0;
  
  return hasRetryableError || hasFailedMessages || hasPendingMessages;
});

export const useErrorSummary = () => useStore(chatStore, state => {
  const errors = [];
  if (state.error) errors.push(`General: ${state.error}`);
  if (state.connectionError) errors.push(`Connection: ${state.connectionError}`);
  if (state.registrationError) errors.push(`Registration: ${state.registrationError}`);
  
  const failedMessages = state.messages.filter(m => m.delivery_status === 'failed').length;
  if (failedMessages > 0) errors.push(`${failedMessages} failed messages`);
  
  const pendingMessages = state.pendingMessages.length;
  if (pendingMessages > 0) errors.push(`${pendingMessages} pending messages`);
  
  return {
    hasErrors: errors.length > 0,
    errorCount: errors.length,
    errors,
    summary: errors.join(', '),
    isRetrying: state.isRetrying,
    isOffline: state.isOffline
  };
});