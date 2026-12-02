import { useState, useRef, useEffect } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import { debounce } from '../utils/dom-utils';

interface MessageInputProps {
  onSendMessage: (content: string) => Promise<any>;
  onTyping: (isTyping: boolean) => void;
  disabled?: boolean;
  placeholder?: string;
  maxLength?: number;
}

export const MessageInput: FunctionComponent<MessageInputProps> = ({
  onSendMessage,
  onTyping,
  disabled = false,
  placeholder = 'Type your message...',
  maxLength = 2000,
}) => {
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  
  // Debounced typing indicator
  const debouncedStopTyping = useRef(
    debounce(() => onTyping(false), 1000)
  );

  // Auto-resize textarea
  const adjustTextareaHeight = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.style.height = 'auto';
    const maxHeight = 120; // ~5 lines
    const newHeight = Math.min(textarea.scrollHeight, maxHeight);
    textarea.style.height = `${newHeight}px`;
  };

  // Handle input change
  const handleInputChange = (e: Event) => {
    const target = e.target as HTMLTextAreaElement;
    const value = target.value;
    
    setContent(value);
    adjustTextareaHeight();
    
    // Typing indicators
    if (value.trim()) {
      onTyping(true);
      debouncedStopTyping.current();
    } else {
      onTyping(false);
    }
  };

  // Handle send message
  const handleSend = async () => {
    const trimmedContent = content.trim();
    if (!trimmedContent || isSending || disabled) return;

    try {
      setIsSending(true);
      
      // Cancel any pending debounced typing indicator and immediately set to false
      debouncedStopTyping.current.cancel();
      onTyping(false);
      
      await onSendMessage(trimmedContent);
      setContent('');
      
      // Reset textarea height
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } catch (error) {
      console.error('Failed to send message:', error);
    } finally {
      setIsSending(false);
    }
  };

  // Handle key press
  const handleKeyPress = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Focus textarea when component mounts
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  }, []);

  const isAtLimit = content.length >= maxLength;
  const remainingChars = maxLength - content.length;

  return (
    <div className="border-t border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 p-4">
      <div className="flex items-end space-x-3">
        {/* Textarea */}
        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            value={content}
            onInput={handleInputChange}
            onKeyPress={handleKeyPress}
            placeholder={disabled ? 'Chat is unavailable' : placeholder}
            disabled={disabled || isSending}
            maxLength={maxLength}
            className={`
              w-full resize-none rounded-lg border border-gray-300 dark:border-gray-600 
              bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100
              px-3 py-2 text-sm leading-relaxed
              placeholder-gray-500 dark:placeholder-gray-400
              focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none
              disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:cursor-not-allowed
              transition-colors duration-200
              ${isAtLimit ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}
            `}
            style={{ minHeight: '40px' }}
          />
          
          {/* Character count */}
          {remainingChars <= 100 && (
            <div className={`absolute -top-5 right-0 text-xs ${
              isAtLimit ? 'text-red-500' : 'text-gray-500'
            }`}>
              {remainingChars}
            </div>
          )}
        </div>

        {/* Send button */}
        <button
          onClick={handleSend}
          disabled={!content.trim() || isSending || disabled || isAtLimit}
          className={`
            flex-shrink-0 p-2 rounded-lg transition-all duration-200
            ${content.trim() && !disabled && !isAtLimit
              ? 'bg-blue-500 hover:bg-blue-600 text-white shadow-sm hover:shadow-md'
              : 'bg-gray-200 dark:bg-gray-700 text-gray-400 cursor-not-allowed'
            }
            ${isSending ? 'animate-pulse' : ''}
          `}
          aria-label="Send message"
        >
          {isSending ? (
            <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          ) : (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
              />
            </svg>
          )}
        </button>
      </div>
      
      {/* Help text */}
      <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        Press Enter to send, Shift+Enter for new line
      </div>
    </div>
  );
};