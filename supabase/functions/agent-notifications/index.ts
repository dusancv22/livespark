/**
 * Agent Notifications Edge Function
 * Handles real-time notifications for agents and manages notification preferences
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.0'
import { 
  ErrorHandler,
  MessageQueueHelper,
  PresenceHelper,
  RateLimiter,
  Validator
} from '../common/db-helpers.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, PUT, GET, OPTIONS',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const messageQueue = new MessageQueueHelper(supabase)
    const presenceHelper = new PresenceHelper(supabase)
    const rateLimiter = new RateLimiter(supabase)
    const url = new URL(req.url)

    // Get authentication info
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Authentication required' }),
        { 
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Set auth context for RLS
    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', '')
    )

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid authentication' }),
        { 
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Rate limiting check
    const rateLimitResult = await rateLimiter.checkRateLimit(user.id, {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 100, // 100 requests per minute per user
      keyPrefix: 'agent_notifications'
    })

    if (!rateLimitResult.allowed) {
      return new Response(
        JSON.stringify({ 
          error: 'Rate limit exceeded',
          resetTime: rateLimitResult.resetTime
        }),
        { 
          status: 429,
          headers: { 
            ...corsHeaders, 
            'Content-Type': 'application/json',
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': rateLimitResult.resetTime.toString()
          }
        }
      )
    }

    // Send notification
    if (req.method === 'POST' && url.pathname.includes('/send')) {
      return await sendNotification(req, supabase, messageQueue, user)
    }

    // Update notification preferences
    if (req.method === 'PUT' && url.pathname.includes('/preferences')) {
      return await updateNotificationPreferences(req, supabase, user)
    }

    // Get notification preferences
    if (req.method === 'GET' && url.pathname.includes('/preferences')) {
      return await getNotificationPreferences(req, supabase, user, url)
    }

    // Mark notifications as read
    if (req.method === 'POST' && url.pathname.includes('/mark-read')) {
      return await markNotificationsAsRead(req, supabase, user)
    }

    // Get unread notifications count
    if (req.method === 'GET' && url.pathname.includes('/unread-count')) {
      return await getUnreadNotificationsCount(req, supabase, user, url)
    }

    // Subscribe to notifications (WebSocket-like endpoint)
    if (req.method === 'GET' && url.pathname.includes('/subscribe')) {
      return await subscribeToNotifications(req, supabase, user)
    }

    return new Response(
      JSON.stringify({ error: 'Endpoint not found' }),
      { 
        status: 404, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Agent notifications error:', error)
    return ErrorHandler.handle(error, 'agent-notifications')
  }
})

async function sendNotification(
  req: Request,
  supabase: any,
  messageQueue: MessageQueueHelper,
  user: any
) {
  try {
    const body = await req.json()
    const { 
      recipient_id, 
      type, 
      title, 
      message, 
      data = {}, 
      priority = 5,
      channels = ['push'] // push, email, sms
    } = body

    // Validate required fields
    if (!recipient_id || !type || !title || !message) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: recipient_id, type, title, message' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    if (!Validator.isValidUUID(recipient_id)) {
      return new Response(
        JSON.stringify({ error: 'Invalid recipient_id format' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Validate notification type
    const validTypes = [
      'new_message', 'new_chat', 'chat_assigned', 'chat_ended',
      'system_alert', 'reminder', 'update', 'warning'
    ]

    if (!validTypes.includes(type)) {
      return new Response(
        JSON.stringify({ error: `Invalid notification type. Must be one of: ${validTypes.join(', ')}` }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Check if sender has permission to notify this recipient
    // (e.g., same organization, website owner, etc.)
    const { data: hasPermission } = await supabase.rpc('check_notification_permission', {
      p_sender_id: user.id,
      p_recipient_id: recipient_id,
      p_context: data.website_id || null
    })

    if (!hasPermission) {
      return new Response(
        JSON.stringify({ error: 'Permission denied' }),
        { 
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Get recipient's notification preferences
    const { data: preferences } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', recipient_id)
      .eq('website_id', data.website_id || null)
      .single()

    // Check if recipient wants this type of notification
    if (preferences) {
      const shouldNotify = checkNotificationPreferences(type, channels, preferences)
      if (!shouldNotify) {
        return new Response(
          JSON.stringify({
            success: true,
            message: 'Notification skipped due to recipient preferences',
            delivered: false
          }),
          { 
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        )
      }
    }

    // Queue notification for delivery
    const notificationPayload = {
      recipient_id,
      sender_id: user.id,
      type,
      title: Validator.sanitizeString(title),
      message: Validator.sanitizeString(message),
      data,
      channels,
      created_at: new Date().toISOString()
    }

    const queueId = await messageQueue.enqueue(
      'notification',
      notificationPayload,
      priority
    )

    // Send immediate push notification if recipient is online
    if (channels.includes('push')) {
      await sendImmediatePushNotification(supabase, notificationPayload)
    }

    return new Response(
      JSON.stringify({
        success: true,
        queue_id: queueId,
        message: 'Notification queued for delivery',
        delivered: true
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Send notification error:', error)
    return ErrorHandler.handle(error, 'send-notification')
  }
}

async function updateNotificationPreferences(req: Request, supabase: any, user: any) {
  try {
    const body = await req.json()
    const { 
      website_id,
      email_enabled,
      push_enabled,
      sound_enabled,
      new_chat_notify,
      new_message_notify,
      offline_message_notify,
      daily_summary_notify
    } = body

    const preferences = {
      user_id: user.id,
      website_id: website_id || null,
      email_enabled: email_enabled ?? true,
      push_enabled: push_enabled ?? true,
      sound_enabled: sound_enabled ?? true,
      new_chat_notify: new_chat_notify ?? true,
      new_message_notify: new_message_notify ?? true,
      offline_message_notify: offline_message_notify ?? true,
      daily_summary_notify: daily_summary_notify ?? false
    }

    const { data, error } = await supabase
      .from('notification_preferences')
      .upsert(preferences)
      .select()
      .single()

    if (error) {
      throw error
    }

    return new Response(
      JSON.stringify({
        success: true,
        preferences: data,
        message: 'Notification preferences updated'
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Update notification preferences error:', error)
    return ErrorHandler.handle(error, 'update-notification-preferences')
  }
}

async function getNotificationPreferences(req: Request, supabase: any, user: any, url: URL) {
  try {
    const website_id = url.searchParams.get('website_id')

    const { data, error } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', user.id)
      .eq('website_id', website_id || null)
      .single()

    if (error && error.code !== 'PGRST116') { // Not found is OK
      throw error
    }

    // Return default preferences if none found
    const preferences = data || {
      user_id: user.id,
      website_id: website_id || null,
      email_enabled: true,
      push_enabled: true,
      sound_enabled: true,
      new_chat_notify: true,
      new_message_notify: true,
      offline_message_notify: true,
      daily_summary_notify: false
    }

    return new Response(
      JSON.stringify({
        success: true,
        preferences
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Get notification preferences error:', error)
    return ErrorHandler.handle(error, 'get-notification-preferences')
  }
}

async function markNotificationsAsRead(req: Request, supabase: any, user: any) {
  try {
    const body = await req.json()
    const { notification_ids = [], website_id } = body

    let query = supabase
      .from('agent_notifications') // This table would need to be created
      .update({ read_at: new Date().toISOString() })
      .eq('recipient_id', user.id)
      .is('read_at', null)

    if (notification_ids.length > 0) {
      query = query.in('id', notification_ids)
    }

    if (website_id) {
      query = query.eq('website_id', website_id)
    }

    const { data, error } = await query.select('id')

    if (error) {
      throw error
    }

    return new Response(
      JSON.stringify({
        success: true,
        marked_count: data?.length || 0,
        message: 'Notifications marked as read'
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Mark notifications as read error:', error)
    return ErrorHandler.handle(error, 'mark-notifications-read')
  }
}

async function getUnreadNotificationsCount(req: Request, supabase: any, user: any, url: URL) {
  try {
    const website_id = url.searchParams.get('website_id')

    let query = supabase
      .from('agent_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_id', user.id)
      .is('read_at', null)

    if (website_id) {
      query = query.eq('website_id', website_id)
    }

    const { count, error } = await query

    if (error) {
      throw error
    }

    return new Response(
      JSON.stringify({
        success: true,
        unread_count: count || 0,
        website_id
      }),
      { 
        status: 200,
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache' // Always get fresh count
        }
      }
    )

  } catch (error) {
    console.error('Get unread notifications count error:', error)
    return ErrorHandler.handle(error, 'get-unread-notifications-count')
  }
}

async function subscribeToNotifications(req: Request, supabase: any, user: any) {
  try {
    // This would implement Server-Sent Events (SSE) for real-time notifications
    // For now, return instructions for client-side real-time subscriptions
    
    const subscriptionInfo = {
      success: true,
      message: 'Use Supabase real-time subscriptions on client side',
      subscription_config: {
        table: 'agent_notifications',
        filter: `recipient_id=eq.${user.id}`,
        event: 'INSERT'
      },
      channel_name: `notifications:${user.id}`
    }

    return new Response(
      JSON.stringify(subscriptionInfo),
      { 
        status: 200,
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json'
        }
      }
    )

  } catch (error) {
    console.error('Subscribe to notifications error:', error)
    return ErrorHandler.handle(error, 'subscribe-notifications')
  }
}

function checkNotificationPreferences(
  type: string, 
  channels: string[], 
  preferences: any
): boolean {
  // Check if user has notifications enabled for this type
  switch (type) {
    case 'new_chat':
    case 'chat_assigned':
      return preferences.new_chat_notify
    
    case 'new_message':
      return preferences.new_message_notify
    
    case 'offline_message':
      return preferences.offline_message_notify
    
    case 'daily_summary':
      return preferences.daily_summary_notify
    
    default:
      return true // System notifications always sent
  }
}

async function sendImmediatePushNotification(supabase: any, payload: any) {
  try {
    // Check if recipient is currently online
    const { data: presence } = await supabase
      .from('agent_presence')
      .select('status, last_seen')
      .eq('user_id', payload.recipient_id)
      .single()

    if (!presence || 
        presence.status !== 'online' || 
        new Date(presence.last_seen) < new Date(Date.now() - 5 * 60 * 1000)) {
      return false // Agent is offline
    }

    // Insert notification record for immediate display
    await supabase
      .from('agent_notifications')
      .insert({
        recipient_id: payload.recipient_id,
        sender_id: payload.sender_id,
        type: payload.type,
        title: payload.title,
        message: payload.message,
        data: payload.data,
        delivered_at: new Date().toISOString()
      })

    return true
  } catch (error) {
    console.error('Send immediate push notification error:', error)
    return false
  }
}