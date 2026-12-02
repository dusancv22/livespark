-- Chat access per website
--
-- Replaces the policies that let any signed-in user read every chat, and let anyone
-- create sessions, post messages or update sessions without an ownership check.
--
-- Access model (no membership table exists, so this uses the existing links):
--   * An agent can read and update the chat sessions and messages of websites they own
--     (websites.owner_id), plus any chat assigned to them (chat_sessions.agent_id).
--     A new account sees nothing until it owns a website or is assigned a chat.
--   * A visitor is an anonymous Supabase user (see 20261202120000_visitor_registration).
--     A visitor can start chats as their own registered visitor, read only their own
--     chats and messages, and post messages only into their own open chats.
--     Visitors cannot update sessions.
--   * The plain anon key (no sign-in) has no access to chats at all.
-- Realtime evaluates these SELECT policies per subscriber, so the dashboard only
-- receives changes for its own websites and the widget only for its own chat.

-- 1. Helpers --------------------------------------------------------------------------
-- SECURITY DEFINER so policies can look across tables without recursing through
-- other tables' row-level security. Each one only answers a yes/no question about
-- the current user.

CREATE OR REPLACE FUNCTION public.owns_website(p_website_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.websites w
        WHERE w.id = p_website_id AND w.owner_id = (SELECT auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION public.owns_visitor(p_visitor_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.visitors v
        WHERE v.id = p_visitor_id AND v.auth_user_id = (SELECT auth.uid())
    );
$$;

-- True when the current user owns the session's website or is its assigned agent
CREATE OR REPLACE FUNCTION public.is_session_agent(p_session_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.chat_sessions s
        JOIN public.websites w ON w.id = s.website_id
        WHERE s.id = p_session_id
          AND (w.owner_id = (SELECT auth.uid()) OR s.agent_id = (SELECT auth.uid()))
    );
$$;

-- True when the session belongs to a visitor owned by the current user.
-- p_open_only limits it to sessions that are still waiting or active.
CREATE OR REPLACE FUNCTION public.is_session_visitor(p_session_id UUID, p_open_only BOOLEAN DEFAULT false)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.chat_sessions s
        JOIN public.visitors v ON v.id = s.visitor_uuid
        WHERE s.id = p_session_id
          AND v.auth_user_id = (SELECT auth.uid())
          AND (NOT p_open_only OR s.status IN ('waiting', 'active'))
    );
$$;

-- 2. Remove the old chat policies -------------------------------------------------------

DROP POLICY IF EXISTS "Anonymous users can create sessions" ON public.chat_sessions;
DROP POLICY IF EXISTS "Agents can view sessions for their websites" ON public.chat_sessions;
DROP POLICY IF EXISTS "Agents can update sessions for their websites" ON public.chat_sessions;
DROP POLICY IF EXISTS "Authenticated users can view all sessions for realtime" ON public.chat_sessions;
DROP POLICY IF EXISTS "Anonymous users can update sessions for realtime" ON public.chat_sessions;

DROP POLICY IF EXISTS "Users can insert messages in active sessions" ON public.chat_messages;
DROP POLICY IF EXISTS "Agents can view messages for their sessions" ON public.chat_messages;
DROP POLICY IF EXISTS "Authenticated users can view all messages for realtime" ON public.chat_messages;

-- 3. Chat sessions ----------------------------------------------------------------------

CREATE POLICY "Agents can read chats on their websites" ON public.chat_sessions
    FOR SELECT TO authenticated
    USING (public.owns_website(website_id) OR agent_id = (SELECT auth.uid()));

CREATE POLICY "Agents can update chats on their websites" ON public.chat_sessions
    FOR UPDATE TO authenticated
    USING (public.owns_website(website_id) OR agent_id = (SELECT auth.uid()))
    WITH CHECK (public.owns_website(website_id) OR agent_id = (SELECT auth.uid()));

-- Policies cannot compare old and new values, so limit which columns can change at all:
-- agents may accept, assign, close and touch a chat, but never move it to another
-- website or relink it to another visitor.
REVOKE UPDATE ON TABLE public.chat_sessions FROM anon, authenticated;
GRANT UPDATE (status, agent_id, ended_at, updated_at) ON public.chat_sessions TO authenticated;

CREATE POLICY "Visitors can start their own chats" ON public.chat_sessions
    FOR INSERT TO authenticated
    WITH CHECK (
        visitor_uuid IS NOT NULL
        AND public.owns_visitor(visitor_uuid)
        AND agent_id IS NULL
        AND status = 'waiting'
    );

CREATE POLICY "Visitors can read their own chats" ON public.chat_sessions
    FOR SELECT TO authenticated
    USING (visitor_uuid IS NOT NULL AND public.owns_visitor(visitor_uuid));

-- 4. Chat messages ----------------------------------------------------------------------

CREATE POLICY "Agents can read messages on their websites" ON public.chat_messages
    FOR SELECT TO authenticated
    USING (public.is_session_agent(session_id));

CREATE POLICY "Agents can send messages on their websites" ON public.chat_messages
    FOR INSERT TO authenticated
    WITH CHECK (
        sender_type = 'agent'
        AND sender_id = (SELECT auth.uid())::text
        AND public.is_session_agent(session_id)
    );

CREATE POLICY "Visitors can read messages in their own chats" ON public.chat_messages
    FOR SELECT TO authenticated
    USING (public.is_session_visitor(session_id));

CREATE POLICY "Visitors can send messages in their own open chats" ON public.chat_messages
    FOR INSERT TO authenticated
    WITH CHECK (
        sender_type = 'visitor'
        AND public.is_session_visitor(session_id, true)
    );

-- 5. Keep sessions ordered by latest activity ---------------------------------------------
-- The widget used to bump chat_sessions.updated_at itself, which needed a broad
-- update policy. A trigger on new messages does it instead.

CREATE OR REPLACE FUNCTION public.touch_chat_session()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    UPDATE public.chat_sessions SET updated_at = NOW() WHERE id = NEW.session_id;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_chat_session_on_message ON public.chat_messages;
CREATE TRIGGER touch_chat_session_on_message
    AFTER INSERT ON public.chat_messages
    FOR EACH ROW EXECUTE FUNCTION public.touch_chat_session();

-- 6. Offline-message bookkeeping runs as the system, not as the visitor -------------------
-- handle_offline_message() (trigger on new visitor messages) queues the message when the
-- assigned agent is offline. It ran with the visitor's privileges, so its insert into
-- offline_messages was refused by row-level security and the visitor's message failed with
-- it. Run it as its owner; search_path is pinned because the body uses unqualified names.

ALTER FUNCTION public.handle_offline_message() SECURITY DEFINER SET search_path = public, pg_temp;

-- 7. Harden handle_new_user() -------------------------------------------------------------
-- Same behaviour as in 20261202120000_visitor_registration, with an empty search_path
-- like the other SECURITY DEFINER functions (all names are schema-qualified).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF COALESCE(NEW.is_anonymous, false) THEN
        RETURN NEW;
    END IF;

    BEGIN
        INSERT INTO public.agent_profiles (user_id, display_name)
        VALUES (
            NEW.id,
            COALESCE(NEW.raw_user_meta_data->>'display_name', pg_catalog.split_part(NEW.email, '@', 1))
        )
        ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION
        WHEN OTHERS THEN
            -- Log the error but don't fail the user creation
            RAISE WARNING 'Failed to create agent profile for user %: %', NEW.id, SQLERRM;
    END;

    RETURN NEW;
END;
$$;
