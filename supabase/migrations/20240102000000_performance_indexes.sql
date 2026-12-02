-- Additional performance indexes for LiveSpark
-- Optimized for real-time chat performance

-- Composite indexes for complex queries
CREATE INDEX idx_chat_sessions_website_status ON public.chat_sessions(website_id, status);
CREATE INDEX idx_chat_sessions_agent_status ON public.chat_sessions(agent_id, status) WHERE agent_id IS NOT NULL;
CREATE INDEX idx_chat_messages_session_created ON public.chat_messages(session_id, created_at DESC);

-- Indexes for visitor tracking
CREATE INDEX idx_chat_sessions_visitor_website ON public.chat_sessions(visitor_id, website_id);
CREATE INDEX idx_chat_sessions_started_at ON public.chat_sessions(started_at DESC);

-- Partial indexes for active sessions (better performance)
CREATE INDEX idx_chat_sessions_active_status ON public.chat_sessions(website_id, created_at DESC) 
    WHERE status IN ('waiting', 'active');

-- Index for agent workload queries
CREATE INDEX idx_chat_sessions_agent_active ON public.chat_sessions(agent_id, created_at DESC) 
    WHERE status = 'active' AND agent_id IS NOT NULL;

-- Index for message search and pagination
CREATE INDEX idx_chat_messages_content_search ON public.chat_messages USING gin(to_tsvector('english', content));

-- Index for real-time subscriptions (removed partial index due to immutability requirement)
CREATE INDEX idx_chat_messages_session_recent ON public.chat_messages(session_id, created_at DESC);

-- Analyze tables to update statistics
ANALYZE public.websites;
ANALYZE public.agent_profiles;
ANALYZE public.chat_sessions;
ANALYZE public.chat_messages;