import { RealtimeService } from './realtime';
import type { 
  ConnectionState, 
  ConnectionConfig, 
  ConnectionMetrics,
  ConnectionStatus
} from '../types/chat';

interface Connection {
  id: string;
  websiteId: string;
  sessionId: string;
  userId: string;
  type: 'visitor' | 'agent';
  connectedAt: Date;
  lastActivity: Date;
  subscriptions: string[];
}

interface ConnectionPool {
  [key: string]: Connection;
}

export class ConnectionManager {
  private static connections: ConnectionPool = {};
  private static healthCheckInterval?: NodeJS.Timeout;
  private static cleanupInterval?: NodeJS.Timeout;
  private static readonly HEALTH_CHECK_INTERVAL = 30000; // 30 seconds
  private static readonly CLEANUP_INTERVAL = 300000; // 5 minutes
  private static readonly INACTIVE_TIMEOUT = 600000; // 10 minutes

  // Initialize connection manager
  static initialize(): void {
    this.startHealthChecking();
    this.startPeriodicCleanup();
    
    // Listen to realtime service connection changes
    RealtimeService.onConnectionStateChange((state) => {
      if (state.status === 'disconnected' || state.status === 'error') {
        this.handleConnectionLoss();
      }
    });
  }

  // Create a new connection
  static createConnection(
    websiteId: string,
    sessionId: string,
    userId: string,
    type: 'visitor' | 'agent'
  ): string {
    const connectionId = this.generateConnectionId();
    
    const connection: Connection = {
      id: connectionId,
      websiteId,
      sessionId,
      userId,
      type,
      connectedAt: new Date(),
      lastActivity: new Date(),
      subscriptions: []
    };

    this.connections[connectionId] = connection;
    console.log(`Created connection ${connectionId} for ${type} ${userId}`);
    
    return connectionId;
  }

  // Remove a connection
  static removeConnection(connectionId: string): void {
    const connection = this.connections[connectionId];
    if (connection) {
      // Clean up subscriptions
      connection.subscriptions.forEach(subscription => {
        RealtimeService.unsubscribe(subscription);
      });
      
      delete this.connections[connectionId];
      console.log(`Removed connection ${connectionId}`);
    }
  }

  // Get connection by ID
  static getConnection(connectionId: string): Connection | undefined {
    return this.connections[connectionId];
  }

  // Get all connections for a session
  static getSessionConnections(sessionId: string): Connection[] {
    return Object.values(this.connections).filter(
      conn => conn.sessionId === sessionId
    );
  }

  // Get all connections for a website
  static getWebsiteConnections(websiteId: string): Connection[] {
    return Object.values(this.connections).filter(
      conn => conn.websiteId === websiteId
    );
  }

  // Get all connections for a user
  static getUserConnections(userId: string): Connection[] {
    return Object.values(this.connections).filter(
      conn => conn.userId === userId
    );
  }

  // Update last activity for a connection
  static updateActivity(connectionId: string): void {
    const connection = this.connections[connectionId];
    if (connection) {
      connection.lastActivity = new Date();
    }
  }

  // Add subscription to connection
  static addSubscription(connectionId: string, channelName: string): void {
    const connection = this.connections[connectionId];
    if (connection && !connection.subscriptions.includes(channelName)) {
      connection.subscriptions.push(channelName);
    }
  }

  // Remove subscription from connection
  static removeSubscription(connectionId: string, channelName: string): void {
    const connection = this.connections[connectionId];
    if (connection) {
      const index = connection.subscriptions.indexOf(channelName);
      if (index > -1) {
        connection.subscriptions.splice(index, 1);
      }
    }
  }

  // Get connection metrics
  static getConnectionMetrics(): {
    totalConnections: number;
    activeConnections: number;
    visitorConnections: number;
    agentConnections: number;
    averageSessionDuration: number;
    connectionsPerWebsite: Record<string, number>;
  } {
    const connections = Object.values(this.connections);
    const now = Date.now();
    
    const connectionsPerWebsite: Record<string, number> = {};
    let totalSessionDuration = 0;

    connections.forEach(conn => {
      connectionsPerWebsite[conn.websiteId] = (connectionsPerWebsite[conn.websiteId] || 0) + 1;
      totalSessionDuration += now - conn.connectedAt.getTime();
    });

    return {
      totalConnections: connections.length,
      activeConnections: connections.filter(
        conn => now - conn.lastActivity.getTime() < 300000 // 5 minutes
      ).length,
      visitorConnections: connections.filter(conn => conn.type === 'visitor').length,
      agentConnections: connections.filter(conn => conn.type === 'agent').length,
      averageSessionDuration: connections.length > 0 ? totalSessionDuration / connections.length : 0,
      connectionsPerWebsite
    };
  }

  // Health check all connections
  private static performHealthCheck(): void {
    const now = Date.now();
    const unhealthyConnections: string[] = [];

    Object.entries(this.connections).forEach(([id, connection]) => {
      const inactiveTime = now - connection.lastActivity.getTime();
      
      if (inactiveTime > this.INACTIVE_TIMEOUT) {
        unhealthyConnections.push(id);
      }
    });

    // Remove unhealthy connections
    unhealthyConnections.forEach(id => {
      console.log(`Removing inactive connection ${id}`);
      this.removeConnection(id);
    });

    if (unhealthyConnections.length > 0) {
      console.log(`Health check removed ${unhealthyConnections.length} inactive connections`);
    }
  }

  // Handle connection loss
  private static handleConnectionLoss(): void {
    console.log('Connection loss detected, cleaning up subscriptions...');
    
    Object.values(this.connections).forEach(connection => {
      connection.subscriptions.length = 0; // Clear subscriptions
    });
  }

  // Periodic cleanup of stale connections
  private static performCleanup(): void {
    const beforeCount = Object.keys(this.connections).length;
    this.performHealthCheck();
    const afterCount = Object.keys(this.connections).length;
    
    if (beforeCount !== afterCount) {
      console.log(`Cleanup removed ${beforeCount - afterCount} stale connections`);
    }
  }

  // Start health checking
  private static startHealthChecking(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }

    this.healthCheckInterval = setInterval(() => {
      this.performHealthCheck();
    }, this.HEALTH_CHECK_INTERVAL);
  }

  // Start periodic cleanup
  private static startPeriodicCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    this.cleanupInterval = setInterval(() => {
      this.performCleanup();
    }, this.CLEANUP_INTERVAL);
  }

  // Generate unique connection ID
  private static generateConnectionId(): string {
    return `conn_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // Shutdown connection manager
  static shutdown(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    // Clean up all connections
    Object.keys(this.connections).forEach(id => {
      this.removeConnection(id);
    });

    this.connections = {};
  }

  // Get all connections (for debugging)
  static getAllConnections(): Connection[] {
    return Object.values(this.connections);
  }

  // Force cleanup of all connections for a website
  static cleanupWebsiteConnections(websiteId: string): void {
    const websiteConnections = this.getWebsiteConnections(websiteId);
    websiteConnections.forEach(conn => {
      this.removeConnection(conn.id);
    });
    console.log(`Cleaned up ${websiteConnections.length} connections for website ${websiteId}`);
  }

  // Force cleanup of all connections for a user
  static cleanupUserConnections(userId: string): void {
    const userConnections = this.getUserConnections(userId);
    userConnections.forEach(conn => {
      this.removeConnection(conn.id);
    });
    console.log(`Cleaned up ${userConnections.length} connections for user ${userId}`);
  }
}