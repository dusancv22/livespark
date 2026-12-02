import { formatTime, truncateText } from '../../lib/utils'
import { Badge } from '../ui/badge'
import { Avatar } from '../ui/avatar'
import { useChatStore, useActiveSessions, useWaitingSessions } from '../../store/chat-store'
import { Dot, MessageCircle } from 'lucide-react'

export function ConversationList() {
  const { activeSessionId, setActiveSession, getAllSessions, getSessionData } = useChatStore()
  const allSessionsData = getAllSessions()

  const allSessions = allSessionsData.map(sessionData => sessionData.session)

  if (allSessions.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-4 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <svg
            className="h-6 w-6 text-muted-foreground"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="1.5"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z"
            />
          </svg>
        </div>
        <h3 className="mb-1 font-medium">No conversations</h3>
        <p className="text-sm text-muted-foreground">
          New customer chats will appear here
        </p>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-2">
        <div className="flex items-center justify-between mb-3 px-2">
          <h3 className="text-sm font-medium text-muted-foreground">
            Conversations ({allSessionsData.length})
          </h3>
          <div className="flex items-center gap-1">
            <Badge variant="secondary" className="text-xs">
              {allSessionsData.filter(s => s.session.status === 'active').length} active
            </Badge>
            <Badge variant="destructive" className="text-xs">
              {allSessionsData.filter(s => s.session.status === 'waiting').length} waiting
            </Badge>
          </div>
        </div>
        
        <div className="space-y-1">
          {allSessionsData.map((sessionData) => {
            const { session, messages, unreadCount, isTyping, presence } = sessionData
            const lastMessage = messages[messages.length - 1]
            const isActive = session.id === activeSessionId
            const isWaiting = session.status === 'waiting'
            const isOnline = presence?.status === 'online'
            
            return (
              <button
                key={session.id}
                onClick={async () => await setActiveSession(session.id)}
                className={`w-full rounded-lg p-3 text-left transition-all hover:bg-accent ${
                  isActive ? 'bg-accent border-2 border-primary' : 'border border-transparent'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="relative">
                    <Avatar
                      alt={session.visitor_info?.name || 'Anonymous'}
                      size="sm"
                    />
                    {/* Multi-layered indicators */}
                    {isWaiting && (
                      <div className="absolute -top-1 -left-1 h-3 w-3 rounded-full bg-orange-500 border-2 border-background" />
                    )}
                    {isOnline && (
                      <div className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full bg-green-500 border-2 border-background" />
                    )}
                    {isTyping && (
                      <div className="absolute -bottom-1 -left-1 h-3 w-3 rounded-full bg-blue-500 border-2 border-background animate-pulse" />
                    )}
                  </div>
                  
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <p className="truncate font-medium text-sm">
                        {session.visitor_info?.name || 'Anonymous'}
                      </p>
                      <div className="flex items-center gap-1">
                        {unreadCount > 0 && (
                          <Badge variant="destructive" className="text-xs px-1 py-0 h-4 min-w-4">
                            {unreadCount}
                          </Badge>
                        )}
                        {isWaiting && (
                          <Badge variant="destructive" className="text-xs px-1 py-0">
                            New
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                          {formatTime(session.updated_at)}
                        </span>
                      </div>
                    </div>
                    
                    <div className="mt-1 flex items-center gap-2">
                      <Badge 
                        variant={session.status === 'waiting' ? 'destructive' : session.status === 'active' ? 'default' : 'secondary'}
                        className="text-xs px-1 py-0"
                      >
                        <Dot className="h-3 w-3 mr-1" />
                        {session.status}
                      </Badge>
                      {isTyping && (
                        <span className="text-xs text-blue-600 italic animate-pulse">typing...</span>
                      )}
                    </div>
                    
                    <div className="mt-1">
                      <p className="truncate text-xs text-muted-foreground">
                        {lastMessage ? (
                          <>
                            <MessageCircle className="h-3 w-3 inline mr-1" />
                            {lastMessage.sender_type === 'agent' && 'You: '}
                            {truncateText(lastMessage.content, 35)}
                          </>
                        ) : (
                          session.visitor_info?.page_url || 'No messages yet'
                        )}
                      </p>
                    </div>
                    
                    {session.visitor_info?.location && (
                      <p className="mt-1 text-xs text-muted-foreground flex items-center gap-1">
                        📍 {session.visitor_info.location}
                      </p>
                    )}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}