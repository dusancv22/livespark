import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User, Session } from '@supabase/supabase-js'
import type { AgentProfile } from '@livespark/shared'
import { supabase } from '../lib/supabase'

interface AuthState {
  user: User | null
  session: Session | null
  profile: AgentProfile | null
  loading: boolean
  error: string | null
  profileFetching: boolean
}

interface AuthActions {
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  signUp: (email: string, password: string, displayName: string) => Promise<void>
  updateProfile: (updates: Partial<AgentProfile>) => Promise<void>
  setUser: (user: User | null) => void
  setSession: (session: Session | null) => void
  setProfile: (profile: AgentProfile | null) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  initialize: () => Promise<void>
  cleanup: () => void
}

// Profile fetch management
let profileFetchTimeouts: Set<NodeJS.Timeout> = new Set()
let authStateChangeListener: { data: { subscription: any } } | null = null
let profileFetchDebounceTimer: NodeJS.Timeout | null = null

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Operation timed out after ${timeoutMs}ms`))
    }, timeoutMs)
    
    profileFetchTimeouts.add(timeout)
    
    promise
      .then(resolve)
      .catch(reject)
      .finally(() => {
        clearTimeout(timeout)
        profileFetchTimeouts.delete(timeout)
      })
  })
}

const fetchProfileWithRetry = async (userId: string, maxRetries = 3): Promise<AgentProfile | null> => {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const profileQuery = supabase
        .from('agent_profiles')
        .select('*')
        .eq('user_id', userId)
        .single()
      
      const result = await withTimeout(profileQuery.then(res => res), 5000)
      const { data: profile, error: profileError } = result
      
      if (profile) {
        return profile
      } else if (profileError && profileError.code === 'PGRST116') {
        // Profile doesn't exist yet - try to create one as fallback
        console.log(`Profile not found for user ${userId}, attempt ${attempt + 1}/${maxRetries}`)
        
        // Try to create profile as fallback (only on last attempt)
        if (attempt === maxRetries - 1) {
          try {
            console.log('Attempting to create missing agent profile...')
            const { data: userData } = await supabase.auth.getUser()
            if (userData.user && userData.user.id === userId) {
              const { data: newProfile, error: createError } = await supabase
                .from('agent_profiles')
                .insert({
                  user_id: userId,
                  display_name: userData.user.user_metadata?.display_name || 
                              userData.user.email?.split('@')[0] || 'Agent',
                  status: 'offline' as const,
                  max_concurrent_chats: 3
                })
                .select()
                .single()
              
              if (newProfile && !createError) {
                console.log('✅ Created missing agent profile:', newProfile.display_name)
                return newProfile
              } else {
                console.error('Failed to create agent profile:', createError)
              }
            }
          } catch (createError) {
            console.error('Error creating fallback profile:', createError)
          }
        }
        
        if (attempt < maxRetries - 1) {
          const delay = Math.pow(2, attempt) * 1000 // 1s, 2s, 4s
          await sleep(delay)
          continue
        }
        return null
      } else if (profileError) {
        console.error(`Error fetching profile (attempt ${attempt + 1}/${maxRetries}):`, profileError)
        if (attempt < maxRetries - 1) {
          const delay = Math.pow(2, attempt) * 1000 // 1s, 2s, 4s
          await sleep(delay)
          continue
        }
        throw profileError
      }
    } catch (error) {
      console.error(`Profile fetch attempt ${attempt + 1}/${maxRetries} failed:`, error)
      if (attempt < maxRetries - 1) {
        const delay = Math.pow(2, attempt) * 1000 // 1s, 2s, 4s
        await sleep(delay)
        continue
      }
      throw error
    }
  }
  return null
}

export const useAuthStore = create<AuthState & AuthActions>()(
  persist(
    (set, get) => ({
      // State
      user: null,
      session: null,
      profile: null,
      loading: true,
      error: null,
      profileFetching: false,

      // Actions
      signIn: async (email: string, password: string) => {
        try {
          set({ loading: true, error: null })
          
          const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
          })

          if (error) {
            console.error('Authentication failed:', {
              message: error.message,
              status: error.status,
              code: error.code
            })
            throw error
          }

          // The session will be set automatically via the auth listener
        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Sign in failed' })
          // Let the caller know too: LoginForm counts failures and offers a retry
          throw error
        } finally {
          set({ loading: false })
        }
      },

      signOut: async () => {
        set({ loading: true, error: null })
        try {
          // supabase-js reports most failures in { error } instead of throwing
          const { error } = await supabase.auth.signOut()
          if (error) throw error
        } catch (error) {
          // End the session in this browser anyway: a failed server call must not
          // leave the agent signed in
          try {
            await supabase.auth.signOut({ scope: 'local' })
          } catch {
            // Nothing more to do; local state is cleared below
          }
          set({ error: error instanceof Error ? error.message : 'Sign out failed' })
        } finally {
          set({ user: null, session: null, profile: null, loading: false })
        }
      },

      signUp: async (email: string, password: string, displayName: string) => {
        try {
          set({ loading: true, error: null })
          
          const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
              data: {
                display_name: displayName
              }
            }
          })

          if (error) {
            console.error('Sign up failed:', {
              message: error.message,
              status: error.status,
              code: error.code
            })
            throw error
          }
          
          // Check if email confirmation is required
          if (data.user && !data.session) {
            // User created but needs email confirmation
            set({ 
              error: 'Please check your email to confirm your account before signing in.',
              loading: false 
            })
            return
          }
          
          if (data.user && data.session) {
            // User created and auto-confirmed (if email confirmations are disabled)
            // Don't create profile manually - let the trigger handle it
            // Just set the session and the auth state change listener will fetch the profile
            set({ user: data.user, session: data.session })
          }
        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Sign up failed' })
          // Let the caller know too, so SignupForm shows the error instead of "Account created!"
          throw error
        } finally {
          set({ loading: false })
        }
      },

      updateProfile: async (updates: Partial<AgentProfile>) => {
        try {
          const { profile, user } = get()
          if (!profile || !user) return

          set({ loading: true, error: null })

          const { data, error } = await supabase
            .from('agent_profiles')
            .update(updates)
            .eq('user_id', user.id)
            .select()
            .single()

          if (error) throw error
          
          set({ profile: { ...profile, ...data } })
        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Profile update failed' })
        } finally {
          set({ loading: false })
        }
      },

      setUser: (user) => set({ user }),
      setSession: (session) => set({ session }),
      setProfile: (profile) => set({ profile }),
      setLoading: (loading) => set({ loading }),
      setError: (error) => set({ error }),

      initialize: async () => {
        try {
          set({ loading: true, error: null })

          // Clean up any existing listeners first
          if (authStateChangeListener) {
            authStateChangeListener.data.subscription.unsubscribe()
            authStateChangeListener = null
          }

          // Get initial session
          const { data: { session }, error: sessionError } = await supabase.auth.getSession()
          
          if (sessionError) {
            console.error('Error getting session:', sessionError)
            set({ loading: false, session: null, user: null })
            return
          }
          
          if (session) {
            set({ session, user: session.user })
            
            // Fetch agent profile with retry logic and prevent duplicates
            const { profileFetching } = get()
            if (!profileFetching) {
              set({ profileFetching: true })
              try {
                const profile = await fetchProfileWithRetry(session.user.id)
                set({ profile })
              } catch (error) {
                console.error('Failed to fetch profile after retries:', error)
                // Don't set error state for profile fetch failures during initialization
              } finally {
                set({ profileFetching: false })
              }
            }
          } else {
            // No session - user is not logged in
            set({ session: null, user: null, profile: null })
          }

          // Listen for auth changes with debouncing
          authStateChangeListener = supabase.auth.onAuthStateChange(async (_event, session) => {
            // Clear any existing debounce timer
            if (profileFetchDebounceTimer) {
              clearTimeout(profileFetchDebounceTimer)
              profileFetchDebounceTimer = null
            }

            set({ session, user: session?.user || null })
            
            if (session?.user) {
              // Debounce profile fetching to prevent rapid-fire requests
              profileFetchDebounceTimer = setTimeout(async () => {
                const { profileFetching } = get()
                if (!profileFetching) {
                  set({ profileFetching: true })
                  try {
                    const profile = await fetchProfileWithRetry(session.user.id)
                    set({ profile })
                  } catch (error) {
                    console.error('Failed to fetch profile after retries:', error)
                    set({ profile: null })
                  } finally {
                    set({ profileFetching: false })
                  }
                }
              }, 100) // 100ms debounce
            } else {
              set({ profile: null, profileFetching: false })
            }
          })
        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Initialization failed' })
        } finally {
          set({ loading: false })
        }
      },

      cleanup: () => {
        // Clear all timeouts
        profileFetchTimeouts.forEach(timeout => clearTimeout(timeout))
        profileFetchTimeouts.clear()
        
        // Clear debounce timer
        if (profileFetchDebounceTimer) {
          clearTimeout(profileFetchDebounceTimer)
          profileFetchDebounceTimer = null
        }
        
        // Unsubscribe from auth state changes
        if (authStateChangeListener) {
          authStateChangeListener.data.subscription.unsubscribe()
          authStateChangeListener = null
        }
        
        // Reset state
        set({ 
          user: null, 
          session: null, 
          profile: null, 
          loading: false, 
          error: null, 
          profileFetching: false 
        })
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        session: state.session,
        profile: state.profile
      })
    }
  )
)