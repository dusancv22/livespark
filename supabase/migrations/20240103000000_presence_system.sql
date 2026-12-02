-- Presence system for real-time agent and visitor status
-- Handles online/offline status and typing indicators

-- Create presence table for agents
CREATE TABLE public.agent_presence (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    status agent_status NOT NULL DEFAULT 'offline',
    last_seen TIMESTAMPTZ DEFAULT NOW(),
    current_sessions INTEGER DEFAULT 0,
    metadata JSONB DEFAULT '{}',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create typing indicators table
CREATE TABLE public.typing_indicators (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    user_type sender_type NOT NULL,
    user_id TEXT NOT NULL,
    is_typing BOOLEAN DEFAULT true,
    expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '10 seconds'),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create visitor presence table for tracking active visitors
CREATE TABLE public.visitor_presence (
    visitor_id TEXT PRIMARY KEY,
    website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
    session_id UUID REFERENCES public.chat_sessions(id) ON DELETE SET NULL,
    last_seen TIMESTAMPTZ DEFAULT NOW(),
    page_url TEXT,
    user_agent TEXT,
    ip_address INET,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for presence queries
CREATE INDEX idx_agent_presence_status ON public.agent_presence(status, last_seen);
CREATE INDEX idx_typing_indicators_session ON public.typing_indicators(session_id, expires_at);
CREATE INDEX idx_typing_indicators_expires ON public.typing_indicators(expires_at) WHERE is_typing = true;
CREATE INDEX idx_visitor_presence_website ON public.visitor_presence(website_id, last_seen DESC);
CREATE INDEX idx_visitor_presence_session ON public.visitor_presence(session_id) WHERE session_id IS NOT NULL;

-- Create trigger for agent_presence updated_at
CREATE TRIGGER update_agent_presence_updated_at 
    BEFORE UPDATE ON public.agent_presence 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- Function to cleanup expired typing indicators
CREATE OR REPLACE FUNCTION cleanup_expired_typing_indicators()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.typing_indicators 
    WHERE expires_at < NOW() OR is_typing = false;
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Function to update agent presence
CREATE OR REPLACE FUNCTION update_agent_presence(
    p_user_id UUID,
    p_status agent_status DEFAULT NULL,
    p_metadata JSONB DEFAULT NULL
)
RETURNS public.agent_presence AS $$
DECLARE
    result public.agent_presence;
BEGIN
    INSERT INTO public.agent_presence (user_id, status, metadata)
    VALUES (p_user_id, COALESCE(p_status, 'online'), COALESCE(p_metadata, '{}'))
    ON CONFLICT (user_id) 
    DO UPDATE SET 
        status = COALESCE(p_status, agent_presence.status),
        last_seen = NOW(),
        metadata = COALESCE(p_metadata, agent_presence.metadata),
        updated_at = NOW()
    RETURNING * INTO result;
    
    RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to update visitor presence
CREATE OR REPLACE FUNCTION update_visitor_presence(
    p_visitor_id TEXT,
    p_website_id UUID,
    p_session_id UUID DEFAULT NULL,
    p_page_url TEXT DEFAULT NULL,
    p_user_agent TEXT DEFAULT NULL,
    p_ip_address INET DEFAULT NULL,
    p_metadata JSONB DEFAULT NULL
)
RETURNS public.visitor_presence AS $$
DECLARE
    result public.visitor_presence;
BEGIN
    INSERT INTO public.visitor_presence (
        visitor_id, website_id, session_id, page_url, 
        user_agent, ip_address, metadata
    )
    VALUES (
        p_visitor_id, p_website_id, p_session_id, p_page_url,
        p_user_agent, p_ip_address, COALESCE(p_metadata, '{}')
    )
    ON CONFLICT (visitor_id) 
    DO UPDATE SET 
        website_id = p_website_id,
        session_id = COALESCE(p_session_id, visitor_presence.session_id),
        page_url = COALESCE(p_page_url, visitor_presence.page_url),
        user_agent = COALESCE(p_user_agent, visitor_presence.user_agent),
        ip_address = COALESCE(p_ip_address, visitor_presence.ip_address),
        metadata = COALESCE(p_metadata, visitor_presence.metadata),
        last_seen = NOW()
    RETURNING * INTO result;
    
    RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Enable RLS on presence tables
ALTER TABLE public.agent_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.typing_indicators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visitor_presence ENABLE ROW LEVEL SECURITY;

-- RLS Policies for agent_presence
CREATE POLICY "Agents can view their own presence" ON public.agent_presence
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Agents can update their own presence" ON public.agent_presence
    FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Agents can view other agents' presence" ON public.agent_presence
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.agent_profiles 
            WHERE user_id = auth.uid()
        )
    );

-- RLS Policies for typing_indicators
CREATE POLICY "Users can view typing indicators for their sessions" ON public.typing_indicators
    FOR SELECT USING (
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid() 
                OR cs.agent_id = auth.uid()
                OR (auth.uid() IS NULL AND cs.visitor_id IS NOT NULL)
        )
    );

CREATE POLICY "Users can insert typing indicators for their sessions" ON public.typing_indicators
    FOR INSERT WITH CHECK (
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid() 
                OR cs.agent_id = auth.uid()
                OR (auth.uid() IS NULL AND cs.visitor_id IS NOT NULL)
        )
    );

CREATE POLICY "Users can update their own typing indicators" ON public.typing_indicators
    FOR UPDATE USING (
        (auth.uid() IS NOT NULL AND user_id = auth.uid()::TEXT) OR
        (auth.uid() IS NULL AND user_type = 'visitor')
    );

-- RLS Policies for visitor_presence
CREATE POLICY "Website owners can view visitor presence" ON public.visitor_presence
    FOR SELECT USING (
        website_id IN (
            SELECT id FROM public.websites 
            WHERE owner_id = auth.uid()
        )
    );

CREATE POLICY "Anonymous users can manage their own presence" ON public.visitor_presence
    FOR ALL USING (auth.uid() IS NULL);