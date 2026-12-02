/**
 * Message Processor Edge Function
 * Processes queued messages and handles real-time message delivery
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.0'
import { 
  ErrorHandler,
  MessageQueueHelper,
  RateLimiter,
  Validator,
  WebhookHelper
} from '../common/db-helpers.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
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
    const webhookHelper = new WebhookHelper()
    const rateLimiter = new RateLimiter(supabase)

    const url = new URL(req.url)

    // Process queue (GET request)
    if (req.method === 'GET' && url.pathname.includes('/process')) {
      return await processQueue(supabase, messageQueue, webhookHelper)
    }

    // Send message (POST request)
    if (req.method === 'POST' && url.pathname.includes('/send')) {
      return await sendMessage(req, supabase, rateLimiter)
    }

    // Default: process single message from queue
    if (req.method === 'POST') {
      return await processSingleMessage(req, supabase, messageQueue, webhookHelper)
    }

    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { 
        status: 405, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Message processor error:', error)
    return ErrorHandler.handle(error, 'message-processor')
  }
})

async function processQueue(
  supabase: any, 
  messageQueue: MessageQueueHelper, 
  webhookHelper: WebhookHelper
) {
  let processedCount = 0
  let failedCount = 0
  const maxProcessed = 50 // Prevent infinite loops
  
  try {
    while (processedCount < maxProcessed) {
      const message = await messageQueue.getNext()
      
      if (!message) {
        break // No more messages to process
      }

      try {
        const success = await processMessage(message, supabase, webhookHelper)
        
        await messageQueue.complete(message.id, success, success ? null : 'Processing failed')
        
        if (success) {
          processedCount++
        } else {
          failedCount++
        }
      } catch (error) {
        console.error(`Error processing message ${message.id}:`, error)
        await messageQueue.complete(message.id, false, error.message)
        failedCount++
      }
    }

    return new Response(
      JSON.stringify({
        processed: processedCount,
        failed: failedCount,
        message: `Processed ${processedCount} messages, ${failedCount} failed`
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  } catch (error) {
    console.error('Queue processing error:', error)
    return ErrorHandler.handle(error, 'queue-processing')
  }
}

async function processMessage(message: any, supabase: any, webhookHelper: WebhookHelper): Promise<boolean> {
  try {
    switch (message.message_type) {
      case 'chat_message':
        return await processChatMessage(message.payload, supabase)
      
      case 'notification':
        return await processNotification(message.payload, supabase, webhookHelper)
      
      case 'webhook':
        return await processWebhook(message.payload, webhookHelper)
      
      case 'email':
        return await processEmail(message.payload, supabase)
      
      case 'system':
        return await processSystemMessage(message.payload, supabase)
      
      default:
        console.warn(`Unknown message type: ${message.message_type}`)
        return false
    }
  } catch (error) {
    console.error(`Error processing message type ${message.message_type}:`, error)
    return false
  }
}

async function processChatMessage(payload: any, supabase: any): Promise<boolean> {
  try {
    const { session_id, content, sender_type, sender_id, message_type = 'text' } = payload

    // Validate message
    const validation = Validator.validateMessageContent(content)
    if (!validation.valid) {
      throw new Error(validation.error)
    }

    // Insert message into database
    const { data, error } = await supabase
      .from('chat_messages')
      .insert({
        session_id,
        content: Validator.sanitizeString(content),
        sender_type,
        sender_id,
        message_type,
        metadata: payload.metadata || {}
      })
      .select()
      .single()

    if (error) {
      throw error
    }

    // Trigger webhook for new message
    const { data: session } = await supabase
      .from('chat_sessions')
      .select('website_id')
      .eq('id', session_id)
      .single()

    if (session) {
      // Queue webhook notification
      await supabase.rpc('enqueue_message', {
        p_message_type: 'webhook',
        p_payload: {
          event_type: 'message.created',
          website_id: session.website_id,
          data: {
            message: data,
            session_id
          }
        },
        p_priority: 5
      })
    }

    return true
  } catch (error) {
    console.error('Chat message processing error:', error)
    return false
  }
}

async function processNotification(payload: any, supabase: any, webhookHelper: WebhookHelper): Promise<boolean> {
  try {
    const { type, session_id, agent_id, website_id, message_id } = payload

    switch (type) {
      case 'offline_message':
        return await handleOfflineMessageNotification(payload, supabase)
      
      case 'new_chat':
        return await handleNewChatNotification(payload, supabase, webhookHelper)
      
      case 'agent_assigned':
        return await handleAgentAssignedNotification(payload, supabase)
      
      default:
        console.warn(`Unknown notification type: ${type}`)
        return false
    }
  } catch (error) {
    console.error('Notification processing error:', error)
    return false
  }
}

async function handleOfflineMessageNotification(payload: any, supabase: any): Promise<boolean> {
  try {
    const { agent_id, website_id, session_id } = payload

    // Get notification preferences
    const { data: preferences } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', agent_id)
      .eq('website_id', website_id)
      .single()

    if (!preferences || !preferences.offline_message_notify) {
      return true // Agent doesn't want offline message notifications
    }

    if (preferences.email_enabled) {
      // Queue email notification
      await supabase.rpc('enqueue_message', {
        p_message_type: 'email',
        p_payload: {
          to: agent_id,
          template: 'offline_message',
          data: { session_id, website_id }
        },
        p_priority: 3
      })
    }

    return true
  } catch (error) {
    console.error('Offline message notification error:', error)
    return false
  }
}

async function handleNewChatNotification(payload: any, supabase: any, webhookHelper: WebhookHelper): Promise<boolean> {
  try {
    const { session_id, website_id } = payload

    // Trigger webhook
    await supabase.rpc('enqueue_message', {
      p_message_type: 'webhook',
      p_payload: {
        event_type: 'chat.started',
        website_id,
        data: payload
      },
      p_priority: 8
    })

    return true
  } catch (error) {
    console.error('New chat notification error:', error)
    return false
  }
}

async function handleAgentAssignedNotification(payload: any, supabase: any): Promise<boolean> {
  try {
    const { agent_id, session_id, website_id } = payload

    // Get agent preferences
    const { data: preferences } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', agent_id)
      .eq('website_id', website_id)
      .single()

    if (preferences && preferences.new_chat_notify && preferences.email_enabled) {
      // Queue email notification
      await supabase.rpc('enqueue_message', {
        p_message_type: 'email',
        p_payload: {
          to: agent_id,
          template: 'agent_assigned',
          data: { session_id, website_id }
        },
        p_priority: 7
      })
    }

    return true
  } catch (error) {
    console.error('Agent assigned notification error:', error)
    return false
  }
}

async function processWebhook(payload: any, webhookHelper: WebhookHelper): Promise<boolean> {
  try {
    const { event_type, website_id, data } = payload

    // This will be handled by the webhook-handler function
    const response = await fetch('/functions/v1/webhook-handler', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type, website_id, data })
    })

    return response.ok
  } catch (error) {
    console.error('Webhook processing error:', error)
    return false
  }
}

async function processEmail(payload: any, supabase: any): Promise<boolean> {
  try {
    // Email sending would be implemented here
    // For now, just log the email that would be sent
    console.log('Email would be sent:', payload)
    return true
  } catch (error) {
    console.error('Email processing error:', error)
    return false
  }
}

async function processSystemMessage(payload: any, supabase: any): Promise<boolean> {
  try {
    const { action } = payload

    switch (action) {
      case 'cleanup_expired_typing':
        await supabase.rpc('cleanup_expired_typing_indicators')
        return true
      
      case 'cleanup_old_sessions':
        // Cleanup sessions older than 90 days
        const { error } = await supabase
          .from('chat_sessions')
          .update({ status: 'closed' })
          .eq('status', 'waiting')
          .lt('created_at', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString())
        return !error
      
      default:
        console.warn(`Unknown system action: ${action}`)
        return false
    }
  } catch (error) {
    console.error('System message processing error:', error)
    return false
  }
}

async function sendMessage(req: Request, supabase: any, rateLimiter: RateLimiter) {
  try {
    const body = await req.json()
    const { session_id, content, sender_type, sender_id, message_type = 'text' } = body

    // Rate limiting check
    const clientIP = req.headers.get('x-forwarded-for') || 'unknown'
    const rateLimitResult = await rateLimiter.checkRateLimit(clientIP, {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 30, // 30 messages per minute
      keyPrefix: 'send_message'
    })

    if (!rateLimitResult.allowed) {
      return new Response(
        JSON.stringify({ 
          error: 'Rate limit exceeded',
          resetTime: rateLimitResult.resetTime
        }),
        { 
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Validate required fields
    if (!session_id || !content || !sender_type || !sender_id) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Queue message for processing
    const messageQueue = new MessageQueueHelper(supabase)
    const queueId = await messageQueue.enqueue(
      'chat_message',
      { session_id, content, sender_type, sender_id, message_type },
      10 // High priority for real-time messages
    )

    return new Response(
      JSON.stringify({ 
        success: true,
        queue_id: queueId,
        message: 'Message queued for processing'
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Send message error:', error)
    return ErrorHandler.handle(error, 'send-message')
  }
}

async function processSingleMessage(req: Request, supabase: any, messageQueue: MessageQueueHelper, webhookHelper: WebhookHelper) {
  try {
    const body = await req.json()
    const { message_id } = body

    if (!message_id || !Validator.isValidUUID(message_id)) {
      return new Response(
        JSON.stringify({ error: 'Invalid message_id' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Get specific message from queue
    const { data: message } = await supabase
      .from('message_queue')
      .select('*')
      .eq('id', message_id)
      .eq('status', 'pending')
      .single()

    if (!message) {
      return new Response(
        JSON.stringify({ error: 'Message not found or already processed' }),
        { 
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const success = await processMessage(message, supabase, webhookHelper)
    await messageQueue.complete(message_id, success, success ? null : 'Processing failed')

    return new Response(
      JSON.stringify({
        success,
        message: success ? 'Message processed successfully' : 'Message processing failed'
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Single message processing error:', error)
    return ErrorHandler.handle(error, 'single-message-processing')
  }
}