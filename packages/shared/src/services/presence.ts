import { RealtimeService } from './realtime';
import type { 
  PresenceState, 
  PresenceStatus,
  SenderType
} from '../types/chat';

interface PresenceConfig {
  heartbeatInterval: number;
  awayTimeout: number;
  offlineTimeout: number;
  maxPresenceEntries: number;
}

interface PresenceCallbacks {
  onPresenceUpdate: (presence: PresenceState[]) => void;
  onUserJoin: (user: PresenceState) => void;
  onUserLeave: (user: PresenceState) => void;
  onStatusChange: (userId: string, oldStatus: PresenceStatus, newStatus: PresenceStatus) => void;
}

interface SubscriptionInfo {
  channelName: string;
  unsubscribe: () => void;
  lastUpdate: Date;
}

export class PresenceService {
  private static subscriptions: Map<string, SubscriptionInfo> = new Map();
  private static userPresence: Map<string, PresenceState> = new Map();
  private static heartbeatIntervals: Map<string, NodeJS.Timeout> = new Map();
  private static awayTimeouts: Map<string, NodeJS.Timeout> = new Map();
  private static offlineTimeouts: Map<string, NodeJS.Timeout> = new Map();
  
  private static config: PresenceConfig = {
    heartbeatInterval: 30000, // 30 seconds
    awayTimeout: 300000, // 5 minutes
    offlineTimeout: 600000, // 10 minutes
    maxPresenceEntries: 1000
  };

  private static callbacks: Map<string, Partial<PresenceCallbacks>> = new Map();

  // Initialize presence service
  static initialize(customConfig?: Partial<PresenceConfig>): void {
    if (customConfig) {
      this.config = { ...this.config, ...customConfig };
    }

    // Clean up any existing intervals
    this.cleanup();

    console.log('Presence service initialized');
  }

  // Subscribe to presence updates for a channel
  static subscribeToPresence(
    channelName: string,
    callbacks: Partial<PresenceCallbacks>
  ): () => void {
    // Store callbacks
    this.callbacks.set(channelName, callbacks);

    // Create subscription
    const unsubscribe = RealtimeService.subscribeToPresence(
      channelName,
      (presence: PresenceState[]) => {
        this.handlePresenceUpdate(channelName, presence);
      },
      (error) => {
        console.error(`Presence subscription error for ${channelName}:`, error);
      }
    );

    // Store subscription info
    this.subscriptions.set(channelName, {
      channelName,
      unsubscribe,
      lastUpdate: new Date()
    });

    console.log(`Subscribed to presence updates for ${channelName}`);

    // Return unsubscribe function
    return () => {
      this.unsubscribe(channelName);
    };
  }

  // Unsubscribe from presence updates
  static unsubscribe(channelName: string): void {
    const subscription = this.subscriptions.get(channelName);
    if (subscription) {
      subscription.unsubscribe();
      this.subscriptions.delete(channelName);
      this.callbacks.delete(channelName);
      console.log(`Unsubscribed from presence updates for ${channelName}`);
    }
  }

  // Update user presence
  static async updatePresence(
    channelName: string,
    userId: string,
    status: PresenceStatus,
    metadata?: PresenceState['metadata']
  ): Promise<void> {
    const presenceData: Omit<PresenceState, 'last_seen'> = {
      user_id: userId,
      status,
      metadata
    };

    try {
      await RealtimeService.updatePresence(channelName, presenceData);
      
      // Update local cache
      const currentPresence = this.userPresence.get(userId);
      const newPresence: PresenceState = {
        ...presenceData,
        last_seen: new Date().toISOString()
      };
      
      this.userPresence.set(userId, newPresence);

      // Set up automatic status transitions
      this.setupStatusTransitions(channelName, userId);

      // Trigger status change callback if status changed
      if (currentPresence && currentPresence.status !== status) {
        const callbacks = this.callbacks.get(channelName);
        callbacks?.onStatusChange?.(userId, currentPresence.status, status);
      }

      console.log(`Updated presence for user ${userId} to ${status}`);
    } catch (error) {
      console.error(`Failed to update presence for user ${userId}:`, error);
    }
  }

  // Set user as online
  static async setOnline(
    channelName: string,
    userId: string,
    metadata?: PresenceState['metadata']
  ): Promise<void> {
    await this.updatePresence(channelName, userId, 'online', metadata);
  }

  // Set user as away
  static async setAway(
    channelName: string,
    userId: string,
    metadata?: PresenceState['metadata']
  ): Promise<void> {
    await this.updatePresence(channelName, userId, 'away', metadata);
  }

  // Set user as offline
  static async setOffline(
    channelName: string,
    userId: string
  ): Promise<void> {
    const currentPresence = this.userPresence.get(userId);
    if (currentPresence) {
      await this.updatePresence(channelName, userId, 'offline', currentPresence.metadata);
      this.cleanupUserTimeouts(userId);
    }
  }

  // Update user activity (resets away/offline timers)
  static async updateActivity(
    channelName: string,
    userId: string
  ): Promise<void> {
    const currentPresence = this.userPresence.get(userId);
    if (currentPresence && currentPresence.status !== 'offline') {
      // Reset to online if user was away
      if (currentPresence.status === 'away') {
        await this.setOnline(channelName, userId, currentPresence.metadata);
      } else {
        // Just update the last_seen timestamp
        const updatedPresence: PresenceState = {
          ...currentPresence,
          last_seen: new Date().toISOString()
        };
        this.userPresence.set(userId, updatedPresence);
      }

      // Reset timers
      this.setupStatusTransitions(channelName, userId);
    }
  }

  // Get presence for a specific user
  static getUserPresence(userId: string): PresenceState | undefined {
    return this.userPresence.get(userId);
  }

  // Get all users' presence for a channel
  static getChannelPresence(channelName: string): PresenceState[] {
    // In a real implementation, this would filter by channel
    // For now, return all cached presence data
    return Array.from(this.userPresence.values());
  }

  // Get online users for a channel
  static getOnlineUsers(channelName: string): PresenceState[] {
    return this.getChannelPresence(channelName).filter(
      presence => presence.status === 'online'
    );
  }

  // Get away users for a channel
  static getAwayUsers(channelName: string): PresenceState[] {
    return this.getChannelPresence(channelName).filter(
      presence => presence.status === 'away'
    );
  }

  // Get offline users for a channel
  static getOfflineUsers(channelName: string): PresenceState[] {
    return this.getChannelPresence(channelName).filter(
      presence => presence.status === 'offline'
    );
  }

  // Get presence count by status
  static getPresenceCount(channelName: string): {
    online: number;
    away: number;
    offline: number;
    total: number;
  } {
    const presence = this.getChannelPresence(channelName);
    
    return {
      online: presence.filter(p => p.status === 'online').length,
      away: presence.filter(p => p.status === 'away').length,
      offline: presence.filter(p => p.status === 'offline').length,
      total: presence.length
    };
  }

  // Check if user is online
  static isUserOnline(userId: string): boolean {
    const presence = this.getUserPresence(userId);
    return presence?.status === 'online';
  }

  // Handle presence updates from realtime service
  private static handlePresenceUpdate(
    channelName: string,
    presence: PresenceState[]
  ): void {
    const callbacks = this.callbacks.get(channelName);
    const previousPresence = new Map(this.userPresence);

    // Update local cache
    presence.forEach(p => {
      this.userPresence.set(p.user_id, p);
    });

    // Detect new users (joins)
    presence.forEach(p => {
      if (!previousPresence.has(p.user_id)) {
        callbacks?.onUserJoin?.(p);
        console.log(`User ${p.user_id} joined ${channelName}`);
      }
    });

    // Detect users who left
    previousPresence.forEach((prevPresence, userId) => {
      const stillPresent = presence.find(p => p.user_id === userId);
      if (!stillPresent) {
        callbacks?.onUserLeave?.(prevPresence);
        console.log(`User ${userId} left ${channelName}`);
        this.userPresence.delete(userId);
        this.cleanupUserTimeouts(userId);
      }
    });

    // Trigger presence update callback
    callbacks?.onPresenceUpdate?.(presence);

    // Update subscription timestamp
    const subscription = this.subscriptions.get(channelName);
    if (subscription) {
      subscription.lastUpdate = new Date();
    }
  }

  // Setup automatic status transitions (away/offline timeouts)
  private static setupStatusTransitions(channelName: string, userId: string): void {
    this.cleanupUserTimeouts(userId);

    // Set away timeout
    const awayTimeout = setTimeout(async () => {
      const currentPresence = this.userPresence.get(userId);
      if (currentPresence && currentPresence.status === 'online') {
        await this.setAway(channelName, userId, currentPresence.metadata);
      }
    }, this.config.awayTimeout);

    // Set offline timeout
    const offlineTimeout = setTimeout(async () => {
      const currentPresence = this.userPresence.get(userId);
      if (currentPresence && currentPresence.status !== 'offline') {
        await this.setOffline(channelName, userId);
      }
    }, this.config.offlineTimeout);

    this.awayTimeouts.set(userId, awayTimeout);
    this.offlineTimeouts.set(userId, offlineTimeout);
  }

  // Cleanup timeouts for a specific user
  private static cleanupUserTimeouts(userId: string): void {
    const awayTimeout = this.awayTimeouts.get(userId);
    if (awayTimeout) {
      clearTimeout(awayTimeout);
      this.awayTimeouts.delete(userId);
    }

    const offlineTimeout = this.offlineTimeouts.get(userId);
    if (offlineTimeout) {
      clearTimeout(offlineTimeout);
      this.offlineTimeouts.delete(userId);
    }
  }

  // Update configuration
  static updateConfig(newConfig: Partial<PresenceConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  static getConfig(): PresenceConfig {
    return { ...this.config };
  }

  // Get subscription info
  static getSubscriptions(): Array<{
    channelName: string;
    lastUpdate: Date;
    isActive: boolean;
  }> {
    return Array.from(this.subscriptions.values()).map(sub => ({
      channelName: sub.channelName,
      lastUpdate: sub.lastUpdate,
      isActive: Date.now() - sub.lastUpdate.getTime() < 60000 // Active if updated in last minute
    }));
  }

  // Cleanup all timeouts and subscriptions
  private static cleanup(): void {
    // Clear all timeouts
    this.awayTimeouts.forEach(timeout => clearTimeout(timeout));
    this.offlineTimeouts.forEach(timeout => clearTimeout(timeout));
    this.heartbeatIntervals.forEach(interval => clearInterval(interval));

    this.awayTimeouts.clear();
    this.offlineTimeouts.clear();
    this.heartbeatIntervals.clear();
  }

  // Shutdown presence service
  static shutdown(): void {
    // Unsubscribe from all channels
    Array.from(this.subscriptions.keys()).forEach(channelName => {
      this.unsubscribe(channelName);
    });

    // Cleanup all timeouts
    this.cleanup();

    // Clear caches
    this.userPresence.clear();
    this.callbacks.clear();

    console.log('Presence service shut down');
  }

  // Force refresh of presence for a channel
  static async refreshChannelPresence(channelName: string): Promise<void> {
    const subscription = this.subscriptions.get(channelName);
    if (subscription) {
      // Re-subscribe to get fresh presence data
      this.unsubscribe(channelName);
      const callbacks = this.callbacks.get(channelName);
      if (callbacks) {
        this.subscribeToPresence(channelName, callbacks);
      }
    }
  }

  // Get metrics
  static getMetrics(): {
    totalSubscriptions: number;
    activeSubscriptions: number;
    totalUsers: number;
    onlineUsers: number;
    awayUsers: number;
    offlineUsers: number;
    activeTimeouts: number;
  } {
    const now = Date.now();
    const activeSubscriptions = Array.from(this.subscriptions.values()).filter(
      sub => now - sub.lastUpdate.getTime() < 60000
    ).length;

    const presence = Array.from(this.userPresence.values());

    return {
      totalSubscriptions: this.subscriptions.size,
      activeSubscriptions,
      totalUsers: this.userPresence.size,
      onlineUsers: presence.filter(p => p.status === 'online').length,
      awayUsers: presence.filter(p => p.status === 'away').length,
      offlineUsers: presence.filter(p => p.status === 'offline').length,
      activeTimeouts: this.awayTimeouts.size + this.offlineTimeouts.size
    };
  }
}