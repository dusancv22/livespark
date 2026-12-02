-- Hotfix for agent_profiles infinite recursion in RLS policy
-- This fixes the critical issue preventing user signup/login

-- Drop the problematic RLS policy that causes infinite recursion
DROP POLICY IF EXISTS "Agents can view other agent profiles" ON public.agent_profiles;

-- Fix the UNIQUE constraint syntax on user_id column if needed
-- First, check if there are any constraint issues and fix them
ALTER TABLE public.agent_profiles DROP CONSTRAINT IF EXISTS agent_profiles_user_id_key;
ALTER TABLE public.agent_profiles ADD CONSTRAINT agent_profiles_user_id_unique UNIQUE (user_id);

-- Create a better RLS policy that doesn't cause infinite recursion
-- This policy allows users to see other agent profiles only if they themselves are authenticated
-- and exist as a user (without checking the agent_profiles table itself)
CREATE POLICY "Authenticated users can view agent profiles" ON public.agent_profiles
    FOR SELECT USING (
        auth.uid() IS NOT NULL AND (
            -- Users can always see their own profile
            auth.uid() = user_id OR
            -- Authenticated users can see other agent profiles
            auth.uid() IS NOT NULL
        )
    );

-- Ensure the trigger function handles edge cases properly
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    -- Only create profile if it doesn't already exist
    INSERT INTO public.agent_profiles (user_id, display_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1))
    )
    ON CONFLICT (user_id) DO NOTHING;
    
    RETURN NEW;
EXCEPTION
    WHEN OTHERS THEN
        -- Log the error but don't fail the user creation
        RAISE WARNING 'Failed to create agent profile for user %: %', NEW.id, SQLERRM;
        RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;