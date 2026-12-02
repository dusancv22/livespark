/**
 * @fileoverview Tests for shared type definitions and interfaces
 * Tests type safety, validation, and compatibility of registration-related types
 */

import { describe, it, expect } from 'vitest';
import type {
  Visitor,
  VisitorRegistration,
  VisitorInfo,
  ChatSession,
  ChatMessage,
  SenderType,
  ChatStatus,
  MessageType,
  ConnectionStatus,
  MessageDeliveryStatus,
  PresenceStatus
} from '../types/chat';

describe('Shared Types Validation', () => {
  describe('Visitor Types', () => {
    it('should validate Visitor interface structure', () => {
      const validVisitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        session_cookie: 'ls_1234567890_abcdefghij',
        metadata: {
          user_agent: 'Mozilla/5.0',
          page_url: 'https://example.com',
          page_title: 'Example Page',
          referrer: 'https://google.com',
          registered_at: '2024-01-01T10:00:00Z'
        },
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      // Type assertions to ensure all required fields are present
      expect(validVisitor.id).toBeDefined();
      expect(validVisitor.name).toBeDefined();
      expect(validVisitor.email).toBeDefined();
      expect(validVisitor.created_at).toBeDefined();
      expect(validVisitor.updated_at).toBeDefined();

      // Optional fields should be allowed
      expect(validVisitor.session_cookie).toBeDefined();
      expect(validVisitor.metadata).toBeDefined();
    });

    it('should validate minimal Visitor interface', () => {
      const minimalVisitor: Visitor = {
        id: 'visitor-456',
        name: 'Jane Smith',
        email: 'jane@example.com',
        created_at: '2024-01-01T11:00:00Z',
        updated_at: '2024-01-01T11:00:00Z'
      };

      expect(minimalVisitor.id).toBeDefined();
      expect(minimalVisitor.name).toBeDefined();
      expect(minimalVisitor.email).toBeDefined();
      expect(minimalVisitor.session_cookie).toBeUndefined();
      expect(minimalVisitor.metadata).toBeUndefined();
    });

    it('should validate VisitorRegistration interface', () => {
      const validRegistration: VisitorRegistration = {
        name: 'John Doe',
        email: 'john@example.com'
      };

      expect(validRegistration.name).toBe('John Doe');
      expect(validRegistration.email).toBe('john@example.com');

      // Should only have name and email properties
      const keys = Object.keys(validRegistration);
      expect(keys).toEqual(['name', 'email']);
    });

    it('should validate VisitorInfo interface with visitor_uuid', () => {
      const visitorInfoWithUuid: VisitorInfo = {
        name: 'John Doe',
        email: 'john@example.com',
        visitor_uuid: 'visitor-123',
        location: 'New York, NY',
        user_agent: 'Mozilla/5.0',
        referrer: 'https://google.com',
        page_url: 'https://example.com/products',
        page_title: 'Products - Example Store',
        ip_address: '192.168.1.1'
      };

      expect(visitorInfoWithUuid.visitor_uuid).toBe('visitor-123');
      expect(visitorInfoWithUuid.name).toBe('John Doe');
      expect(visitorInfoWithUuid.email).toBe('john@example.com');
    });

    it('should validate VisitorInfo interface without visitor_uuid (anonymous)', () => {
      const anonymousVisitorInfo: VisitorInfo = {
        user_agent: 'Mozilla/5.0',
        referrer: 'https://google.com',
        page_url: 'https://example.com',
        page_title: 'Example Store',
        ip_address: '192.168.1.1'
      };

      expect(anonymousVisitorInfo.visitor_uuid).toBeUndefined();
      expect(anonymousVisitorInfo.name).toBeUndefined();
      expect(anonymousVisitorInfo.email).toBeUndefined();
    });
  });

  describe('ChatSession Types', () => {
    it('should validate ChatSession with visitor_uuid', () => {
      const sessionWithVisitor: ChatSession = {
        id: 'session-123',
        website_id: 'website-456',
        visitor_id: 'visitor-789',
        agent_id: 'agent-123',
        status: 'active',
        visitor_info: {
          name: 'John Doe',
          email: 'john@example.com',
          visitor_uuid: 'visitor-789',
          page_url: 'https://example.com'
        },
        started_at: '2024-01-01T10:00:00Z',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:05:00Z'
      };

      expect(sessionWithVisitor.visitor_info?.visitor_uuid).toBe('visitor-789');
      expect(sessionWithVisitor.visitor_info?.name).toBe('John Doe');
      expect(sessionWithVisitor.visitor_info?.email).toBe('john@example.com');
    });

    it('should validate ChatSession status types', () => {
      const statuses: ChatStatus[] = ['waiting', 'active', 'closed'];
      
      statuses.forEach(status => {
        const session: ChatSession = {
          id: 'session-123',
          website_id: 'website-456',
          visitor_id: 'visitor-789',
          status,
          started_at: '2024-01-01T10:00:00Z',
          created_at: '2024-01-01T10:00:00Z',
          updated_at: '2024-01-01T10:00:00Z'
        };

        expect(session.status).toBe(status);
      });
    });

    it('should validate optional ChatSession fields', () => {
      const minimalSession: ChatSession = {
        id: 'session-123',
        website_id: 'website-456',
        visitor_id: 'visitor-789',
        status: 'waiting',
        started_at: '2024-01-01T10:00:00Z',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      expect(minimalSession.agent_id).toBeUndefined();
      expect(minimalSession.visitor_info).toBeUndefined();
      expect(minimalSession.ended_at).toBeUndefined();
      expect(minimalSession.messages).toBeUndefined();
    });
  });

  describe('ChatMessage Types', () => {
    it('should validate visitor message with delivery status', () => {
      const visitorMessage: ChatMessage = {
        id: 'msg-123',
        session_id: 'session-456',
        sender_type: 'visitor',
        sender_id: 'visitor-789',
        content: 'Hello, I need help!',
        message_type: 'text',
        created_at: '2024-01-01T10:00:00Z',
        delivery_status: 'sent',
        retry_count: 0,
        local_id: 'local-msg-123'
      };

      expect(visitorMessage.sender_type).toBe('visitor');
      expect(visitorMessage.delivery_status).toBe('sent');
      expect(visitorMessage.retry_count).toBe(0);
      expect(visitorMessage.local_id).toBe('local-msg-123');
    });

    it('should validate agent message', () => {
      const agentMessage: ChatMessage = {
        id: 'msg-456',
        session_id: 'session-456',
        sender_type: 'agent',
        sender_id: 'agent-123',
        content: 'Hi! How can I help you today?',
        message_type: 'text',
        created_at: '2024-01-01T10:01:00Z'
      };

      expect(agentMessage.sender_type).toBe('agent');
      expect(agentMessage.delivery_status).toBeUndefined();
      expect(agentMessage.retry_count).toBeUndefined();
      expect(agentMessage.local_id).toBeUndefined();
    });

    it('should validate message types', () => {
      const messageTypes: MessageType[] = ['text', 'image', 'file'];
      
      messageTypes.forEach(messageType => {
        const message: ChatMessage = {
          id: 'msg-123',
          session_id: 'session-456',
          sender_type: 'visitor',
          sender_id: 'visitor-789',
          content: 'Test content',
          message_type: messageType,
          created_at: '2024-01-01T10:00:00Z'
        };

        expect(message.message_type).toBe(messageType);
      });
    });

    it('should validate sender types', () => {
      const senderTypes: SenderType[] = ['visitor', 'agent'];
      
      senderTypes.forEach(senderType => {
        const message: ChatMessage = {
          id: 'msg-123',
          session_id: 'session-456',
          sender_type: senderType,
          sender_id: senderType === 'visitor' ? 'visitor-789' : 'agent-123',
          content: 'Test content',
          message_type: 'text',
          created_at: '2024-01-01T10:00:00Z'
        };

        expect(message.sender_type).toBe(senderType);
      });
    });

    it('should validate delivery status types', () => {
      const deliveryStatuses: MessageDeliveryStatus[] = ['pending', 'sent', 'delivered', 'failed'];
      
      deliveryStatuses.forEach(status => {
        const message: ChatMessage = {
          id: 'msg-123',
          session_id: 'session-456',
          sender_type: 'visitor',
          sender_id: 'visitor-789',
          content: 'Test content',
          message_type: 'text',
          created_at: '2024-01-01T10:00:00Z',
          delivery_status: status
        };

        expect(message.delivery_status).toBe(status);
      });
    });
  });

  describe('Connection and Status Types', () => {
    it('should validate connection status types', () => {
      const connectionStatuses: ConnectionStatus[] = ['connecting', 'connected', 'disconnected', 'error'];
      
      connectionStatuses.forEach(status => {
        // Type assertion to ensure the status is valid
        const validStatus: ConnectionStatus = status;
        expect(validStatus).toBe(status);
      });
    });

    it('should validate presence status types', () => {
      const presenceStatuses: PresenceStatus[] = ['online', 'offline', 'away'];
      
      presenceStatuses.forEach(status => {
        const validStatus: PresenceStatus = status;
        expect(validStatus).toBe(status);
      });
    });
  });

  describe('Type Compatibility and Relationships', () => {
    it('should ensure visitor_uuid consistency between Visitor and VisitorInfo', () => {
      const visitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      const visitorInfo: VisitorInfo = {
        name: visitor.name,
        email: visitor.email,
        visitor_uuid: visitor.id,
        page_url: 'https://example.com'
      };

      expect(visitorInfo.visitor_uuid).toBe(visitor.id);
      expect(visitorInfo.name).toBe(visitor.name);
      expect(visitorInfo.email).toBe(visitor.email);
    });

    it('should ensure session visitor relationship integrity', () => {
      const visitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      const session: ChatSession = {
        id: 'session-456',
        website_id: 'website-789',
        visitor_id: visitor.id,
        status: 'active',
        visitor_info: {
          name: visitor.name,
          email: visitor.email,
          visitor_uuid: visitor.id,
          page_url: 'https://example.com'
        },
        started_at: '2024-01-01T10:00:00Z',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      expect(session.visitor_id).toBe(visitor.id);
      expect(session.visitor_info?.visitor_uuid).toBe(visitor.id);
      expect(session.visitor_info?.name).toBe(visitor.name);
      expect(session.visitor_info?.email).toBe(visitor.email);
    });

    it('should ensure message sender relationship integrity', () => {
      const visitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      const session: ChatSession = {
        id: 'session-456',
        website_id: 'website-789',
        visitor_id: visitor.id,
        status: 'active',
        started_at: '2024-01-01T10:00:00Z',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      const message: ChatMessage = {
        id: 'msg-789',
        session_id: session.id,
        sender_type: 'visitor',
        sender_id: visitor.id,
        content: 'Hello!',
        message_type: 'text',
        created_at: '2024-01-01T10:00:00Z'
      };

      expect(message.session_id).toBe(session.id);
      expect(message.sender_id).toBe(visitor.id);
      expect(message.sender_type).toBe('visitor');
    });
  });

  describe('Metadata and Optional Fields', () => {
    it('should validate visitor metadata structure', () => {
      const visitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        metadata: {
          user_agent: 'Mozilla/5.0',
          page_url: 'https://example.com',
          page_title: 'Example Page',
          referrer: 'https://google.com',
          registered_at: '2024-01-01T10:00:00Z',
          custom_field: 'custom_value',
          session_count: 5,
          last_seen: '2024-01-01T10:00:00Z'
        },
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      expect(visitor.metadata).toBeDefined();
      expect(visitor.metadata?.user_agent).toBe('Mozilla/5.0');
      expect(visitor.metadata?.page_url).toBe('https://example.com');
      expect(visitor.metadata?.custom_field).toBe('custom_value');
      expect(visitor.metadata?.session_count).toBe(5);
    });

    it('should validate message metadata structure', () => {
      const message: ChatMessage = {
        id: 'msg-123',
        session_id: 'session-456',
        sender_type: 'visitor',
        sender_id: 'visitor-789',
        content: 'Hello!',
        message_type: 'text',
        metadata: {
          client_timestamp: '2024-01-01T10:00:00Z',
          user_agent: 'Mozilla/5.0',
          ip_address: '192.168.1.1',
          message_source: 'widget',
          custom_data: {
            page_context: 'pricing',
            campaign: 'summer2024'
          }
        },
        created_at: '2024-01-01T10:00:00Z'
      };

      expect(message.metadata).toBeDefined();
      expect(message.metadata?.client_timestamp).toBe('2024-01-01T10:00:00Z');
      expect(message.metadata?.custom_data).toBeDefined();
    });
  });

  describe('Edge Cases and Validation', () => {
    it('should handle empty string values appropriately', () => {
      // TypeScript should prevent this, but test runtime behavior
      const visitor: Visitor = {
        id: 'visitor-123',
        name: '', // Empty but valid string
        email: '', // Empty but valid string
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      expect(visitor.name).toBe('');
      expect(visitor.email).toBe('');
    });

    it('should handle null metadata gracefully', () => {
      const visitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        metadata: null,
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      expect(visitor.metadata).toBeNull();
    });

    it('should validate timestamp formats', () => {
      const visitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        created_at: '2024-01-01T10:00:00.000Z',
        updated_at: '2024-01-01T10:00:00+00:00'
      };

      // Both ISO formats should be valid
      expect(visitor.created_at).toBe('2024-01-01T10:00:00.000Z');
      expect(visitor.updated_at).toBe('2024-01-01T10:00:00+00:00');
    });

    it('should validate session without visitor_info', () => {
      const anonymousSession: ChatSession = {
        id: 'session-123',
        website_id: 'website-456',
        visitor_id: 'anonymous-visitor',
        status: 'waiting',
        started_at: '2024-01-01T10:00:00Z',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
        // visitor_info is undefined
      };

      expect(anonymousSession.visitor_info).toBeUndefined();
      expect(anonymousSession.status).toBe('waiting');
    });
  });

  describe('Type Safety and Constraints', () => {
    it('should enforce required fields at compile time', () => {
      // This test documents that TypeScript enforces required fields
      // If this compiles, the type definitions are correct
      
      const validVisitor: Visitor = {
        id: 'visitor-123',
        name: 'John Doe',
        email: 'john@example.com',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      const validRegistration: VisitorRegistration = {
        name: 'Jane Smith',
        email: 'jane@example.com'
      };

      const validSession: ChatSession = {
        id: 'session-123',
        website_id: 'website-456',
        visitor_id: 'visitor-789',
        status: 'active',
        started_at: '2024-01-01T10:00:00Z',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      expect(validVisitor.id).toBeDefined();
      expect(validRegistration.name).toBeDefined();
      expect(validSession.id).toBeDefined();
    });

    it('should allow proper type narrowing for visitor_info', () => {
      const session: ChatSession = {
        id: 'session-123',
        website_id: 'website-456',
        visitor_id: 'visitor-789',
        status: 'active',
        visitor_info: {
          name: 'John Doe',
          email: 'john@example.com',
          visitor_uuid: 'visitor-789'
        },
        started_at: '2024-01-01T10:00:00Z',
        created_at: '2024-01-01T10:00:00Z',
        updated_at: '2024-01-01T10:00:00Z'
      };

      // Type narrowing should work properly
      if (session.visitor_info?.visitor_uuid) {
        expect(session.visitor_info.visitor_uuid).toBe('visitor-789');
      }

      if (session.visitor_info?.name && session.visitor_info?.email) {
        expect(session.visitor_info.name).toBe('John Doe');
        expect(session.visitor_info.email).toBe('john@example.com');
      }
    });
  });
});