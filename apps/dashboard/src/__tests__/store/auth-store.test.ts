import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest'
import type { User, Session } from '@supabase/supabase-js'
import type { AgentProfile } from '@livespark/shared'

// Supabase client mock. Created with vi.hoisted so the vi.mock factory can reference it.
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

import { useAuthStore } from '../../store/auth-store'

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

/** Always read live state: zustand replaces the state object on every set(). */
const state = () => useAuthStore.getState()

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
    createQuery(() => Promise.resolve({ data: null, error: null }))
  )
}

describe('Auth Store', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    resetSupabaseMock()
    state().cleanup()
  })

  afterEach(() => {
    state().cleanup()
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('Initial State', () => {
    it('should start loading and signed out before initialize() runs', () => {
      // loading=true until initialize() finishes stops useAuth from redirecting to /login
      // before a persisted session has been restored.
      const initial = useAuthStore.getInitialState()

      expect(initial.user).toBeNull()
      expect(initial.session).toBeNull()
      expect(initial.profile).toBeNull()
      expect(initial.loading).toBe(true)
      expect(initial.error).toBeNull()
      expect(initial.profileFetching).toBe(false)
    })
  })

  describe('signIn', () => {
    it('should call Supabase with the credentials and resolve without error', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: mockUser, session: mockSession },
        error: null,
      })

      await expect(state().signIn('test@example.com', 'password123')).resolves.toBeUndefined()

      expect(supabaseMock.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
      })
      expect(state().loading).toBe(false)
      expect(state().error).toBeNull()
      // The session is delivered by the onAuthStateChange listener, not by signIn itself
      expect(state().user).toBeNull()
    })

    it('should store the message and reject for invalid credentials', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('Invalid login credentials', 400, 'invalid_credentials'),
      })

      await expect(state().signIn('test@example.com', 'wrong-password')).rejects.toThrow('Invalid login credentials')

      expect(state().error).toBe('Invalid login credentials')
      expect(state().loading).toBe(false)
      expect(state().user).toBeNull()
    })

    it('should store the message and reject for network errors', async () => {
      supabaseMock.auth.signInWithPassword.mockRejectedValue(new Error('Network request failed'))

      await expect(state().signIn('test@example.com', 'password123')).rejects.toThrow('Network request failed')

      expect(state().error).toBe('Network request failed')
      expect(state().loading).toBe(false)
    })

    it('should store the message and reject when the email is not confirmed', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('Email not confirmed', 400, 'email_not_confirmed'),
      })

      await expect(state().signIn('test@example.com', 'password123')).rejects.toThrow('Email not confirmed')

      expect(state().error).toBe('Email not confirmed')
      expect(state().loading).toBe(false)
    })

    it('should store the message and reject when rate limited', async () => {
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('Too many requests', 429, 'over_request_rate_limit'),
      })

      await expect(state().signIn('test@example.com', 'password123')).rejects.toThrow('Too many requests')

      expect(state().error).toBe('Too many requests')
      expect(state().loading).toBe(false)
    })

    it('should clear a previous error when a new attempt starts', async () => {
      state().setError('Previous error')
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { user: mockUser, session: mockSession },
        error: null,
      })

      await state().signIn('test@example.com', 'password123')

      expect(state().error).toBeNull()
    })
  })

  describe('signUp', () => {
    it('should ask the user to confirm their email when no session is returned, without rejecting', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: { user: mockUser, session: null },
        error: null,
      })

      await expect(state().signUp('test@example.com', 'password123', 'Test User')).resolves.toBeUndefined()

      expect(supabaseMock.auth.signUp).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'password123',
        options: { data: { display_name: 'Test User' } },
      })
      expect(state().error).toBe('Please check your email to confirm your account before signing in.')
      expect(state().user).toBeNull()
      expect(state().loading).toBe(false)
    })

    it('should sign the user in when the account is auto-confirmed', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: { user: mockUser, session: mockSession },
        error: null,
      })

      await expect(state().signUp('test@example.com', 'password123', 'Test User')).resolves.toBeUndefined()

      expect(state().user).toEqual(mockUser)
      expect(state().session).toEqual(mockSession)
      expect(state().loading).toBe(false)
      // Profile creation is left to the database trigger
      expect(supabaseMock.from).not.toHaveBeenCalled()
    })

    it('should store the message and reject for a duplicate email', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('User already registered', 422, 'user_already_exists'),
      })

      await expect(state().signUp('test@example.com', 'password123', 'Test User')).rejects.toThrow(
        'User already registered'
      )

      expect(state().error).toBe('User already registered')
      expect(state().user).toBeNull()
      expect(state().loading).toBe(false)
    })

    it('should store the message and reject for a weak password', async () => {
      supabaseMock.auth.signUp.mockResolvedValue({
        data: { user: null, session: null },
        error: authError('Password should be at least 6 characters', 422, 'weak_password'),
      })

      await expect(state().signUp('test@example.com', '123', 'Test User')).rejects.toThrow(
        'Password should be at least 6 characters'
      )

      expect(state().error).toBe('Password should be at least 6 characters')
      expect(state().loading).toBe(false)
    })
  })

  describe('signOut', () => {
    beforeEach(() => {
      state().setUser(mockUser)
      state().setSession(mockSession)
      state().setProfile(mockProfile)
    })

    it('should clear user, session and profile without a local fallback when the server sign out succeeds', async () => {
      await expect(state().signOut()).resolves.toBeUndefined()

      expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(1)
      expect(supabaseMock.auth.signOut).not.toHaveBeenCalledWith({ scope: 'local' })
      expect(state().user).toBeNull()
      expect(state().session).toBeNull()
      expect(state().profile).toBeNull()
      expect(state().error).toBeNull()
      expect(state().loading).toBe(false)
    })

    it('should sign out locally, clear state and store the message when sign out throws', async () => {
      supabaseMock.auth.signOut
        .mockRejectedValueOnce(new Error('Failed to sign out'))
        .mockResolvedValueOnce({ error: null })

      await expect(state().signOut()).resolves.toBeUndefined()

      expect(supabaseMock.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' })
      expect(state().error).toBe('Failed to sign out')
      expect(state().user).toBeNull()
      expect(state().session).toBeNull()
      expect(state().profile).toBeNull()
      expect(state().loading).toBe(false)
    })

    it('should sign out locally, clear state and store the message when Supabase returns { error }', async () => {
      // supabase-js reports network failures in the result instead of throwing
      const fetchError = Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 })
      supabaseMock.auth.signOut
        .mockResolvedValueOnce({ error: fetchError })
        .mockResolvedValueOnce({ error: null })

      await expect(state().signOut()).resolves.toBeUndefined()

      expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(2)
      expect(supabaseMock.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' })
      expect(state().error).toBe('Failed to fetch')
      expect(state().user).toBeNull()
      expect(state().session).toBeNull()
      expect(state().profile).toBeNull()
      expect(state().loading).toBe(false)
    })

    it('should still clear state and keep the original message when the local sign out also fails', async () => {
      supabaseMock.auth.signOut
        .mockRejectedValueOnce(new Error('Failed to sign out'))
        .mockRejectedValueOnce(new Error('Local storage unavailable'))

      await expect(state().signOut()).resolves.toBeUndefined()

      expect(supabaseMock.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' })
      expect(state().error).toBe('Failed to sign out')
      expect(state().user).toBeNull()
      expect(state().session).toBeNull()
      expect(state().profile).toBeNull()
      expect(state().loading).toBe(false)
    })
  })

  describe('updateProfile', () => {
    it('should update the profile row for the current user and merge the result', async () => {
      const updatedProfile = { ...mockProfile, display_name: 'Updated Name' }
      const query = createQuery(() => Promise.resolve({ data: updatedProfile, error: null }))
      supabaseMock.from.mockReturnValue(query)
      state().setUser(mockUser)
      state().setProfile(mockProfile)

      await state().updateProfile({ display_name: 'Updated Name' })

      expect(supabaseMock.from).toHaveBeenCalledWith('agent_profiles')
      expect(query.update).toHaveBeenCalledWith({ display_name: 'Updated Name' })
      expect(query.eq).toHaveBeenCalledWith('user_id', 'user-123')
      expect(state().profile).toEqual(updatedProfile)
      expect(state().loading).toBe(false)
    })

    it('should report a generic message and keep the old profile when the update fails', async () => {
      // postgrest-js resolves { error } as a plain object (not an Error instance), so the store
      // falls back to its generic message instead of echoing database details.
      supabaseMock.from.mockReturnValue(
        createQuery(() => Promise.resolve({ data: null, error: { message: 'Update failed', code: 'update_error' } }))
      )
      state().setUser(mockUser)
      state().setProfile(mockProfile)

      await state().updateProfile({ display_name: 'Updated Name' })

      expect(state().error).toBe('Profile update failed')
      expect(state().profile).toEqual(mockProfile)
      expect(state().loading).toBe(false)
    })

    it('should not touch the database when nobody is signed in', async () => {
      state().setUser(null)
      state().setProfile(null)

      await state().updateProfile({ display_name: 'Updated Name' })

      expect(supabaseMock.from).not.toHaveBeenCalled()
    })
  })

  describe('Profile fetching with retry logic', () => {
    beforeEach(() => {
      supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })
    })

    it('should restore the session and fetch the profile on first attempt', async () => {
      const query = createQuery(() => Promise.resolve({ data: mockProfile, error: null }))
      supabaseMock.from.mockReturnValue(query)

      await state().initialize()

      expect(query.eq).toHaveBeenCalledWith('user_id', 'user-123')
      expect(state().session).toEqual(mockSession)
      expect(state().user).toEqual(mockUser)
      expect(state().profile).toEqual(mockProfile)
      expect(state().profileFetching).toBe(false)
      expect(state().loading).toBe(false)
    })

    it('should retry a missing profile with exponential backoff (1s, then 2s)', async () => {
      const single = vi
        .fn()
        .mockResolvedValueOnce(profileNotFound)
        .mockResolvedValueOnce(profileNotFound)
        .mockResolvedValueOnce({ data: mockProfile, error: null })
      supabaseMock.from.mockImplementation(() => createQuery(single))

      const init = state().initialize()

      await vi.advanceTimersByTimeAsync(0)
      expect(single).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(999)
      expect(single).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(single).toHaveBeenCalledTimes(2)

      await vi.advanceTimersByTimeAsync(1999)
      expect(single).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(single).toHaveBeenCalledTimes(3)

      await init
      expect(state().profile).toEqual(mockProfile)
      expect(state().profileFetching).toBe(false)
    })

    it('should create the missing profile on the final attempt', async () => {
      const lookup = createQuery(() => Promise.resolve(profileNotFound))
      const createdProfile = { ...mockProfile, display_name: 'Test User', status: 'offline' as const }
      const insert = createQuery(() => Promise.resolve({ data: createdProfile, error: null }))
      supabaseMock.from
        .mockReturnValueOnce(lookup)
        .mockReturnValueOnce(lookup)
        .mockReturnValueOnce(lookup)
        .mockReturnValueOnce(insert)
      supabaseMock.auth.getUser.mockResolvedValue({ data: { user: mockUser }, error: null })

      const init = state().initialize()
      await vi.runAllTimersAsync()
      await init

      expect(insert.insert).toHaveBeenCalledWith({
        user_id: 'user-123',
        display_name: 'Test User',
        status: 'offline',
        max_concurrent_chats: 3,
      })
      expect(state().profile).toEqual(createdProfile)
    })

    it('should not create a profile when the authenticated user is someone else', async () => {
      supabaseMock.from.mockImplementation(() => createQuery(() => Promise.resolve(profileNotFound)))
      supabaseMock.auth.getUser.mockResolvedValue({
        data: { user: { ...mockUser, id: 'someone-else' } },
        error: null,
      })

      const init = state().initialize()
      await vi.runAllTimersAsync()
      await init

      const insertCalls = supabaseMock.from.mock.results
        .map((r) => r.value as ReturnType<typeof createQuery>)
        .filter((q) => q.insert.mock.calls.length > 0)
      expect(insertCalls).toHaveLength(0)
      expect(state().profile).toBeNull()
    })

    it('should give up after three 5s timeouts and keep the user signed in', async () => {
      const single = vi.fn(() => new Promise(() => {})) // never settles
      supabaseMock.from.mockImplementation(() => createQuery(single))

      const init = state().initialize()
      await vi.runAllTimersAsync()
      await init

      expect(single).toHaveBeenCalledTimes(3)
      expect(state().profile).toBeNull()
      expect(state().profileFetching).toBe(false)
      expect(state().user).toEqual(mockUser)
      // Profile failures during initialization are not surfaced as an auth error
      expect(state().error).toBeNull()
      expect(state().loading).toBe(false)
    })

    it('should stop after three failed attempts on a persistent database error', async () => {
      const single = vi.fn(() => Promise.resolve({ data: null, error: { message: 'Database error', code: 'DB_ERROR' } }))
      supabaseMock.from.mockImplementation(() => createQuery(single))

      const init = state().initialize()
      await vi.runAllTimersAsync()
      await init

      expect(single).toHaveBeenCalledTimes(3)
      expect(state().profile).toBeNull()
      expect(state().profileFetching).toBe(false)
    })
  })

  describe('Auth state change handling', () => {
    it('should register an auth state change listener on initialize', async () => {
      await state().initialize()

      expect(supabaseMock.auth.onAuthStateChange).toHaveBeenCalledTimes(1)
      expect(authListener.callback).toBeTypeOf('function')
    })

    it('should replace the previous listener when initialize runs again', async () => {
      await state().initialize()
      const firstUnsubscribe = authListener.unsubscribe
      authListener.unsubscribe = vi.fn()

      await state().initialize()

      expect(firstUnsubscribe).toHaveBeenCalledTimes(1)
      expect(supabaseMock.auth.onAuthStateChange).toHaveBeenCalledTimes(2)
    })

    it('should apply a new session immediately and fetch the profile after the 100ms debounce', async () => {
      const query = createQuery(() => Promise.resolve({ data: mockProfile, error: null }))
      supabaseMock.from.mockReturnValue(query)
      await state().initialize()

      authListener.callback!('SIGNED_IN', mockSession)

      expect(state().session).toEqual(mockSession)
      expect(state().user).toEqual(mockUser)
      expect(query.single).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(100)

      expect(query.single).toHaveBeenCalledTimes(1)
      expect(state().profile).toEqual(mockProfile)
    })

    it('should debounce profile fetching on rapid auth changes', async () => {
      const query = createQuery(() => Promise.resolve({ data: mockProfile, error: null }))
      supabaseMock.from.mockReturnValue(query)
      await state().initialize()

      authListener.callback!('SIGNED_IN', mockSession)
      authListener.callback!('TOKEN_REFRESHED', mockSession)
      authListener.callback!('SIGNED_IN', mockSession)
      await vi.runAllTimersAsync()

      expect(query.single).toHaveBeenCalledTimes(1)
    })

    it('should clear user, session and profile on SIGNED_OUT', async () => {
      supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })
      supabaseMock.from.mockReturnValue(createQuery(() => Promise.resolve({ data: mockProfile, error: null })))
      await state().initialize()
      expect(state().profile).toEqual(mockProfile)

      authListener.callback!('SIGNED_OUT', null)

      expect(state().session).toBeNull()
      expect(state().user).toBeNull()
      expect(state().profile).toBeNull()
    })
  })

  describe('Cleanup', () => {
    it('should unsubscribe the auth listener and reset state', async () => {
      supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })
      supabaseMock.from.mockReturnValue(createQuery(() => Promise.resolve({ data: mockProfile, error: null })))
      await state().initialize()

      state().cleanup()

      expect(authListener.unsubscribe).toHaveBeenCalledTimes(1)
      expect(state().user).toBeNull()
      expect(state().session).toBeNull()
      expect(state().profile).toBeNull()
      expect(state().loading).toBe(false)
      expect(state().error).toBeNull()
      expect(state().profileFetching).toBe(false)
    })

    it('should cancel a pending debounced profile fetch', async () => {
      const query = createQuery(() => Promise.resolve({ data: mockProfile, error: null }))
      supabaseMock.from.mockReturnValue(query)
      await state().initialize()
      authListener.callback!('SIGNED_IN', mockSession)

      state().cleanup()
      await vi.runAllTimersAsync()

      expect(query.single).not.toHaveBeenCalled()
      expect(state().profile).toBeNull()
    })
  })

  describe('Concurrent operations handling', () => {
    it('should fetch the profile only once when initialize runs twice concurrently', async () => {
      const query = createQuery(() => Promise.resolve({ data: mockProfile, error: null }))
      supabaseMock.from.mockReturnValue(query)
      supabaseMock.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null })

      await Promise.all([state().initialize(), state().initialize()])

      expect(query.single).toHaveBeenCalledTimes(1)
    })
  })

  describe('State setters', () => {
    it('should set user state', () => {
      state().setUser(mockUser)
      expect(state().user).toEqual(mockUser)
    })

    it('should set session state', () => {
      state().setSession(mockSession)
      expect(state().session).toEqual(mockSession)
    })

    it('should set profile state', () => {
      state().setProfile(mockProfile)
      expect(state().profile).toEqual(mockProfile)
    })

    it('should set loading state', () => {
      state().setLoading(true)
      expect(state().loading).toBe(true)
    })

    it('should set error state', () => {
      state().setError('Test error')
      expect(state().error).toBe('Test error')
    })
  })
})
