import { X, MoreHorizontal, Phone, Video, Users, MessageSquare } from 'lucide-react'
import { Button } from '../ui/button'
import { Badge } from '../ui/badge'
import { MessageList } from '../chat/MessageList'
import { MessageInput } from '../chat/MessageInput'
import { CustomerInfo } from '../chat/CustomerInfo'
import { SessionManager } from '../SessionManager'
import { useChatStore, useActiveSession, useActiveMessages } from '../../store/chat-store'
import { formatDate } from '../../lib/utils'

export function ChatInterface() {
  const { assignSession, closeSession, getSessionData, sendTypingIndicator } = useChatStore()
  const activeSession = useActiveSession()
  const activeMessages = useActiveMessages()
  const sessionData = activeSession ? getSessionData(activeSession.id) : null

  return (
    <div className="flex h-full">
      {/* Session Manager Sidebar */}
      <div className="w-80 border-r bg-background">
        <SessionManager className="h-full" />
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {!activeSession ? (
          <div className="flex h-full items-center justify-center">
            <div className="text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted mx-auto">
                <MessageSquare className="h-8 w-8 text-muted-foreground" />
              </div>
              <h3 className="mb-2 text-xl font-medium">Select a conversation</h3>
              <p className="text-muted-foreground">
                Choose a conversation from the sidebar to start chatting
              </p>
            </div>
          </div>
        ) : (
          <ChatPanel 
            session={activeSession} 
            messages={activeMessages} 
            sessionData={sessionData}
            onAssign={assignSession}
            onClose={closeSession}
            onTyping={sendTypingIndicator}
          />
        )}
      </div>
    </div>
  )
}

interface ChatPanelProps {
  session: any
  messages: any[]
  sessionData: any
  onAssign: (sessionId: string) => Promise<void>
  onClose: (sessionId: string) => Promise<void>
  onTyping: (sessionId: string, isTyping: boolean) => Promise<void>
}

function ChatPanel({ session, messages, sessionData, onAssign, onClose, onTyping }: ChatPanelProps) {

  const isWaiting = session.status === 'waiting'
  const isAssigned = !!session.agent_id
  const customerName = session.visitor_info?.name || 'Anonymous'
  const isTyping = sessionData?.isTyping || false

  return (
    <div className="flex h-full flex-col">
      {/* Enhanced Header with Session Info */}
      <div className="flex items-center justify-between border-b px-6 py-4 bg-background">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted font-medium">
              {customerName[0]?.toUpperCase() || '?'}
            </div>
            {/* Presence indicator */}
            {sessionData?.presence?.status === 'online' && (
              <div className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full bg-green-500 border-2 border-background" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">{customerName}</h2>
              {isTyping && (
                <Badge variant="secondary" className="text-xs animate-pulse">
                  typing...
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Badge 
                variant={isWaiting ? 'destructive' : isAssigned ? 'default' : 'secondary'}
                className="text-xs"
              >
                {session.status}
              </Badge>
              <span className="text-sm text-muted-foreground">
                {formatDate(session.started_at)}
              </span>
              {sessionData?.unreadCount > 0 && (
                <Badge variant="destructive" className="text-xs">
                  {sessionData.unreadCount} unread
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isAssigned && (
            <Button
              onClick={() => onAssign(session.id)}
              size="sm"
              className="bg-green-600 hover:bg-green-700"
            >
              Accept Chat
            </Button>
          )}
          
          <Button variant="outline" size="sm">
            <Phone className="h-4 w-4" />
          </Button>
          
          <Button variant="outline" size="sm">
            <Video className="h-4 w-4" />
          </Button>
          
          <Button variant="outline" size="sm">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
          
          {isAssigned && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onClose(session.id)}
            >
              <X className="h-4 w-4" />
              End Chat
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Chat Area */}
        <div className="flex flex-1 flex-col">
          {/* Messages */}
          <div className="flex-1 overflow-hidden">
            <MessageList
              messages={messages}
              sessionId={session.id}
            />
          </div>

          {/* Message Input with typing indicator support */}
          {isAssigned && (
            <div className="border-t">
              <MessageInput 
                sessionId={session.id}
                onTyping={(isTyping) => onTyping(session.id, isTyping)}
              />
            </div>
          )}
        </div>

        {/* Enhanced Customer Info Sidebar */}
        <div className="w-80 border-l">
          <CustomerInfo 
            session={session}
            sessionData={sessionData}
          />
        </div>
      </div>
    </div>
  )
}