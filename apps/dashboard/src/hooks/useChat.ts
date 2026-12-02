import { useEffect, useCallback } from 'react'
import { useChatStore, useActiveSessions, useWaitingSessions, useActiveSession, useActiveMessages } from '../store/chat-store'
import { useAgentStore } from '../store/agent-store'
import { notify } from '../store/notification-store'
import type { SendMessageRequest } from '@livespark/shared'

export function useChat() {
  const chatStore = useChatStore()
  const agentStore = useAgentStore()
  const activeSessions = useActiveSessions()
  const waitingSessions = useWaitingSessions()
  const activeSession = useActiveSession()
  const activeMessages = useActiveMessages()

  // Initialize chat data
  useEffect(() => {
    // loadSessions now handles subscription setup internally to avoid race conditions
    chatStore.loadSessions()
    
    // No need to call subscribeToAllSessions here anymore - 
    // it's now called inside loadSessions BEFORE loading data
  }, []) // Remove dependencies to avoid re-running

  const sendMessage = useCallback(async (content: string, sessionId?: string) => {
    const targetSessionId = sessionId || chatStore.activeSessionId
    if (!targetSessionId || !content.trim()) return

    const request: SendMessageRequest = {
      session_id: targetSessionId,
      content: content.trim(),
      message_type: 'text'
    }

    try {
      await chatStore.sendMessage(request)
    } catch (error) {
      notify.error(
        'Failed to send message',
        error instanceof Error ? error.message : 'Unknown error occurred'
      )
    }
  }, [chatStore.activeSessionId, chatStore.sendMessage])

  const assignSession = useCallback(async (sessionId: string) => {
    try {
      await chatStore.assignSession(sessionId)
      agentStore.incrementActiveChatCount()
      
      notify.success(
        'Chat assigned',
        'You are now handling this conversation'
      )
    } catch (error) {
      notify.error(
        'Failed to assign chat',
        error instanceof Error ? error.message : 'Unknown error occurred'
      )
    }
  }, [chatStore.assignSession, agentStore.incrementActiveChatCount])

  const closeSession = useCallback(async (sessionId: string) => {
    try {
      await chatStore.closeSession(sessionId)
      agentStore.decrementActiveChatCount()
      
      notify.success(
        'Chat closed',
        'The conversation has been ended'
      )
    } catch (error) {
      notify.error(
        'Failed to close chat',
        error instanceof Error ? error.message : 'Unknown error occurred'
      )
    }
  }, [chatStore.closeSession, agentStore.decrementActiveChatCount])

  return {
    // State
    sessions: chatStore.getAllSessions().map(sessionData => sessionData.session),
    activeSessionId: chatStore.activeSessionId,
    loading: chatStore.loading,
    error: chatStore.error,
    
    // Derived state
    activeSession,
    activeMessages,
    waitingSessions,
    activeSessions,
    
    // Actions
    setActiveSession: chatStore.setActiveSession,
    sendMessage,
    assignSession,
    closeSession,
    loadSessions: chatStore.loadSessions,
    setTyping: (sessionId: string, isTyping: boolean) => chatStore.sendTypingIndicator(sessionId, isTyping)
  }
}

export function useSessionMessages(sessionId: string | null) {
  const { getSessionData, loadMessages, loading } = useChatStore()
  const sessionData = sessionId ? getSessionData(sessionId) : null

  useEffect(() => {
    if (sessionId && (!sessionData?.messages || sessionData.messages.length === 0)) {
      loadMessages(sessionId)
    }
  }, [sessionId, sessionData?.messages, loadMessages])

  return {
    messages: sessionData?.messages || [],
    loading
  }
}