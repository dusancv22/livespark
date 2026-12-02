import { vi } from 'vitest';

// Mock Supabase client for tests
export const createMockSupabaseClient = () => ({
  auth: {
    getSession: vi.fn(() => Promise.resolve({ 
      data: { session: null }, 
      error: null 
    })),
    signInWithPassword: vi.fn(() => Promise.resolve({ 
      data: { user: null, session: null }, 
      error: null 
    })),
    signOut: vi.fn(() => Promise.resolve({ error: null })),
    onAuthStateChange: vi.fn(() => ({
      data: { subscription: { unsubscribe: vi.fn() } }
    })),
  },
  from: vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn(() => Promise.resolve({ data: null, error: null })),
  })),
  channel: vi.fn(() => ({
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn(() => Promise.resolve({ status: 'SUBSCRIBED' })),
    unsubscribe: vi.fn(),
  })),
  realtime: {
    connect: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(),
    setAuth: vi.fn(),
  },
});

// Mock chat session data
export const mockChatSession = {
  id: 'session-123',
  website_id: 'website-456',
  visitor_id: 'visitor-789',
  agent_id: null,
  status: 'waiting' as const,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

// Mock chat message data
export const mockChatMessage = {
  id: 'message-123',
  session_id: 'session-123',
  sender_type: 'visitor' as const,
  content: 'Hello, I need help with my order',
  metadata: {},
  created_at: new Date().toISOString(),
};

// Mock agent data
export const mockAgent = {
  id: 'agent-123',
  email: 'agent@example.com',
  display_name: 'Test Agent',
  avatar_url: null,
  status: 'online' as const,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

// Mock website data
export const mockWebsite = {
  id: 'website-456',
  owner_id: 'agent-123',
  domain: 'example.com',
  name: 'Test Website',
  widget_config: {
    theme: 'light',
    position: 'bottom-right',
  },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

// Utility to create mock WebSocket
export const createMockWebSocket = () => {
  const mockWs = {
    readyState: WebSocket.OPEN,
    send: vi.fn(),
    close: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  
  global.WebSocket = vi.fn(() => mockWs) as any;
  return mockWs;
};

// Utility to simulate WebSocket events
export const simulateWebSocketEvent = (type: string, data: any) => {
  const event = new MessageEvent(type, { data: JSON.stringify(data) });
  window.dispatchEvent(event);
};

// Utility to wait for async operations
export const waitFor = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Utility to create DOM element for widget testing
export const createTestContainer = () => {
  const container = document.createElement('div');
  container.id = 'livespark-chat-container';
  document.body.appendChild(container);
  return container;
};

// Cleanup test container
export const cleanupTestContainer = () => {
  const container = document.getElementById('livespark-chat-container');
  if (container) {
    container.remove();
  }
};

// Mock local storage helpers
export const mockLocalStorage = () => {
  const store: Record<string, string> = {};
  
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      Object.keys(store).forEach(key => delete store[key]);
    }),
  };
};

// Mock resize observer
export const mockResizeObserver = () => {
  global.ResizeObserver = vi.fn().mockImplementation(() => ({
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
  }));
};

// Mock intersection observer
export const mockIntersectionObserver = () => {
  global.IntersectionObserver = vi.fn().mockImplementation(() => ({
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
  }));
};