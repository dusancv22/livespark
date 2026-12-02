-- Simple rollback migration to clean up database state
-- This removes problematic changes and restores clean RLS policies

-- Remove any policies that might have been added during realtime fixes
DROP POLICY IF EXISTS "Enable realtime for anonymous users on sessions" ON public.chat_sessions;
DROP POLICY IF EXISTS "Enable realtime for anonymous users on messages" ON public.chat_messages;
DROP POLICY IF EXISTS "Anonymous users can update sessions" ON public.chat_sessions;
DROP POLICY IF EXISTS "Authenticated users can view all messages" ON public.chat_messages;
DROP POLICY IF EXISTS "Authenticated users can view all sessions" ON public.chat_sessions;
DROP POLICY IF EXISTS "Anonymous users can view sessions" ON public.chat_sessions;
DROP POLICY IF EXISTS "Anonymous users can view messages" ON public.chat_messages;

-- Remove any functions that might have been created
DROP FUNCTION IF EXISTS public.validate_session_access(UUID);
DROP FUNCTION IF EXISTS public.get_session_messages(UUID);
DROP FUNCTION IF EXISTS public.get_active_sessions();

-- Remove any visitors table if it was created
DROP TABLE IF EXISTS public.visitors CASCADE;

-- Clean up migration tracking for the reverted migrations
-- This ensures the database knows these migrations have been undone
DELETE FROM supabase_migrations.schema_migrations 
WHERE version > '20250811231604' AND version < '20250814151000';

-- Add comment explaining the reset
COMMENT ON SCHEMA public IS 'Schema reset to clean state after realtime fix rollback';