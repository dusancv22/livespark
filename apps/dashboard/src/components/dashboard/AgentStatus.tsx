import { useState } from 'react'
import { ChevronDown, Circle } from 'lucide-react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Button } from '../ui/button'
import { useAgentStatus } from '../../hooks/useAgentStatus'
import type { AgentStatus as AgentStatusType } from '@livespark/shared'

export function AgentStatus() {
  const { status, setStatus, activeChatCount, canAcceptMoreChats, loading } = useAgentStatus()
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)

  const statusConfig = {
    online: {
      label: 'Online',
      color: 'bg-green-500',
      description: 'Available for new chats'
    },
    away: {
      label: 'Away',
      color: 'bg-yellow-500',
      description: 'Limited availability'
    },
    offline: {
      label: 'Offline',
      color: 'bg-gray-400',
      description: 'Not accepting chats'
    }
  }

  const handleStatusChange = async (newStatus: AgentStatusType) => {
    await setStatus(newStatus)
    setIsDropdownOpen(false)
  }

  const currentConfig = statusConfig[status]

  return (
    <div className="space-y-3">
      <DropdownMenu.Root open={isDropdownOpen} onOpenChange={setIsDropdownOpen}>
        <DropdownMenu.Trigger asChild>
          <Button
            variant="outline"
            className="w-full justify-between"
            disabled={loading}
          >
            <div className="flex items-center gap-2">
              <Circle className={`h-3 w-3 ${currentConfig.color} rounded-full`} />
              <span className="font-medium">{currentConfig.label}</span>
            </div>
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="z-50 min-w-[200px] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md animate-in data-[side=bottom]:slide-in-from-top-2"
            sideOffset={4}
            align="start"
          >
            {Object.entries(statusConfig).map(([statusKey, config]) => (
              <DropdownMenu.Item
                key={statusKey}
                onClick={() => handleStatusChange(statusKey as AgentStatusType)}
                className="relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
              >
                <Circle className={`mr-2 h-3 w-3 ${config.color} rounded-full`} />
                <div>
                  <p className="font-medium">{config.label}</p>
                  <p className="text-xs text-muted-foreground">{config.description}</p>
                </div>
                {status === statusKey && (
                  <Circle className="ml-auto h-2 w-2 fill-current" />
                )}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <div className="text-xs text-muted-foreground">
        {activeChatCount > 0 ? (
          <div className="flex items-center justify-between">
            <span>Active chats: {activeChatCount}</span>
            {!canAcceptMoreChats && (
              <span className="text-orange-500">At capacity</span>
            )}
          </div>
        ) : (
          <span>No active chats</span>
        )}
      </div>
    </div>
  )
}