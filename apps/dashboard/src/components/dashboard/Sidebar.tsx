import { MessageSquare, Settings, Users, BarChart3 } from 'lucide-react'
import { Button } from '../ui/button'
import { Badge } from '../ui/badge'
import { AgentProfile } from '../auth/AgentProfile'
import { ConversationList } from './ConversationList'
import { AgentStatus } from './AgentStatus'
import { useChat } from '../../hooks/useChat'

export function Sidebar() {
  const { waitingSessions, activeSessions } = useChat()

  const navigationItems = [
    {
      icon: MessageSquare,
      label: 'Conversations',
      count: activeSessions.length,
      active: true
    },
    {
      icon: Users,
      label: 'Customers',
      active: false
    },
    {
      icon: BarChart3,
      label: 'Analytics',
      active: false
    },
    {
      icon: Settings,
      label: 'Settings',
      active: false
    }
  ]

  return (
    <div className="flex h-full w-80 flex-col border-r bg-background">
      {/* Header */}
      <div className="border-b p-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-primary text-primary-foreground font-bold">
            L
          </div>
          <span className="font-semibold">LiveSpark</span>
        </div>
      </div>

      {/* Agent Status */}
      <div className="border-b p-4">
        <AgentStatus />
      </div>

      {/* Navigation */}
      <div className="border-b p-2">
        <nav className="space-y-1">
          {navigationItems.map((item) => (
            <Button
              key={item.label}
              variant={item.active ? 'secondary' : 'ghost'}
              className="w-full justify-between"
            >
              <div className="flex items-center gap-2">
                <item.icon className="h-4 w-4" />
                {item.label}
              </div>
              {item.count !== undefined && item.count > 0 && (
                <Badge variant="secondary" className="ml-auto">
                  {item.count}
                </Badge>
              )}
            </Button>
          ))}
        </nav>
      </div>

      {/* Waiting Queue */}
      {waitingSessions.length > 0 && (
        <div className="border-b p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-medium text-sm">Waiting</h3>
            <Badge variant="warning">
              {waitingSessions.length}
            </Badge>
          </div>
          <div className="space-y-2">
            {waitingSessions.slice(0, 3).map((session) => (
              <div
                key={session.id}
                className="flex items-center gap-2 rounded-lg border p-2 text-sm"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-orange-600">
                  ?
                </div>
                <div className="flex-1 truncate">
                  <p className="font-medium">
                    {session.visitor_info?.name || 'Anonymous'}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {session.visitor_info?.page_url || 'Unknown page'}
                  </p>
                </div>
              </div>
            ))}
            {waitingSessions.length > 3 && (
              <p className="text-xs text-center text-muted-foreground">
                +{waitingSessions.length - 3} more waiting
              </p>
            )}
          </div>
        </div>
      )}

      {/* Conversation List */}
      <div className="flex-1 overflow-hidden">
        <ConversationList />
      </div>

      {/* Agent Profile */}
      <div className="border-t p-2">
        <AgentProfile />
      </div>
    </div>
  )
}