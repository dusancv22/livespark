import { RealtimeService } from './realtime';
import type { 
  TypingIndicator, 
  SenderType 
} from '../types/chat';

interface TypingConfig {
  typingTimeout: number;
  throttleDelay: number;
  maxTypingUsers: number;
  cleanupInterval: number;
}

interface TypingState {
  sessionId: string;
  userId: string;
  senderType: SenderType;
  isTyping: boolean;
  lastUpdate: Date;
  timeoutId?: NodeJS.Timeout;
}

interface TypingCallbacks {
  onTypingStart: (indicator: TypingIndicator) => void;
  onTypingStop: (indicator: TypingIndicator) => void;
  onTypingUpdate: (typingUsers: TypingIndicator[]) => void;
}

interface SubscriptionInfo {
  sessionId: string;
  unsubscribe: () => void;
  lastActivity: Date;
}

export class TypingService {
  private static subscriptions: Map<string, SubscriptionInfo> = new Map();
  private static typingStates: Map<string, TypingState> = new Map();
  private static throttleTimers: Map<string, NodeJS.Timeout> = new Map();
  private static cleanupInterval?: NodeJS.Timeout;
  private static callbacks: Map<string, Partial<TypingCallbacks>> = new Map();

  private static config: TypingConfig = {
    typingTimeout: 5000, // 5 seconds
    throttleDelay: 1000, // 1 second
    maxTypingUsers: 10,
    cleanupInterval: 30000 // 30 seconds
  };

  // Initialize typing service
  static initialize(customConfig?: Partial<TypingConfig>): void {
    if (customConfig) {
      this.config = { ...this.config, ...customConfig };
    }

    this.startCleanupTimer();
    console.log('Typing service initialized');
  }

  // Subscribe to typing indicators for a session
  static subscribeToTyping(
    sessionId: string,
    callbacks: Partial<TypingCallbacks>
  ): () => void {
    // Store callbacks
    this.callbacks.set(sessionId, callbacks);

    // Create subscription
    const unsubscribe = RealtimeService.subscribeToTyping(
      sessionId,
      (indicator: TypingIndicator) => {
        this.handleTypingUpdate(indicator);
      },
      (error) => {
        console.error(`Typing subscription error for session ${sessionId}:`, error);
      }
    );

    // Store subscription info
    this.subscriptions.set(sessionId, {
      sessionId,
      unsubscribe,
      lastActivity: new Date()
    });

    console.log(`Subscribed to typing indicators for session ${sessionId}`);

    return () => {
      this.unsubscribe(sessionId);
    };
  }

  // Unsubscribe from typing indicators
  static unsubscribe(sessionId: string): void {
    const subscription = this.subscriptions.get(sessionId);
    if (subscription) {
      subscription.unsubscribe();
      this.subscriptions.delete(sessionId);
      this.callbacks.delete(sessionId);
      
      // Clean up typing states for this session
      const sessionKeys = Array.from(this.typingStates.keys())
        .filter(key => key.startsWith(`${sessionId}:`));
      sessionKeys.forEach(key => {
        const state = this.typingStates.get(key);
        if (state?.timeoutId) {
          clearTimeout(state.timeoutId);
        }
        this.typingStates.delete(key);
      });

      console.log(`Unsubscribed from typing indicators for session ${sessionId}`);
    }
  }

  // Start typing indicator
  static async startTyping(
    sessionId: string,
    userId: string,
    senderType: SenderType
  ): Promise<void> {
    const key = `${sessionId}:${userId}`;
    const existingState = this.typingStates.get(key);

    // Throttle typing events
    if (this.throttleTimers.has(key)) {
      return;
    }

    try {
      // Send typing indicator
      await RealtimeService.sendTypingIndicator(sessionId, {
        session_id: sessionId,
        user_id: userId,
        sender_type: senderType,
        is_typing: true
      });

      // Update local state
      const newState: TypingState = {
        sessionId,
        userId,
        senderType,
        isTyping: true,
        lastUpdate: new Date()
      };

      // Clear existing timeout
      if (existingState?.timeoutId) {
        clearTimeout(existingState.timeoutId);
      }

      // Set automatic stop timeout
      newState.timeoutId = setTimeout(() => {
        this.stopTyping(sessionId, userId, senderType);
      }, this.config.typingTimeout);

      this.typingStates.set(key, newState);

      // Set throttle timer
      this.throttleTimers.set(key, setTimeout(() => {
        this.throttleTimers.delete(key);
      }, this.config.throttleDelay));

      console.log(`User ${userId} started typing in session ${sessionId}`);
    } catch (error) {
      console.error(`Failed to start typing indicator for user ${userId}:`, error);
    }
  }

  // Stop typing indicator
  static async stopTyping(
    sessionId: string,
    userId: string,
    senderType: SenderType
  ): Promise<void> {
    const key = `${sessionId}:${userId}`;
    const existingState = this.typingStates.get(key);

    if (!existingState) {
      return;
    }

    try {
      // Send stop typing indicator
      await RealtimeService.sendTypingIndicator(sessionId, {
        session_id: sessionId,
        user_id: userId,
        sender_type: senderType,
        is_typing: false
      });

      // Clear timeout
      if (existingState.timeoutId) {
        clearTimeout(existingState.timeoutId);
      }

      // Remove from state
      this.typingStates.delete(key);

      console.log(`User ${userId} stopped typing in session ${sessionId}`);
    } catch (error) {
      console.error(`Failed to stop typing indicator for user ${userId}:`, error);
    }
  }

  // Update typing activity (extend timeout)
  static async updateTyping(
    sessionId: string,
    userId: string,
    senderType: SenderType
  ): Promise<void> {
    const key = `${sessionId}:${userId}`;
    const existingState = this.typingStates.get(key);

    if (existingState) {
      // Clear existing timeout
      if (existingState.timeoutId) {
        clearTimeout(existingState.timeoutId);
      }

      // Set new timeout
      existingState.timeoutId = setTimeout(() => {
        this.stopTyping(sessionId, userId, senderType);
      }, this.config.typingTimeout);

      existingState.lastUpdate = new Date();
    } else {
      // Start typing if not already
      await this.startTyping(sessionId, userId, senderType);
    }
  }

  // Get typing users for a session
  static getTypingUsers(sessionId: string): TypingIndicator[] {
    return Array.from(this.typingStates.values())
      .filter(state => state.sessionId === sessionId && state.isTyping)
      .map(state => ({
        session_id: state.sessionId,
        user_id: state.userId,
        sender_type: state.senderType,
        is_typing: state.isTyping,
        started_at: state.lastUpdate.toISOString()
      }));
  }

  // Check if user is typing
  static isUserTyping(sessionId: string, userId: string): boolean {
    const key = `${sessionId}:${userId}`;
    const state = this.typingStates.get(key);
    return state?.isTyping || false;
  }

  // Get typing count for session
  static getTypingCount(sessionId: string): number {
    return this.getTypingUsers(sessionId).length;
  }

  // Handle typing updates from realtime service
  private static handleTypingUpdate(indicator: TypingIndicator): void {
    const { session_id, user_id, sender_type, is_typing } = indicator;
    const key = `${session_id}:${user_id}`;
    const callbacks = this.callbacks.get(session_id);

    if (is_typing) {
      // User started typing
      const existingState = this.typingStates.get(key);
      
      const newState: TypingState = {
        sessionId: session_id,
        userId: user_id,
        senderType: sender_type,
        isTyping: true,
        lastUpdate: new Date()
      };

      // Clear existing timeout
      if (existingState?.timeoutId) {
        clearTimeout(existingState.timeoutId);
      }

      // Set automatic cleanup timeout
      newState.timeoutId = setTimeout(() => {
        this.handleTypingStop(session_id, user_id);
      }, this.config.typingTimeout + 1000); // Add buffer to prevent race conditions

      this.typingStates.set(key, newState);

      // Trigger callback
      callbacks?.onTypingStart?.(indicator);
    } else {
      // User stopped typing
      this.handleTypingStop(session_id, user_id);
      callbacks?.onTypingStop?.(indicator);
    }

    // Update subscription activity
    const subscription = this.subscriptions.get(session_id);
    if (subscription) {
      subscription.lastActivity = new Date();
    }

    // Trigger typing update callback
    const typingUsers = this.getTypingUsers(session_id);
    callbacks?.onTypingUpdate?.(typingUsers);
  }

  // Handle typing stop (internal)
  private static handleTypingStop(sessionId: string, userId: string): void {
    const key = `${sessionId}:${userId}`;
    const state = this.typingStates.get(key);
    
    if (state) {
      if (state.timeoutId) {
        clearTimeout(state.timeoutId);
      }
      this.typingStates.delete(key);
    }
  }

  // Cleanup stale typing states
  private static performCleanup(): void {
    const now = Date.now();
    const staleKeys: string[] = [];

    this.typingStates.forEach((state, key) => {
      const age = now - state.lastUpdate.getTime();
      if (age > this.config.typingTimeout * 2) {
        staleKeys.push(key);
      }
    });

    staleKeys.forEach(key => {
      const state = this.typingStates.get(key);
      if (state?.timeoutId) {
        clearTimeout(state.timeoutId);
      }
      this.typingStates.delete(key);
    });

    if (staleKeys.length > 0) {
      console.log(`Cleaned up ${staleKeys.length} stale typing states`);
    }
  }

  // Start cleanup timer
  private static startCleanupTimer(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    this.cleanupInterval = setInterval(() => {
      this.performCleanup();
    }, this.config.cleanupInterval);
  }

  // Stop cleanup timer
  private static stopCleanupTimer(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = undefined;
    }
  }

  // Update configuration
  static updateConfig(newConfig: Partial<TypingConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  static getConfig(): TypingConfig {
    return { ...this.config };
  }

  // Get all subscriptions
  static getSubscriptions(): Array<{
    sessionId: string;
    lastActivity: Date;
    isActive: boolean;
  }> {
    return Array.from(this.subscriptions.values()).map(sub => ({
      sessionId: sub.sessionId,
      lastActivity: sub.lastActivity,
      isActive: Date.now() - sub.lastActivity.getTime() < 60000
    }));
  }

  // Get typing metrics
  static getMetrics(): {
    totalSubscriptions: number;
    activeSubscriptions: number;
    currentlyTyping: number;
    totalTypingStates: number;
    averageTypingDuration: number;
  } {
    const now = Date.now();
    const activeSubscriptions = Array.from(this.subscriptions.values()).filter(
      sub => now - sub.lastActivity.getTime() < 60000
    ).length;

    const typingStates = Array.from(this.typingStates.values());
    const currentlyTyping = typingStates.filter(state => state.isTyping).length;
    
    const totalDuration = typingStates.reduce(
      (sum, state) => sum + (now - state.lastUpdate.getTime()), 0
    );
    const averageDuration = typingStates.length > 0 ? totalDuration / typingStates.length : 0;

    return {
      totalSubscriptions: this.subscriptions.size,
      activeSubscriptions,
      currentlyTyping,
      totalTypingStates: this.typingStates.size,
      averageTypingDuration: averageDuration
    };
  }

  // Clear all typing for a session
  static clearSessionTyping(sessionId: string): void {
    const sessionKeys = Array.from(this.typingStates.keys())
      .filter(key => key.startsWith(`${sessionId}:`));
    
    sessionKeys.forEach(key => {
      const state = this.typingStates.get(key);
      if (state?.timeoutId) {
        clearTimeout(state.timeoutId);
      }
      this.typingStates.delete(key);
    });

    console.log(`Cleared ${sessionKeys.length} typing states for session ${sessionId}`);
  }

  // Force stop typing for a user
  static async forceStopTyping(sessionId: string, userId: string): Promise<void> {
    const key = `${sessionId}:${userId}`;
    const state = this.typingStates.get(key);
    
    if (state) {
      await this.stopTyping(sessionId, userId, state.senderType);
    }
  }

  // Shutdown typing service
  static shutdown(): void {
    // Unsubscribe from all sessions
    Array.from(this.subscriptions.keys()).forEach(sessionId => {
      this.unsubscribe(sessionId);
    });

    // Clear all timeouts
    this.typingStates.forEach(state => {
      if (state.timeoutId) {
        clearTimeout(state.timeoutId);
      }
    });

    this.throttleTimers.forEach(timer => clearTimeout(timer));

    // Stop cleanup timer
    this.stopCleanupTimer();

    // Clear all data
    this.typingStates.clear();
    this.throttleTimers.clear();
    this.callbacks.clear();

    console.log('Typing service shut down');
  }

  // Get all typing states (for debugging)
  static getAllTypingStates(): TypingState[] {
    return Array.from(this.typingStates.values());
  }

  // Check if session has any typing users
  static hasTypingUsers(sessionId: string): boolean {
    return this.getTypingCount(sessionId) > 0;
  }

  // Get typing users by sender type
  static getTypingUsersByType(
    sessionId: string, 
    senderType: SenderType
  ): TypingIndicator[] {
    return this.getTypingUsers(sessionId).filter(
      indicator => indicator.sender_type === senderType
    );
  }
}