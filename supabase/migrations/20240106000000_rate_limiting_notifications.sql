-- Rate limiting and notifications infrastructure
-- Additional tables for comprehensive system functionality

-- Create rate limiting table for tracking API usage
CREATE TABLE public.rate_limits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    key_name TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    request_count INTEGER DEFAULT 1,
    window_duration_ms INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(key_name, window_start)
);

-- Create agent notifications table
CREATE TABLE public.agent_notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    recipient_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    sender_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    website_id UUID REFERENCES public.websites(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN (
        'new_message', 'new_chat', 'chat_assigned', 'chat_ended',
        'system_alert', 'reminder', 'update', 'warning'
    )),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    data JSONB DEFAULT '{}',
    read_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    priority INTEGER DEFAULT 5 CHECK (priority >= 1 AND priority <= 10),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for rate limiting and notifications
CREATE INDEX idx_rate_limits_key_window ON public.rate_limits(key_name, window_start);
-- Index for cleanup (removed partial index due to immutability requirement)
CREATE INDEX idx_rate_limits_cleanup ON public.rate_limits(window_start);

CREATE INDEX idx_agent_notifications_recipient ON public.agent_notifications(recipient_id, created_at DESC);
CREATE INDEX idx_agent_notifications_unread ON public.agent_notifications(recipient_id, read_at) 
    WHERE read_at IS NULL;
CREATE INDEX idx_agent_notifications_website ON public.agent_notifications(website_id, created_at DESC);
CREATE INDEX idx_agent_notifications_expires ON public.agent_notifications(expires_at) 
    WHERE expires_at IS NOT NULL;

-- Create trigger for rate_limits updated_at
CREATE TRIGGER update_rate_limits_updated_at 
    BEFORE UPDATE ON public.rate_limits 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- Function to check and update rate limits
CREATE OR REPLACE FUNCTION check_rate_limit(
    p_key TEXT,
    p_window_start TIMESTAMPTZ,
    p_max_requests INTEGER,
    p_window_ms INTEGER
)
RETURNS TABLE(
    allowed BOOLEAN,
    current_requests INTEGER,
    reset_time BIGINT
) AS $$
DECLARE
    current_count INTEGER;
    reset_timestamp BIGINT;
BEGIN
    -- Clean up old entries first
    DELETE FROM public.rate_limits 
    WHERE key_name = p_key 
        AND window_start < p_window_start;
    
    -- Get or create current window count
    INSERT INTO public.rate_limits (key_name, window_start, request_count, window_duration_ms)
    VALUES (p_key, p_window_start, 1, p_window_ms)
    ON CONFLICT (key_name, window_start) 
    DO UPDATE SET 
        request_count = rate_limits.request_count + 1,
        updated_at = NOW()
    RETURNING request_count INTO current_count;
    
    reset_timestamp := EXTRACT(EPOCH FROM (p_window_start + (p_window_ms || ' milliseconds')::INTERVAL)) * 1000;
    
    RETURN QUERY SELECT 
        (current_count <= p_max_requests) as allowed,
        current_count as current_requests,
        reset_timestamp as reset_time;
END;
$$ LANGUAGE plpgsql;

-- Function to check notification permissions
CREATE OR REPLACE FUNCTION check_notification_permission(
    p_sender_id UUID,
    p_recipient_id UUID,
    p_context UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
    has_permission BOOLEAN := false;
BEGIN
    -- Allow self-notifications
    IF p_sender_id = p_recipient_id THEN
        RETURN true;
    END IF;
    
    -- Check if sender owns a website that recipient is associated with
    IF p_context IS NOT NULL THEN
        SELECT EXISTS(
            SELECT 1 FROM public.websites w
            WHERE w.id = p_context 
                AND w.owner_id = p_sender_id
        ) INTO has_permission;
        
        IF has_permission THEN
            RETURN true;
        END IF;
    END IF;
    
    -- Check if both users are agents (can notify each other)
    SELECT EXISTS(
        SELECT 1 FROM public.agent_profiles ap1
        JOIN public.agent_profiles ap2 ON true
        WHERE ap1.user_id = p_sender_id 
            AND ap2.user_id = p_recipient_id
    ) INTO has_permission;
    
    RETURN has_permission;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to calculate average response time
CREATE OR REPLACE FUNCTION get_avg_response_time(
    p_website_id UUID,
    p_start_time TIMESTAMPTZ
)
RETURNS NUMERIC AS $$
DECLARE
    avg_seconds NUMERIC;
BEGIN
    -- Calculate average time between visitor message and first agent response
    WITH response_times AS (
        SELECT 
            cm1.created_at as visitor_msg_time,
            MIN(cm2.created_at) as agent_response_time,
            EXTRACT(EPOCH FROM (MIN(cm2.created_at) - cm1.created_at)) as response_seconds
        FROM public.chat_messages cm1
        JOIN public.chat_sessions cs ON cm1.session_id = cs.id
        JOIN public.chat_messages cm2 ON cm1.session_id = cm2.session_id 
            AND cm2.created_at > cm1.created_at
            AND cm2.sender_type = 'agent'
        WHERE cs.website_id = p_website_id
            AND cm1.sender_type = 'visitor'
            AND cm1.created_at >= p_start_time
            AND cs.status IN ('active', 'closed')
        GROUP BY cm1.id, cm1.created_at
        HAVING MIN(cm2.created_at) IS NOT NULL
    )
    SELECT AVG(response_seconds) INTO avg_seconds
    FROM response_times
    WHERE response_seconds <= 3600; -- Exclude responses longer than 1 hour (likely not real responses)
    
    RETURN avg_seconds;
END;
$$ LANGUAGE plpgsql;

-- Function to cleanup expired data (run periodically)
CREATE OR REPLACE FUNCTION cleanup_expired_data()
RETURNS TABLE(
    table_name TEXT,
    deleted_count INTEGER
) AS $$
DECLARE
    deleted_rate_limits INTEGER;
    deleted_typing INTEGER;
    deleted_notifications INTEGER;
    deleted_old_sessions INTEGER;
BEGIN
    -- Cleanup old rate limit entries (older than 1 hour)
    DELETE FROM public.rate_limits 
    WHERE created_at < NOW() - INTERVAL '1 hour';
    GET DIAGNOSTICS deleted_rate_limits = ROW_COUNT;
    
    -- Cleanup expired typing indicators
    SELECT cleanup_expired_typing_indicators() INTO deleted_typing;
    
    -- Cleanup expired notifications
    DELETE FROM public.agent_notifications 
    WHERE expires_at IS NOT NULL AND expires_at < NOW();
    GET DIAGNOSTICS deleted_notifications = ROW_COUNT;
    
    -- Auto-close very old waiting sessions (older than 24 hours)
    UPDATE public.chat_sessions 
    SET status = 'closed', ended_at = NOW(), updated_at = NOW()
    WHERE status = 'waiting' 
        AND created_at < NOW() - INTERVAL '24 hours';
    GET DIAGNOSTICS deleted_old_sessions = ROW_COUNT;
    
    -- Return cleanup results
    RETURN QUERY VALUES
        ('rate_limits', deleted_rate_limits),
        ('typing_indicators', deleted_typing),
        ('agent_notifications', deleted_notifications),
        ('auto_closed_sessions', deleted_old_sessions);
END;
$$ LANGUAGE plpgsql;

-- Function to get system health metrics
CREATE OR REPLACE FUNCTION get_system_health()
RETURNS JSONB AS $$
DECLARE
    result JSONB;
    active_sessions INTEGER;
    waiting_sessions INTEGER;
    online_agents INTEGER;
    avg_response_time NUMERIC;
    pending_queue_items INTEGER;
BEGIN
    -- Get current system metrics
    SELECT COUNT(*) INTO active_sessions 
    FROM public.chat_sessions 
    WHERE status = 'active';
    
    SELECT COUNT(*) INTO waiting_sessions 
    FROM public.chat_sessions 
    WHERE status = 'waiting';
    
    SELECT COUNT(*) INTO online_agents 
    FROM public.agent_presence 
    WHERE status = 'online' 
        AND last_seen > NOW() - INTERVAL '5 minutes';
        
    SELECT AVG(EXTRACT(EPOCH FROM (NOW() - created_at))) INTO avg_response_time
    FROM public.chat_sessions 
    WHERE status = 'waiting' 
        AND created_at > NOW() - INTERVAL '1 hour';
        
    SELECT COUNT(*) INTO pending_queue_items
    FROM public.message_queue 
    WHERE status = 'pending';
    
    -- Build result JSON
    result := jsonb_build_object(
        'active_sessions', active_sessions,
        'waiting_sessions', waiting_sessions,
        'online_agents', online_agents,
        'avg_wait_time_seconds', COALESCE(avg_response_time, 0),
        'pending_queue_items', pending_queue_items,
        'system_load', CASE 
            WHEN waiting_sessions > online_agents * 3 THEN 'high'
            WHEN waiting_sessions > online_agents THEN 'medium'
            ELSE 'low'
        END,
        'timestamp', NOW()
    );
    
    RETURN result;
END;
$$ LANGUAGE plpgsql;

-- Enable RLS on new tables
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_notifications ENABLE ROW LEVEL SECURITY;

-- RLS Policies for rate_limits (system-only access)
CREATE POLICY "System can manage rate limits" ON public.rate_limits
    FOR ALL USING (false); -- Only accessible via security definer functions

-- RLS Policies for agent_notifications
CREATE POLICY "Agents can view their notifications" ON public.agent_notifications
    FOR SELECT USING (auth.uid() = recipient_id);

CREATE POLICY "Agents can mark their notifications as read" ON public.agent_notifications
    FOR UPDATE USING (auth.uid() = recipient_id)
    WITH CHECK (auth.uid() = recipient_id);

CREATE POLICY "Agents can send notifications with permission" ON public.agent_notifications
    FOR INSERT WITH CHECK (
        auth.uid() = sender_id AND
        check_notification_permission(sender_id, recipient_id, website_id)
    );

CREATE POLICY "Website owners can view notifications for their sites" ON public.agent_notifications
    FOR SELECT USING (
        website_id IN (
            SELECT id FROM public.websites 
            WHERE owner_id = auth.uid()
        )
    );

-- Create cleanup job schedule (this would be handled by a cron job or similar)
COMMENT ON FUNCTION cleanup_expired_data() IS 'Run this function periodically (e.g., every hour) to clean up expired data';
COMMENT ON FUNCTION get_system_health() IS 'Provides real-time system health metrics for monitoring';