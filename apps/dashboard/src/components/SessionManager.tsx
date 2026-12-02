import React, { useEffect } from 'react'
import { MessageCircle, Users, Clock, Dot, Phone, Video, UserCheck, Mail } from 'lucide-react'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Avatar } from './ui/avatar'
import { useChatStore } from '../store/chat-store'
import { formatTime, truncateText } from '../lib/utils'

interface SessionManagerProps {
  onSessionSelect?: (sessionId: string) => void
  className?: string
}

export function SessionManager({ onSessionSelect, className }: SessionManagerProps) {
  const { 
    sessions, 
    activeSessionId, 
    setActiveSession, 
    agentStatus, 
    setAgentStatus,
    getAllSessions,
    getUnreadCount,
    subscribeToAllSessions,
    enforceSessionLimit,
    getSessionVisitor,
    isRegisteredVisitor
  } = useChatStore()

  const allSessions = getAllSessions()
  const totalUnread = getUnreadCount()

  useEffect(() => {
    // Subscribe to session updates
    const unsubscribe = subscribeToAllSessions()
    
    return () => {
      unsubscribe()
    }
  }, []) // Remove dependency to avoid re-running

  useEffect(() => {
    // Enforce session limit when sessions change
    enforceSessionLimit()
  }, [sessions.size, enforceSessionLimit])

  const handleSessionClick = (sessionId: string) => {
    setActiveSession(sessionId)
    onSessionSelect?.(sessionId)
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'waiting': return 'bg-orange-500'
      case 'active': return 'bg-green-500'
      case 'closed': return 'bg-gray-500'
      default: return 'bg-gray-500'
    }
  }

  const getPresenceIndicator = (sessionData: any) => {
    if (sessionData.presence?.status === 'online') {
      return <div className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full bg-green-500 border-2 border-background" />
    }
    if (sessionData.isTyping) {
      return <div className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full bg-blue-500 border-2 border-background animate-pulse" />
    }
    return null
  }

  return (
    <div className={`flex flex-col h-full ${className}`}>
      {/* Header */}
      <div className="p-4 border-b">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <MessageCircle className="h-5 w-5" />
            Active Sessions
            {totalUnread > 0 && (
              <Badge variant="destructive" className="h-5 min-w-5 text-xs">
                {totalUnread}
              </Badge>
            )}
          </h2>
          
          <div className="flex items-center gap-2">
            <Badge 
              variant={agentStatus === 'online' ? 'default' : 'secondary'}
              className="text-xs"
            >
              <Dot className={`h-3 w-3 ${
                agentStatus === 'online' ? 'text-green-500' : 
                agentStatus === 'away' ? 'text-yellow-500' : 'text-gray-500'
              }`} />
              {agentStatus}
            </Badge>
          </div>
        </div>

        {/* Agent Status Controls */}
        <div className="flex gap-1">
          <Button
            variant={agentStatus === 'online' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAgentStatus('online')}
            className="flex-1"
          >
            Online
          </Button>
          <Button
            variant={agentStatus === 'away' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAgentStatus('away')}
            className="flex-1"
          >
            Away
          </Button>
          <Button
            variant={agentStatus === 'offline' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAgentStatus('offline')}
            className="flex-1"
          >
            Offline
          </Button>
        </div>
      </div>

      {/* Session Stats */}
      <div className="p-4 border-b bg-muted/50">
        <div className="grid grid-cols-4 gap-3 text-center">
          <div>
            <div className="text-xl font-bold text-primary">{allSessions.length}</div>
            <div className="text-xs text-muted-foreground">Total</div>
          </div>
          <div>
            <div className="text-xl font-bold text-green-600">
              {allSessions.filter(s => s.session.status === 'active').length}
            </div>
            <div className="text-xs text-muted-foreground">Active</div>
          </div>
          <div>
            <div className="text-xl font-bold text-orange-600">
              {allSessions.filter(s => s.session.status === 'waiting').length}
            </div>
            <div className="text-xs text-muted-foreground">Waiting</div>
          </div>
          <div>
            <div className="text-xl font-bold text-blue-600">
              {allSessions.filter(s => isRegisteredVisitor(s.session.id)).length}
            </div>
            <div className="text-xs text-muted-foreground">Registered</div>
          </div>
        </div>
      </div>

      {/* Sessions List */}
      <div className="flex-1 overflow-y-auto">
        {allSessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-center">
            <Users className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="font-medium mb-2">No active sessions</h3>
            <p className="text-sm text-muted-foreground">
              New customer chats will appear here
            </p>
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {allSessions.map((sessionData) => {
              const { session, messages, unreadCount, isTyping, lastActivity, visitor } = sessionData
              const lastMessage = messages[messages.length - 1]
              const isActive = session.id === activeSessionId
              const isRegistered = isRegisteredVisitor(session.id)
              const customerName = visitor?.name || session.visitor_info?.name || 'Anonymous'
              const customerEmail = visitor?.email || session.visitor_info?.email
              
              return (
                <button
                  key={session.id}
                  onClick={() => handleSessionClick(session.id)}
                  className={`w-full p-3 rounded-lg text-left transition-all hover:bg-accent ${
                    isActive ? 'bg-accent border-2 border-primary' : 'border border-transparent'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Avatar with indicators */}
                    <div className="relative">
                      <Avatar
                        alt={customerName}
                        size="sm"
                      />
                      {getPresenceIndicator(sessionData)}
                      <div className={`absolute -top-1 -left-1 h-3 w-3 rounded-full border-2 border-background ${
                        getStatusColor(session.status)
                      }`} />
                    </div>
                    
                    <div className="min-w-0 flex-1">
                      {/* Header row */}
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="font-medium text-sm truncate">{customerName}</p>
                          {isRegistered && (
                            <UserCheck className="h-3 w-3 text-green-600 shrink-0" title="Registered User" />
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {unreadCount > 0 && (
                            <Badge variant="destructive" className="h-4 min-w-4 text-xs px-1">
                              {unreadCount}
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {formatTime(lastActivity.toISOString())}
                          </span>
                        </div>
                      </div>

                      {/* Email row for registered users */}
                      {customerEmail && (
                        <div className="flex items-center gap-1 mb-1">
                          <Mail className="h-3 w-3 text-muted-foreground" />
                          <p className="text-xs text-muted-foreground truncate">{customerEmail}</p>
                        </div>
                      )}

                      {/* Status and last message */}
                      <div className="flex items-center gap-2 mb-1">
                        <Badge 
                          variant={session.status === 'waiting' ? 'destructive' : 'secondary'}
                          className="text-xs px-1 py-0"
                        >
                          {session.status}
                        </Badge>
                        {isRegistered && (
                          <Badge 
                            variant="outline"
                            className="text-xs px-1 py-0 border-green-200 text-green-700 bg-green-50"
                          >
                            Registered
                          </Badge>
                        )}
                        {isTyping && (
                          <span className="text-xs text-blue-600 italic">typing...</span>
                        )}
                      </div>

                      {/* Last message */}
                      <p className="text-xs text-muted-foreground truncate">
                        {lastMessage ? (
                          <>
                            {lastMessage.sender_type === 'agent' && 'You: '}
                            {truncateText(lastMessage.content, 35)}
                          </>
                        ) : (
                          session.visitor_info?.page_url || 'No messages yet'
                        )}
                      </p>

                      {/* Location info */}
                      {session.visitor_info?.location && (
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {session.visitor_info.location}
                        </p>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-col gap-1 shrink-0">
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="h-6 w-6 p-0"
                        onClick={(e) => {
                          e.stopPropagation()
                          // Handle voice call
                        }}
                      >
                        <Phone className="h-3 w-3" />
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="h-6 w-6 p-0"
                        onClick={(e) => {
                          e.stopPropagation()
                          // Handle video call
                        }}
                      >
                        <Video className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}