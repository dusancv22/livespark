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
    user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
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
    sender_id TEXT NOT NULL, -- User ID for agents, visitor ID for visitors
    content TEXT NOT NULL,
    message_type message_type DEFAULT 'text',
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX idx_websites_owner_id ON public.websites(owner_id);
CREATE INDEX idx_websites_domain ON public.websites(domain);
CREATE INDEX idx_agent_profiles_user_id ON public.agent_profiles(user_id);
CREATE INDEX idx_agent_profiles_status ON public.agent_profiles(status);
CREATE INDEX idx_chat_sessions_website_id ON public.chat_sessions(website_id);
CREATE INDEX idx_chat_sessions_agent_id ON public.chat_sessions(agent_id);
CREATE INDEX idx_chat_sessions_status ON public.chat_sessions(status);
CREATE INDEX idx_chat_sessions_created_at ON public.chat_sessions(created_at);
CREATE INDEX idx_chat_messages_session_id ON public.chat_messages(session_id);
CREATE INDEX idx_chat_messages_created_at ON public.chat_messages(created_at);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers to automatically update updated_at
CREATE TRIGGER update_websites_updated_at 
    BEFORE UPDATE ON public.websites 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_agent_profiles_updated_at 
    BEFORE UPDATE ON public.agent_profiles 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_chat_sessions_updated_at 
    BEFORE UPDATE ON public.chat_sessions 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column();

-- Enable Row Level Security on all tables
ALTER TABLE public.websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- RLS Policies for websites
CREATE POLICY "Users can view their own websites" ON public.websites
    FOR SELECT USING (auth.uid() = owner_id);

CREATE POLICY "Users can insert their own websites" ON public.websites
    FOR INSERT WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update their own websites" ON public.websites
    FOR UPDATE USING (auth.uid() = owner_id);

CREATE POLICY "Users can delete their own websites" ON public.websites
    FOR DELETE USING (auth.uid() = owner_id);

-- RLS Policies for agent_profiles
CREATE POLICY "Users can view their own profile" ON public.agent_profiles
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own profile" ON public.agent_profiles
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own profile" ON public.agent_profiles
    FOR UPDATE USING (auth.uid() = user_id);

-- Note: This policy was removed due to infinite recursion
-- Replaced in hotfix migration 20250811231140_hotfix_agent_profiles_rls.sql

-- RLS Policies for chat_sessions
CREATE POLICY "Agents can view sessions for their websites" ON public.chat_sessions
    FOR SELECT USING (
        website_id IN (
            SELECT id FROM public.websites 
            WHERE owner_id = auth.uid()
        ) OR
        agent_id = auth.uid()
    );

CREATE POLICY "Agents can update sessions for their websites" ON public.chat_sessions
    FOR UPDATE USING (
        website_id IN (
            SELECT id FROM public.websites 
            WHERE owner_id = auth.uid()
        ) OR
        agent_id = auth.uid()
    );

CREATE POLICY "Anonymous users can create sessions" ON public.chat_sessions
    FOR INSERT WITH CHECK (true);

-- Allow anonymous users to view sessions (needed for realtime subscriptions)
CREATE POLICY "Anonymous users can view sessions" ON public.chat_sessions
    FOR SELECT USING (
        auth.uid() IS NULL OR 
        website_id IN (
            SELECT id FROM public.websites 
            WHERE owner_id = auth.uid()
        ) OR
        agent_id = auth.uid()
    );

-- RLS Policies for chat_messages
CREATE POLICY "Agents can view messages for their sessions" ON public.chat_messages
    FOR SELECT USING (
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid() OR cs.agent_id = auth.uid()
        )
    );

-- Allow anonymous users to view messages (needed for realtime subscriptions)
CREATE POLICY "Anonymous users can view messages" ON public.chat_messages
    FOR SELECT USING (
        auth.uid() IS NULL OR 
        session_id IN (
            SELECT cs.id FROM public.chat_sessions cs
            JOIN public.websites w ON cs.website_id = w.id
            WHERE w.owner_id = auth.uid() OR cs.agent_id = auth.uid()
        )
    );

CREATE POLICY "Users can insert messages in active sessions" ON public.chat_messages
    FOR INSERT WITH CHECK (
        session_id IN (
            SELECT id FROM public.chat_sessions 
            WHERE status IN ('waiting', 'active')
        )
    );

-- Create function to automatically create agent profile on user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.agent_profiles (user_id, display_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1))
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger to automatically create agent profile
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();