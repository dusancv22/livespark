-- ============================================================================
-- LiveSpark Database Setup - Consolidated Migration Script
-- ============================================================================
-- Run this script in your Supabase SQL Editor to set up the complete database
-- Navigate to: https://supabase.com/dashboard/project/your-project-ref/sql/new
-- Copy and paste this entire script, then click "Run"

-- Create extension for UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create custom types
CREATE TYPE chat_status AS ENUM ('waiting', 'active', 'closed');
CREATE TYPE message_type AS ENUM ('text', 'image', 'file');
CREATE TYPE sender_type AS ENUM ('visitor', 'agent');
CREATE TYPE agent_status AS ENUM ('online', 'away', 'offline');

-- Create websites table
CREATE TABLE public.websites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    domain TEXT NOT NULL,
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    widget_config JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create agent_profiles table
CREATE TABLE public.agent_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
    display_name TEXT NOT NULL,
    avatar_url TEXT,
    status agent_status DEFAULT 'offline',
    max_concurrent_chats INTEGER DEFAULT 3 CHECK (max_concurrent_chats > 0),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create chat_sessions table
CREATE TABLE public.chat_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
    visitor_id TEXT NOT NULL, -- Anonymous visitor identifier
    agent_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    status chat_status DEFAULT 'waiting',
    visitor_info JSONB DEFAULT '{}',
    started_at TIMESTAMPTZ DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create chat_messages table
CREATE TABLE public.chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
    sender_type sender_type NOT NULL,
    sender_id TEXT NOT NULL, -- visitor_id for visitors, user_id for agents
    content TEXT NOT NULL,
    message_type message_type DEFAULT 'text',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE public.websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Websites policies
CREATE POLICY "Users can view their own websites" ON public.websites
    FOR SELECT USING (owner_id = auth.uid());

CREATE POLICY "Users can insert their own websites" ON public.websites
    FOR INSERT WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Users can update their own websites" ON public.websites
    FOR UPDATE USING (owner_id = auth.uid());

CREATE POLICY "Users can delete their own websites" ON public.websites
    FOR DELETE USING (owner_id = auth.uid());

-- Agent profiles policies
CREATE POLICY "Agents can view their own profile" ON public.agent_profiles
    FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "Agents can insert their own profile" ON public.agent_profiles
    FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "Agents can update their own profile" ON public.agent_profiles
    FOR UPDATE USING (user_id = auth.uid());

-- Chat sessions policies
CREATE POLICY "Agents can view sessions for their websites" ON public.chat_sessions
    FOR SELECT USING (
        website_id IN (
            SELECT id FROM public.websites WHERE owner_id = auth.uid()
        )
    );

CREATE POLICY "Agents can insert sessions for their websites" ON public.chat_sessions
    FOR INSERT WITH CHECK (
        website_id IN (
            SELECT id FROM public.websites WHERE owner_id = auth.uid()
        )
    );

CREATE POLICY "Agents can update sessions for their websites" ON public.chat_sessions
    FOR UPDATE USING (
        website_id IN (
            SELECT id FROM public.websites WHERE owner_id = auth.uid()
        )
    );

-- Chat messages policies
CREATE POLICY "Agents can view messages in their website sessions" ON public.chat_messages
    FOR SELECT USING (
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid()
        )
    );

CREATE POLICY "Agents can insert messages in their website sessions" ON public.chat_messages
    FOR INSERT WITH CHECK (
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid()
        )
    );

-- ============================================================================
-- PERFORMANCE INDEXES
-- ============================================================================

-- Websites indexes
CREATE INDEX idx_websites_owner_id ON public.websites(owner_id);
CREATE INDEX idx_websites_domain ON public.websites(domain);

-- Agent profiles indexes
CREATE INDEX idx_agent_profiles_user_id ON public.agent_profiles(user_id);
CREATE INDEX idx_agent_profiles_status ON public.agent_profiles(status);

-- Chat sessions indexes
CREATE INDEX idx_chat_sessions_website_id ON public.chat_sessions(website_id);
CREATE INDEX idx_chat_sessions_agent_id ON public.chat_sessions(agent_id);
CREATE INDEX idx_chat_sessions_status ON public.chat_sessions(status);
CREATE INDEX idx_chat_sessions_created_at ON public.chat_sessions(created_at);
CREATE INDEX idx_chat_sessions_updated_at ON public.chat_sessions(updated_at);

-- Chat messages indexes
CREATE INDEX idx_chat_messages_session_id ON public.chat_messages(session_id);
CREATE INDEX idx_chat_messages_created_at ON public.chat_messages(created_at);
CREATE INDEX idx_chat_messages_sender ON public.chat_messages(sender_type, sender_id);

-- ============================================================================
-- REALTIME SETUP
-- ============================================================================

-- Enable realtime for tables that need live updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_profiles;

-- ============================================================================
-- FUNCTIONS AND TRIGGERS
-- ============================================================================

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply update_updated_at trigger to relevant tables
CREATE TRIGGER update_websites_updated_at
    BEFORE UPDATE ON public.websites
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_agent_profiles_updated_at
    BEFORE UPDATE ON public.agent_profiles
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_chat_sessions_updated_at
    BEFORE UPDATE ON public.chat_sessions
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Function to automatically create agent profile when user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.agent_profiles (user_id, display_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'display_name', NEW.email, 'Agent')
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create agent profile on user signup
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- STORAGE SETUP (for file uploads)
-- ============================================================================

-- Create storage bucket for chat attachments
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'chat-attachments',
    'chat-attachments',
    false,
    10485760, -- 10MB limit
    ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf', 'text/plain']
)
ON CONFLICT (id) DO NOTHING;

-- Storage policy for chat attachments
CREATE POLICY "Authenticated users can upload chat attachments" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'chat-attachments');

CREATE POLICY "Authenticated users can view chat attachments" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'chat-attachments');

-- ============================================================================
-- COMPLETION MESSAGE
-- ============================================================================

-- If you see this message in the results, the migration was successful!
SELECT 'LiveSpark database setup completed successfully! 🎉' AS status;