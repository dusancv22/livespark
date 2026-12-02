import { useEffect, useCallback } from 'react'
import { useAgentStore } from '../store/agent-store'
import { useAuth } from './useAuth'
import type { AgentStatus } from '@livespark/shared'

export function useAgentStatus() {
  const agentStore = useAgentStore()
  const { isAuthenticated } = useAuth()

  // Initialize agent state when authenticated
  useEffect(() => {
    if (isAuthenticated) {
      agentStore.initialize()
    }
  }, [isAuthenticated])

  // Handle browser visibility changes
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Page is hidden - user might be away
        if (agentStore.status === 'online') {
          agentStore.setStatus('away')
        }
      } else {
        // Page is visible - user is back
        agentStore.updateLastActivity()
        if (agentStore.status === 'away') {
          agentStore.setStatus('online')
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [agentStore.status])

  // Handle user activity
  useEffect(() => {
    const handleActivity = () => {
      if (agentStore.isOnline) {
        agentStore.updateLastActivity()
      }
    }

    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart']
    events.forEach(event => {
      document.addEventListener(event, handleActivity, true)
    })

    return () => {
      events.forEach(event => {
        document.removeEventListener(event, handleActivity, true)
      })
    }
  }, [agentStore.isOnline])

  const setStatus = useCallback(async (status: AgentStatus) => {
    await agentStore.setStatus(status)
  }, [agentStore.setStatus])

  const toggleOnline = useCallback(async () => {
    const newStatus = agentStore.status === 'online' ? 'offline' : 'online'
    await setStatus(newStatus)
  }, [agentStore.status, setStatus])

  return {
    status: agentStore.status,
    isOnline: agentStore.isOnline,
    activeChatCount: agentStore.activeChatCount,
    preferences: agentStore.preferences,
    lastActivity: agentStore.lastActivity,
    loading: agentStore.loading,
    error: agentStore.error,
    setStatus,
    toggleOnline,
    updatePreferences: agentStore.updatePreferences,
    canAcceptMoreChats: agentStore.activeChatCount < agentStore.preferences.maxConcurrentChats
  }
}