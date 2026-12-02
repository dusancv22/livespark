import { beforeAll, afterEach, afterAll, vi } from 'vitest';

// Import jest-dom for custom matchers - use require to handle missing package
try {
  require('@testing-library/jest-dom');
} catch (error) {
  // If jest-dom is not available, we'll handle it gracefully
  console.warn('jest-dom not found, some matchers may not be available');
}

// Import cleanup based on environment
let cleanup: () => void;
try {
  // Try React cleanup first (for dashboard)
  cleanup = require('@testing-library/react').cleanup;
} catch {
  try {
    // Fall back to Preact cleanup (for widget)
    cleanup = require('@testing-library/preact').cleanup;
  } catch {
    // If neither is available, create a no-op
    cleanup = () => {};
  }
}

// Mock environment variables
process.env.VITE_SUPABASE_URL = 'http://localhost:54321';
process.env.VITE_SUPABASE_ANON_KEY = 'test-anon-key';

// Mock Supabase. The dashboard uses createClient(); the widget builds its client from
// AuthClient and RealtimeClient (both re-exported by supabase-js) plus PostgrestClient from
// @supabase/postgrest-js, which only apps/widget depends on: widget tests that need the
// database mock ../lib/supabase-client instead.
vi.mock('@supabase/supabase-js', () => {
  const authMock = () => ({
    getSession: vi.fn(() => Promise.resolve({ data: { session: null }, error: null })),
    signInAnonymously: vi.fn(() =>
      Promise.resolve({ data: { user: { id: 'test-visitor-auth-id', is_anonymous: true }, session: null }, error: null })
    ),
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  });
  const channelMock = () => ({
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn(() => Promise.resolve({ status: 'SUBSCRIBED' })),
    unsubscribe: vi.fn(),
    send: vi.fn(() => Promise.resolve('ok')),
  });
  const realtimeMock = () => ({
    channel: vi.fn(channelMock),
    removeChannel: vi.fn(() => Promise.resolve('ok')),
    setAuth: vi.fn(() => Promise.resolve()),
    connect: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(),
  });
  return {
    createClient: vi.fn(() => ({
      auth: authMock(),
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn(() => Promise.resolve({ data: null, error: null })),
      })),
      channel: vi.fn(channelMock),
      realtime: realtimeMock(),
    })),
    AuthClient: vi.fn().mockImplementation(authMock),
    RealtimeClient: vi.fn().mockImplementation(realtimeMock),
  };
});
// Mock WebSocket
global.WebSocket = vi.fn(() => ({
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  send: vi.fn(),
  close: vi.fn(),
  readyState: 1, // OPEN
})) as any;

// Mock fetch
global.fetch = vi.fn();

// Mock DOM methods
Object.defineProperty(window, 'matchMedia', {
  configurable: true, // let Vitest remove it at teardown (Node 23 has its own localStorage)
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock localStorage
Object.defineProperty(window, 'localStorage', {
  configurable: true, // let Vitest remove it at teardown (Node 23 has its own localStorage)
  value: {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  },
  writable: true,
});

// Mock sessionStorage
Object.defineProperty(window, 'sessionStorage', {
  configurable: true, // let Vitest remove it at teardown (Node 23 has its own localStorage)
  value: {
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  },
  writable: true,
});

// Clean up after each test
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Set up MSW (Mock Service Worker) for API mocking
beforeAll(() => {
  // MSW setup will be added here if needed
});

afterAll(() => {
  // MSW cleanup will be added here if needed
});