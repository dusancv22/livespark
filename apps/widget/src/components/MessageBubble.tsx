import { useMemo } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import type { ChatMessage } from '../services/chat';
import { renderSafeText } from '../utils/sanitizer';

type MessageDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'failed';

interface MessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  showTimestamp?: boolean;
}

const formatTime = (dateString: string): string => {
  try {
    const date = new Date(dateString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
};

const getDeliveryIcon = (status: MessageDeliveryStatus = 'sent') => {
  switch (status) {
    case 'pending':
      return '⏳';
    case 'sent':
      return '✓';
    case 'delivered':
      return '✓✓';
    case 'failed':
      return '❌';
    default:
      return '';
  }
};

export const MessageBubble: FunctionComponent<MessageBubbleProps> = ({
  message,
  isOwn,
  showTimestamp = true,
}) => {
  const sanitizedContent = useMemo(() => {
    return renderSafeText(message.content);
  }, [message.content]);

  const bubbleClasses = isOwn
    ? 'bg-blue-500 text-white ml-auto'
    : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100';

  const containerClasses = isOwn ? 'justify-end' : 'justify-start';

  return (
    <div className={`flex ${containerClasses} mb-4 px-4`}>
      <div className="flex flex-col max-w-xs lg:max-w-md">
        {/* Message bubble */}
        <div className={`rounded-2xl px-4 py-2 shadow-sm ${bubbleClasses}`}>
          {message.message_type === 'text' ? (
            <div
              className="text-sm leading-relaxed break-words"
              dangerouslySetInnerHTML={{ __html: sanitizedContent }}
            />
          ) : (
            <div className="text-sm leading-relaxed break-words">
              {message.content}
            </div>
          )}
        </div>
        
        {/* Timestamp and delivery status */}
        {showTimestamp && (
          <div className={`flex items-center space-x-1 mt-1 text-xs text-gray-500 ${
            isOwn ? 'justify-end' : 'justify-start'
          }`}>
            <span>{formatTime(message.created_at)}</span>
            {isOwn && message.delivery_status && (
              <span className="text-xs opacity-75">
                {getDeliveryIcon(message.delivery_status)}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};