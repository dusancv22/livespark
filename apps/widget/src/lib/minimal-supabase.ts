// Minimal Supabase client implementation with basic realtime support
// This reduces bundle size significantly compared to full @supabase/supabase-js

// Set in apps/widget/.env.local (see apps/widget/.env.example). Inlined by Vite at build time.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Minimal WebSocket implementation for realtime features

interface RealtimeSubscription {
  event: string;
  schema: string;
  table: string;
  filter?: string;
}

interface BroadcastEvent {
  event: string;
  payload: any;
}

interface ChannelOptions {
  config?: {
    broadcast?: { self?: boolean };
    presence?: { key?: string };
  };
}

type ChannelCallback = (payload: any) => void;
type StatusCallback = (status: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'CLOSED') => void;

class MinimalRealtimeChannel {
  private channelName: string;
  private ws: WebSocket | null = null;
  private subscriptions: Map<string, ChannelCallback> = new Map();
  private statusCallback: StatusCallback | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private heartbeatInterval: number | undefined;
  private isSubscribed = false;
  private channelPresenceState: Record<string, any> = {};

  constructor(channelName: string, private options: ChannelOptions = {}) {
    this.channelName = channelName;
  }

  on(type: string, filter: RealtimeSubscription | BroadcastEvent | { event: string }, callback: ChannelCallback): this {
    if (type === 'postgres_changes') {
      const sub = filter as RealtimeSubscription;
      const key = `${type}:${sub.event}:${sub.table}:${sub.filter || '*'}`;
      this.subscriptions.set(key, callback);
    } else if (type === 'broadcast') {
      const broadcast = filter as BroadcastEvent;
      const key = `${type}:${broadcast.event}`;
      this.subscriptions.set(key, callback);
    } else if (type === 'presence') {
      const presence = filter as { event: string };
      const key = `${type}:${presence.event}`;
      this.subscriptions.set(key, callback);
    }
    return this;
  }

  subscribe(statusCallback?: StatusCallback | null): this {
    this.statusCallback = statusCallback || null;
    
    // If already have subscriptions defined, connect immediately
    if (this.subscriptions.size > 0) {
      this.connect();
    } else {
      // Delay connection to allow subscriptions to be added
      setTimeout(() => {
        if (this.subscriptions.size > 0) {
          this.connect();
        }
      }, 0);
    }
    
    return this;
  }

  private connect(): void {
    try {
      // Fix WebSocket URL format for Supabase realtime
      const wsUrl = SUPABASE_URL.replace('https://', 'wss://').replace('http://', 'ws://') + '/realtime/v1/websocket';
      const params = new URLSearchParams({
        apikey: SUPABASE_ANON_KEY,
        vsn: '1.0.0'
      });

      console.log(`🔗 Connecting to WebSocket: ${wsUrl}`);
      console.log(`🔑 Using API key: ${SUPABASE_ANON_KEY.substring(0, 20)}...`);
      this.ws = new WebSocket(`${wsUrl}?${params}`);

      // Set connection timeout
      const connectionTimeout = setTimeout(() => {
        if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
          console.error('❌ WebSocket connection timeout');
          this.ws.close();
          if (this.statusCallback) {
            this.statusCallback('CHANNEL_ERROR');
          }
        }
      }, 15000); // Increased to 15 second timeout

      this.ws.onopen = () => {
        clearTimeout(connectionTimeout);
        console.log(`✅ WebSocket connected for channel: ${this.channelName}`);
        this.reconnectAttempts = 0;
        
        // Wait a moment before joining to ensure connection is stable
        setTimeout(() => {
          console.log('🚀 Starting channel join process...');
          this.joinChannel();
          this.startHeartbeat();
        }, 100); // Reduced delay - should join faster
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          this.handleMessage(message);
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error, 'Raw data:', event.data);
        }
      };

      this.ws.onclose = (event) => {
        clearTimeout(connectionTimeout);
        console.log(`🔄 WebSocket closed: code=${event.code}, reason=${event.reason}, wasClean=${event.wasClean}`);
        this.isSubscribed = false;
        this.stopHeartbeat();
        if (this.statusCallback) {
          this.statusCallback('CLOSED');
        }
        
        // Only attempt reconnect if this wasn't a clean close and we have subscriptions
        if (!event.wasClean && this.reconnectAttempts < this.maxReconnectAttempts && this.subscriptions.size > 0) {
          console.log(`🔄 Will attempt reconnect (${this.reconnectAttempts + 1}/${this.maxReconnectAttempts})`);
          this.attemptReconnect();
        }
      };

      this.ws.onerror = (error) => {
        clearTimeout(connectionTimeout);
        console.error('WebSocket error:', error);
        if (this.statusCallback) {
          this.statusCallback('CHANNEL_ERROR');
        }
      };
    } catch (error) {
      console.error('Failed to create WebSocket connection:', error);
      if (this.statusCallback) {
        this.statusCallback('CHANNEL_ERROR');
      }
    }
  }

  private joinChannel(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('Cannot join channel: WebSocket not ready');
      return;
    }

    // Use Supabase realtime v2 channel join format
    const config: any = {
      postgres_changes: [],
      broadcast: { self: false },
      presence: { key: '' },
      ...(this.options.config || {})
    };

    // Add postgres_changes subscriptions to the config
    for (const [key] of this.subscriptions) {
      if (key.startsWith('postgres_changes:')) {
        const [, event, table, filter] = key.split(':');
        const pgChange: any = {
          event,
          schema: 'public',
          table
        };
        
        // Only add filter if it exists and is not wildcard
        if (filter && filter !== '*' && filter !== 'null' && filter !== 'undefined') {
          pgChange.filter = filter;
        }
        
        config.postgres_changes.push(pgChange);
      }
    }

    // Supabase realtime v2 expects this specific format
    // FIXED: Wrap config in { config } object as required by Supabase Realtime v2
    const ref = Date.now().toString();
    const joinMessage = {
      topic: this.channelName,
      event: 'phx_join',
      payload: { config }, // Config must be wrapped in { config } object
      ref,
      join_ref: ref // Include join_ref as seen in official Supabase client
    };

    console.log('🔗 Joining channel with payload:', JSON.stringify(joinMessage, null, 2));
    
    try {
      this.ws.send(JSON.stringify(joinMessage));
      console.log('✅ Channel join message sent successfully');
      
      // Set join timeout - reduced as connection should be faster
      setTimeout(() => {
        if (!this.isSubscribed) {
          console.error('❌ Channel join timeout for:', this.channelName);
          if (this.statusCallback) {
            this.statusCallback('CHANNEL_ERROR');
          }
        }
      }, 5000); // Reduced to 5 second join timeout
    } catch (error) {
      console.error('❌ Failed to send join message:', error);
      if (this.statusCallback) {
        this.statusCallback('CHANNEL_ERROR');
      }
    }
  }

  private handleMessage(message: any): void {
    console.log('WebSocket message received:', message);
    
    // Handle heartbeat responses
    if (message.topic === 'phoenix' && message.event === 'phx_reply') {
      return; // Ignore heartbeat replies
    }
    
    if (message.topic === this.channelName) {
      switch (message.event) {
        case 'phx_reply':
          console.log(`📩 Received phx_reply for ${this.channelName}:`, message.payload);
          if (message.payload?.status === 'ok') {
            this.isSubscribed = true;
            console.log(`✅ Channel ${this.channelName} successfully subscribed`);
            if (this.statusCallback) {
              this.statusCallback('SUBSCRIBED');
            }
          } else {
            console.error(`❌ Channel ${this.channelName} subscription failed:`, {
              status: message.payload?.status,
              response: message.payload?.response,
              error: message.payload
            });
            
            // Log specific error details for debugging
            if (message.payload?.response?.reason) {
              console.error('❌ Subscription error reason:', message.payload.response.reason);
            }
            if (message.payload?.response?.message) {
              console.error('❌ Subscription error message:', message.payload.response.message);
            }
            
            if (this.statusCallback) {
              this.statusCallback('CHANNEL_ERROR');
            }
          }
          break;

        case 'postgres_changes':
          this.handlePostgresChanges(message.payload);
          break;

        case 'broadcast':
          this.handleBroadcast(message.payload);
          break;

        case 'presence_state':
          this.handlePresenceState(message.payload);
          break;

        case 'presence_diff':
          this.handlePresenceDiff(message.payload);
          break;

        case 'phx_error':
          console.error(`Channel ${this.channelName} error:`, message.payload);
          if (this.statusCallback) {
            this.statusCallback('CHANNEL_ERROR');
          }
          break;

        case 'phx_close':
          console.log(`Channel ${this.channelName} closed`);
          this.isSubscribed = false;
          if (this.statusCallback) {
            this.statusCallback('CLOSED');
          }
          break;
      }
    }
  }

  private handlePostgresChanges(payload: any): void {
    // Handle different payload formats from Supabase
    const table = payload.table || payload.schema?.table;
    const eventType = payload.eventType || payload.type || payload.event;
    const newRecord = payload.new || payload.record;
    const oldRecord = payload.old || payload.old_record;
    
    console.log('Postgres changes received:', { table, eventType, payload });
    
    for (const [key, callback] of this.subscriptions) {
      if (key.startsWith('postgres_changes:')) {
        const [, event, subTable, filter] = key.split(':');
        
        // Check if event and table match
        if ((event === '*' || event === eventType) && subTable === table) {
          // Apply filter if specified
          if (filter && filter !== '*') {
            // Simple filter parsing for eq filters
            const filterMatch = filter.match(/(.+)=eq\.(.+)/);
            if (filterMatch) {
              const [, column, value] = filterMatch;
              if (newRecord?.[column] !== value && oldRecord?.[column] !== value) {
                continue; // Skip if filter doesn't match
              }
            }
          }
          
          callback({
            eventType,
            new: newRecord,
            old: oldRecord,
            table
          });
        }
      }
    }
  }

  private handleBroadcast(payload: any): void {
    const { event, payload: broadcastPayload } = payload;
    
    for (const [key, callback] of this.subscriptions) {
      if (key === `broadcast:${event}`) {
        callback({ event, payload: broadcastPayload });
      }
    }
  }

  private handlePresenceState(payload: any): void {
    this.channelPresenceState = payload;
    const callback = this.subscriptions.get('presence:sync');
    if (callback) {
      callback({ presenceState: this.channelPresenceState });
    }
  }

  private handlePresenceDiff(payload: any): void {
    const { joins, leaves } = payload;
    
    // Update presence state
    Object.assign(this.channelPresenceState, joins);
    for (const key of Object.keys(leaves)) {
      delete this.channelPresenceState[key];
    }

    // Notify callbacks
    const syncCallback = this.subscriptions.get('presence:sync');
    if (syncCallback) {
      syncCallback({ presenceState: this.channelPresenceState });
    }

    const joinCallback = this.subscriptions.get('presence:join');
    if (joinCallback && Object.keys(joins).length > 0) {
      joinCallback({ joins });
    }

    const leaveCallback = this.subscriptions.get('presence:leave');
    if (leaveCallback && Object.keys(leaves).length > 0) {
      leaveCallback({ leaves });
    }
  }

  async send(message: { type: string; event: string; payload: any }): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.isSubscribed) {
      throw new Error('Channel not connected');
    }

    const wsMessage = {
      topic: this.channelName,
      event: message.type === 'broadcast' ? 'broadcast' : message.event,
      payload: {
        type: message.type,
        event: message.event,
        payload: message.payload
      },
      ref: Date.now().toString()
    };

    this.ws.send(JSON.stringify(wsMessage));
  }

  async track(presence: any): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.isSubscribed) {
      throw new Error('Channel not connected');
    }

    const trackMessage = {
      topic: this.channelName,
      event: 'presence',
      payload: {
        event: 'track',
        payload: presence
      },
      ref: Date.now().toString()
    };

    this.ws.send(JSON.stringify(trackMessage));
  }

  presenceState(): Record<string, any> {
    return { ...this.channelPresenceState };
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const heartbeat = {
          topic: 'phoenix',
          event: 'heartbeat',
          payload: {},
          ref: Date.now().toString()
        };
        this.ws.send(JSON.stringify(heartbeat));
      }
    }, 30000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = undefined;
    }
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error(`Max reconnection attempts reached for channel: ${this.channelName}`);
      return;
    }

    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts);
    this.reconnectAttempts++;

    setTimeout(() => {
      console.log(`Attempting to reconnect channel ${this.channelName} (attempt ${this.reconnectAttempts})`);
      this.connect();
    }, delay);
  }

  unsubscribe(): void {
    this.isSubscribed = false;
    this.stopHeartbeat();
    
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        const leaveMessage = {
          topic: this.channelName,
          event: 'phx_leave',
          payload: {},
          ref: Date.now().toString()
        };
        this.ws.send(JSON.stringify(leaveMessage));
      }
      
      this.ws.close();
      this.ws = null;
    }
    
    this.subscriptions.clear();
  }
}

interface RestHeaders {
  'Authorization': string;
  'apikey': string;
  'Content-Type': string;
  'Prefer'?: string;
  'x-livespark-client': string;
}

interface RestOptions {
  method: string;
  headers: RestHeaders;
  body?: string;
}

class MinimalSupabaseClient {
  private baseUrl: string;
  private headers: RestHeaders;
  private channels: Map<string, MinimalRealtimeChannel> = new Map();

  constructor() {
    this.baseUrl = `${SUPABASE_URL}/rest/v1`;
    this.headers = {
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'apikey': SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      'x-livespark-client': 'widget',
    };
  }

  private async request<T = any>(
    endpoint: string, 
    options: Partial<RestOptions> = {}
  ): Promise<{ data: T | null; error: any }> {
    try {
      const url = `${this.baseUrl}/${endpoint}`;
      const requestOptions: RequestInit = {
        method: options.method || 'GET',
        headers: { ...this.headers, ...options.headers },
        body: options.body,
      };

      const response = await fetch(url, requestOptions);
      
      if (!response.ok) {
        let errorMessage = `HTTP ${response.status}`;
        try {
          const contentType = response.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const errorData = await response.json();
            // Supabase returns errors in various formats
            if (errorData.message) {
              errorMessage = errorData.message;
            } else if (errorData.error) {
              errorMessage = typeof errorData.error === 'string' 
                ? errorData.error 
                : errorData.error.message || errorMessage;
            } else if (errorData.msg) {
              errorMessage = errorData.msg;
            } else if (errorData.hint) {
              errorMessage = errorData.hint;
            }
          } else {
            const errorText = await response.text();
            if (errorText) errorMessage = errorText;
          }
        } catch {
          // Use default error message
        }
        
        return {
          data: null,
          error: {
            message: errorMessage,
            status: response.status,
          },
        };
      }

      const data = await response.json();
      return { data, error: null };
    } catch (error) {
      return {
        data: null,
        error: {
          message: error instanceof Error ? error.message : 'Network error',
        },
      };
    }
  }

  // Select operation
  from(table: string) {
    return {
      select: (columns = '*') => {
        let query = `${table}?select=${columns}`;
        let filters: string[] = [];

        const builder = {
          eq: (column: string, value: any) => {
            filters.push(`${column}=eq.${encodeURIComponent(value)}`);
            return builder;
          },
          order: (column: string, options: { ascending?: boolean } = {}) => {
            const order = options.ascending !== false ? 'asc' : 'desc';
            filters.push(`order=${column}.${order}`);
            return builder;
          },
          limit: (count: number) => {
            filters.push(`limit=${count}`);
            return builder;
          },
          single: async () => {
            const endpoint = query + (filters.length ? '&' + filters.join('&') : '');
            return this.request(endpoint);
          },
          execute: async () => {
            const endpoint = query + (filters.length ? '&' + filters.join('&') : '');
            return this.request(endpoint);
          },
        };
        return builder;
      },

      // Insert operation
      insert: (data: any) => ({
        select: (columns = '*') => ({
          single: async () => {
            const endpoint = `${table}?select=${encodeURIComponent(columns)}`;
            const result = await this.request(endpoint, {
              method: 'POST',
              headers: {
                ...this.headers,
                'Prefer': 'return=representation',
              },
              body: JSON.stringify(data),
            });
            
            // Supabase returns an array even for single inserts, extract first element
            if (result.data && Array.isArray(result.data) && result.data.length > 0) {
              return {
                ...result,
                data: result.data[0]
              };
            }
            
            // If not an array or empty array, there might be an issue
            if (result.data && Array.isArray(result.data) && result.data.length === 0) {
              return {
                ...result,
                error: { message: 'No record created' }
              };
            }
            
            return result;
          },
        }),
      }),

      // Update operation  
      update: (data: any) => ({
        eq: (column: string, value: any) => ({
          select: (_columns = '*') => ({
            single: async () => {
              const endpoint = `${table}?${column}=eq.${encodeURIComponent(value)}`;
              return this.request(endpoint, {
                method: 'PATCH',
                headers: {
                  ...this.headers,
                  'Prefer': 'return=representation',
                },
                body: JSON.stringify(data),
              });
            },
          }),
          execute: async () => {
            const endpoint = `${table}?${column}=eq.${encodeURIComponent(value)}`;
            return this.request(endpoint, {
              method: 'PATCH',
              body: JSON.stringify(data),
            });
          },
        }),
      }),
    };
  }

  // Health check
  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/`, {
        method: 'HEAD',
        headers: {
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'apikey': SUPABASE_ANON_KEY,
        },
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  // Test WebSocket connectivity
  async testWebSocketConnection(): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const wsUrl = SUPABASE_URL.replace('https://', 'wss://') + '/realtime/v1/websocket';
        const params = new URLSearchParams({
          apikey: SUPABASE_ANON_KEY,
          vsn: '1.0.0'
        });
        
        const testWs = new WebSocket(`${wsUrl}?${params}`);
        
        const timeout = setTimeout(() => {
          testWs.close();
          resolve(false);
        }, 5000);
        
        testWs.onopen = () => {
          clearTimeout(timeout);
          testWs.close();
          resolve(true);
        };
        
        testWs.onerror = () => {
          clearTimeout(timeout);
          resolve(false);
        };
        
        testWs.onclose = () => {
          clearTimeout(timeout);
        };
      } catch {
        resolve(false);
      }
    });
  }

  // Realtime functionality
  channel(channelName: string, options: ChannelOptions = {}): MinimalRealtimeChannel {
    // Remove existing channel if any
    const existing = this.channels.get(channelName);
    if (existing) {
      existing.unsubscribe();
    }

    const channel = new MinimalRealtimeChannel(channelName, options);
    this.channels.set(channelName, channel);
    return channel;
  }

  removeChannel(channel: MinimalRealtimeChannel): void {
    for (const [name, ch] of this.channels) {
      if (ch === channel) {
        ch.unsubscribe();
        this.channels.delete(name);
        break;
      }
    }
  }

  removeAllChannels(): void {
    for (const channel of this.channels.values()) {
      channel.unsubscribe();
    }
    this.channels.clear();
  }

  getChannels(): MinimalRealtimeChannel[] {
    return Array.from(this.channels.values());
  }
}

export const supabase = new MinimalSupabaseClient();

export const connectWithRetry = async (retries = 3, delay = 1000): Promise<boolean> => {
  for (let i = 0; i < retries; i++) {
    try {
      console.log(`Connection attempt ${i + 1}/${retries}`);
      
      // Test REST API first
      const isRestHealthy = await supabase.healthCheck();
      if (!isRestHealthy) {
        throw new Error('REST API not available');
      }
      
      // Test WebSocket connectivity
      const isWsHealthy = await supabase.testWebSocketConnection();
      if (!isWsHealthy) {
        throw new Error('WebSocket not available');
      }
      
      console.log('✅ Connection test successful');
      return true;
    } catch (error) {
      console.error(`Connection attempt ${i + 1} failed:`, error);
    }
    
    if (i < retries - 1) {
      const waitTime = delay * Math.pow(2, i);
      console.log(`Retrying in ${waitTime}ms...`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
  }
  
  console.error('❌ All connection attempts failed');
  return false;
};