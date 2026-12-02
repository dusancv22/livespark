import { useEffect, useRef } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import type { ChatMessage } from '../services/chat';
import { MessageBubble } from './MessageBubble';
import { TypingIndicator } from './TypingIndicator';
import { scrollToBottom } from '../utils/dom-utils';

interface MessageListProps {
  messages: ChatMessage[];
  isTyping: boolean;
  className?: string;
}

export const MessageList: FunctionComponent<MessageListProps> = ({
  messages,
  isTyping,
  className = '',
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (scrollRef.current && shouldAutoScrollRef.current) {
      scrollToBottom(scrollRef.current);
    }
  }, [messages, isTyping]);

  // Check if user is at bottom to determine auto-scroll behavior
  const handleScroll = () => {
    if (!scrollRef.current) return;
    
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    const isAtBottom = Math.abs(scrollHeight - clientHeight - scrollTop) < 10;
    shouldAutoScrollRef.current = isAtBottom;
  };

  // Welcome message component
  const WelcomeMessage = () => (
    <div className="flex justify-center mb-4 px-4">
      <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg px-4 py-3 text-center">
        <div className="text-2xl mb-2">👋</div>
        <div className="text-sm text-gray-600 dark:text-gray-300">
          Welcome! How can we help you today?
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={scrollRef}
      className={`flex-1 overflow-y-auto scroll-smooth ${className}`}
      onScroll={handleScroll}
      style={{ scrollBehavior: 'smooth' }}
    >
      <div className="py-4">
        {/* Welcome message if no messages */}
        {messages.length === 0 && <WelcomeMessage />}
        
        {/* Messages */}
        {messages.map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            isOwn={message.sender_type === 'visitor'}
          />
        ))}
        
        {/* Typing indicator */}
        <TypingIndicator isVisible={isTyping} />
      </div>
    </div>
  );
};