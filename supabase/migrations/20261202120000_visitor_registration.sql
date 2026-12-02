-- Visitor registration
--
-- Creates the schema the widget and dashboard already use but no earlier migration
-- created: the visitors table, chat_sessions.visitor_uuid and is_visitor_registered().
--
-- Identity: the widget signs each visitor in anonymously (Supabase anonymous sign-ins,
-- enabled in supabase/config.toml), so every visitor browser has its own auth.uid().
-- Row-level security uses it so a visitor can register and read back only their own
-- record, while agents can read the visitors who chat on websites they own or on
-- chats assigned to them.

-- 1. Visitors ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- The anonymous auth user (one per visitor browser) that owns this record
    auth_user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    email TEXT NOT NULL CHECK (
        char_length(email) <= 254
        AND email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    ),
    session_cookie TEXT UNIQUE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visitors_auth_user_id ON public.visitors(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_visitors_email ON public.visitors(email);

CREATE TRIGGER update_visitors_updated_at
    BEFORE UPDATE ON public.visitors
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. Link chat sessions to registered visitors -------------------------------------

ALTER TABLE public.chat_sessions
    ADD COLUMN IF NOT EXISTS visitor_uuid UUID REFERENCES public.visitors(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_chat_sessions_visitor_uuid ON public.chat_sessions(visitor_uuid);

-- 3. Row-level security for visitors -----------------------------------------------

-- Looks across chat_sessions and websites without triggering their RLS (avoids
-- policy recursion). Returns true when the current user owns the website, or is the
-- assigned agent, of at least one chat with this visitor.
CREATE OR REPLACE FUNCTION public.agent_can_see_visitor(p_visitor_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.chat_sessions s
        JOIN public.websites w ON w.id = s.website_id
        WHERE s.visitor_uuid = p_visitor_id
          AND (w.owner_id = (SELECT auth.uid()) OR s.agent_id = (SELECT auth.uid()))
    );
$$;

ALTER TABLE public.visitors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Visitors can register themselves" ON public.visitors
    FOR INSERT TO authenticated
    WITH CHECK (auth_user_id = (SELECT auth.uid()));

CREATE POLICY "Visitors can read their own record" ON public.visitors
    FOR SELECT TO authenticated
    USING (auth_user_id = (SELECT auth.uid()));

CREATE POLICY "Agents can read visitors who chat on their websites" ON public.visitors
    FOR SELECT TO authenticated
    USING (public.agent_can_see_visitor(id));

-- 4. is_visitor_registered(session_uuid) -------------------------------------------
-- Called by the widget after it creates a chat session: true when that session is
-- linked to a registered visitor owned by the caller.

CREATE OR REPLACE FUNCTION public.is_visitor_registered(session_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.chat_sessions s
        JOIN public.visitors v ON v.id = s.visitor_uuid
        WHERE s.id = session_uuid
          AND v.auth_user_id = (SELECT auth.uid())
    );
$$;

REVOKE ALL ON FUNCTION public.is_visitor_registered(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_visitor_registered(UUID) TO anon, authenticated;

-- 5. Anonymous visitors are not agents ---------------------------------------------
-- Same as the previous handle_new_user(), but skips anonymous sign-ins so visitors
-- never get an agent profile.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    IF COALESCE(NEW.is_anonymous, false) THEN
        RETURN NEW;
    END IF;

    BEGIN
        INSERT INTO public.agent_profiles (user_id, display_name)
        VALUES (
            NEW.id,
            COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1))
        )
        ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION
        WHEN OTHERS THEN
            -- Log the error but don't fail the user creation
            RAISE WARNING 'Failed to create agent profile for user %: %', NEW.id, SQLERRM;
    END;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
