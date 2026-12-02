import { useEffect, useRef } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import type { ChatMessage, ChatSession, ConnectionStatus } from '../services/chat';
import type { Visitor, VisitorRegistration } from '../../../../packages/shared/src/types/chat';
import { MessageList } from './MessageList';
import { MessageInput } from './MessageInput';
import { StatusIndicator } from './StatusIndicator';
import { RegistrationForm } from './RegistrationForm';
import { trapFocus } from '../utils/dom-utils';

interface ChatPanelProps {
  isOpen: boolean;
  session: ChatSession | null;
  messages: ChatMessage[];
  connectionStatus: ConnectionStatus;
  isTyping: boolean;
  agentTyping: boolean;
  error: string | null;
  onClose: () => void;
  onSendMessage: (content: string) => Promise<any>;
  onTyping: (isTyping: boolean) => void;
  onMinimize: () => void;
  className?: string;
  
  // Registration props
  visitor: Visitor | null;
  isRegistered: boolean;
  registrationStep: 'required' | 'in-progress' | 'completed';
  registrationError: string | null;
  onRegisterVisitor: (data: VisitorRegistration) => Promise<void>;
}

export const ChatPanel: FunctionComponent<ChatPanelProps> = ({
  isOpen,
  session,
  messages,
  connectionStatus,
  // isTyping - unused but kept for interface compatibility
  agentTyping,
  error,
  onClose,
  onSendMessage,
  onTyping,
  onMinimize,
  className = '',
  
  // Registration props
  isRegistered,
  registrationStep,
  registrationError,
  onRegisterVisitor,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const cleanupFocusTrap = useRef<(() => void) | null>(null);

  // Set up focus trap when panel opens
  useEffect(() => {
    if (isOpen && panelRef.current) {
      cleanupFocusTrap.current = trapFocus(panelRef.current);
    }
    
    return () => {
      if (cleanupFocusTrap.current) {
        cleanupFocusTrap.current();
        cleanupFocusTrap.current = null;
      }
    };
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDisconnected = connectionStatus === 'disconnected' || connectionStatus === 'error';
  const canSendMessages = connectionStatus === 'connected' && !error && isRegistered;
  const showRegistrationForm = !isRegistered || registrationStep === 'required';
  const headerTitle = showRegistrationForm ? 'Start Your Chat' : (session?.agent_id ? 'Chat Support' : 'Live Chat');

  return (
    <div
      ref={panelRef}
      className={`
        fixed bottom-20 right-5 w-80 h-96 max-h-[70vh]
        bg-white dark:bg-gray-800 rounded-lg shadow-2xl
        border border-gray-200 dark:border-gray-700
        flex flex-col overflow-hidden
        animate-slide-up
        z-50
        ${className}
      `}
      role="dialog"
      aria-labelledby="chat-title"
      aria-modal="true"
    >
      {/* Header */}
      <div className="bg-blue-500 text-white px-4 py-3 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            <h3 id="chat-title" className="font-semibold text-sm">
              {headerTitle}
            </h3>
          </div>
        </div>
        
        <div className="flex items-center space-x-2">
          {/* Minimize button */}
          <button
            onClick={onMinimize}
            className="p-1 rounded hover:bg-blue-600 transition-colors"
            aria-label="Minimize chat"
            title="Minimize"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
            </svg>
          </button>
          
          {/* Close button */}
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-blue-600 transition-colors"
            aria-label="Close chat"
            title="Close"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Status bar - only show for chat interface */}
      {!showRegistrationForm && (
        <div className="bg-gray-50 dark:bg-gray-900 px-4 py-2 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
          <StatusIndicator status={connectionStatus} />
          
          {error && (
            <div className="mt-1 text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 overflow-hidden">
        {showRegistrationForm ? (
          // Registration form
          <RegistrationForm
            onSubmit={onRegisterVisitor}
            loading={registrationStep === 'in-progress'}
            error={registrationError ?? undefined}
            className="h-full"
          />
        ) : isDisconnected ? (
          // Offline message
          <div className="flex items-center justify-center h-full px-4">
            <div className="text-center text-gray-500 dark:text-gray-400">
              <div className="text-4xl mb-3">📡</div>
              <div className="font-medium mb-2">Connection lost</div>
              <div className="text-sm">
                {connectionStatus === 'error' 
                  ? 'Unable to connect to chat service'
                  : 'Please check your internet connection'
                }
              </div>
            </div>
          </div>
        ) : (
          // Chat interface
          <MessageList
            messages={messages}
            isTyping={agentTyping}
            className="h-full"
          />
        )}
      </div>

      {/* Input area - only show for chat interface */}
      {!showRegistrationForm && (
        <div className="flex-shrink-0">
          <MessageInput
            onSendMessage={onSendMessage}
            onTyping={onTyping}
            disabled={!canSendMessages}
            placeholder={
              isDisconnected 
                ? 'Reconnecting...' 
                : session?.agent_id 
                  ? 'Type your message...'
                  : 'Type your message to start chatting...'
            }
          />
        </div>
      )}
    </div>
  );
};