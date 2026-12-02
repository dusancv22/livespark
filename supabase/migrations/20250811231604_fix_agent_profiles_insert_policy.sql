-- Fix INSERT policy for agent_profiles to allow profile creation during signup
-- The trigger function needs to be able to insert profiles regardless of authentication state

-- Drop the existing INSERT policy that might be too restrictive
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.agent_profiles;

-- Create a new INSERT policy that allows profile creation during signup
-- This policy allows:
-- 1. Authenticated users to create their own profile
-- 2. The trigger function (running as SECURITY DEFINER) to create profiles during signup
CREATE POLICY "Allow profile creation during signup" ON public.agent_profiles
    FOR INSERT WITH CHECK (
        -- Allow if user is authenticated and creating their own profile
        (auth.uid() IS NOT NULL AND auth.uid() = user_id) OR
        -- Allow if this is being called by the trigger function (no auth context)
        auth.uid() IS NULL
    );

-- Also ensure the trigger function has the necessary permissions
-- Grant necessary permissions to ensure the trigger can create profiles
GRANT INSERT ON public.agent_profiles TO authenticated;
GRANT INSERT ON public.agent_profiles TO anon;

-- Update the trigger function to handle the user creation more robustly
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    -- Create the agent profile for the new user
    -- This will work because the function is SECURITY DEFINER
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