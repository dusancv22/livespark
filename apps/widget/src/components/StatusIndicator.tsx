import type { FunctionComponent } from 'preact';
import type { ConnectionStatus } from '../services/chat';

interface StatusIndicatorProps {
  status: ConnectionStatus;
  className?: string;
}

const statusConfig: Record<ConnectionStatus, { color: string; animation: string; label: string }> = {
  connecting: {
    color: 'bg-yellow-500',
    animation: 'animate-pulse',
    label: 'Connecting...',
  },
  connected: {
    color: 'bg-green-500',
    animation: '',
    label: 'Connected',
  },
  disconnected: {
    color: 'bg-gray-500',
    animation: '',
    label: 'Offline',
  },
  error: {
    color: 'bg-red-500',
    animation: 'animate-pulse',
    label: 'Connection error',
  },
};

export const StatusIndicator: FunctionComponent<StatusIndicatorProps> = ({ 
  status, 
  className = '' 
}) => {
  const config = statusConfig[status];
  
  return (
    <div className={`flex items-center space-x-2 text-xs ${className}`}>
      <div 
        className={`w-2 h-2 rounded-full ${config.color} ${config.animation}`}
        title={config.label}
      />
      <span className="text-gray-600 dark:text-gray-300">
        {config.label}
      </span>
    </div>
  );
};