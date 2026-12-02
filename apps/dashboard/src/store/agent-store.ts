import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AgentStatus } from '@livespark/shared'
import { supabase } from '../lib/supabase'

interface AgentPreferences {
  autoAssignChats: boolean
  maxConcurrentChats: number
  notificationSound: boolean
  darkMode: boolean
}

interface AgentState {
  status: AgentStatus
  preferences: AgentPreferences
  isOnline: boolean
  activeChatCount: number
  lastActivity: string | null
  loading: boolean
  error: string | null
}

interface AgentActions {
  setStatus: (status: AgentStatus) => Promise<void>
  updatePreferences: (preferences: Partial<AgentPreferences>) => void
  setOnline: (isOnline: boolean) => void
  incrementActiveChatCount: () => void
  decrementActiveChatCount: () => void
  updateLastActivity: () => void
  initialize: () => Promise<void>
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
}

const defaultPreferences: AgentPreferences = {
  autoAssignChats: true,
  maxConcurrentChats: 5,
  notificationSound: true,
  darkMode: false
}

export const useAgentStore = create<AgentState & AgentActions>()(
  persist(
    (set, get) => ({
      // State
      status: 'offline',
      preferences: defaultPreferences,
      isOnline: false,
      activeChatCount: 0,
      lastActivity: null,
      loading: false,
      error: null,

      // Actions
      setStatus: async (status: AgentStatus) => {
        try {
          set({ loading: true, error: null })

          const { data, error } = await supabase.auth.getUser()
          if (error || !data.user) throw new Error('Not authenticated')

          // Update status in database
          const { error: updateError } = await supabase
            .from('agent_profiles')
            .update({ status })
            .eq('user_id', data.user.id)

          if (updateError) throw updateError

          // Update presence if going online
          if (status === 'online') {
            await supabase
              .from('agent_presence')
              .upsert({
                user_id: data.user.id,
                status: 'online',
                last_seen: new Date().toISOString(),
                metadata: {
                  user_agent: navigator.userAgent
                }
              })
          } else {
            // Remove from presence when offline
            await supabase
              .from('agent_presence')
              .delete()
              .eq('user_id', data.user.id)
          }

          set({ 
            status,
            isOnline: status === 'online',
            lastActivity: new Date().toISOString()
          })

        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Failed to update status' })
        } finally {
          set({ loading: false })
        }
      },

      updatePreferences: (newPreferences) => {
        set(state => ({
          preferences: {
            ...state.preferences,
            ...newPreferences
          }
        }))
      },

      setOnline: (isOnline) => {
        set({ isOnline })
        if (!isOnline && get().status === 'online') {
          get().setStatus('offline')
        }
      },

      incrementActiveChatCount: () => {
        set(state => ({
          activeChatCount: Math.min(
            state.activeChatCount + 1,
            state.preferences.maxConcurrentChats
          )
        }))
      },

      decrementActiveChatCount: () => {
        set(state => ({
          activeChatCount: Math.max(state.activeChatCount - 1, 0)
        }))
      },

      updateLastActivity: () => {
        set({ lastActivity: new Date().toISOString() })
      },

      initialize: async () => {
        try {
          set({ loading: true })

          const { data, error } = await supabase.auth.getUser()
          if (error || !data.user) return

          // Get agent profile
          const { data: profile } = await supabase
            .from('agent_profiles')
            .select('*')
            .eq('user_id', data.user.id)
            .single()

          if (profile) {
            set({
              status: profile.status,
              isOnline: profile.status === 'online',
              preferences: {
                ...defaultPreferences,
                maxConcurrentChats: profile.max_concurrent_chats
              }
            })
          }

          // Setup heartbeat for online status
          const heartbeat = setInterval(() => {
            if (get().isOnline) {
              get().updateLastActivity()
              
              // Update presence heartbeat
              supabase
                .from('agent_presence')
                .upsert({
                  user_id: data.user.id,
                  status: get().status,
                  last_seen: new Date().toISOString(),
                  metadata: {
                    user_agent: navigator.userAgent
                  }
                })
            }
          }, 30000) // 30 seconds

          // Cleanup on page unload
          window.addEventListener('beforeunload', () => {
            clearInterval(heartbeat)
            if (get().isOnline) {
              // Update status to offline directly via Supabase
              supabase
                .from('agent_presence')
                .delete()
                .eq('user_id', data.user.id)
                .then(() => {
                  console.log('Agent presence cleared on page unload')
                })
                .catch(error => {
                  console.error('Failed to clear agent presence on page unload:', error)
                })
            }
          })

        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Failed to initialize agent' })
        } finally {
          set({ loading: false })
        }
      },

      setLoading: (loading) => set({ loading }),
      setError: (error) => set({ error })
    }),
    {
      name: 'agent-storage',
      partialize: (state) => ({
        preferences: state.preferences,
        status: state.status
      })
    }
  )
)