import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuth, useRequireAuth } from '../../hooks/useAuth';

type MockUser = { id: string; email: string };

// Mock store
const mockAuthStore = {
  user: null as MockUser | null,
  session: null,
  profile: null,
  loading: false,
  error: null as string | null,
  initialize: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  updateProfile: vi.fn(),
  setError: vi.fn(),
};

// Mock React Router
const mockNavigate = vi.fn();
const mockLocation = {
  pathname: '/',
  search: '',
  hash: '',
  state: null as unknown,
  key: 'default',
};

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocation,
  };
});

// Mock auth store
vi.mock('../../store/auth-store', () => ({
  useAuthStore: () => mockAuthStore,
}));

// Router wrapper for testing
const createWrapper = (initialEntries = ['/']) => {
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
  );
};

describe('useAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthStore.user = null;
    mockAuthStore.loading = false;
    mockAuthStore.error = null;
    mockLocation.pathname = '/';
    mockLocation.state = null;
  });

  describe('Initialization', () => {
    it('should not initialize the auth store itself (AuthProvider owns initialization)', () => {
      // Every component calling useAuth() would otherwise re-run initialize() and
      // re-register the Supabase auth listener.
      renderHook(() => useAuth(), { wrapper: createWrapper() });

      expect(mockAuthStore.initialize).not.toHaveBeenCalled();
    });

    it('should return correct auth state properties', () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = true;
      mockAuthStore.error = 'Test error';

      const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

      expect(result.current.user).toBe(mockAuthStore.user);
      expect(result.current.loading).toBe(true);
      expect(result.current.error).toBe('Test error');
      expect(result.current.isAuthenticated).toBe(true);
    });

    it('should return auth functions', () => {
      const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

      expect(result.current.signIn).toBe(mockAuthStore.signIn);
      expect(result.current.signUp).toBe(mockAuthStore.signUp);
      expect(result.current.signOut).toBe(mockAuthStore.signOut);
      expect(result.current.updateProfile).toBe(mockAuthStore.updateProfile);
      expect(result.current.setError).toBe(mockAuthStore.setError);
    });
  });

  describe('Authentication Status', () => {
    it('should return false for isAuthenticated when user is null', () => {
      mockAuthStore.user = null;
      
      const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
      
      expect(result.current.isAuthenticated).toBe(false);
    });

    it('should return true for isAuthenticated when user exists', () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      
      const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
      
      expect(result.current.isAuthenticated).toBe(true);
    });
  });

  describe('Navigation Logic', () => {
    it('should redirect to login when unauthenticated on protected route', async () => {
      mockAuthStore.user = null;
      mockAuthStore.loading = false;
      mockLocation.pathname = '/dashboard';

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/login', {
          replace: true,
          state: { from: '/dashboard' },
        });
      });
    });

    it('should not redirect when loading', () => {
      mockAuthStore.user = null;
      mockAuthStore.loading = true;
      mockLocation.pathname = '/dashboard';

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should not redirect on public paths', () => {
      mockAuthStore.user = null;
      mockAuthStore.loading = false;
      mockLocation.pathname = '/login';

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should recognize all public paths', () => {
      const publicPaths = ['/login', '/signup', '/forgot-password'];
      
      publicPaths.forEach(path => {
        vi.clearAllMocks();
        mockAuthStore.user = null;
        mockAuthStore.loading = false;
        mockLocation.pathname = path;

        renderHook(() => useAuth(), { wrapper: createWrapper() });

        expect(mockNavigate).not.toHaveBeenCalled();
      });
    });

    it('should redirect authenticated users from public paths', async () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;
      mockLocation.pathname = '/login';

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true });
      });
    });

    it('should redirect to intended path after login', async () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;
      mockLocation.pathname = '/login';
      mockLocation.state = { from: '/dashboard' };

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
      });
    });

    it('should handle missing state gracefully', async () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;
      mockLocation.pathname = '/login';
      mockLocation.state = null;

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true });
      });
    });
  });

  describe('State Updates', () => {
    it('should react to user state changes', async () => {
      const { result, rerender } = renderHook(() => useAuth(), { 
        wrapper: createWrapper() 
      });

      expect(result.current.isAuthenticated).toBe(false);

      // Simulate user login
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      rerender();

      expect(result.current.isAuthenticated).toBe(true);
    });

    it('should react to loading state changes', () => {
      const { result, rerender } = renderHook(() => useAuth(), { 
        wrapper: createWrapper() 
      });

      expect(result.current.loading).toBe(false);

      mockAuthStore.loading = true;
      rerender();

      expect(result.current.loading).toBe(true);
    });

    it('should react to error state changes', () => {
      const { result, rerender } = renderHook(() => useAuth(), { 
        wrapper: createWrapper() 
      });

      expect(result.current.error).toBe(null);

      mockAuthStore.error = 'Login failed';
      rerender();

      expect(result.current.error).toBe('Login failed');
    });
  });

  describe('Edge Cases', () => {
    it('should handle complex location state', async () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;
      mockLocation.pathname = '/login';
      mockLocation.state = { from: '/dashboard', someOtherData: 'test' };

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
      });
    });

    it('should handle invalid state gracefully', async () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;
      mockLocation.pathname = '/login';
      mockLocation.state = 'invalid-state';

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true });
      });
    });
  });
});

describe('useRequireAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthStore.user = null;
    mockAuthStore.loading = false;
    mockLocation.pathname = '/dashboard';
    mockLocation.state = null;
  });

  describe('Basic Functionality', () => {
    it('should redirect to login when not authenticated', async () => {
      mockAuthStore.user = null;
      mockAuthStore.loading = false;
      mockLocation.pathname = '/dashboard';

      renderHook(() => useRequireAuth(), { wrapper: createWrapper() });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/login', {
          replace: true,
          state: { from: '/dashboard' },
        });
      });
    });

    it('should not redirect when authenticated', () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;

      renderHook(() => useRequireAuth(), { wrapper: createWrapper() });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should not redirect when loading', () => {
      mockAuthStore.user = null;
      mockAuthStore.loading = true;

      renderHook(() => useRequireAuth(), { wrapper: createWrapper() });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should return correct auth status', () => {
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;

      const { result } = renderHook(() => useRequireAuth(), { 
        wrapper: createWrapper() 
      });

      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.loading).toBe(false);
    });
  });

  describe('State Transitions', () => {
    it('should redirect when user logs out', async () => {
      // Start authenticated
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;

      const { rerender } = renderHook(() => useRequireAuth(), { 
        wrapper: createWrapper() 
      });

      expect(mockNavigate).not.toHaveBeenCalled();

      // Simulate logout
      mockAuthStore.user = null;
      rerender();

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/login', {
          replace: true,
          state: { from: '/dashboard' },
        });
      });
    });

    it('should not redirect during auth state transition', async () => {
      // Start loading
      mockAuthStore.user = null;
      mockAuthStore.loading = true;

      const { rerender } = renderHook(() => useRequireAuth(), { 
        wrapper: createWrapper() 
      });

      expect(mockNavigate).not.toHaveBeenCalled();

      // Finish loading with user
      mockAuthStore.user = { id: 'user-123', email: 'user@example.com' };
      mockAuthStore.loading = false;
      rerender();

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should redirect after loading finishes without user', async () => {
      // Start loading
      mockAuthStore.user = null;
      mockAuthStore.loading = true;

      const { rerender } = renderHook(() => useRequireAuth(), { 
        wrapper: createWrapper() 
      });

      expect(mockNavigate).not.toHaveBeenCalled();

      // Finish loading without user
      mockAuthStore.loading = false;
      rerender();

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/login', {
          replace: true,
          state: { from: '/dashboard' },
        });
      });
    });
  });

  describe('Integration with useAuth', () => {
    it('should use the same auth store as useAuth', () => {
      const authResult = renderHook(() => useAuth(), { wrapper: createWrapper() });
      const requireAuthResult = renderHook(() => useRequireAuth(), { 
        wrapper: createWrapper() 
      });

      expect(requireAuthResult.result.current.isAuthenticated)
        .toBe(authResult.result.current.isAuthenticated);
      expect(requireAuthResult.result.current.loading)
        .toBe(authResult.result.current.loading);
    });
  });
});