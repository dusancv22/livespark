import type { FunctionComponent } from 'preact';
import type { ConnectionStatus } from '../services/chat';

interface ChatButtonProps {
  isOpen: boolean;
  unreadCount: number;
  connectionStatus: ConnectionStatus;
  onClick: () => void;
  className?: string;
}

export const ChatButton: FunctionComponent<ChatButtonProps> = ({
  isOpen,
  unreadCount,
  connectionStatus,
  onClick,
  className = '',
}) => {
  const getStatusIndicator = () => {
    if (isOpen) return null;
    
    switch (connectionStatus) {
      case 'connecting':
        return (
          <div className="absolute -top-1 -right-1 w-3 h-3 bg-yellow-500 rounded-full animate-pulse" />
        );
      case 'connected':
        return (
          <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full" />
        );
      case 'error':
        return (
          <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full animate-pulse" />
        );
      default:
        return null;
    }
  };

  const getUnreadBadge = () => {
    if (isOpen || unreadCount <= 0) return null;
    
    return (
      <div className="absolute -top-2 -right-2 min-w-[20px] h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center px-1.5 font-medium animate-bounce">
        {unreadCount > 99 ? '99+' : unreadCount}
      </div>
    );
  };

  const buttonLabel = isOpen ? 'Close chat' : 'Open chat';
  const isOffline = connectionStatus === 'disconnected';
  const hasError = connectionStatus === 'error';

  const getTooltipMessage = () => {
    if (isOpen) return null;
    if (hasError) return 'Connection error - please refresh';
    if (isOffline) return 'Click to start chatting';
    return 'Chat is available';
  };

  return (
    <button
      onClick={onClick}
      className={`
        relative group
        w-14 h-14 rounded-full shadow-lg hover:shadow-xl
        transition-all duration-300 ease-out
        focus:outline-none focus:ring-4 focus:ring-blue-500/20
        ${isOpen 
          ? 'bg-gray-100 hover:bg-gray-200 text-gray-600' 
          : hasError
            ? 'bg-red-500 hover:bg-red-600 text-white'
            : isOffline
              ? 'bg-gray-500 hover:bg-gray-600 text-white'
              : 'bg-blue-500 hover:bg-blue-600 text-white hover:scale-105'
        }
        ${!isOpen && !hasError && 'animate-bounce-gentle'}
        ${className}
      `}
      aria-label={buttonLabel}
      title={buttonLabel}
    >
      {/* Button content */}
      <div className="relative flex items-center justify-center w-full h-full">
        {isOpen ? (
          // Close icon
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          // Chat icon
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
        )}
      </div>

      {/* Status indicator */}
      {getStatusIndicator()}

      {/* Unread badge */}
      {getUnreadBadge()}

      {/* Hover tooltip for connection status */}
      {!isOpen && getTooltipMessage() && (
        <div className="absolute bottom-16 right-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
          <div className="bg-black text-white text-xs rounded px-2 py-1 whitespace-nowrap">
            {getTooltipMessage()}
          </div>
        </div>
      )}
    </button>
  );
};