/**
 * Visitor Tracking Edge Function
 * Handles visitor presence, page tracking, and analytics
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.0'
import { 
  ErrorHandler,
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
      Deno.env.get('SUPABASE_ANON_KEY') ?? '' // Use anon key for visitor tracking
    )

    const presenceHelper = new PresenceHelper(supabase)
    const rateLimiter = new RateLimiter(supabase)
    const url = new URL(req.url)

    // Get client information
    const clientIP = req.headers.get('x-forwarded-for') || 
                     req.headers.get('x-real-ip') || 
                     'unknown'
    const userAgent = req.headers.get('user-agent') || ''

    // Rate limiting check (more lenient for visitor tracking)
    const rateLimitResult = await rateLimiter.checkRateLimit(clientIP, {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 60, // 60 requests per minute per IP
      keyPrefix: 'visitor_tracking'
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

    // Track visitor presence
    if (req.method === 'POST' && url.pathname.includes('/presence')) {
      return await trackPresence(req, supabase, presenceHelper, clientIP, userAgent)
    }

    // Get visitor stats
    if (req.method === 'GET' && url.pathname.includes('/stats')) {
      return await getVisitorStats(req, supabase, url)
    }

    // Track page visit
    if (req.method === 'POST' && url.pathname.includes('/pageview')) {
      return await trackPageview(req, supabase, clientIP, userAgent)
    }

    // Start chat session
    if (req.method === 'POST' && url.pathname.includes('/start-chat')) {
      return await startChatSession(req, supabase, clientIP, userAgent)
    }

    return new Response(
      JSON.stringify({ error: 'Endpoint not found' }),
      { 
        status: 404, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Visitor tracking error:', error)
    return ErrorHandler.handle(error, 'visitor-tracking')
  }
})

async function trackPresence(
  req: Request,
  supabase: any,
  presenceHelper: PresenceHelper,
  clientIP: string,
  userAgent: string
) {
  try {
    const body = await req.json()
    const { visitor_id, website_id, page_url, session_id, metadata = {} } = body

    // Validate required fields
    if (!visitor_id || !website_id) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: visitor_id, website_id' }),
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

    // Validate visitor_id (should be alphanumeric)
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(visitor_id)) {
      return new Response(
        JSON.stringify({ error: 'Invalid visitor_id format' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Update visitor presence
    const presence = await presenceHelper.updateVisitorPresence(
      visitor_id,
      website_id,
      session_id,
      page_url,
      userAgent,
      clientIP,
      {
        ...metadata,
        timestamp: new Date().toISOString()
      }
    )

    return new Response(
      JSON.stringify({
        success: true,
        presence,
        message: 'Visitor presence updated'
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Track presence error:', error)
    return ErrorHandler.handle(error, 'track-presence')
  }
}

async function getVisitorStats(req: Request, supabase: any, url: URL) {
  try {
    const website_id = url.searchParams.get('website_id')
    const timeframe = url.searchParams.get('timeframe') || '24h' // 1h, 24h, 7d, 30d

    if (!website_id || !Validator.isValidUUID(website_id)) {
      return new Response(
        JSON.stringify({ error: 'Invalid or missing website_id' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Calculate time range
    const now = new Date()
    let startTime: Date
    
    switch (timeframe) {
      case '1h':
        startTime = new Date(now.getTime() - 60 * 60 * 1000)
        break
      case '24h':
        startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000)
        break
      case '7d':
        startTime = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
        break
      case '30d':
        startTime = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
        break
      default:
        startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    }

    // Get visitor stats
    const [activeVisitors, totalVisitors, chatSessions, avgResponseTime] = await Promise.all([
      // Active visitors (last 5 minutes)
      supabase
        .from('visitor_presence')
        .select('visitor_id', { count: 'exact', head: true })
        .eq('website_id', website_id)
        .gte('last_seen', new Date(now.getTime() - 5 * 60 * 1000).toISOString()),

      // Total unique visitors in timeframe
      supabase
        .from('visitor_presence')
        .select('visitor_id', { count: 'exact', head: true })
        .eq('website_id', website_id)
        .gte('created_at', startTime.toISOString()),

      // Chat sessions in timeframe
      supabase
        .from('chat_sessions')
        .select('id, status, started_at, ended_at', { count: 'exact' })
        .eq('website_id', website_id)
        .gte('started_at', startTime.toISOString()),

      // Average response time (simplified calculation)
      supabase.rpc('get_avg_response_time', {
        p_website_id: website_id,
        p_start_time: startTime.toISOString()
      })
    ])

    const stats = {
      active_visitors: activeVisitors.count || 0,
      total_visitors: totalVisitors.count || 0,
      chat_sessions: {
        total: chatSessions.count || 0,
        waiting: chatSessions.data?.filter(s => s.status === 'waiting').length || 0,
        active: chatSessions.data?.filter(s => s.status === 'active').length || 0,
        closed: chatSessions.data?.filter(s => s.status === 'closed').length || 0
      },
      avg_response_time_seconds: avgResponseTime.data || null,
      timeframe,
      generated_at: now.toISOString()
    }

    return new Response(
      JSON.stringify({
        success: true,
        stats,
        website_id
      }),
      { 
        status: 200,
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=60' // Cache for 1 minute
        }
      }
    )

  } catch (error) {
    console.error('Get visitor stats error:', error)
    return ErrorHandler.handle(error, 'get-visitor-stats')
  }
}

async function trackPageview(
  req: Request,
  supabase: any,
  clientIP: string,
  userAgent: string
) {
  try {
    const body = await req.json()
    const { 
      visitor_id, 
      website_id, 
      page_url, 
      page_title, 
      referrer,
      metadata = {} 
    } = body

    if (!visitor_id || !website_id || !page_url) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: visitor_id, website_id, page_url' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Validate URL
    if (!Validator.isValidUrl(page_url)) {
      return new Response(
        JSON.stringify({ error: 'Invalid page_url format' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Log pageview (you might want to create a separate pageviews table)
    const pageviewData = {
      visitor_id: Validator.sanitizeString(visitor_id),
      website_id,
      page_url: Validator.sanitizeString(page_url),
      page_title: page_title ? Validator.sanitizeString(page_title) : null,
      referrer: referrer ? Validator.sanitizeString(referrer) : null,
      user_agent: userAgent,
      ip_address: clientIP,
      metadata: {
        ...metadata,
        timestamp: new Date().toISOString()
      }
    }

    // For now, just update visitor presence with page info
    const { data, error } = await supabase
      .from('visitor_presence')
      .upsert({
        visitor_id,
        website_id,
        page_url,
        user_agent: userAgent,
        ip_address: clientIP,
        last_seen: new Date().toISOString(),
        metadata: pageviewData.metadata
      })
      .select()
      .single()

    if (error) {
      throw error
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Pageview tracked',
        data
      }),
      { 
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Track pageview error:', error)
    return ErrorHandler.handle(error, 'track-pageview')
  }
}

async function startChatSession(
  req: Request,
  supabase: any,
  clientIP: string,
  userAgent: string
) {
  try {
    const body = await req.json()
    const { 
      visitor_id, 
      website_id, 
      visitor_info = {},
      initial_message 
    } = body

    if (!visitor_id || !website_id) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: visitor_id, website_id' }),
        { 
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Check if visitor already has an active session
    const { data: existingSession } = await supabase
      .from('chat_sessions')
      .select('id, status')
      .eq('visitor_id', visitor_id)
      .eq('website_id', website_id)
      .in('status', ['waiting', 'active'])
      .order('created_at', { ascending: false })
      .limit(1)
      .single()

    if (existingSession) {
      return new Response(
        JSON.stringify({
          success: true,
          session_id: existingSession.id,
          status: existingSession.status,
          message: 'Using existing chat session'
        }),
        { 
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Create new chat session
    const sessionData = {
      website_id,
      visitor_id,
      status: 'waiting',
      visitor_info: {
        ...visitor_info,
        ip_address: clientIP,
        user_agent: userAgent,
        started_at: new Date().toISOString()
      }
    }

    const { data: session, error: sessionError } = await supabase
      .from('chat_sessions')
      .insert(sessionData)
      .select()
      .single()

    if (sessionError) {
      throw sessionError
    }

    // Add initial message if provided
    if (initial_message && initial_message.trim()) {
      const messageValidation = Validator.validateMessageContent(initial_message)
      if (messageValidation.valid) {
        await supabase
          .from('chat_messages')
          .insert({
            session_id: session.id,
            sender_type: 'visitor',
            sender_id: visitor_id,
            content: Validator.sanitizeString(initial_message),
            message_type: 'text'
          })
      }
    }

    // Update visitor presence with session
    await supabase
      .from('visitor_presence')
      .upsert({
        visitor_id,
        website_id,
        session_id: session.id,
        user_agent: userAgent,
        ip_address: clientIP,
        last_seen: new Date().toISOString()
      })

    // Queue webhook notification for new chat
    await supabase.rpc('enqueue_message', {
      p_message_type: 'notification',
      p_payload: {
        type: 'new_chat',
        session_id: session.id,
        website_id,
        visitor_id,
        visitor_info: sessionData.visitor_info
      },
      p_priority: 8
    })

    return new Response(
      JSON.stringify({
        success: true,
        session_id: session.id,
        status: session.status,
        message: 'Chat session started'
      }),
      { 
        status: 201,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('Start chat session error:', error)
    return ErrorHandler.handle(error, 'start-chat-session')
  }
}