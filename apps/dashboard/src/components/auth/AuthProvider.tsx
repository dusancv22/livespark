import { createContext, useContext, useEffect, ReactNode } from 'react'
import type { User, Session } from '@supabase/supabase-js'
import type { AgentProfile } from '@livespark/shared'
import { useAuthStore } from '../../store/auth-store'

interface AuthContextValue {
  user: User | null
  session: Session | null
  profile: AgentProfile | null
  loading: boolean
  error: string | null
  isAuthenticated: boolean
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const authStore = useAuthStore()

  useEffect(() => {
    // Initialize auth state
    authStore.initialize()
  }, [])

  const value: AuthContextValue = {
    user: authStore.user,
    session: authStore.session,
    profile: authStore.profile,
    loading: authStore.loading,
    error: authStore.error,
    isAuthenticated: !!authStore.user
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuthContext() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuthContext must be used within an AuthProvider')
  }
  return context
}