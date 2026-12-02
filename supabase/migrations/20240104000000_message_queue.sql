-- Message queue system for handling offline messages and notifications
-- Ensures reliable message delivery and notification processing

-- Create message queue table for background processing
CREATE TABLE public.message_queue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_type TEXT NOT NULL CHECK (message_type IN (
        'chat_message', 'notification', 'webhook', 'email', 'system'
    )),
    payload JSONB NOT NULL,
    status TEXT DEFAULT 'pending' CHECK (status IN (
        'pending', 'processing', 'completed', 'failed', 'retrying'
    )),
    priority INTEGER DEFAULT 0,
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    scheduled_for TIMESTAMPTZ DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    error_message TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create notification preferences table
CREATE TABLE public.notification_preferences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    website_id UUID REFERENCES public.websites(id) ON DELETE CASCADE,
    email_enabled BOOLEAN DEFAULT true,
    push_enabled BOOLEAN DEFAULT true,
    sound_enabled BOOLEAN DEFAULT true,
    new_chat_notify BOOLEAN DEFAULT true,
    new_message_notify BOOLEAN DEFAULT true,
    offline_message_notify BOOLEAN DEFAULT true,
    daily_summary_notify BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, website_id)
);

-- Create offline messages table for queued messages
CREATE TABLE public.offline_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    sender_type sender_type NOT NULL,
    sender_id TEXT NOT NULL,
    content TEXT NOT NULL,
    message_type message_type DEFAULT 'text',
    metadata JSONB DEFAULT '{}',
    delivered BOOLEAN DEFAULT false,
    delivery_attempts INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    delivered_at TIMESTAMPTZ
);

-- Create webhook endpoints table for external integrations
CREATE TABLE public.webhook_endpoints (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    secret TEXT,
    events TEXT[] NOT NULL DEFAULT '{}',
    active BOOLEAN DEFAULT true,
    retry_policy JSONB DEFAULT '{"max_attempts": 3, "backoff": "exponential"}',
    headers JSONB DEFAULT '{}',
    last_success TIMESTAMPTZ,
    last_failure TIMESTAMPTZ,
    failure_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for queue processing
CREATE INDEX idx_message_queue_status_scheduled ON public.message_queue(status, scheduled_for) 
    WHERE status IN ('pending', 'retrying');
CREATE INDEX idx_message_queue_priority_created ON public.message_queue(priority DESC, created_at ASC) 
    WHERE status = 'pending';
CREATE INDEX idx_message_queue_type_status ON public.message_queue(message_type, status);

CREATE INDEX idx_notification_preferences_user ON public.notification_preferences(user_id);
CREATE INDEX idx_offline_messages_session_undelivered ON public.offline_messages(session_id) 
    WHERE delivered = false;
CREATE INDEX idx_webhook_endpoints_website_active ON public.webhook_endpoints(website_id) 
    WHERE active = true;

-- Create triggers for updated_at
CREATE TRIGGER update_message_queue_updated_at 
    BEFORE UPDATE ON public.message_queue 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_notification_preferences_updated_at 
    BEFORE UPDATE ON public.notification_preferences 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_webhook_endpoints_updated_at 
    BEFORE UPDATE ON public.webhook_endpoints 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- Function to enqueue messages for processing
CREATE OR REPLACE FUNCTION enqueue_message(
    p_message_type TEXT,
    p_payload JSONB,
    p_priority INTEGER DEFAULT 0,
    p_scheduled_for TIMESTAMPTZ DEFAULT NOW(),
    p_metadata JSONB DEFAULT '{}'
)
RETURNS UUID AS $$
DECLARE
    queue_id UUID;
BEGIN
    INSERT INTO public.message_queue (
        message_type, payload, priority, scheduled_for, metadata
    )
    VALUES (p_message_type, p_payload, p_priority, p_scheduled_for, p_metadata)
    RETURNING id INTO queue_id;
    
    RETURN queue_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to process next message in queue
CREATE OR REPLACE FUNCTION get_next_queue_message()
RETURNS public.message_queue AS $$
DECLARE
    result public.message_queue;
BEGIN
    UPDATE public.message_queue
    SET status = 'processing', processed_at = NOW()
    WHERE id = (
        SELECT id FROM public.message_queue
        WHERE status IN ('pending', 'retrying')
            AND scheduled_for <= NOW()
        ORDER BY priority DESC, created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
    )
    RETURNING * INTO result;
    
    RETURN result;
END;
$$ LANGUAGE plpgsql;

-- Function to mark message as completed or failed
CREATE OR REPLACE FUNCTION complete_queue_message(
    p_message_id UUID,
    p_success BOOLEAN,
    p_error_message TEXT DEFAULT NULL
)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_success THEN
        UPDATE public.message_queue
        SET status = 'completed', processed_at = NOW()
        WHERE id = p_message_id;
    ELSE
        UPDATE public.message_queue
        SET 
            retry_count = retry_count + 1,
            error_message = p_error_message,
            status = CASE 
                WHEN retry_count + 1 >= max_retries THEN 'failed'
                ELSE 'retrying'
            END,
            scheduled_for = CASE 
                WHEN retry_count + 1 < max_retries THEN 
                    NOW() + (INTERVAL '1 minute' * POWER(2, retry_count))
                ELSE scheduled_for
            END
        WHERE id = p_message_id;
    END IF;
    
    RETURN FOUND;
END;
$$ LANGUAGE plpgsql;

-- Function to create offline message and queue notification
CREATE OR REPLACE FUNCTION handle_offline_message()
RETURNS TRIGGER AS $$
DECLARE
    session_record public.chat_sessions;
    agent_online BOOLEAN;
BEGIN
    -- Get session details
    SELECT * INTO session_record 
    FROM public.chat_sessions 
    WHERE id = NEW.session_id;
    
    -- Check if assigned agent is online
    IF session_record.agent_id IS NOT NULL THEN
        SELECT EXISTS(
            SELECT 1 FROM public.agent_presence 
            WHERE user_id = session_record.agent_id 
                AND status = 'online' 
                AND last_seen > NOW() - INTERVAL '5 minutes'
        ) INTO agent_online;
        
        -- If agent is offline, queue the message
        IF NOT agent_online THEN
            INSERT INTO public.offline_messages (
                session_id, sender_type, sender_id, content, message_type, metadata
            )
            VALUES (
                NEW.session_id, NEW.sender_type, NEW.sender_id, 
                NEW.content, NEW.message_type, NEW.metadata
            );
            
            -- Queue notification
            PERFORM enqueue_message(
                'notification',
                jsonb_build_object(
                    'type', 'offline_message',
                    'session_id', session_record.id,
                    'agent_id', session_record.agent_id,
                    'website_id', session_record.website_id,
                    'message_id', NEW.id
                ),
                1
            );
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for offline message handling
CREATE TRIGGER handle_new_message_offline
    AFTER INSERT ON public.chat_messages
    FOR EACH ROW
    WHEN (NEW.sender_type = 'visitor')
    EXECUTE FUNCTION handle_offline_message();

-- Enable RLS on new tables
ALTER TABLE public.message_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_endpoints ENABLE ROW LEVEL SECURITY;

-- RLS Policies for message_queue (system-only access)
CREATE POLICY "System can manage message queue" ON public.message_queue
    FOR ALL USING (false); -- Only accessible via security definer functions

-- RLS Policies for notification_preferences
CREATE POLICY "Users can manage their notification preferences" ON public.notification_preferences
    FOR ALL USING (auth.uid() = user_id);

-- RLS Policies for offline_messages
CREATE POLICY "Agents can view offline messages for their sessions" ON public.offline_messages
    FOR SELECT USING (
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid() OR cs.agent_id = auth.uid()
        )
    );

-- RLS Policies for webhook_endpoints
CREATE POLICY "Website owners can manage webhooks" ON public.webhook_endpoints
    FOR ALL USING (
        website_id IN (
            SELECT id FROM public.websites 
            WHERE owner_id = auth.uid()
        )
    );