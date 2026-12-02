-- LiveSpark Complete Database Setup
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/your-project-ref/sql/new

-- =====================================================
-- MIGRATION 1: Initial Schema
-- =====================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Create custom types
DO $$ BEGIN
    CREATE TYPE agent_status AS ENUM ('online', 'away', 'offline');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE chat_status AS ENUM ('waiting', 'active', 'closed');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE sender_type AS ENUM ('visitor', 'agent');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE message_type AS ENUM ('text', 'image', 'file');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create websites table
CREATE TABLE IF NOT EXISTS websites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  widget_config JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create agent_profiles table  
CREATE TABLE IF NOT EXISTS agent_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  status agent_status DEFAULT 'offline',
  max_concurrent_chats INTEGER DEFAULT 3,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create chat_sessions table
CREATE TABLE IF NOT EXISTS chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id UUID REFERENCES websites(id) ON DELETE CASCADE NOT NULL,
  visitor_id TEXT NOT NULL,
  agent_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  status chat_status DEFAULT 'waiting',
  visitor_info JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create chat_messages table
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES chat_sessions(id) ON DELETE CASCADE NOT NULL,
  sender_type sender_type NOT NULL,
  sender_id TEXT NOT NULL,
  content TEXT NOT NULL,
  message_type message_type DEFAULT 'text',
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at triggers
DO $$ BEGIN
CREATE TRIGGER update_websites_updated_at BEFORE UPDATE ON websites
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
CREATE TRIGGER update_agent_profiles_updated_at BEFORE UPDATE ON agent_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
CREATE TRIGGER update_chat_sessions_updated_at BEFORE UPDATE ON chat_sessions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create function to auto-create agent profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.agent_profiles (user_id, display_name)
  VALUES (
    new.id, 
    COALESCE(
      new.raw_user_meta_data->>'display_name',
      split_part(new.email, '@', 1)
    )
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for auto agent profile creation
DO $$ BEGIN
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Enable Row Level Security
ALTER TABLE websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- RLS Policies for websites
CREATE POLICY "Users can view their own websites" ON websites
  FOR SELECT USING (auth.uid() = owner_id);

CREATE POLICY "Users can create their own websites" ON websites
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users can update their own websites" ON websites
  FOR UPDATE USING (auth.uid() = owner_id);

CREATE POLICY "Users can delete their own websites" ON websites
  FOR DELETE USING (auth.uid() = owner_id);

-- RLS Policies for agent_profiles
CREATE POLICY "Profiles are viewable by everyone" ON agent_profiles
  FOR SELECT USING (true);

CREATE POLICY "Users can update their own profile" ON agent_profiles
  FOR UPDATE USING (auth.uid() = user_id);

-- RLS Policies for chat_sessions
CREATE POLICY "Agents can view sessions for their websites" ON chat_sessions
  FOR SELECT USING (
    website_id IN (
      SELECT id FROM websites WHERE owner_id = auth.uid()
    ) OR agent_id = auth.uid()
  );

CREATE POLICY "Anyone can create a session" ON chat_sessions
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Agents can update sessions they own or are assigned to" ON chat_sessions
  FOR UPDATE USING (
    website_id IN (
      SELECT id FROM websites WHERE owner_id = auth.uid()
    ) OR agent_id = auth.uid()
  );

-- RLS Policies for chat_messages
CREATE POLICY "Anyone can view messages in accessible sessions" ON chat_messages
  FOR SELECT USING (
    session_id IN (
      SELECT id FROM chat_sessions 
      WHERE website_id IN (
        SELECT id FROM websites WHERE owner_id = auth.uid()
      ) OR agent_id = auth.uid()
    ) OR sender_id = auth.uid()::text
  );

CREATE POLICY "Anyone can create messages in accessible sessions" ON chat_messages
  FOR INSERT WITH CHECK (true);

-- =====================================================
-- MIGRATION 2: Performance Indexes
-- =====================================================

-- Indexes for websites
CREATE INDEX IF NOT EXISTS idx_websites_owner_id ON websites(owner_id);
CREATE INDEX IF NOT EXISTS idx_websites_domain ON websites(domain);

-- Indexes for agent_profiles
CREATE INDEX IF NOT EXISTS idx_agent_profiles_user_id ON agent_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_profiles_status ON agent_profiles(status);

-- Indexes for chat_sessions
CREATE INDEX IF NOT EXISTS idx_chat_sessions_website_id ON chat_sessions(website_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_agent_id ON chat_sessions(agent_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_visitor_id ON chat_sessions(visitor_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_status ON chat_sessions(status);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_created_at ON chat_sessions(created_at DESC);

-- Indexes for chat_messages
CREATE INDEX IF NOT EXISTS idx_chat_messages_session_id ON chat_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON chat_messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON chat_messages(sender_type, sender_id);

-- Composite indexes for common queries
CREATE INDEX IF NOT EXISTS idx_sessions_website_status ON chat_sessions(website_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_agent_status ON chat_sessions(agent_id, status);

-- =====================================================
-- SEED DATA: Create sample data for testing
-- =====================================================

-- Get the most recent user (the one who just signed up)
DO $$
DECLARE
    v_user_id uuid;
    v_website_id uuid;
    v_session_id uuid;
BEGIN
    -- Get the most recent user from agent_profiles
    SELECT user_id INTO v_user_id
    FROM agent_profiles
    ORDER BY created_at DESC
    LIMIT 1;
    
    IF v_user_id IS NULL THEN
        -- Get any user from auth.users
        SELECT id INTO v_user_id
        FROM auth.users
        LIMIT 1;
    END IF;
    
    IF v_user_id IS NOT NULL THEN
        -- Check if user already has a website
        SELECT id INTO v_website_id
        FROM websites
        WHERE owner_id = v_user_id
        LIMIT 1;
        
        IF v_website_id IS NULL THEN
            -- Create a default website for this user
            INSERT INTO websites (id, name, domain, owner_id, widget_config)
            VALUES (
                gen_random_uuid(),
                'My First Website',
                'example.com',
                v_user_id,
                jsonb_build_object(
                    'theme', 'light',
                    'position', 'bottom-right',
                    'primaryColor', '#3B82F6',
                    'welcomeMessage', 'Hi! How can we help you today?',
                    'offlineMessage', 'We''re currently offline. Please leave a message.'
                )
            )
            RETURNING id INTO v_website_id;
            
            -- Create sample chat sessions
            -- Session 1: Active conversation
            INSERT INTO chat_sessions (id, website_id, visitor_id, agent_id, status, visitor_info)
            VALUES (
                gen_random_uuid(),
                v_website_id,
                'visitor_001',
                v_user_id,
                'active',
                jsonb_build_object(
                    'name', 'John Doe',
                    'email', 'john@example.com'
                )
            )
            RETURNING id INTO v_session_id;
            
            -- Add messages to active session
            INSERT INTO chat_messages (session_id, sender_type, sender_id, content)
            VALUES 
                (v_session_id, 'visitor', 'visitor_001', 'Hello, I need help with my order'),
                (v_session_id, 'agent', v_user_id::text, 'Hi John! I''d be happy to help.');
            
            -- Session 2: Waiting for agent
            INSERT INTO chat_sessions (website_id, visitor_id, status, visitor_info)
            VALUES (
                v_website_id,
                'visitor_002', 
                'waiting',
                jsonb_build_object(
                    'name', 'Sarah Smith',
                    'email', 'sarah@example.com'
                )
            );
            
            -- Update agent status to online
            UPDATE agent_profiles 
            SET status = 'online' 
            WHERE user_id = v_user_id;
        END IF;
    END IF;
END $$;

-- Success message
SELECT 'Database setup complete! Tables created and seed data added.' as message;