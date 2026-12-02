import { useEffect, useCallback } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import { useChatStore, validateCurrentSessionState, forceSynchronizeSessionState } from './store/lightweight-chat-store';
import { chatStore } from './store/lightweight-chat-store';
import { ChatButton } from './components/ChatButton';
import { ChatPanel } from './components/ChatPanel';
import { getWidgetConfig, validateConfig, applyThemeStyles } from './utils/config';
import { applyWidgetPosition } from './utils/dom-utils';
import { useRealtimeChat } from './hooks/useRealtimeChat';
import type { VisitorInfo } from './services/chat';

interface AppProps {
  containerId?: string;
}

export const App: FunctionComponent<AppProps> = ({ containerId }) => {
  const {
    // State
    isOpen,
    session,
    messages,
    connectionStatus,
    isTyping,
    agentTyping,
    unreadCount,
    error,
    websiteId,
    visitor,
    isRegistered,
    registrationStep,
    registrationError,
    
    // Actions
    openWidget,
    closeWidget,
    minimizeWidget,
    clearUnreadCount,
    createSession,
    loadMessages,
    setIsTyping,
    sendMessageOptimistic,
    setError,
    loadStoredVisitor,
    registerVisitor,
    setRegistrationStep,
    setRegistrationError
  } = useChatStore();

  // Get widget configuration
  const config = getWidgetConfig();

  // Set up real-time chat functionality
  const { 
    reconnect,
    cleanup
  } = useRealtimeChat({
    sessionId: session?.id ?? null,
    enabled: true
  });

  // Initialize widget
  useEffect(() => {
    const init = async () => {
      try {
        console.log('🚀 LiveSpark Widget initialization started');
        console.log('📋 Widget config:', config);
        
        // Validate configuration
        if (!validateConfig(config)) {
          console.error('❌ Invalid widget configuration:', config);
          setError('Invalid widget configuration');
          return;
        }
        console.log('✅ Configuration validated');

        // Apply theme styles
        console.log('🎨 Applying theme styles...');
        applyThemeStyles(config);

        // Apply positioning to container
        const container = containerId ? document.getElementById(containerId) : document.body;
        if (container) {
          console.log('📍 Applying widget position:', config.position);
          applyWidgetPosition(container, config.position);
        }

        // Load stored visitor data first
        console.log('👤 Loading stored visitor data...');
        await loadStoredVisitor();
        
        // Check Supabase connectivity to set proper status
        console.log('🔗 Checking Supabase connectivity...');
        try {
          const { connectWithRetry } = await import('./lib/supabase-client');
          const result = await connectWithRetry(2, 1000);
          if (result.success) {
            chatStore.setState({ connectionStatus: 'connected' });
            console.log('✅ Supabase connectivity confirmed');
          } else {
            chatStore.setState({ connectionStatus: 'error', error: result.error || 'Unable to connect to chat service' });
            console.error('❌ Supabase connectivity failed:', result.error);
          }
        } catch (error) {
          chatStore.setState({ connectionStatus: 'error', error: 'Connection error' });
          console.error('❌ Connectivity check failed:', error);
        }
        
        // Initialize session data
        const visitorInfo: VisitorInfo = {
          name: config.guestName,
          email: config.guestEmail,
          page_url: window.location.href,
          page_title: document.title,
          referrer: document.referrer,
          user_agent: navigator.userAgent,
        };
        console.log('👤 Visitor info prepared:', visitorInfo);

        // Only create session immediately if visitor is registered
        const currentState = chatStore.getState();
        if (currentState.isRegistered && currentState.visitor) {
          console.log('🏪 Creating session for registered visitor...');
          try {
            const newSession = await createSession(config.websiteId, visitorInfo);
            console.log('✅ Session created successfully:', newSession.id);
          } catch (error) {
            console.error('❌ Failed to create session during init:', error);
            setError('Failed to initialize chat session');
            return; // Don't continue if session creation fails
          }
        } else {
          console.log('📝 Visitor not registered - session will be created after registration');
        }
        
        console.log('🎉 Widget initialization completed successfully!');
        
        // Test connectivity in background (non-blocking)
        setTimeout(async () => {
          try {
            console.log('🔗 Testing Supabase connectivity in background...');
            const { connectWithRetry } = await import('./lib/supabase-client');
            const result = await connectWithRetry(2, 1000);
            if (result.success) {
              console.log('✅ Background connectivity test passed');
            } else {
              console.warn('⚠️ Background connectivity test failed:', result.error);
            }
          } catch (error) {
            console.warn('⚠️ Background connectivity test error:', error);
          }
        }, 100);

      } catch (error) {
        console.error('💥 Widget initialization failed:', error);
        setError('Failed to initialize chat widget');
      }
    };

    init();

    // Cleanup on unmount
    return () => {
      console.log('🧹 Cleaning up widget...');
      try {
        if (cleanup && typeof cleanup === 'function') {
          cleanup();
        }
      } catch (error) {
        console.warn('⚠️ Cleanup warning:', error);
      }
    };
  }, [config.websiteId]);

  // Ensure chat session exists - requires visitor registration
  const ensureChatSession = useCallback(async () => {
    try {
      // Validate current session state first
      if (session && validateCurrentSessionState()) {
        if (process.env.NODE_ENV === 'development') console.log('✅ Session valid');
        return session;
      }
      
      // If session exists but state is invalid, try to recover
      if (session && !validateCurrentSessionState()) {
        if (process.env.NODE_ENV === 'development') console.warn('⚠️ Session invalid - recovering');
        forceSynchronizeSessionState();
        
        if (validateCurrentSessionState()) {
          if (process.env.NODE_ENV === 'development') console.log('✅ Session recovered');
          return session;
        } else {
          if (process.env.NODE_ENV === 'development') console.warn('⚠️ Recovery failed - creating new');
        }
      }
      
      // Check if visitor is registered
      if (!isRegistered || !visitor) {
        throw new Error('Visitor registration required');
      }
      
      // If somehow session doesn't exist for registered visitor, create one
      console.warn('⚠️ Session missing for registered visitor - creating now');
      const visitorInfo: VisitorInfo = {
        name: visitor.name,
        email: visitor.email,
        page_url: window.location.href,
        page_title: document.title,
        referrer: document.referrer,
        user_agent: navigator.userAgent,
        visitor_uuid: visitor.id
      };

      const newSession = await createSession(websiteId || config.websiteId, visitorInfo);
      
      // Load existing messages
      await loadMessages(newSession.id);

      return newSession;
    } catch (error) {
      // Error handled silently for bundle size
      setError('Failed to start chat session');
      throw error;
    }
  }, [session, websiteId, config, createSession, loadMessages, isRegistered, visitor]);

  // Handle widget open
  const handleOpenWidget = useCallback(async () => {
    try {
      openWidget();
      clearUnreadCount();
      
      // Ensure we have a session (should already exist from init)
      await ensureChatSession();
    } catch (error) {
      setError('Unable to start chat at this time');
    }
  }, [openWidget, clearUnreadCount, ensureChatSession]);

  // Handle visitor registration
  const handleRegisterVisitor = useCallback(async (data: { name: string; email: string }) => {
    try {
      setRegistrationStep('in-progress');
      setRegistrationError(null);
      
      // Register the visitor
      await registerVisitor(data);
      
      // Create session after successful registration
      const visitorInfo: VisitorInfo = {
        name: data.name,
        email: data.email,
        page_url: window.location.href,
        page_title: document.title,
        referrer: document.referrer,
        user_agent: navigator.userAgent,
      };

      const newSession = await createSession(websiteId || config.websiteId, visitorInfo);
      
      // Load existing messages
      await loadMessages(newSession.id);
      
      setRegistrationStep('completed');
    } catch (error) {
      console.error('Registration failed:', error);
      setRegistrationError('Failed to start chat. Please try again.');
      setRegistrationStep('required');
      throw error;
    }
  }, [registerVisitor, createSession, loadMessages, websiteId, config.websiteId, setRegistrationStep, setRegistrationError]);

  // Handle sending messages
  const handleSendMessage = useCallback(async (content: string) => {
    try {
      console.log('📨 handleSendMessage called with content length:', content.length);
      
      // Validate session state before proceeding
      if (!validateCurrentSessionState()) {
        if (process.env.NODE_ENV === 'development') console.warn('⚠️ Session state invalid - recovering');
        forceSynchronizeSessionState();
        
        // Re-validate after forced sync
        if (!validateCurrentSessionState()) {
          console.error('❌ Session recovery failed');
          setError('Session error - please refresh and try again');
          return;
        }
      }
      
      // Check if registration is required
      if (!isRegistered) {
        console.warn('❌ Message sending blocked - visitor registration required');
        setError('Please complete registration to send messages');
        return;
      }
      
      // Session recovery mechanism
      let activeSession = session;
      
      // If no session exists, try to create one
      if (!activeSession) {
        console.log('📋 No session found, ensuring session exists...');
        try {
          activeSession = await ensureChatSession();
          if (process.env.NODE_ENV === 'development') console.log('✅ Session ensured:', activeSession?.id);
          
          // Validate state after session creation
          if (!validateCurrentSessionState()) {
            if (process.env.NODE_ENV === 'development') console.warn('⚠️ Invalid after creation - syncing');
            forceSynchronizeSessionState();
          }
        } catch (sessionError) {
          console.error('❌ Failed to ensure session:', sessionError);
          setError('Unable to start chat session');
          throw sessionError;
        }
      }
      
      console.log('📤 Attempting to send message via optimistic sending...');
      // Use optimistic sending from store (now has built-in validation)
      await sendMessageOptimistic(content);
      console.log('✅ Message sent successfully');
      
    } catch (error) {
      console.error('❌ Failed to send message:', error);
      
      // Enhanced error handling with session recovery
      if (error instanceof Error) {
        if (error.message.includes('No active session')) {
          console.log('🔄 Attempting session recovery after failure...');
          try {
            await ensureChatSession();
            setError('Session recovered. Please try sending again.');
          } catch (recoveryError) {
            setError('Session expired. Please refresh and try again.');
          }
        } else if (error.message.includes('session')) {
          setError('Session issue detected. Please refresh and try again.');
        } else if (error.message.includes('registration')) {
          setError('Registration required. Please complete setup.');
        } else {
          setError('Unable to send message. Please try again.');
        }
      }
      
      throw error;
    }
  }, [session, ensureChatSession, sendMessageOptimistic, isRegistered, setError]);

  // Handle typing indicators
  const handleTyping = useCallback((typing: boolean) => {
    setIsTyping(typing);
    
    // Typing indicators are now handled by the realtime hook
    // The hook monitors isTyping state changes and sends indicators
  }, [setIsTyping]);

  // Handle widget close
  const handleCloseWidget = useCallback(() => {
    closeWidget();
    setIsTyping(false);
  }, [closeWidget, setIsTyping]);

  // Handle widget minimize
  const handleMinimizeWidget = useCallback(() => {
    minimizeWidget();
    setIsTyping(false);
  }, [minimizeWidget, setIsTyping]);

  // Retry connection if needed
  useEffect(() => {
    if (connectionStatus === 'error' && isOpen) {
      const retryTimer = setTimeout(() => {
        reconnect();
      }, 5000);

      return () => clearTimeout(retryTimer);
    }
  }, [connectionStatus, isOpen, reconnect]);

  return (
    <div className="livespark-widget pointer-events-auto">
      {/* Chat Panel */}
      <ChatPanel
        isOpen={isOpen}
        session={session}
        messages={messages}
        connectionStatus={connectionStatus}
        isTyping={isTyping}
        agentTyping={agentTyping}
        error={error}
        onClose={handleCloseWidget}
        onSendMessage={handleSendMessage}
        onTyping={handleTyping}
        onMinimize={handleMinimizeWidget}
        
        // Registration props
        visitor={visitor}
        isRegistered={isRegistered}
        registrationStep={registrationStep}
        registrationError={registrationError}
        onRegisterVisitor={handleRegisterVisitor}
      />

      {/* Chat Button */}
      <ChatButton
        isOpen={isOpen}
        unreadCount={unreadCount}
        connectionStatus={connectionStatus}
        onClick={isOpen ? handleCloseWidget : handleOpenWidget}
      />
    </div>
  );
};