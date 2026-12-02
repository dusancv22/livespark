import { supabase } from '../utils/supabase';
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { 
  ChatMessage, 
  ChatSession, 
  ConnectionState, 
  ConnectionStatus,
  ConnectionConfig,
  ConnectionMetrics,
  PresenceState,
  TypingIndicator
} from '../types/chat';

export type MessageCallback = (message: ChatMessage) => void;
export type SessionCallback = (session: ChatSession) => void;
export type ConnectionCallback = (state: ConnectionState) => void;
export type PresenceCallback = (presence: PresenceState[]) => void;
export type TypingCallback = (typing: TypingIndicator) => void;

export class RealtimeService {
  private static channels: Map<string, RealtimeChannel> = new Map();
  private static reconnectAttempts: Map<string, number> = new Map();
  private static connectionCallbacks: Set<ConnectionCallback> = new Set();
  private static heartbeatInterval?: NodeJS.Timeout;
  private static connectionState: ConnectionState = {
    status: 'disconnected',
    reconnectAttempts: 0,
    channels: []
  };
  private static metrics: ConnectionMetrics = {
    totalConnections: 0,
    activeChannels: 0,
    messagesReceived: 0,
    messagesSent: 0,
    reconnectCount: 0,
    averageLatency: 0,
    uptime: 0
  };
  
  private static config: ConnectionConfig = {
    maxReconnectAttempts: 5,
    baseReconnectDelay: 1000,
    heartbeatInterval: 30000, // 30 seconds
    maxChannels: 50,
    connectionTimeout: 10000 // 10 seconds
  };
  
  private static startTime = Date.now();

  // Subscribe to new messages in a session
  static subscribeToMessages(
    sessionId: string,
    onMessage: MessageCallback,
    onError?: (error: Error) => void
  ): () => void {
    const channelName = `messages:${sessionId}`;
    
    // Remove existing subscription if any
    this.unsubscribe(channelName);

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: RealtimePostgresChangesPayload<ChatMessage>) => {
          if (payload.new) {
            this.metrics.messagesReceived++;
            onMessage(payload.new as ChatMessage);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`Subscribed to messages for session ${sessionId}`);
          this.reconnectAttempts.set(channelName, 0);
        } else if (status === 'CHANNEL_ERROR') {
          const error = new Error(`Failed to subscribe to messages for session ${sessionId}`);
          if (onError) onError(error);
          this.handleReconnect(channelName, () => 
            this.subscribeToMessages(sessionId, onMessage, onError)
          );
        }
      });

    this.channels.set(channelName, channel);

    // Return unsubscribe function
    return () => this.unsubscribe(channelName);
  }

  // Subscribe to session status changes
  static subscribeToSession(
    sessionId: string,
    onSessionUpdate: SessionCallback,
    onError?: (error: Error) => void
  ): () => void {
    const channelName = `session:${sessionId}`;
    
    // Remove existing subscription if any
    this.unsubscribe(channelName);

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_sessions',
          filter: `id=eq.${sessionId}`,
        },
        (payload: RealtimePostgresChangesPayload<ChatSession>) => {
          if (payload.new) {
            onSessionUpdate(payload.new as ChatSession);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`Subscribed to session ${sessionId}`);
          this.reconnectAttempts.set(channelName, 0);
        } else if (status === 'CHANNEL_ERROR') {
          const error = new Error(`Failed to subscribe to session ${sessionId}`);
          if (onError) onError(error);
          this.handleReconnect(channelName, () => 
            this.subscribeToSession(sessionId, onSessionUpdate, onError)
          );
        }
      });

    this.channels.set(channelName, channel);

    // Return unsubscribe function
    return () => this.unsubscribe(channelName);
  }

  // Subscribe to new sessions for a website (for agents)
  static subscribeToNewSessions(
    websiteId: string,
    onNewSession: SessionCallback,
    onError?: (error: Error) => void
  ): () => void {
    const channelName = `new-sessions:${websiteId}`;
    
    // Remove existing subscription if any
    this.unsubscribe(channelName);

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_sessions',
          filter: `website_id=eq.${websiteId}`,
        },
        (payload: RealtimePostgresChangesPayload<ChatSession>) => {
          if (payload.new) {
            onNewSession(payload.new as ChatSession);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`Subscribed to new sessions for website ${websiteId}`);
          this.reconnectAttempts.set(channelName, 0);
        } else if (status === 'CHANNEL_ERROR') {
          const error = new Error(`Failed to subscribe to new sessions for website ${websiteId}`);
          if (onError) onError(error);
          this.handleReconnect(channelName, () => 
            this.subscribeToNewSessions(websiteId, onNewSession, onError)
          );
        }
      });

    this.channels.set(channelName, channel);

    // Return unsubscribe function
    return () => this.unsubscribe(channelName);
  }

  // Unsubscribe from a specific channel
  static unsubscribe(channelName: string): void {
    const channel = this.channels.get(channelName);
    if (channel) {
      supabase.removeChannel(channel);
      this.channels.delete(channelName);
      this.reconnectAttempts.delete(channelName);
      console.log(`Unsubscribed from ${channelName}`);
    }
  }

  // Unsubscribe from all channels
  static unsubscribeAll(): void {
    for (const [channelName] of this.channels) {
      this.unsubscribe(channelName);
    }
  }

  // Handle reconnection with exponential backoff
  private static handleReconnect(channelName: string, reconnectFn: () => void): void {
    const attempts = this.reconnectAttempts.get(channelName) || 0;
    
    if (attempts >= this.config.maxReconnectAttempts) {
      console.error(`Max reconnection attempts reached for ${channelName}`);
      return;
    }

    const delay = this.config.baseReconnectDelay * Math.pow(2, attempts);
    
    setTimeout(() => {
      console.log(`Attempting to reconnect ${channelName} (attempt ${attempts + 1})`);
      // Resubscribing unsubscribes first, which clears this channel's attempt count, so
      // record the attempt after reconnecting; otherwise backoff and the limit never apply
      reconnectFn();
      this.reconnectAttempts.set(channelName, attempts + 1);
      this.updateConnectionState({ reconnectAttempts: attempts + 1 });
    }, delay);
  }

  // Check if connection is healthy
  static isConnected(): boolean {
    return supabase.realtime.isConnected();
  }

  // Get connection status
  static getConnectionStatus(): string {
    const socket = supabase.realtime;
    return socket.isConnected() ? 'connected' : 'disconnected';
  }

  // Force reconnection
  static async reconnect(): Promise<void> {
    this.updateConnectionState({ status: 'connecting' });
    try {
      await supabase.realtime.disconnect();
      await supabase.realtime.connect();
      this.updateConnectionState({ 
        status: 'connected',
        lastConnected: new Date()
      });
      this.metrics.reconnectCount++;
      this.startHeartbeat();
    } catch (error) {
      this.updateConnectionState({ 
        status: 'error',
        lastError: error as Error
      });
      throw error;
    }
  }

  // Connection state management
  static onConnectionStateChange(callback: ConnectionCallback): () => void {
    this.connectionCallbacks.add(callback);
    // Immediately call with current state
    callback(this.connectionState);
    
    return () => {
      this.connectionCallbacks.delete(callback);
    };
  }

  private static updateConnectionState(updates: Partial<ConnectionState>): void {
    this.connectionState = { ...this.connectionState, ...updates };
    this.connectionState.channels = Array.from(this.channels.keys());
    this.connectionCallbacks.forEach(callback => callback(this.connectionState));
  }

  // Heartbeat mechanism
  private static startHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }

    this.heartbeatInterval = setInterval(() => {
      if (!this.isConnected()) {
        this.updateConnectionState({ status: 'disconnected' });
        this.reconnect().catch(console.error);
      }
    }, this.config.heartbeatInterval);
  }

  private static stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = undefined;
    }
  }

  // Connection configuration
  static updateConfig(newConfig: Partial<ConnectionConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  static getConfig(): ConnectionConfig {
    return { ...this.config };
  }

  // Metrics
  static getMetrics(): ConnectionMetrics {
    const uptime = Date.now() - this.startTime;
    return {
      ...this.metrics,
      activeChannels: this.channels.size,
      uptime
    };
  }

  static resetMetrics(): void {
    this.metrics = {
      totalConnections: 0,
      activeChannels: 0,
      messagesReceived: 0,
      messagesSent: 0,
      reconnectCount: 0,
      averageLatency: 0,
      uptime: 0
    };
    this.startTime = Date.now();
  }

  // Presence tracking
  static subscribeToPresence(
    channelName: string,
    onPresenceChange: PresenceCallback,
    onError?: (error: Error) => void
  ): () => void {
    this.unsubscribe(channelName);

    const channel = supabase
      .channel(channelName, {
        config: {
          presence: {
            key: 'user_id'
          }
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const presenceState = channel.presenceState();
        const presence = Object.values(presenceState).flat() as PresenceState[];
        onPresenceChange(presence);
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        const presenceState = channel.presenceState();
        const presence = Object.values(presenceState).flat() as PresenceState[];
        onPresenceChange(presence);
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
        const presenceState = channel.presenceState();
        const presence = Object.values(presenceState).flat() as PresenceState[];
        onPresenceChange(presence);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`Subscribed to presence ${channelName}`);
        } else if (status === 'CHANNEL_ERROR') {
          const error = new Error(`Failed to subscribe to presence ${channelName}`);
          if (onError) onError(error);
        }
      });

    this.channels.set(channelName, channel);
    return () => this.unsubscribe(channelName);
  }

  // Update presence
  static async updatePresence(
    channelName: string,
    presence: Omit<PresenceState, 'last_seen'>
  ): Promise<void> {
    const channel = this.channels.get(channelName);
    if (channel) {
      await channel.track({
        ...presence,
        last_seen: new Date().toISOString()
      });
    }
  }

  // Typing indicators
  static subscribeToTyping(
    sessionId: string,
    onTypingChange: TypingCallback,
    onError?: (error: Error) => void
  ): () => void {
    const channelName = `typing:${sessionId}`;
    this.unsubscribe(channelName);

    const channel = supabase
      .channel(channelName)
      .on('broadcast', { event: 'typing' }, (payload) => {
        onTypingChange(payload.payload as TypingIndicator);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`Subscribed to typing indicators for session ${sessionId}`);
        } else if (status === 'CHANNEL_ERROR') {
          const error = new Error(`Failed to subscribe to typing indicators for session ${sessionId}`);
          if (onError) onError(error);
        }
      });

    this.channels.set(channelName, channel);
    return () => this.unsubscribe(channelName);
  }

  // Send typing indicator
  static async sendTypingIndicator(
    sessionId: string,
    indicator: Omit<TypingIndicator, 'started_at'>
  ): Promise<void> {
    const channelName = `typing:${sessionId}`;
    const channel = this.channels.get(channelName);
    
    if (channel) {
      await channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          ...indicator,
          started_at: new Date().toISOString()
        }
      });
    }
  }

  // Initialize connection
  static async initialize(): Promise<void> {
    this.updateConnectionState({ status: 'connecting' });
    
    try {
      // Set up connection event listeners
      supabase.realtime.onOpen(() => {
        this.updateConnectionState({ 
          status: 'connected',
          lastConnected: new Date(),
          reconnectAttempts: 0
        });
        this.metrics.totalConnections++;
        this.startHeartbeat();
      });

      supabase.realtime.onClose(() => {
        this.updateConnectionState({ status: 'disconnected' });
        this.stopHeartbeat();
      });

      supabase.realtime.onError((error) => {
        this.updateConnectionState({ 
          status: 'error',
          lastError: error
        });
      });

      await supabase.realtime.connect();
    } catch (error) {
      this.updateConnectionState({ 
        status: 'error',
        lastError: error as Error
      });
      throw error;
    }
  }

  // Cleanup on shutdown
  static shutdown(): void {
    this.unsubscribeAll();
    this.stopHeartbeat();
    this.connectionCallbacks.clear();
    supabase.realtime.disconnect();
  }
}