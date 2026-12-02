// Mock data for testing LiveSpark components

export const mockMessages = [
  {
    id: 'msg-1',
    session_id: 'session-123',
    sender_type: 'visitor' as const,
    content: 'Hello, I have a question about my order',
    metadata: { visitor_info: { name: 'John Doe' } },
    created_at: '2024-01-01T10:00:00Z',
  },
  {
    id: 'msg-2',
    session_id: 'session-123',
    sender_type: 'agent' as const,
    content: 'Hi John! I\'d be happy to help you with your order. Can you provide me with your order number?',
    metadata: { agent_info: { name: 'Support Agent' } },
    created_at: '2024-01-01T10:01:00Z',
  },
  {
    id: 'msg-3',
    session_id: 'session-123',
    sender_type: 'visitor' as const,
    content: 'Sure, it\'s #12345',
    metadata: { visitor_info: { name: 'John Doe' } },
    created_at: '2024-01-01T10:02:00Z',
  },
];

export const mockSessions = [
  {
    id: 'session-123',
    website_id: 'website-456',
    visitor_id: 'visitor-789',
    agent_id: 'agent-123',
    status: 'active' as const,
    visitor_info: {
      name: 'John Doe',
      email: 'john@example.com',
      current_url: 'https://example.com/products',
      user_agent: 'Mozilla/5.0...',
    },
    created_at: '2024-01-01T09:55:00Z',
    updated_at: '2024-01-01T10:02:00Z',
  },
  {
    id: 'session-456',
    website_id: 'website-456',
    visitor_id: 'visitor-101',
    agent_id: null,
    status: 'waiting' as const,
    visitor_info: {
      name: 'Jane Smith',
      current_url: 'https://example.com/contact',
      user_agent: 'Mozilla/5.0...',
    },
    created_at: '2024-01-01T10:05:00Z',
    updated_at: '2024-01-01T10:05:00Z',
  },
];

export const mockAgents = [
  {
    id: 'agent-123',
    email: 'agent1@example.com',
    display_name: 'Sarah Johnson',
    avatar_url: 'https://example.com/avatars/sarah.jpg',
    status: 'online' as const,
    created_at: '2024-01-01T08:00:00Z',
    updated_at: '2024-01-01T10:00:00Z',
  },
  {
    id: 'agent-456',
    email: 'agent2@example.com',
    display_name: 'Mike Wilson',
    avatar_url: null,
    status: 'busy' as const,
    created_at: '2024-01-01T08:30:00Z',
    updated_at: '2024-01-01T09:45:00Z',
  },
  {
    id: 'agent-789',
    email: 'agent3@example.com',
    display_name: 'Lisa Chen',
    avatar_url: 'https://example.com/avatars/lisa.jpg',
    status: 'offline' as const,
    created_at: '2024-01-01T09:00:00Z',
    updated_at: '2024-01-01T09:30:00Z',
  },
];

export const mockWebsites = [
  {
    id: 'website-456',
    owner_id: 'agent-123',
    domain: 'example.com',
    name: 'Example Store',
    widget_config: {
      theme: 'light',
      position: 'bottom-right',
      welcome_message: 'Hi! How can we help you today?',
      offline_message: 'We\'re currently offline. Leave us a message!',
      colors: {
        primary: '#007bff',
        secondary: '#6c757d',
      },
    },
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T08:00:00Z',
  },
  {
    id: 'website-789',
    owner_id: 'agent-456',
    domain: 'shop.example.com',
    name: 'Example Shop',
    widget_config: {
      theme: 'dark',
      position: 'bottom-left',
      welcome_message: 'Welcome! Need any assistance?',
      offline_message: 'Sorry, we\'re not available right now.',
      colors: {
        primary: '#28a745',
        secondary: '#dc3545',
      },
    },
    created_at: '2024-01-01T01:00:00Z',
    updated_at: '2024-01-01T07:00:00Z',
  },
];

export const mockQuickResponses = [
  {
    id: 'qr-1',
    website_id: 'website-456',
    title: 'Welcome Message',
    content: 'Hello! Thank you for contacting us. How can I help you today?',
    created_at: '2024-01-01T00:00:00Z',
  },
  {
    id: 'qr-2',
    website_id: 'website-456',
    title: 'Order Status',
    content: 'I can help you check your order status. Please provide your order number.',
    created_at: '2024-01-01T00:00:00Z',
  },
  {
    id: 'qr-3',
    website_id: 'website-456',
    title: 'Shipping Info',
    content: 'We offer free shipping on orders over $50. Standard delivery takes 3-5 business days.',
    created_at: '2024-01-01T00:00:00Z',
  },
];

export const mockPresenceData = [
  {
    session_id: 'session-123',
    user_type: 'visitor' as const,
    last_seen: new Date().toISOString(),
    is_typing: false,
  },
  {
    session_id: 'session-123',
    user_type: 'agent' as const,
    last_seen: new Date().toISOString(),
    is_typing: true,
  },
];

// Utility functions to create test data
export const createMockMessage = (overrides = {}) => ({
  ...mockMessages[0],
  id: `msg-${Date.now()}`,
  created_at: new Date().toISOString(),
  ...overrides,
});

export const createMockSession = (overrides = {}) => ({
  ...mockSessions[0],
  id: `session-${Date.now()}`,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

export const createMockAgent = (overrides = {}) => ({
  ...mockAgents[0],
  id: `agent-${Date.now()}`,
  email: `agent-${Date.now()}@example.com`,
  ...overrides,
});

export const createMockWebsite = (overrides = {}) => ({
  ...mockWebsites[0],
  id: `website-${Date.now()}`,
  domain: `${Date.now()}.example.com`,
  ...overrides,
});

// Mock visitor data for registration testing
export const mockVisitors = [
  {
    id: 'visitor-123',
    name: 'John Doe',
    email: 'john@example.com',
    session_cookie: 'ls_1234567890_abcdefghij',
    metadata: {
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      page_url: 'https://example.com/products',
      page_title: 'Products - Example Store',
      referrer: 'https://google.com',
      registered_at: '2024-01-01T10:00:00Z'
    },
    created_at: '2024-01-01T10:00:00Z',
    updated_at: '2024-01-01T10:00:00Z'
  },
  {
    id: 'visitor-456',
    name: 'Jane Smith',
    email: 'jane@example.com',
    session_cookie: 'ls_1234567891_bcdefghijk',
    metadata: {
      user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)',
      page_url: 'https://example.com/contact',
      page_title: 'Contact Us - Example Store',
      referrer: null,
      registered_at: '2024-01-01T11:00:00Z'
    },
    created_at: '2024-01-01T11:00:00Z',
    updated_at: '2024-01-01T11:00:00Z'
  }
];

// Mock registration data
export const mockRegistrationData = {
  valid: {
    name: 'John Doe',
    email: 'john@example.com'
  },
  withSpaces: {
    name: '  John Doe  ',
    email: '  john@example.com  '
  },
  withMixedCase: {
    name: 'Jane Smith',
    email: 'JANE@EXAMPLE.COM'
  },
  minimal: {
    name: 'Al',
    email: 'a@b.co'
  },
  maximum: {
    name: 'A'.repeat(50),
    email: 'a'.repeat(90) + '@example.com' // 100 chars total
  }
};

// Invalid registration data for testing validation
export const invalidRegistrationData = {
  emptyName: {
    name: '',
    email: 'john@example.com'
  },
  emptyEmail: {
    name: 'John Doe',
    email: ''
  },
  shortName: {
    name: 'J',
    email: 'john@example.com'
  },
  longName: {
    name: 'A'.repeat(51),
    email: 'john@example.com'
  },
  longEmail: {
    name: 'John Doe',
    email: 'a'.repeat(91) + '@example.com' // 101 chars total
  },
  invalidNameChars: {
    name: 'John123',
    email: 'john@example.com'
  },
  invalidEmail: {
    name: 'John Doe',
    email: 'not-an-email'
  },
  missingAtSign: {
    name: 'John Doe',
    email: 'johnexample.com'
  },
  missingDomain: {
    name: 'John Doe',
    email: 'john@'
  },
  onlySpaces: {
    name: '   ',
    email: 'john@example.com'
  }
};

// Utility functions for visitor testing
export const createMockVisitor = (overrides = {}) => ({
  ...mockVisitors[0],
  id: `visitor-${Date.now()}`,
  session_cookie: `ls_${Date.now()}_${Math.random().toString(36).substr(2, 12)}`,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

export const createMockRegistrationData = (overrides = {}) => ({
  ...mockRegistrationData.valid,
  ...overrides,
});

// Mock chat session with visitor data
export const createMockSessionWithVisitor = (visitorId: string, overrides = {}) => ({
  ...createMockSession(),
  visitor_uuid: visitorId,
  visitor_info: {
    ...mockSessions[0].visitor_info,
    visitor_uuid: visitorId,
    name: mockVisitors[0].name,
    email: mockVisitors[0].email
  },
  ...overrides,
});