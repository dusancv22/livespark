-- Fix Dashboard 404 Errors - Seed Data Script
-- This script creates necessary data for the dashboard to work properly
-- Run this in your Supabase SQL Editor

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
        RAISE NOTICE 'No users found in agent_profiles';
        RETURN;
    END IF;
    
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
    
    RAISE NOTICE 'Created website with ID: %', v_website_id;
    
    -- Create sample chat sessions
    -- Session 1: Active conversation
    INSERT INTO chat_sessions (id, website_id, visitor_id, agent_id, status, visitor_info, created_at, updated_at)
    VALUES (
        gen_random_uuid(),
        v_website_id,
        'visitor_' || substr(md5(random()::text), 1, 8),
        v_user_id,
        'active',
        jsonb_build_object(
            'name', 'John Doe',
            'email', 'john@example.com',
            'userAgent', 'Mozilla/5.0',
            'location', 'New York, USA'
        ),
        NOW() - INTERVAL '30 minutes',
        NOW() - INTERVAL '2 minutes'
    )
    RETURNING id INTO v_session_id;
    
    -- Add messages to the active session
    INSERT INTO chat_messages (session_id, sender_type, sender_id, content, message_type, created_at)
    VALUES 
        (v_session_id, 'visitor', 'visitor_1', 'Hello, I need help with my order', 'text', NOW() - INTERVAL '30 minutes'),
        (v_session_id, 'agent', v_user_id::text, 'Hi John! I''d be happy to help. What''s your order number?', 'text', NOW() - INTERVAL '28 minutes'),
        (v_session_id, 'visitor', 'visitor_1', 'It''s ORDER-12345', 'text', NOW() - INTERVAL '25 minutes'),
        (v_session_id, 'agent', v_user_id::text, 'Let me look that up for you...', 'text', NOW() - INTERVAL '24 minutes'),
        (v_session_id, 'visitor', 'visitor_1', 'Thank you!', 'text', NOW() - INTERVAL '2 minutes');
    
    -- Session 2: Waiting for agent
    INSERT INTO chat_sessions (id, website_id, visitor_id, agent_id, status, visitor_info, created_at, updated_at)
    VALUES (
        gen_random_uuid(),
        v_website_id,
        'visitor_' || substr(md5(random()::text), 1, 8),
        NULL,
        'waiting',
        jsonb_build_object(
            'name', 'Sarah Smith',
            'email', 'sarah@example.com',
            'userAgent', 'Mozilla/5.0',
            'location', 'Los Angeles, USA'
        ),
        NOW() - INTERVAL '5 minutes',
        NOW() - INTERVAL '5 minutes'
    )
    RETURNING id INTO v_session_id;
    
    -- Add initial message from visitor
    INSERT INTO chat_messages (session_id, sender_type, sender_id, content, message_type, created_at)
    VALUES 
        (v_session_id, 'visitor', 'visitor_2', 'Is anyone available? I have a question about pricing.', 'text', NOW() - INTERVAL '5 minutes');
    
    -- Session 3: Closed conversation
    INSERT INTO chat_sessions (id, website_id, visitor_id, agent_id, status, visitor_info, created_at, updated_at)
    VALUES (
        gen_random_uuid(),
        v_website_id,
        'visitor_' || substr(md5(random()::text), 1, 8),
        v_user_id,
        'closed',
        jsonb_build_object(
            'name', 'Mike Johnson',
            'email', 'mike@example.com',
            'userAgent', 'Mozilla/5.0',
            'location', 'Chicago, USA'
        ),
        NOW() - INTERVAL '2 hours',
        NOW() - INTERVAL '1 hour'
    )
    RETURNING id INTO v_session_id;
    
    -- Add messages to the closed session
    INSERT INTO chat_messages (session_id, sender_type, sender_id, content, message_type, created_at)
    VALUES 
        (v_session_id, 'visitor', 'visitor_3', 'Quick question about shipping times', 'text', NOW() - INTERVAL '2 hours'),
        (v_session_id, 'agent', v_user_id::text, 'Standard shipping takes 3-5 business days', 'text', NOW() - INTERVAL '1 hour 55 minutes'),
        (v_session_id, 'visitor', 'visitor_3', 'Perfect, thanks!', 'text', NOW() - INTERVAL '1 hour 50 minutes'),
        (v_session_id, 'agent', v_user_id::text, 'You''re welcome! Have a great day!', 'text', NOW() - INTERVAL '1 hour 45 minutes');
    
    -- Update agent status to online
    UPDATE agent_profiles 
    SET status = 'online' 
    WHERE user_id = v_user_id;
    
    RAISE NOTICE 'Successfully created seed data for user: %', v_user_id;
    
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Error creating seed data: %', SQLERRM;
        RAISE;
END $$;