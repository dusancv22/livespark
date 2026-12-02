/**
 * Webhook Handler Edge Function
 * Handles external webhook integrations and delivers events to registered endpoints
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.0'
import { 
  ErrorHandler, 
  WebhookHelper, 
  RateLimiter, 
  Validator 
} from '../common/db-helpers.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { 
        status: 405, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const rateLimiter = new RateLimiter(supabase)
    const webhookHelper = new WebhookHelper()

    // Get client IP for rate limiting
    const clientIP = req.headers.get('x-forwarded-for') || 
                     req.headers.get('x-real-ip') || 
                     'unknown'

    // Check rate limit (100 requests per minute per IP)
    const rateLimitResult = await rateLimiter.checkRateLimit(clientIP, {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 100,
      keyPrefix: 'webhook_handler'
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
            'X-RateLimit-Remaining': rateLimitResult.remainingRequests.toString(),
            'X-RateLimit-Reset': rateLimitResult.resetTime.toString()
          }
        }
      )
    }

    const body = await req.json()
    const { event_type, website_id, data } = body

    // Validate required fields
    if (!event_type || !website_id || !data) {
      return new Response(
        JSON.stringify({ 
          error: 'Missing required fields: event_type, website_id, data' 
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    if (!Validator.isValidUUID(website_id)) {
      return new Response(
        JSON.stringify({ error: 'Invalid website_id format' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Get active webhooks for this website and event type
    const { data: webhooks, error: webhooksError } = await supabase
      .from('webhook_endpoints')
      .select('*')
      .eq('website_id', website_id)
      .eq('active', true)
      .contains('events', [event_type])

    if (webhooksError) {
      console.error('Error fetching webhooks:', webhooksError)
      return ErrorHandler.handle(webhooksError, 'webhook-fetch')
    }

    if (!webhooks || webhooks.length === 0) {
      return new Response(
        JSON.stringify({ 
          message: 'No active webhooks found for this event type',
          delivered: 0
        }),
        { 
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Prepare webhook payload
    const webhookPayload = {
      event_type,
      website_id,
      timestamp: new Date().toISOString(),
      data
    }

    const deliveryResults = []

    // Send webhooks concurrently
    const webhookPromises = webhooks.map(async (webhook) => {
      try {
        const result = await webhookHelper.sendWebhook(
          webhook.url,
          webhookPayload,
          webhook.secret,
          webhook.headers || {}
        )

        // Update webhook stats
        if (result.success) {
          await supabase
            .from('webhook_endpoints')
            .update({ 
              last_success: new Date().toISOString(),
              failure_count: 0
            })
            .eq('id', webhook.id)
        } else {
          await supabase
            .from('webhook_endpoints')
            .update({ 
              last_failure: new Date().toISOString(),
              failure_count: webhook.failure_count + 1
            })
            .eq('id', webhook.id)
        }

        deliveryResults.push({
          webhook_id: webhook.id,
          webhook_name: webhook.name,
          url: webhook.url,
          success: result.success,
          status: result.status,
          statusText: result.statusText
        })

        return result
      } catch (error) {
        console.error(`Webhook delivery failed for ${webhook.id}:`, error)
        
        await supabase
          .from('webhook_endpoints')
          .update({ 
            last_failure: new Date().toISOString(),
            failure_count: webhook.failure_count + 1
          })
          .eq('id', webhook.id)

        deliveryResults.push({
          webhook_id: webhook.id,
          webhook_name: webhook.name,
          url: webhook.url,
          success: false,
          status: 0,
          statusText: error.message
        })

        return { success: false }
      }
    })

    await Promise.all(webhookPromises)

    const successCount = deliveryResults.filter(r => r.success).length
    const failureCount = deliveryResults.filter(r => !r.success).length

    // Log webhook delivery attempt
    console.log(`Webhook delivery completed: ${successCount} success, ${failureCount} failed`)

    return new Response(
      JSON.stringify({
        message: 'Webhook delivery completed',
        delivered: successCount,
        failed: failureCount,
        results: deliveryResults
      }),
      { 
        status: 200,
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json',
          'X-RateLimit-Remaining': rateLimitResult.remainingRequests.toString()
        }
      }
    )

  } catch (error) {
    console.error('Webhook handler error:', error)
    return ErrorHandler.handle(error, 'webhook-handler')
  }
})

/* Example usage:

POST /functions/v1/webhook-handler
Content-Type: application/json

{
  "event_type": "chat.started",
  "website_id": "123e4567-e89b-12d3-a456-426614174000",
  "data": {
    "session_id": "987fcdeb-51a2-43d1-b456-426614174000",
    "visitor_id": "visitor_abc123",
    "visitor_info": {
      "page": "/contact",
      "referrer": "https://google.com"
    }
  }
}

Response:
{
  "message": "Webhook delivery completed",
  "delivered": 2,
  "failed": 0,
  "results": [
    {
      "webhook_id": "webhook-1",
      "webhook_name": "Slack Integration",
      "url": "<your-slack-webhook-url>",
      "success": true,
      "status": 200,
      "statusText": "OK"
    }
  ]
}

*/