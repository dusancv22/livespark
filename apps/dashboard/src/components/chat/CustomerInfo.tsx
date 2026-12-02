import { MapPin, Globe, Clock, User, Mail, UserCheck, Calendar, Star } from 'lucide-react'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { formatDate, formatTime } from '../../lib/utils'
import type { ChatSession } from '@livespark/shared'
import { useChatStore } from '../../store/chat-store'

interface CustomerInfoProps {
  session: ChatSession
}

export function CustomerInfo({ session }: CustomerInfoProps) {
  const { visitor_info } = session
  const { getSessionVisitor, isRegisteredVisitor } = useChatStore()
  
  const visitor = getSessionVisitor(session.id)
  const isRegistered = isRegisteredVisitor(session.id)
  
  const customerName = visitor?.name || visitor_info?.name || 'Anonymous'
  const customerEmail = visitor?.email || visitor_info?.email
  const hasContactInfo = customerEmail || customerName !== 'Anonymous'

  return (
    <div className="h-full overflow-y-auto bg-muted/30">
      <div className="p-6 space-y-6">
        {/* Customer Header */}
        <div className="text-center">
          <div className={`flex h-16 w-16 items-center justify-center rounded-full mx-auto mb-3 text-2xl font-semibold relative ${
            isRegistered ? 'bg-gradient-to-br from-blue-100 to-green-100 text-blue-700' : 'bg-muted text-muted-foreground'
          }`}>
            {customerName[0]?.toUpperCase() || '?'}
            {isRegistered && (
              <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-green-500 flex items-center justify-center">
                <UserCheck className="h-3 w-3 text-white" />
              </div>
            )}
          </div>
          <h3 className="font-semibold text-lg">{customerName}</h3>
          {customerEmail && (
            <p className="text-sm text-muted-foreground mt-1">{customerEmail}</p>
          )}
          <div className="mt-2 flex items-center justify-center gap-2">
            <Badge variant={session.status === 'active' ? 'default' : 'secondary'}>
              {session.status}
            </Badge>
            {isRegistered && (
              <Badge variant="outline" className="border-green-200 text-green-700 bg-green-50">
                <UserCheck className="h-3 w-3 mr-1" />
                Registered User
              </Badge>
            )}
          </div>
          
          {/* Lead Quality Indicator */}
          {isRegistered && (
            <div className="mt-3 p-2 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="flex items-center justify-center gap-1 text-blue-700">
                <Star className="h-4 w-4 fill-current" />
                <span className="text-sm font-medium">High-Value Lead</span>
              </div>
              <p className="text-xs text-blue-600 mt-1">Visitor provided contact information</p>
            </div>
          )}
        </div>

        {/* Contact Information */}
        {hasContactInfo && (
          <div className="space-y-3">
            <h4 className="font-medium text-sm uppercase tracking-wide text-muted-foreground">
              Contact Information
            </h4>
            
            {customerEmail && (
              <div className="flex items-center gap-3 p-3 rounded-md bg-background border">
                <Mail className="h-4 w-4 text-blue-600" />
                <div className="flex-1">
                  <p className="text-sm font-medium">Email Address</p>
                  <p className="text-sm text-muted-foreground">{customerEmail}</p>
                  {customerEmail.includes('@') && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Domain: {customerEmail.split('@')[1]}
                    </p>
                  )}
                </div>
                <Button variant="ghost" size="sm" title="Send Email">
                  📧
                </Button>
              </div>
            )}

            {customerName !== 'Anonymous' && (
              <div className="flex items-center gap-3 p-3 rounded-md bg-background border">
                <User className="h-4 w-4 text-green-600" />
                <div className="flex-1">
                  <p className="text-sm font-medium">Full Name</p>
                  <p className="text-sm text-muted-foreground">{customerName}</p>
                </div>
              </div>
            )}

            {/* Registration Details for Registered Users */}
            {isRegistered && visitor && (
              <div className="flex items-center gap-3 p-3 rounded-md bg-green-50 border border-green-200">
                <Calendar className="h-4 w-4 text-green-600" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-green-800">Registered</p>
                  <p className="text-sm text-green-600">
                    {formatDate(visitor.created_at)} at {formatTime(visitor.created_at)}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Session Info */}
        <div className="space-y-3">
          <h4 className="font-medium text-sm uppercase tracking-wide text-muted-foreground">
            Session Details
          </h4>
          
          <div className="space-y-2">
            <div className="flex items-center gap-3 p-2 rounded-md bg-background">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <div className="flex-1">
                <p className="text-sm font-medium">Started</p>
                <p className="text-sm text-muted-foreground">
                  {formatDate(session.started_at)} at {formatTime(session.started_at)}
                </p>
              </div>
            </div>

            {session.ended_at && (
              <div className="flex items-center gap-3 p-2 rounded-md bg-background">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <div className="flex-1">
                  <p className="text-sm font-medium">Ended</p>
                  <p className="text-sm text-muted-foreground">
                    {formatDate(session.ended_at)} at {formatTime(session.ended_at)}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Location & Technical Info */}
        {(visitor_info?.location || visitor_info?.user_agent || visitor_info?.page_url) && (
          <div className="space-y-3">
            <h4 className="font-medium text-sm uppercase tracking-wide text-muted-foreground">
              Technical Info
            </h4>
            
            <div className="space-y-2">
              {visitor_info.location && (
                <div className="flex items-center gap-3 p-2 rounded-md bg-background">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="text-sm font-medium">Location</p>
                    <p className="text-sm text-muted-foreground">{visitor_info.location}</p>
                  </div>
                </div>
              )}

              {visitor_info.page_url && (
                <div className="flex items-center gap-3 p-2 rounded-md bg-background">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="text-sm font-medium">Current Page</p>
                    <p className="text-sm text-muted-foreground break-all">
                      {visitor_info.page_title || visitor_info.page_url}
                    </p>
                    {visitor_info.page_title && (
                      <p className="text-xs text-muted-foreground mt-1 break-all">
                        {visitor_info.page_url}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {visitor_info.referrer && (
                <div className="flex items-center gap-3 p-2 rounded-md bg-background">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  <div className="flex-1">
                    <p className="text-sm font-medium">Referrer</p>
                    <p className="text-sm text-muted-foreground break-all">{visitor_info.referrer}</p>
                  </div>
                </div>
              )}

              {visitor_info.user_agent && (
                <div className="flex items-start gap-3 p-2 rounded-md bg-background">
                  <div className="h-4 w-4 mt-0.5 text-muted-foreground">💻</div>
                  <div className="flex-1">
                    <p className="text-sm font-medium">Browser</p>
                    <p className="text-xs text-muted-foreground break-all leading-relaxed">
                      {visitor_info.user_agent}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="space-y-2">
          <h4 className="font-medium text-sm uppercase tracking-wide text-muted-foreground">
            Actions
          </h4>
          
          <div className="space-y-2">
            {/* Lead-specific actions for registered users */}
            {isRegistered && customerEmail && (
              <>
                <Button variant="outline" className="w-full justify-start text-blue-700 border-blue-200 hover:bg-blue-50">
                  <Mail className="h-4 w-4 mr-2" />
                  Send Follow-up Email
                </Button>
                <Button variant="outline" className="w-full justify-start text-green-700 border-green-200 hover:bg-green-50">
                  📋 Add to CRM
                </Button>
              </>
            )}
            
            {/* Standard actions */}
            <Button variant="outline" className="w-full justify-start">
              📝 Add Note
            </Button>
            <Button variant="outline" className="w-full justify-start">
              🏷️ Add Tag
            </Button>
            <Button variant="outline" className="w-full justify-start">
              📤 Transfer Chat
            </Button>
            
            {/* Lead qualification actions */}
            {isRegistered && (
              <Button variant="outline" className="w-full justify-start text-purple-700 border-purple-200 hover:bg-purple-50">
                <Star className="h-4 w-4 mr-2" />
                Qualify Lead
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}