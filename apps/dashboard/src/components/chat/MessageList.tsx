import { useEffect, useRef } from 'react'
import { formatTime } from '../../lib/utils'
import { Avatar } from '../ui/avatar'
import type { ChatMessage } from '@livespark/shared'

interface MessageListProps {
  messages: ChatMessage[]
  sessionId: string
}

export function MessageList({ messages }: MessageListProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  if (messages.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted mx-auto">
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
                d="M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z"
              />
            </svg>
          </div>
          <p className="text-muted-foreground">No messages yet</p>
          <p className="text-sm text-muted-foreground mt-1">
            This conversation will appear here once it starts
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 p-6 overflow-y-auto max-h-full">
      {messages.map((message, index) => {
        const isAgent = message.sender_type === 'agent'
        const prevMessage = index > 0 ? messages[index - 1] : null
        const showAvatar = !prevMessage || prevMessage.sender_type !== message.sender_type
        const showTimestamp = !prevMessage || 
          new Date(message.created_at).getTime() - new Date(prevMessage.created_at).getTime() > 300000 // 5 minutes

        return (
          <div key={message.id} className="group">
            {showTimestamp && (
              <div className="flex justify-center my-4">
                <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                  {formatTime(message.created_at)}
                </span>
              </div>
            )}
            
            <div className={`flex gap-3 ${isAgent ? 'flex-row-reverse' : ''}`}>
              <div className={`flex-shrink-0 ${showAvatar ? '' : 'invisible'}`}>
                {isAgent ? (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-medium">
                    A
                  </div>
                ) : (
                  <Avatar
                    alt="Customer"
                    size="sm"
                    fallback="C"
                  />
                )}
              </div>

              <div className={`flex flex-col max-w-[70%] ${isAgent ? 'items-end' : 'items-start'}`}>
                <div
                  className={`rounded-lg px-3 py-2 text-sm ${
                    isAgent
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{message.content}</p>
                </div>
                
                {/* Message status for agent messages */}
                {isAgent && (
                  <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                    <span>{formatTime(message.created_at)}</span>
                    {message.delivery_status === 'delivered' && (
                      <svg className="h-3 w-3" viewBox="0 0 16 16" fill="currentColor">
                        <path d="M12.736 3.97a.733.733 0 011.047 0c.286.289.29.756.01 1.05L7.88 12.01a.733.733 0 01-1.065.02L3.217 8.384a.757.757 0 010-1.06.733.733 0 011.047 0l3.052 3.093 5.4-6.425a.247.247 0 01.02-.022z"/>
                      </svg>
                    )}
                    {message.delivery_status === 'pending' && (
                      <div className="h-2 w-2 rounded-full bg-yellow-500" />
                    )}
                    {message.delivery_status === 'failed' && (
                      <div className="h-2 w-2 rounded-full bg-red-500" />
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })}
      <div ref={messagesEndRef} />
    </div>
  )
}