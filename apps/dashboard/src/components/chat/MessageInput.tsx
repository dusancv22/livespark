import { useState, useRef, KeyboardEvent, useEffect } from 'react'
import { Send, Paperclip, Smile } from 'lucide-react'
import { Button } from '../ui/button'
import { Textarea } from '../ui/textarea'
import { QuickResponses } from './QuickResponses'
import { useChatStore } from '../../store/chat-store'

interface MessageInputProps {
  sessionId: string
  onTyping?: (isTyping: boolean) => Promise<void>
}

export function MessageInput({ sessionId, onTyping }: MessageInputProps) {
  const [message, setMessage] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [showQuickResponses, setShowQuickResponses] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const { sendMessage } = useChatStore()

  const handleSubmit = async () => {
    if (!message.trim()) return

    try {
      await sendMessage({
        session_id: sessionId,
        content: message.trim(),
        message_type: 'text'
      })
      setMessage('')
      await stopTyping()
      
      // Reset textarea height
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
      }
    } catch (error) {
      console.error('Failed to send message:', error)
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const startTyping = async () => {
    if (!isTyping) {
      setIsTyping(true)
      await onTyping?.(true)
    }
    
    // Reset the timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
    }
    
    // Stop typing after 3 seconds of inactivity
    typingTimeoutRef.current = setTimeout(async () => {
      await stopTyping()
    }, 3000)
  }
  
  const stopTyping = async () => {
    if (isTyping) {
      setIsTyping(false)
      await onTyping?.(false)
    }
    
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = null
    }
  }

  const handleTyping = (value: string) => {
    setMessage(value)
    
    // Handle typing indicator
    if (value.trim().length > 0) {
      startTyping()
    } else {
      stopTyping()
    }

    // Auto-resize textarea
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
  }

  const insertQuickResponse = (response: string) => {
    setMessage(response)
    setShowQuickResponses(false)
    textareaRef.current?.focus()
    startTyping()
  }
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current)
      }
      if (isTyping) {
        onTyping?.(false)
      }
    }
  }, [isTyping, onTyping])

  return (
    <div className="space-y-2 p-4">
      {/* Quick Responses */}
      {showQuickResponses && (
        <QuickResponses
          onSelect={insertQuickResponse}
          onClose={() => setShowQuickResponses(false)}
        />
      )}

      {/* Input Area */}
      <div className="flex items-end gap-2">
        {/* Toolbar */}
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowQuickResponses(!showQuickResponses)}
            className={showQuickResponses ? 'bg-accent' : ''}
          >
            💬
          </Button>
          
          <Button variant="ghost" size="sm">
            <Paperclip className="h-4 w-4" />
          </Button>
          
          <Button variant="ghost" size="sm">
            <Smile className="h-4 w-4" />
          </Button>
        </div>

        {/* Message Input */}
        <div className="flex-1 relative">
          <Textarea
            ref={textareaRef}
            value={message}
            onChange={(e) => handleTyping(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type your message..."
            className="min-h-[44px] max-h-32 resize-none pr-12"
            rows={1}
          />
          
          {/* Send Button */}
          <Button
            onClick={handleSubmit}
            disabled={!message.trim()}
            size="sm"
            className="absolute bottom-2 right-2 h-8 w-8 p-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Character Count */}
      <div className="flex justify-between items-center text-xs text-muted-foreground">
        <span>
          {isTyping && (
            <span className="text-blue-600">Typing...</span>
          )}
        </span>
        <span>{message.length}/2000</span>
      </div>
    </div>
  )
}