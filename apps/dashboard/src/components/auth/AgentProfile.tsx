import { useState } from 'react'
import { User, Settings, LogOut } from 'lucide-react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Button } from '../ui/button'
import { Avatar } from '../ui/avatar'
import { Badge } from '../ui/badge'
import { useAuth } from '../../hooks/useAuth'
import { useAgentStatus } from '../../hooks/useAgentStatus'

export function AgentProfile() {
  const { user, profile, signOut, loading } = useAuth()
  const { status, activeChatCount } = useAgentStatus()
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)

  if (!user) return null
  
  // Show loading state while profile is being fetched/created
  if (loading || !profile) {
    return (
      <div className="p-3 border border-dashed border-muted-foreground/20 rounded-lg">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-muted animate-pulse" />
          <div className="flex-1">
            <div className="h-4 bg-muted rounded animate-pulse mb-1" />
            <div className="h-3 bg-muted rounded animate-pulse w-1/2" />
          </div>
        </div>
      </div>
    )
  }

  const handleSignOut = async () => {
    await signOut()
  }

  const statusVariant = {
    online: 'success' as const,
    away: 'warning' as const,
    offline: 'secondary' as const
  }

  return (
    <DropdownMenu.Root open={isDropdownOpen} onOpenChange={setIsDropdownOpen}>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="ghost"
          className="h-auto w-full justify-start gap-3 p-3 hover:bg-accent"
        >
          <div className="relative">
            <Avatar
              src={profile.avatar_url || undefined}
              alt={profile.display_name}
              size="md"
            />
            <div className={`absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-background ${
              status === 'online' ? 'bg-green-500' : 
              status === 'away' ? 'bg-yellow-500' : 
              'bg-gray-400'
            }`} />
          </div>
          
          <div className="flex-1 text-left">
            <p className="font-medium leading-none">{profile.display_name}</p>
            <div className="mt-1 flex items-center gap-2">
              <Badge variant={statusVariant[status]} className="text-xs">
                {status}
              </Badge>
              {activeChatCount > 0 && (
                <span className="text-xs text-muted-foreground">
                  {activeChatCount} active
                </span>
              )}
            </div>
          </div>
        </Button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="z-50 min-w-[220px] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md animate-in data-[side=bottom]:slide-in-from-top-2"
          sideOffset={8}
          align="end"
        >
          <div className="px-2 py-1.5">
            <p className="font-medium">{profile.display_name}</p>
            <p className="text-xs text-muted-foreground">{user.email}</p>
          </div>
          
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          
          <DropdownMenu.Item className="relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50">
            <User className="mr-2 h-4 w-4" />
            <span>Profile Settings</span>
          </DropdownMenu.Item>
          
          <DropdownMenu.Item className="relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50">
            <Settings className="mr-2 h-4 w-4" />
            <span>Preferences</span>
          </DropdownMenu.Item>

          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          
          <DropdownMenu.Item
            onClick={handleSignOut}
            className="relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 text-destructive"
          >
            <LogOut className="mr-2 h-4 w-4" />
            <span>Sign out</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}