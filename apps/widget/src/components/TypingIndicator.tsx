import type { FunctionComponent } from 'preact';

interface TypingIndicatorProps {
  isVisible: boolean;
  senderName?: string;
}

export const TypingIndicator: FunctionComponent<TypingIndicatorProps> = ({
  isVisible,
  senderName = 'Agent',
}) => {
  if (!isVisible) return null;

  return (
    <div className="flex items-center space-x-3 px-4 py-2 text-sm text-gray-500 dark:text-gray-400">
      <div className="flex space-x-1">
        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
      </div>
      <span>{senderName} is typing...</span>
    </div>
  );
};