// Minimal real-time service using polling for small bundle size
// In the future, this could be replaced with WebSocket connection when needed

import type { ChatMessage, ConnectionStatus } from './chat';

// Set in apps/widget/.env.local (see apps/widget/.env.example). Inlined by Vite at build time.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

type ConnectionChangeCallback = (status: ConnectionStatus) => void;
type MessageCallback = (message: ChatMessage) => void;
type TypingCallback = (isTyping: boolean) => void;
type ErrorCallback = (error: string) => void;

export class MinimalRealtimeService {
  private static connectionStatus: ConnectionStatus = 'disconnected';
  private static listeners: {
    connectionChange: ConnectionChangeCallback[];
    error: ErrorCallback[];
  } = {
    connectionChange: [],
    error: [],
  };
  
  private static subscriptions: Map<string, {
    onMessage?: MessageCallback;
    onTypingChange?: TypingCallback;
    intervalId?: NodeJS.Timeout;
    lastMessageId?: string;
  }> = new Map();

  static getConnectionStatus(): ConnectionStatus {
    return this.connectionStatus;
  }

  static onConnectionChange(callback: ConnectionChangeCallback) {
    this.listeners.connectionChange.push(callback);
    return () => {
      const index = this.listeners.connectionChange.indexOf(callback);
      if (index > -1) {
        this.listeners.connectionChange.splice(index, 1);
      }
    };
  }

  static onError(callback: ErrorCallback) {
    this.listeners.error.push(callback);
    return () => {
      const index = this.listeners.error.indexOf(callback);
      if (index > -1) {
        this.listeners.error.splice(index, 1);
      }
    };
  }

  private static notifyConnectionChange(status: ConnectionStatus) {
    this.connectionStatus = status;
    this.listeners.connectionChange.forEach(callback => {
      try {
        callback(status);
      } catch (error) {
        console.error('Error in connection change callback:', error);
      }
    });
  }

  private static notifyError(error: string) {
    this.listeners.error.forEach(callback => {
      try {
        callback(error);
      } catch (e) {
        console.error('Error in error callback:', e);
      }
    });
  }

  static async initialize(): Promise<void> {
    try {
      this.notifyConnectionChange('connecting');
      
      // Simple health check to verify connection
      const response = await fetch(`${SUPABASE_URL}/rest/v1/`, {
        method: 'HEAD',
        headers: {
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'apikey': SUPABASE_ANON_KEY,
        },
      });
      
      if (response.ok) {
        this.notifyConnectionChange('connected');
      } else {
        throw new Error('Connection failed');
      }
    } catch (error) {
      this.notifyConnectionChange('error');
      this.notifyError(error instanceof Error ? error.message : 'Connection failed');
      throw error;
    }
  }

  static disconnect(): void {
    // Clear all subscriptions
    this.subscriptions.forEach((subscription) => {
      if (subscription.intervalId) {
        clearInterval(subscription.intervalId);
      }
    });
    this.subscriptions.clear();
    
    this.notifyConnectionChange('disconnected');
  }

  static async reconnect(): Promise<void> {
    this.disconnect();
    await new Promise(resolve => setTimeout(resolve, 1000));
    await this.initialize();
  }

  static subscribeToMessages(options: {
    sessionId: string;
    onMessage: MessageCallback;
  }): () => void {
    const channelName = `session-${options.sessionId}`;
    
    // Remove existing subscription if any
    const existing = this.subscriptions.get(channelName);
    if (existing?.intervalId) {
      clearInterval(existing.intervalId);
    }

    // Create polling subscription for new messages
    let lastMessageId: string | undefined;
    
    const pollForMessages = async () => {
      try {
        const baseUrl = `${SUPABASE_URL}/rest/v1`;
        const endpoint = `${baseUrl}/chat_messages?select=*&session_id=eq.${options.sessionId}&order=created_at.desc&limit=1`;
        
        const response = await fetch(endpoint, {
          headers: {
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'apikey': SUPABASE_ANON_KEY,
          },
        });
        
        if (response.ok) {
          const messages = await response.json();
          if (messages.length > 0) {
            const latestMessage = messages[0];
            if (latestMessage.id !== lastMessageId) {
              lastMessageId = latestMessage.id;
              // Only notify about agent messages (visitors see their own messages immediately)
              if (latestMessage.sender_type === 'agent') {
                options.onMessage(latestMessage);
              }
            }
          }
        }
      } catch (error) {
        console.error('Polling error:', error);
      }
    };

    // Poll every 2 seconds
    const intervalId = setInterval(pollForMessages, 2000);
    
    this.subscriptions.set(channelName, {
      onMessage: options.onMessage,
      intervalId,
      lastMessageId,
    });

    // Return unsubscribe function
    return () => {
      const subscription = this.subscriptions.get(channelName);
      if (subscription?.intervalId) {
        clearInterval(subscription.intervalId);
        this.subscriptions.delete(channelName);
      }
    };
  }

  static subscribeToTyping(_options: {
    sessionId: string;
    onTypingChange: TypingCallback;
  }): () => void {
    // For now, typing indicators are not implemented in polling version
    // This would require a separate table or API endpoint for typing status
    return () => {}; // No-op unsubscribe
  }

  static sendTypingIndicator(_sessionId: string, _isTyping: boolean): void {
    // For now, typing indicators are not implemented
    // This would require a separate API endpoint
  }
}