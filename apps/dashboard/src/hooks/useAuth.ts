import { useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/auth-store'

export function useAuth() {
  const authStore = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()

  // Don't initialize here - it's already done in AuthProvider
  // useEffect(() => {
  //   authStore.initialize()
  // }, [])

  // Redirect logic
  useEffect(() => {
    const publicPaths = ['/login', '/signup', '/forgot-password']
    const isPublicPath = publicPaths.includes(location.pathname)

    if (!authStore.loading) {
      if (!authStore.user && !isPublicPath) {
        navigate('/login', { 
          replace: true, 
          state: { from: location.pathname } 
        })
      } else if (authStore.user && isPublicPath) {
        const from = (location.state as any)?.from || '/'
        navigate(from, { replace: true })
      }
    }
  }, [authStore.user, authStore.loading, location, navigate])

  return {
    user: authStore.user,
    session: authStore.session,
    profile: authStore.profile,
    loading: authStore.loading,
    error: authStore.error,
    isAuthenticated: !!authStore.user,
    signIn: authStore.signIn,
    signUp: authStore.signUp,
    signOut: authStore.signOut,
    updateProfile: authStore.updateProfile,
    setError: authStore.setError
  }
}

export function useRequireAuth() {
  const { isAuthenticated, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate('/login', {
        replace: true,
        state: { from: location.pathname }
      })
    }
  }, [isAuthenticated, loading, navigate, location])

  return { isAuthenticated, loading }
}