import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import type { 
  ChatSession, 
  ChatMessage, 
  SendMessageRequest,
  PresenceState,
  TypingIndicator,
  Visitor
} from '@livespark/shared'
import { supabase } from '../lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'

interface SessionData {
  session: ChatSession
  messages: ChatMessage[]
  isTyping: boolean
  lastActivity: Date
  channel?: RealtimeChannel
  unreadCount: number
  presence?: PresenceState
  visitor?: Visitor | null // Registered visitor data if available
}

interface ChatState {
  sessions: Map<string, SessionData>
  activeSessionId: string | null
  loading: boolean
  error: string | null
  agentStatus: 'online' | 'away' | 'offline'
  maxConcurrentSessions: number
  connectionStatus: 'connected' | 'connecting' | 'disconnected'
  globalSubscriptionCleanup: (() => void) | null
}

interface ChatActions {
  // Session management
  loadSessions: () => Promise<void>
  setActiveSession: (sessionId: string | null) => Promise<void>
  assignSession: (sessionId: string) => Promise<void>
  closeSession: (sessionId: string) => Promise<void>
  connectToSession: (sessionId: string) => Promise<void>
  disconnectFromSession: (sessionId: string) => void
  
  // Message management
  loadMessages: (sessionId: string) => Promise<void>
  sendMessage: (request: SendMessageRequest) => Promise<void>
  
  // Real-time updates
  subscribeToAllSessions: () => () => void
  
  // Typing and presence
  sendTypingIndicator: (sessionId: string, isTyping: boolean) => Promise<void>
  updatePresence: (sessionId: string, presence: PresenceState) => void
  setAgentStatus: (status: 'online' | 'away' | 'offline') => Promise<void>
  
  // Multi-session helpers
  getSessionData: (sessionId: string) => SessionData | undefined
  getAllSessions: () => SessionData[]
  getUnreadCount: () => number
  markSessionAsRead: (sessionId: string) => void
  
  // LRU management
  enforceSessionLimit: () => void
  
  // Visitor information helpers
  getSessionVisitor: (sessionId: string) => Visitor | null
  isRegisteredVisitor: (sessionId: string) => boolean
  
  // Utility
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  reset: () => void
}

export const useChatStore = create<ChatState & ChatActions>()(subscribeWithSelector(
  (set, get) => ({
      // State
      sessions: new Map(),
      activeSessionId: null,
      loading: false,
      error: null,
      agentStatus: 'online',
      maxConcurrentSessions: 10,
      connectionStatus: 'disconnected',
      globalSubscriptionCleanup: null,

      // Actions
      loadSessions: async () => {
        try {
          set({ loading: true, error: null })
          
          // Check authentication first
          const { data: { user }, error: authError } = await supabase.auth.getUser()
          if (authError) {
            console.error('Auth error when loading sessions:', authError)
            throw new Error('Authentication failed. Please sign in again.')
          }
          
          if (!user) {
            throw new Error('No authenticated user found')
          }

          console.log('Loading sessions for user:', user.id)
          
          // Clean up any existing global subscription first
          const existingCleanup = get().globalSubscriptionCleanup
          if (existingCleanup) {
            console.log('🧹 Cleaning up existing global subscription...')
            existingCleanup()
          }
          
          // CRITICAL FIX: Subscribe to real-time BEFORE loading initial data
          // This prevents race conditions where messages arrive during loading
          console.log('🔗 Setting up global real-time subscription BEFORE loading data...')
          const unsubscribeGlobal = get().subscribeToAllSessions()
          
          // Store the cleanup function in state for proper lifecycle management
          set({ globalSubscriptionCleanup: unsubscribeGlobal })
          
          // Try to load sessions with visitor data (if visitors table exists)
          let { data: sessions, error } = await supabase
            .from('chat_sessions')
            .select(`
              *,
              visitor_info,
              visitors (
                id,
                name,
                email,
                created_at,
                metadata
              ),
              chat_messages (
                id,
                content,
                sender_type,
                sender_id,
                message_type,
                metadata,
                created_at
              )
            `)
            .in('status', ['waiting', 'active'])
            .order('updated_at', { ascending: false })
            .limit(get().maxConcurrentSessions)

          // If visitors table doesn't exist yet, fallback to basic query
          if (error && error.message.includes('visitors')) {
            console.log('Visitors table not found, using fallback query')
            const fallbackResult = await supabase
              .from('chat_sessions')
              .select(`
                *,
                visitor_info,
                chat_messages (
                  id,
                  content,
                  sender_type,
                  sender_id,
                  message_type,
                  metadata,
                  created_at
                )
              `)
              .in('status', ['waiting', 'active'])
              .order('updated_at', { ascending: false })
              .limit(get().maxConcurrentSessions)
            
            sessions = fallbackResult.data
            error = fallbackResult.error
          }

          if (error) {
            console.error('Database error when loading sessions:', error)
            throw new Error(`Failed to load sessions: ${error.message}`)
          }

          console.log(`Loaded ${sessions?.length || 0} sessions`)

          // Convert to Map structure and auto-connect
          const sessionMap = new Map<string, SessionData>()
          
          for (const session of sessions || []) {
            const messages = session.chat_messages || []
            
            // Extract visitor data from the join or visitor_info
            let visitor: Visitor | null = null
            if (session.visitors && Array.isArray(session.visitors) && session.visitors.length > 0) {
              // If we have data from visitors table join
              visitor = session.visitors[0] as Visitor
            } else if (session.visitor_info?.visitor_uuid && session.visitor_info?.name && session.visitor_info?.email) {
              // If we have visitor data in visitor_info (fallback)
              visitor = {
                id: session.visitor_info.visitor_uuid,
                name: session.visitor_info.name,
                email: session.visitor_info.email,
                created_at: session.visitor_info.registered_at || session.created_at,
                updated_at: session.updated_at,
                metadata: session.visitor_info
              } as Visitor
            }
            
            sessionMap.set(session.id, {
              session,
              messages,
              isTyping: false,
              lastActivity: new Date(session.updated_at),
              unreadCount: 0,
              visitor
            })
          }

          // Update sessions first, then connect
          set({ sessions: sessionMap })
          
          // Auto-connect to each session for real-time updates
          for (const session of sessions || []) {
            await get().connectToSession(session.id)
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Failed to load sessions'
          console.error('Load sessions failed:', errorMessage)
          set({ error: errorMessage })
        } finally {
          set({ loading: false })
        }
      },

      setActiveSession: async (sessionId) => {
        set({ activeSessionId: sessionId })
        if (sessionId) {
          get().markSessionAsRead(sessionId)
          
          // Auto-assign waiting sessions when activated
          const sessionData = get().sessions.get(sessionId)
          if (sessionData?.session.status === 'waiting') {
            await get().assignSession(sessionId)
          }
        }
      },

      assignSession: async (sessionId: string) => {
        try {
          set({ loading: true, error: null })
          
          const { data, error } = await supabase.auth.getUser()
          if (error || !data.user) throw new Error('Not authenticated')

          const { error: updateError } = await supabase
            .from('chat_sessions')
            .update({
              agent_id: data.user.id,
              status: 'active'
            })
            .eq('id', sessionId)

          if (updateError) throw updateError

          // Update local state
          set(state => {
            const sessions = new Map(state.sessions)
            const sessionData = sessions.get(sessionId)
            if (sessionData) {
              sessionData.session = {
                ...sessionData.session,
                agent_id: data.user.id,
                status: 'active' as const
              }
              sessions.set(sessionId, sessionData)
            }
            return { sessions }
          })
          
          // Connect to session for real-time updates
          await get().connectToSession(sessionId)
          
        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Failed to assign session' })
        } finally {
          set({ loading: false })
        }
      },

      closeSession: async (sessionId: string) => {
        try {
          set({ loading: true, error: null })

          const { error } = await supabase
            .from('chat_sessions')
            .update({
              status: 'closed',
              ended_at: new Date().toISOString()
            })
            .eq('id', sessionId)

          if (error) throw error

          // Disconnect and remove from local state
          get().disconnectFromSession(sessionId)
          
          set(state => ({
            activeSessionId: state.activeSessionId === sessionId ? null : state.activeSessionId
          }))

        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Failed to close session' })
        } finally {
          set({ loading: false })
        }
      },

      loadMessages: async (sessionId: string) => {
        try {
          const { data: messages, error } = await supabase
            .from('chat_messages')
            .select('*')
            .eq('session_id', sessionId)
            .order('created_at', { ascending: true })

          if (error) throw error

          set(state => {
            const sessions = new Map(state.sessions)
            const sessionData = sessions.get(sessionId)
            if (sessionData) {
              sessionData.messages = messages || []
              sessions.set(sessionId, sessionData)
            }
            return { sessions }
          })

        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Failed to load messages' })
        }
      },

      sendMessage: async (request: SendMessageRequest) => {
        try {
          const { data, error } = await supabase.auth.getUser()
          if (error || !data.user) throw new Error('Not authenticated')

          const message: Omit<ChatMessage, 'id' | 'created_at'> = {
            session_id: request.session_id,
            sender_type: 'agent',
            sender_id: data.user.id,
            content: request.content,
            message_type: request.message_type || 'text',
            metadata: request.metadata
          }

          const { data: savedMessage, error: messageError } = await supabase
            .from('chat_messages')
            .insert(message)
            .select()
            .single()

          if (messageError) throw messageError

          // This is handled by the optimistic update replacement above

        } catch (error) {
          set({ error: error instanceof Error ? error.message : 'Failed to send message' })
        }
      },

      subscribeToAllSessions: () => {
        console.log('🚀 Setting up global subscription to all sessions and messages...')
        set({ connectionStatus: 'connecting' })
        
        const subscription = supabase
          .channel('dashboard-sessions')
          .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_sessions'
          }, async (payload) => {
            console.log('📨 New session created:', payload.new)
            const newSession = payload.new
            
            // Add new session to store
            set(state => {
              const sessions = new Map(state.sessions)
              sessions.set(newSession.id, {
                session: newSession,
                messages: [],
                isTyping: false,
                lastActivity: new Date(newSession.created_at),
                unreadCount: 0
              })
              return { sessions }
            })
            
            // Auto-connect to the new session for real-time updates
            await get().connectToSession(newSession.id)
          })
          .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages'
          }, (payload) => {
            console.log('📨 New message received globally:', payload.new)
            const newMessage = payload.new
            
            if (newMessage && newMessage.session_id) {
              // Add message to the appropriate session
              set(state => {
                const sessions = new Map(state.sessions)
                const sessionData = sessions.get(newMessage.session_id)
                if (sessionData) {
                  // Check if message already exists (avoid duplicates)
                  const messageExists = sessionData.messages.some(m => m.id === newMessage.id)
                  if (!messageExists) {
                    sessionData.messages = [...sessionData.messages, newMessage]
                    sessionData.unreadCount += 1
                    sessionData.lastActivity = new Date()
                    sessions.set(newMessage.session_id, sessionData)
                    console.log('✅ Message added to session:', newMessage.session_id)
                  } else {
                    console.log('⚠️ Message already exists, skipping:', newMessage.id)
                  }
                } else {
                  console.log('⚠️ Session not found for message:', newMessage.session_id)
                }
                return { sessions }
              })
            }
          })
          .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'chat_sessions'
          }, (payload) => {
            console.log('🔄 Session updated:', payload.new)
            const updatedSession = payload.new
            
            // Update existing session
            set(state => {
              const sessions = new Map(state.sessions)
              const sessionData = sessions.get(updatedSession.id)
              if (sessionData) {
                sessionData.session = updatedSession
                sessionData.lastActivity = new Date(updatedSession.updated_at)
                sessions.set(updatedSession.id, sessionData)
              }
              return { sessions }
            })
          })
          .on('postgres_changes', {
            event: 'DELETE',
            schema: 'public',
            table: 'chat_sessions'
          }, (payload) => {
            console.log('🗑️ Session deleted:', payload.old)
            const deletedSession = payload.old
            
            // Remove session from store
            get().disconnectFromSession(deletedSession.id)
            set(state => {
              const sessions = new Map(state.sessions)
              sessions.delete(deletedSession.id)
              return { 
                sessions,
                activeSessionId: state.activeSessionId === deletedSession.id ? null : state.activeSessionId
              }
            })
          })
          .subscribe((status) => {
            console.log('📡 Global subscription status:', status)
            
            if (status === 'SUBSCRIBED') {
              set({ connectionStatus: 'connected' })
              console.log('✅ Global real-time subscription is active!')
            } else if (status === 'CHANNEL_ERROR') {
              set({ connectionStatus: 'disconnected', error: 'Real-time connection failed' })
              console.error('❌ Global subscription failed')
            } else if (status === 'CLOSED') {
              set({ connectionStatus: 'disconnected' })
              console.log('🔌 Global subscription closed')
            }
          })

        return () => {
          console.log('🧹 Unsubscribing from global subscription')
          subscription.unsubscribe()
        }
      },

      connectToSession: async (sessionId: string) => {
        try {
          const sessionData = get().sessions.get(sessionId)
          if (!sessionData || sessionData.channel) {
            return // Already connected or session doesn't exist
          }

          // Create realtime channel using same naming format as widget
          const channel = supabase.channel(`chat-session-${sessionId}`)
            .on('postgres_changes', {
              event: 'INSERT',
              schema: 'public',
              table: 'chat_messages',
              filter: `session_id=eq.${sessionId}`
            }, (payload) => {
              const newMessage = payload.new
              if (newMessage) {
                set(state => {
                  const sessions = new Map(state.sessions)
                  const sessionData = sessions.get(sessionId)
                  // The global subscription delivers the same message; add it only once
                  if (sessionData && !sessionData.messages.some(m => m.id === newMessage.id)) {
                    sessionData.messages = [...sessionData.messages, newMessage]
                    sessionData.unreadCount += 1
                    sessionData.lastActivity = new Date()
                    sessions.set(sessionId, sessionData)
                  }
                  return { sessions }
                })
              }
            })
            .on('postgres_changes', {
              event: 'UPDATE',
              schema: 'public',
              table: 'chat_sessions',
              filter: `id=eq.${sessionId}`
            }, (payload) => {
              const updatedSession = payload.new
              if (updatedSession) {
                set(state => {
                  const sessions = new Map(state.sessions)
                  const sessionData = sessions.get(sessionId)
                  if (sessionData) {
                    sessionData.session = updatedSession
                    sessions.set(sessionId, sessionData)
                  }
                  return { sessions }
                })
              }
            })
            .on('broadcast', { event: 'typing' }, (payload) => {
              const typingData = payload.payload
              if (typingData?.session_id === sessionId && typingData?.sender_type === 'visitor') {
                set(state => {
                  const sessions = new Map(state.sessions)
                  const sessionData = sessions.get(sessionId)
                  if (sessionData) {
                    sessionData.isTyping = typingData.is_typing
                    sessions.set(sessionId, sessionData)
                  }
                  return { sessions }
                })
              }
            })
            .subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                set({ connectionStatus: 'connected' })
              } else if (status === 'CHANNEL_ERROR') {
                set({ connectionStatus: 'disconnected' })
              }
            })

          // Update session with channel reference
          set(state => {
            const sessions = new Map(state.sessions)
            const sessionData = sessions.get(sessionId)
            if (sessionData) {
              sessionData.channel = channel
              sessions.set(sessionId, sessionData)
            }
            return { sessions }
          })

        } catch (error) {
          console.error('Failed to connect to session:', error)
          set({ error: error instanceof Error ? error.message : 'Failed to connect to session' })
        }
      },

      disconnectFromSession: (sessionId: string) => {
        const sessionData = get().sessions.get(sessionId)
        if (sessionData?.channel) {
          sessionData.channel.unsubscribe()
          
          set(state => {
            const sessions = new Map(state.sessions)
            const updatedSessionData = sessions.get(sessionId)
            if (updatedSessionData) {
              updatedSessionData.channel = undefined
              sessions.set(sessionId, updatedSessionData)
            } else {
              sessions.delete(sessionId)
            }
            return { sessions }
          })
        }
      },


      sendTypingIndicator: async (sessionId: string, isTyping: boolean) => {
        const sessionData = get().sessions.get(sessionId)
        if (sessionData?.channel) {
          await sessionData.channel.send({
            type: 'broadcast',
            event: 'typing',
            payload: {
              session_id: sessionId,
              sender_type: 'agent',
              is_typing: isTyping
            }
          })
        }
      },

      updatePresence: (sessionId: string, presence: PresenceState) => {
        set(state => {
          const sessions = new Map(state.sessions)
          const sessionData = sessions.get(sessionId)
          if (sessionData) {
            sessionData.presence = presence
            sessions.set(sessionId, sessionData)
          }
          return { sessions }
        })
      },

      setAgentStatus: async (status: 'online' | 'away' | 'offline') => {
        set({ agentStatus: status })
        
        // Update presence in all connected sessions
        const sessions = get().sessions
        for (const [sessionId, sessionData] of sessions) {
          if (sessionData.channel) {
            await sessionData.channel.track({
              online_at: new Date().toISOString(),
              status,
            })
          }
        }
      },

      getSessionData: (sessionId: string) => {
        return get().sessions.get(sessionId)
      },

      getAllSessions: () => {
        return Array.from(get().sessions.values()).sort(
          (a, b) => b.lastActivity.getTime() - a.lastActivity.getTime()
        )
      },

      getUnreadCount: () => {
        return Array.from(get().sessions.values()).reduce(
          (total, sessionData) => total + sessionData.unreadCount, 0
        )
      },

      markSessionAsRead: (sessionId: string) => {
        set(state => {
          const sessions = new Map(state.sessions)
          const sessionData = sessions.get(sessionId)
          if (sessionData) {
            sessionData.unreadCount = 0
            sessions.set(sessionId, sessionData)
          }
          return { sessions }
        })
      },

      enforceSessionLimit: () => {
        const { sessions, maxConcurrentSessions } = get()
        if (sessions.size <= maxConcurrentSessions) return

        // Sort by last activity and remove oldest sessions
        const sessionEntries = Array.from(sessions.entries())
          .sort(([, a], [, b]) => a.lastActivity.getTime() - b.lastActivity.getTime())
        
        const sessionsToRemove = sessionEntries.slice(0, sessions.size - maxConcurrentSessions)
        
        for (const [sessionId] of sessionsToRemove) {
          get().disconnectFromSession(sessionId)
        }
      },

      getSessionVisitor: (sessionId: string) => {
        const sessionData = get().sessions.get(sessionId)
        return sessionData?.visitor || null
      },

      isRegisteredVisitor: (sessionId: string) => {
        const sessionData = get().sessions.get(sessionId)
        return !!(sessionData?.visitor?.name && sessionData?.visitor?.email)
      },

      setLoading: (loading) => set({ loading }),
      setError: (error) => set({ error }),
      
      reset: () => {
        // Clean up global subscription first
        const globalCleanup = get().globalSubscriptionCleanup
        if (globalCleanup) {
          console.log('🧹 Cleaning up global subscription during reset...')
          globalCleanup()
        }
        
        // Disconnect all sessions
        const sessions = get().sessions
        for (const sessionId of sessions.keys()) {
          get().disconnectFromSession(sessionId)
        }
        
        set({
          sessions: new Map(),
          activeSessionId: null,
          loading: false,
          error: null,
          agentStatus: 'online',
          connectionStatus: 'disconnected',
          globalSubscriptionCleanup: null
        })
      }
  }))
)

// Subscribe to agent status changes
useChatStore.subscribe(
  (state) => state.agentStatus,
  async (status) => {
    // Broadcast presence to all connected sessions
    const sessions = useChatStore.getState().sessions
    
    for (const [sessionId, sessionData] of sessions) {
      if (sessionData.channel) {
        await sessionData.channel.track({
          online_at: new Date().toISOString(),
          status,
        })
      }
    }
  }
)

// Helper selectors for components
export const useActiveSessions = () => {
  return useChatStore(state => 
    Array.from(state.sessions.values())
      .filter(sessionData => sessionData.session.status === 'active')
      .map(sessionData => sessionData.session)
  )
}

export const useWaitingSessions = () => {
  return useChatStore(state => 
    Array.from(state.sessions.values())
      .filter(sessionData => sessionData.session.status === 'waiting')
      .map(sessionData => sessionData.session)
  )
}

export const useActiveMessages = () => {
  return useChatStore(state => {
    if (!state.activeSessionId) return []
    const sessionData = state.sessions.get(state.activeSessionId)
    return sessionData?.messages || []
  })
}

export const useActiveSession = () => {
  return useChatStore(state => {
    if (!state.activeSessionId) return null
    const sessionData = state.sessions.get(state.activeSessionId)
    return sessionData?.session || null
  })
}

export const useRegisteredSessions = () => {
  return useChatStore(state => 
    Array.from(state.sessions.values())
      .filter(sessionData => state.isRegisteredVisitor(sessionData.session.id))
      .map(sessionData => sessionData.session)
  )
}

export const useSessionVisitors = () => {
  return useChatStore(state => 
    Array.from(state.sessions.values())
      .filter(sessionData => sessionData.visitor)
      .map(sessionData => ({ session: sessionData.session, visitor: sessionData.visitor! }))
  )
}