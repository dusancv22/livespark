/**
 * Integration tests for the dashboard auth flow:
 * AuthProvider (initializes the store) + auth store + useAuth/useRequireAuth + a real MemoryRouter.
 * Only the Supabase client is mocked. Redirects are asserted through the router's location.
 */
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest'
import type { ComponentProps, ReactNode } from 'react'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

type InitialEntry = NonNullable<ComponentProps<typeof MemoryRouter>['initialEntries']>[number]
import type { User, Session } from '@supabase/supabase-js'
import type { AgentProfile } from '@livespark/shared'

const { supabaseMock, authListener } = vi.hoisted(() => {
  const authListener: {
    callback: ((event: string, session: unknown) => void) | null
    unsubscribe: ReturnType<typeof vi.fn>
  } = { callback: null, unsubscribe: vi.fn() }

  const supabaseMock = {
    auth: {
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      getSession: vi.fn(),
      getUser: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(),
  }

  return { supabaseMock, authListener }
})

vi.mock('../../lib/supabase', () => ({ supabase: supabaseMock }))

import { AuthProvider } from '../../components/auth/AuthProvider'
import { LoginForm } from '../../components/auth/LoginForm'
import { ProtectedRoute } from '../../components/auth/ProtectedRoute'
import { SignupForm } from '../../components/auth/SignupForm'
import { useAuth } from '../../hooks/useAuth'
import { useAuthStore } from '../../store/auth-store'

const mockUser = {
  id: 'user-123',
  email: 'test@example.com',
  created_at: '2024-01-01T00:00:00.000Z',
  updated_at: '2024-01-01T00:00:00.000Z',
  app_metadata: {},
  user_metadata: { display_name: 'Test User' },
  aud: 'authenticated',
  role: 'authenticated',
} as User

const mockSession = {
  access_token: 'access-token',
  refresh_token: 'refresh-token',
  expires_in: 3600,
  expires_at: 1_900_000_000,
  token_type: 'bearer',
  user: mockUser,
} as Session

const mockProfile: AgentProfile = {
  id: 'profile-123',
  user_id: 'user-123',
  display_name: 'Test User',
  avatar_url: null,
  status: 'online',
  max_concurrent_chats: 5,
  created_at: '2024-01-01T00:00:00.000Z',
  updated_at: '2024-01-01T00:00:00.000Z',
}

const profileNotFound = { data: null, error: { code: 'PGRST116', message: 'Profile not found' } }

/** supabase-js auth errors are Error subclasses (AuthApiError) carrying status and code. */
function authError(message: string, status: number, code: string) {
  return Object.assign(new Error(message), { name: 'AuthApiError', status, code })
}

/** Chainable PostgREST query builder whose terminal `.single()` is driven by `single`. */
interface QueryMock {
  select: Mock
  insert: Mock
  update: Mock
  eq: Mock
  single: Mock
}

function createQuery(single: () => Promise<unknown>): QueryMock {
  const query: QueryMock = {
    select: vi.fn(() => query),
    insert: vi.fn(() => query),
    update: vi.fn(() => query),
    eq: vi.fn(() => query),
    single: vi.fn(single),
  }
  return query
}

function resetSupabaseMock() {
  authListener.callback = null
  authListener.unsubscribe = vi.fn()

  supabaseMock.auth.signInWithPassword.mockReset()
  supabaseMock.auth.signUp.mockReset()
  supabaseMock.auth.signOut.mockReset().mockResolvedValue({ error: null })
  supabaseMock.auth.getSession.mockReset().mockResolvedValue({ data: { session: null }, error: null })
  supabaseMock.auth.getUser.mockReset().mockResolvedValue({ data: { user: null }, error: null })
  supabaseMock.auth.onAuthStateChange.mockReset().mockImplementation((callback) => {
    authListener.callback = callback
    return { data: { subscription: { unsubscribe: authListener.unsubscribe } } }
  })
  supabaseMock.from.mockReset().mockImplementation(() =>
    createQuery(() => Promise.resolve({ data: mockProfile, error: null }))
  )
}

/** Same router future flags as the app's BrowserRouter in main.tsx. */
const ROUTER_FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true }

/** Renders `hook` inside the real provider tree and exposes the router location next to it. */
function renderAuth<T>(hook: () => T, initialEntries: InitialEntry[] = ['/']) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={initialEntries} future={ROUTER_FUTURE}>
      <AuthProvider>{children}</AuthProvider>
    </MemoryRouter>
  )
  return renderHook(() => ({ auth: hook(), location: useLocation() }), { wrapper })
}

/** Runs all pending timers (debounce, retry backoff, timeouts) and flushes React updates. */
async function flush() {
  await act(async () => {
    await vi.runAllTimersAsync()
  })
}

/** Simulates Supabase emitting an auth event, then lets the debounced profile fetch finish. */
async function emitAuthEvent(event: string, session: Session | null) {
  expect(authListener.callback).toBeTypeOf('function')
  // The store's listener is async, so this must be an awaited async act()
  await act(async () => {
    await authListener.callback!(event, session)
  })
  await flush()
}

/** Runs an auth action that must reject: the store stores the message and then rethrows. */
async function actRejects(run: () => Promise<unknown>, message: string) {
  await act(async () => {
    await expect(run()).rejects.toThrow(message)
  })
}

/** supabase-js reports network failures from signOut() in { error } rather than throwing. */
function fetchError() {
  return Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 })
}

/** Renders on a protected route with a restored session and loaded profile. */
async function renderSignedIn<T>(hook: () => T, path: InitialEntry = '/dashboard') {
  supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })
  const rendered = renderAuth(hook, [path])
  await flush()
  return rendered
}

describe('Authentication Flow Integration Tests', () => {
  beforeEach(() => {
    // Only the store's own timers are faked; React and the router keep real scheduling.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    resetSupabaseMock()
    // Back to the app's real starting state (loading=true until AuthProvider has initialized)
    useAuthStore.getState().cleanup()
    useAuthStore.setState(useAuthStore.getInitialState(), true)
  })

  afterEach(() => {
    cleanup()
    useAuthStore.getState().cleanup()
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('Complete Login Flow', () => {
    it('should sign in, receive the session from the auth listener and load the profile', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: mockUser, session: mockSession },
        error: null,
      })
      const profileQuery = createQuery(() => Promise.resolve({ data: mockProfile, error: null }))
      supabaseMock.from.mockReturnValue(profileQuery)

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.location.pathname).toBe('/login')

      await act(() => result.current.auth.signIn('test@example.com', 'password123'))
      await emitAuthEvent('SIGNED_IN', mockSession)

      expect(supabaseMock.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
      })
      expect(profileQuery.eq).toHaveBeenCalledWith('user_id', 'user-123')
      expect(result.current.auth.isAuthenticated).toBe(true)
      expect(result.current.auth.user).toEqual(mockUser)
      expect(result.current.auth.session).toEqual(mockSession)
      expect(result.current.auth.profile).toEqual(mockProfile)
      expect(result.current.auth.loading).toBe(false)
      expect(result.current.auth.error).toBeNull()
      // Signed-in users are sent away from the login page
      expect(result.current.location.pathname).toBe('/')
    })

    it('should retry until a freshly created profile becomes available', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: mockUser, session: mockSession },
        error: null,
      })
      const single = vi
        .fn()
        .mockResolvedValueOnce(profileNotFound)
        .mockResolvedValue({ data: mockProfile, error: null })
      supabaseMock.from.mockImplementation(() => createQuery(single))

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()
      await act(() => result.current.auth.signIn('test@example.com', 'password123'))
      await emitAuthEvent('SIGNED_IN', mockSession)

      expect(single).toHaveBeenCalledTimes(2)
      expect(result.current.auth.profile).toEqual(mockProfile)
    })

    it('should surface a network failure and succeed on the next attempt', async () => {
      supabaseMock.auth.signInWithPassword
        .mockRejectedValueOnce(new Error('Network request failed'))
        .mockResolvedValueOnce({ data: { user: mockUser, session: mockSession }, error: null })

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()

      await actRejects(() => result.current.auth.signIn('test@example.com', 'password123'), 'Network request failed')
      expect(result.current.auth.error).toBe('Network request failed')
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.auth.loading).toBe(false)

      await act(() => result.current.auth.signIn('test@example.com', 'password123'))
      expect(result.current.auth.error).toBeNull()
      expect(supabaseMock.auth.signInWithPassword).toHaveBeenCalledTimes(2)
    })
  })

  describe('Complete Signup Flow', () => {
    it('should ask the user to confirm their email when confirmation is required', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({ data: { user: mockUser, session: null }, error: null })

      const { result } = renderAuth(useAuth, ['/signup'])
      await flush()
      await act(() => result.current.auth.signUp('test@example.com', 'password123', 'Test User'))

      expect(supabaseMock.auth.signUp).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
        options: { data: { display_name: 'Test User' } },
      })
      expect(result.current.auth.error).toBe('Please check your email to confirm your account before signing in.')
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.auth.loading).toBe(false)
      expect(result.current.location.pathname).toBe('/signup')
    })

    it('should sign in an auto-confirmed user and load the trigger-created profile', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({ data: { user: mockUser, session: mockSession }, error: null })

      const { result } = renderAuth(useAuth, ['/signup'])
      await flush()
      await act(() => result.current.auth.signUp('test@example.com', 'password123', 'Test User'))
      await emitAuthEvent('SIGNED_IN', mockSession)

      expect(result.current.auth.isAuthenticated).toBe(true)
      expect(result.current.auth.user).toEqual(mockUser)
      expect(result.current.auth.session).toEqual(mockSession)
      expect(result.current.auth.profile).toEqual(mockProfile)
      expect(result.current.location.pathname).toBe('/')
    })

    it('should surface signup errors', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('User already registered', 422, 'user_already_exists'),
      })

      const { result } = renderAuth(useAuth, ['/signup'])
      await flush()
      await actRejects(
        () => result.current.auth.signUp('existing@example.com', 'password123', 'Test User'),
        'User already registered'
      )

      expect(result.current.auth.error).toBe('User already registered')
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.auth.loading).toBe(false)
    })
  })

  describe('Session Persistence Across Page Reloads', () => {
    it('should restore the session on a protected route without redirecting', async () => {
      const { result } = await renderSignedIn(useAuth, '/dashboard')

      expect(result.current.auth.isAuthenticated).toBe(true)
      expect(result.current.auth.user).toEqual(mockUser)
      expect(result.current.auth.session).toEqual(mockSession)
      expect(result.current.auth.profile).toEqual(mockProfile)
      expect(result.current.auth.loading).toBe(false)
      expect(result.current.location.pathname).toBe('/dashboard')
    })

    it('should keep the user signed in when their profile cannot be found', async () => {
      supabaseMock.from.mockImplementation(() => createQuery(() => Promise.resolve(profileNotFound)))

      const { result } = await renderSignedIn(useAuth, '/dashboard')

      expect(result.current.auth.isAuthenticated).toBe(true)
      expect(result.current.auth.user).toEqual(mockUser)
      expect(result.current.auth.profile).toBeNull()
      expect(result.current.location.pathname).toBe('/dashboard')
    })

    it('should treat an unreadable session as signed out and redirect to login', async () => {
      supabaseMock.auth.getSession.mockRejectedValue(new Error('Invalid session'))

      const { result } = renderAuth(useAuth, ['/dashboard'])
      await flush()

      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.auth.user).toBeNull()
      expect(result.current.auth.loading).toBe(false)
      expect(result.current.location.pathname).toBe('/login')
    })
  })

  describe('Logout and State Cleanup', () => {
    it('should sign out, clear all auth state and redirect to login', async () => {
      const { result } = await renderSignedIn(useAuth, '/dashboard')

      await act(() => result.current.auth.signOut())

      expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(1) // no local fallback needed
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.auth.user).toBeNull()
      expect(result.current.auth.session).toBeNull()
      expect(result.current.auth.profile).toBeNull()
      expect(result.current.auth.error).toBeNull()
      expect(result.current.location.pathname).toBe('/login')
      expect(result.current.location.state).toEqual({ from: '/dashboard' })
    })

    it('should handle logout errors without leaving the user signed in', async () => {
      const { result } = await renderSignedIn(useAuth, '/dashboard')
      // Both the server call and the local fallback throw
      supabaseMock.auth.signOut.mockRejectedValue(new Error('Logout failed'))

      await act(() => result.current.auth.signOut())

      expect(supabaseMock.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' })
      expect(result.current.auth.error).toBe('Logout failed')
      expect(result.current.auth.loading).toBe(false)
      // State should still be cleared locally even if server logout fails
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.location.pathname).toBe('/login')
    })

    it('should sign out locally and redirect when Supabase returns { error } instead of throwing', async () => {
      const { result } = await renderSignedIn(useAuth, '/dashboard')
      supabaseMock.auth.signOut
        .mockResolvedValueOnce({ error: fetchError() })
        .mockResolvedValueOnce({ error: null })

      await act(() => result.current.auth.signOut())

      expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(2)
      expect(supabaseMock.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' })
      expect(result.current.auth.error).toBe('Failed to fetch')
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.auth.session).toBeNull()
      expect(result.current.auth.profile).toBeNull()
      expect(result.current.location.pathname).toBe('/login')
    })

    it('should unsubscribe the auth listener on cleanup', async () => {
      const { result } = await renderSignedIn(useAuth, '/dashboard')
      expect(supabaseMock.auth.onAuthStateChange).toHaveBeenCalledTimes(1)

      await act(() => result.current.auth.signOut())
      act(() => useAuthStore.getState().cleanup())

      expect(authListener.unsubscribe).toHaveBeenCalledTimes(1)
    })
  })

  describe('Network Failure Handling', () => {
    it('should surface a disconnection during sign in', async () => {
      supabaseMock.auth.signInWithPassword.mockRejectedValue(new Error('Failed to fetch'))

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()
      await actRejects(() => result.current.auth.signIn('test@example.com', 'password123'), 'Failed to fetch')

      expect(result.current.auth.error).toBe('Failed to fetch')
      expect(result.current.auth.isAuthenticated).toBe(false)
      expect(result.current.auth.loading).toBe(false)
    })

    it('should recover once the connection is restored', async () => {
      supabaseMock.auth.signInWithPassword
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({ data: { user: mockUser, session: mockSession }, error: null })

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()

      await actRejects(() => result.current.auth.signIn('test@example.com', 'password123'), 'Network error')
      expect(result.current.auth.error).toBe('Network error')

      await act(() => result.current.auth.signIn('test@example.com', 'password123'))
      // The session arrives through the auth listener, as it does with the real client
      await emitAuthEvent('SIGNED_IN', mockSession)

      expect(result.current.auth.error).toBeNull()
      expect(result.current.auth.isAuthenticated).toBe(true)
    })

    it('should stay in the loading state until a slow sign in completes', async () => {
      supabaseMock.auth.signInWithPassword.mockImplementation(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve({ data: { user: mockUser, session: mockSession }, error: null }), 10_000)
          })
      )

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()

      let signInPromise!: Promise<void>
      act(() => {
        signInPromise = result.current.auth.signIn('test@example.com', 'password123')
      })
      expect(result.current.auth.loading).toBe(true)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
        await signInPromise
      })
      expect(result.current.auth.loading).toBe(false)
      expect(result.current.auth.error).toBeNull()
    })
  })

  describe('Route Protection', () => {
    // Mirrors App.tsx: protected routes are wrapped in <ProtectedRoute>; the login page calls useAuth().
    function LoginPage() {
      useAuth()
      return <div>Login page</div>
    }

    function LocationProbe() {
      const location = useLocation()
      return (
        <output data-testid="location" data-state={JSON.stringify(location.state ?? null)}>
          {location.pathname}
        </output>
      )
    }

    function renderApp(initialEntries: InitialEntry[]) {
      return render(
        <MemoryRouter initialEntries={initialEntries} future={ROUTER_FUTURE}>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<ProtectedRoute><div>Home content</div></ProtectedRoute>} />
              <Route path="/dashboard" element={<ProtectedRoute><div>Dashboard content</div></ProtectedRoute>} />
              <Route path="/settings" element={<ProtectedRoute><div>Settings content</div></ProtectedRoute>} />
            </Routes>
            <LocationProbe />
          </AuthProvider>
        </MemoryRouter>
      )
    }

    const currentPath = () => screen.getByTestId('location').textContent
    const currentState = () => JSON.parse(screen.getByTestId('location').dataset.state ?? 'null')

    it('should redirect unauthenticated users to login and remember where they came from', async () => {
      renderApp(['/dashboard'])
      await flush()

      expect(currentPath()).toBe('/login')
      expect(currentState()).toEqual({ from: '/dashboard' })
      expect(screen.getByText('Login page')).toBeInTheDocument()
      expect(screen.queryByText('Dashboard content')).not.toBeInTheDocument()
    })

    it('should neither redirect nor reveal protected content while the session is being restored', async () => {
      supabaseMock.auth.getSession.mockReturnValue(new Promise(() => {})) // still restoring

      renderApp(['/dashboard'])
      await flush()

      expect(currentPath()).toBe('/dashboard')
      expect(screen.queryByText('Dashboard content')).not.toBeInTheDocument()
      expect(document.querySelector('.animate-spin')).toBeInTheDocument()
    })

    it('should show protected content to a user with a restored session', async () => {
      supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })

      renderApp(['/dashboard'])
      await flush()

      expect(currentPath()).toBe('/dashboard')
      expect(screen.getByText('Dashboard content')).toBeInTheDocument()
    })

    it('should redirect authenticated users away from auth pages', async () => {
      supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })

      renderApp(['/login'])
      await flush()

      expect(currentPath()).toBe('/')
      expect(screen.getByText('Home content')).toBeInTheDocument()
    })

    it('should return authenticated users to the page they originally requested', async () => {
      supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })

      renderApp([{ pathname: '/login', state: { from: '/settings' } }])
      await flush()

      expect(currentPath()).toBe('/settings')
      expect(screen.getByText('Settings content')).toBeInTheDocument()
    })
  })

  describe('Auth forms with the real store', () => {
    function renderForm(form: ReactNode, path: string) {
      return render(
        <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
          <AuthProvider>{form}</AuthProvider>
        </MemoryRouter>
      )
    }

    /** fireEvent is act()-wrapped by RTL; flush() then settles the async store call. */
    async function click(element: HTMLElement) {
      fireEvent.click(element)
      await flush()
    }

    function type(label: string, value: string) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    }

    async function submitFailedSignIn() {
      type('Email', 'agent@example.com')
      type('Password', 'wrong-password')
      await click(screen.getByRole('button', { name: 'Sign in' }))
    }

    async function reachReviewStep() {
      type('Full Name *', 'John Doe')
      type('Email Address *', 'existing@example.com')
      await click(screen.getByRole('button', { name: 'Continue' }))
      type('Password *', 'StrongPassword123!')
      type('Confirm Password *', 'StrongPassword123!')
      fireEvent.click(screen.getByRole('checkbox'))
      await click(screen.getByRole('button', { name: 'Continue' }))
      expect(screen.getByText('Review your information')).toBeInTheDocument()
    }

    beforeEach(() => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('Invalid login credentials', 400, 'invalid_credentials'),
      })
    })

    it('should offer a retry with the remaining attempts after a failed sign in', async () => {
      renderForm(<LoginForm />, '/login')
      await flush()

      await submitFailedSignIn()

      expect(
        screen.getByText('Invalid email or password. Please check your credentials and try again.')
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Try again (2 attempts left)' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
      expect(supabaseMock.auth.signInWithPassword).toHaveBeenCalledTimes(1)
    })

    it('should stop offering retries after three failed sign ins and link to password reset', async () => {
      renderForm(<LoginForm />, '/login')
      await flush()

      await submitFailedSignIn()
      await click(screen.getByRole('button', { name: 'Try again (2 attempts left)' }))
      await click(screen.getByRole('button', { name: 'Try again (1 attempts left)' }))

      expect(supabaseMock.auth.signInWithPassword).toHaveBeenCalledTimes(3)
      expect(supabaseMock.auth.signInWithPassword).toHaveBeenLastCalledWith({
        email: 'agent@example.com',
        password: 'wrong-password',
      })
      expect(screen.getByText(/Too many failed attempts/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'reset your password' })).toHaveAttribute('href', '/forgot-password')
      expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
    })

    it('should show a sign up error, return to the password step and never claim success', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('User already registered', 422, 'user_already_exists'),
      })
      renderForm(<SignupForm />, '/signup')
      await flush()
      await reachReviewStep()

      await click(screen.getByRole('button', { name: 'Create Account' }))

      expect(supabaseMock.auth.signUp).toHaveBeenCalledTimes(1)
      expect(screen.getByText('User already registered')).toBeInTheDocument()
      expect(screen.getByLabelText('Password *')).toBeInTheDocument() // back on step 2
      expect(screen.queryByText('Account Created!')).not.toBeInTheDocument()
      expect(screen.queryByText(/Account created!/)).not.toBeInTheDocument()
    })

    it('should still show success when the account only needs email confirmation', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({ data: { user: mockUser, session: null }, error: null })
      renderForm(<SignupForm />, '/signup')
      await flush()
      await reachReviewStep()

      await click(screen.getByRole('button', { name: 'Create Account' }))

      expect(screen.getByText('Account Created!')).toBeInTheDocument()
      expect(screen.queryByLabelText('Password *')).not.toBeInTheDocument()
    })
  })

  describe('Concurrent Operations', () => {
    it('should settle multiple simultaneous auth operations without leaving loading stuck', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: mockUser, session: mockSession },
        error: null,
      })
      supabaseMock.auth.signUp.mockResolvedValue({ data: { user: mockUser, session: null }, error: null })

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()

      await act(() =>
        Promise.all([
          result.current.auth.signIn('test@example.com', 'password123'),
          result.current.auth.signUp('test@example.com', 'password123', 'Test User'),
          result.current.auth.signIn('test@example.com', 'password123'),
        ]).then(() => undefined)
      )

      expect(result.current.auth.loading).toBe(false)
    })

    it('should fetch the profile once for a burst of auth events', async () => {
      const single = vi.fn(() => Promise.resolve({ data: mockProfile, error: null }))
      supabaseMock.from.mockImplementation(() => createQuery(single))

      const { result } = renderAuth(useAuth, ['/login'])
      await flush()

      await act(async () => {
        await Promise.all([
          authListener.callback!('SIGNED_IN', mockSession),
          authListener.callback!('TOKEN_REFRESHED', mockSession),
          authListener.callback!('SIGNED_IN', mockSession),
        ])
      })
      await flush()

      expect(single).toHaveBeenCalledTimes(1)
      expect(result.current.auth.profile).toEqual(mockProfile)
    })
  })
})
