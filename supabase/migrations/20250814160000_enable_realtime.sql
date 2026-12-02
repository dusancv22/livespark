-- Enable realtime for LiveSpark chat tables
-- This migration adds the chat tables to the supabase_realtime publication
-- and configures them for optimal real-time performance

-- Add tables to the realtime publication (if not already added)
-- This is CRITICAL for real-time subscriptions to work
DO $$
BEGIN
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_sessions;
    EXCEPTION 
        WHEN duplicate_object THEN
            -- Table already in publication, continue
            NULL;
    END;
    
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
    EXCEPTION 
        WHEN duplicate_object THEN
            -- Table already in publication, continue
            NULL;
    END;
END $$;

-- Set REPLICA IDENTITY FULL for better real-time performance
-- This ensures all column values are included in the real-time payload
ALTER TABLE public.chat_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;

-- Create proper RLS policies for authenticated users to access real-time data
-- These policies are required for the dashboard to receive real-time updates

-- Policy: Authenticated users can view all chat sessions
-- This allows the dashboard to subscribe to all session changes
DROP POLICY IF EXISTS "Authenticated users can view all sessions for realtime" ON public.chat_sessions;
CREATE POLICY "Authenticated users can view all sessions for realtime" ON public.chat_sessions
    FOR SELECT USING (
        auth.role() = 'authenticated'
    );

-- Policy: Authenticated users can view all chat messages  
-- This allows the dashboard to subscribe to all message changes
DROP POLICY IF EXISTS "Authenticated users can view all messages for realtime" ON public.chat_messages;
CREATE POLICY "Authenticated users can view all messages for realtime" ON public.chat_messages
    FOR SELECT USING (
        auth.role() = 'authenticated'
    );

-- Policy: Allow anonymous users to update sessions (for visitor info updates)
-- This allows widgets to update session information like visitor_info
DROP POLICY IF EXISTS "Anonymous users can update sessions for realtime" ON public.chat_sessions;
CREATE POLICY "Anonymous users can update sessions for realtime" ON public.chat_sessions
    FOR UPDATE USING (
        auth.role() IS NULL OR auth.role() = 'authenticated'
    );

-- Add helpful comments to track realtime configuration
COMMENT ON PUBLICATION supabase_realtime IS 'Includes chat_sessions and chat_messages tables for real-time updates';
COMMENT ON TABLE public.chat_sessions IS 'Configured for real-time with REPLICA IDENTITY FULL';
COMMENT ON TABLE public.chat_messages IS 'Configured for real-time with REPLICA IDENTITY FULL';

-- Log the changes for debugging
-- When this migration runs, it will enable real-time subscriptions
-- Dashboard subscriptions should start working immediately after this migration