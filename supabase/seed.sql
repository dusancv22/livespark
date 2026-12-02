-- LiveSpark Seed Data
-- Sample data for development and testing

-- Demo agent accounts (invented people) so the dashboard works right after `supabase db reset`.
-- All three use the password "password123". Local development only: never run this seed in production.
INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
SELECT
    '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
    extensions.crypt('password123', extensions.gen_salt('bf')), NOW(),
    '{"provider": "email", "providers": ["email"]}', jsonb_build_object('display_name', u.display_name),
    NOW() - INTERVAL '7 days', NOW(),
    '', '', '', '', '', '', '', ''
FROM (VALUES
    ('22222222-2222-2222-2222-222222222222'::uuid, 'john.smith@example.com', 'John Smith'),
    ('44444444-4444-4444-4444-444444444444'::uuid, 'sarah.johnson@example.com', 'Sarah Johnson'),
    ('99999999-9999-9999-9999-999999999999'::uuid, 'mike.wilson@example.com', 'Mike Wilson')
) AS u(id, email, display_name);

-- Email identities, required for password sign-in
INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
SELECT u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', NOW(), NOW(), NOW()
FROM auth.users u
WHERE u.id IN ('22222222-2222-2222-2222-222222222222', '44444444-4444-4444-4444-444444444444', '99999999-9999-9999-9999-999999999999');

-- The on_auth_user_created trigger has already created basic agent profiles; the detailed demo profiles below replace them
DELETE FROM public.agent_profiles WHERE user_id IN ('22222222-2222-2222-2222-222222222222', '44444444-4444-4444-4444-444444444444', '99999999-9999-9999-9999-999999999999');

-- Sample websites
INSERT INTO public.websites (id, name, domain, owner_id, widget_config, created_at, updated_at) VALUES
    ('11111111-1111-1111-1111-111111111111', 'Acme Corp Website', 'acme.com', '22222222-2222-2222-2222-222222222222', 
     '{"theme": "modern", "color": "#2563eb", "position": "bottom-right", "greeting": "Hi! How can we help you today?"}',
     NOW() - INTERVAL '7 days', NOW() - INTERVAL '1 day'),
    
    ('33333333-3333-3333-3333-333333333333', 'Tech Startup Landing', 'techstartup.io', '44444444-4444-4444-4444-444444444444',
     '{"theme": "minimal", "color": "#10b981", "position": "bottom-left", "greeting": "Welcome! Need any assistance?"}',
     NOW() - INTERVAL '5 days', NOW() - INTERVAL '2 hours'),
     
    ('55555555-5555-5555-5555-555555555555', 'E-commerce Store', 'shop.example.com', '22222222-2222-2222-2222-222222222222',
     '{"theme": "friendly", "color": "#f59e0b", "position": "bottom-right", "greeting": "Hi there! Looking for something specific?"}',
     NOW() - INTERVAL '3 days', NOW() - INTERVAL '1 hour');

-- Sample agent profiles (corresponding to the website owners and additional agents)
INSERT INTO public.agent_profiles (id, user_id, display_name, avatar_url, status, max_concurrent_chats, created_at, updated_at) VALUES
    ('66666666-6666-6666-6666-666666666666', '22222222-2222-2222-2222-222222222222', 'John Smith', 'https://api.dicebear.com/7.x/avatars/svg?seed=john', 'online', 5, NOW() - INTERVAL '7 days', NOW() - INTERVAL '5 minutes'),
    ('77777777-7777-7777-7777-777777777777', '44444444-4444-4444-4444-444444444444', 'Sarah Johnson', 'https://api.dicebear.com/7.x/avatars/svg?seed=sarah', 'away', 3, NOW() - INTERVAL '5 days', NOW() - INTERVAL '15 minutes'),
    ('88888888-8888-8888-8888-888888888888', '99999999-9999-9999-9999-999999999999', 'Mike Wilson', 'https://api.dicebear.com/7.x/avatars/svg?seed=mike', 'offline', 4, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 hours');

-- Sample chat sessions with various statuses
INSERT INTO public.chat_sessions (id, website_id, visitor_id, agent_id, status, visitor_info, started_at, ended_at, created_at, updated_at) VALUES
    -- Active session
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'visitor_abc123', '22222222-2222-2222-2222-222222222222', 'active',
     '{"page": "/pricing", "referrer": "https://google.com", "country": "US", "browser": "Chrome"}',
     NOW() - INTERVAL '15 minutes', NULL, NOW() - INTERVAL '15 minutes', NOW() - INTERVAL '2 minutes'),
    
    -- Waiting session
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 'visitor_def456', NULL, 'waiting',
     '{"page": "/contact", "referrer": "https://facebook.com", "country": "CA", "browser": "Firefox"}',
     NOW() - INTERVAL '5 minutes', NULL, NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '1 minute'),
    
    -- Closed session
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333', 'visitor_ghi789', '44444444-4444-4444-4444-444444444444', 'closed',
     '{"page": "/features", "referrer": "direct", "country": "GB", "browser": "Safari"}',
     NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour'),
     
    -- Another active session
    ('dddddddd-dddd-dddd-dddd-dddddddddddd', '55555555-5555-5555-5555-555555555555', 'visitor_jkl012', '22222222-2222-2222-2222-222222222222', 'active',
     '{"page": "/products", "referrer": "https://twitter.com", "country": "AU", "browser": "Chrome"}',
     NOW() - INTERVAL '30 minutes', NULL, NOW() - INTERVAL '30 minutes', NOW() - INTERVAL '5 minutes');

-- Registered demo visitors (invented people). The widget signs each visitor in anonymously,
-- so each visitor record belongs to an anonymous auth user.
INSERT INTO auth.users (
    instance_id, id, aud, role, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
SELECT
    '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', true,
    '{"provider": "anonymous", "providers": ["anonymous"]}', '{}', NOW() - INTERVAL '1 day', NOW(),
    '', '', '', '', '', '', '', ''
FROM (VALUES
    ('a1a1a1a1-0000-4000-8000-000000000001'::uuid),
    ('a1a1a1a1-0000-4000-8000-000000000002'::uuid),
    ('a1a1a1a1-0000-4000-8000-000000000003'::uuid),
    ('a1a1a1a1-0000-4000-8000-000000000004'::uuid)
) AS u(id);

INSERT INTO public.visitors (id, auth_user_id, name, email, metadata, created_at) VALUES
    ('b2b2b2b2-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-000000000001', 'Olivia Bennett', 'olivia.bennett@example.com', '{"page_url": "https://acme.com/pricing"}', NOW() - INTERVAL '15 minutes'),
    ('b2b2b2b2-0000-4000-8000-000000000002', 'a1a1a1a1-0000-4000-8000-000000000002', 'Lucas Moreau', 'lucas.moreau@example.com', '{"page_url": "https://acme.com/contact"}', NOW() - INTERVAL '5 minutes'),
    ('b2b2b2b2-0000-4000-8000-000000000003', 'a1a1a1a1-0000-4000-8000-000000000003', 'Tom Hughes', 'tom.hughes@example.com', '{"page_url": "https://techstartup.io/features"}', NOW() - INTERVAL '2 hours'),
    ('b2b2b2b2-0000-4000-8000-000000000004', 'a1a1a1a1-0000-4000-8000-000000000004', 'Priya Nair', 'priya.nair@example.com', '{"page_url": "https://shop.example.com/products"}', NOW() - INTERVAL '30 minutes');

-- Link the sample sessions to those visitors. The widget also copies name and email into visitor_info.
UPDATE public.chat_sessions s
SET visitor_uuid = v.id,
    visitor_info = s.visitor_info || jsonb_build_object('name', v.name, 'email', v.email, 'visitor_uuid', v.id)
FROM (VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'b2b2b2b2-0000-4000-8000-000000000001'::uuid),
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'b2b2b2b2-0000-4000-8000-000000000002'::uuid),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid, 'b2b2b2b2-0000-4000-8000-000000000003'::uuid),
    ('dddddddd-dddd-dddd-dddd-dddddddddddd'::uuid, 'b2b2b2b2-0000-4000-8000-000000000004'::uuid)
) AS link(session_id, visitor_id)
JOIN public.visitors v ON v.id = link.visitor_id
WHERE s.id = link.session_id;

-- Sample chat messages
INSERT INTO public.chat_messages (id, session_id, sender_type, sender_id, content, message_type, metadata, created_at) VALUES
    -- Messages for active session 1
    ('f0000001-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'visitor', 'visitor_abc123', 
     'Hi, I have a question about your pricing plans.', 'text', '{}', NOW() - INTERVAL '15 minutes'),
    
    ('f0000002-0000-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'agent', '22222222-2222-2222-2222-222222222222',
     'Hello! I''d be happy to help you with pricing information. What specific plan are you interested in?', 'text', '{}', NOW() - INTERVAL '14 minutes'),
     
    ('f0000003-0000-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'visitor', 'visitor_abc123',
     'I need something for a small team, around 10 people. What would you recommend?', 'text', '{}', NOW() - INTERVAL '13 minutes'),
     
    ('f0000004-0000-0000-0000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'agent', '22222222-2222-2222-2222-222222222222',
     'For a team of 10, I''d recommend our Pro plan. It includes unlimited chats and advanced features. Would you like me to send you more details?', 'text', '{}', NOW() - INTERVAL '12 minutes'),
     
    -- Messages for waiting session
    ('f0000005-0000-0000-0000-000000000005', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'visitor', 'visitor_def456',
     'Hello, is anyone available to chat?', 'text', '{}', NOW() - INTERVAL '5 minutes'),
     
    -- Messages for closed session
    ('f0000006-0000-0000-0000-000000000006', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'visitor', 'visitor_ghi789',
     'Can you tell me about your API features?', 'text', '{}', NOW() - INTERVAL '2 hours'),
     
    ('f0000007-0000-0000-0000-000000000007', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'agent', '44444444-4444-4444-4444-444444444444',
     'Absolutely! Our API supports RESTful endpoints with real-time webhooks...', 'text', '{}', NOW() - INTERVAL '1 hour 50 minutes'),
     
    ('f0000008-0000-0000-0000-000000000008', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'visitor', 'visitor_ghi789',
     'That sounds perfect! Thanks for the information.', 'text', '{}', NOW() - INTERVAL '1 hour 10 minutes'),
     
    ('f0000009-0000-0000-0000-000000000009', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'agent', '44444444-4444-4444-4444-444444444444',
     'You''re welcome! Feel free to reach out if you have any other questions.', 'text', '{}', NOW() - INTERVAL '1 hour'),
     
    -- Messages for active session 2
    ('f0000010-0000-0000-0000-000000000010', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'visitor', 'visitor_jkl012',
     'Do you have any products on sale right now?', 'text', '{}', NOW() - INTERVAL '30 minutes'),
     
    ('f0000011-0000-0000-0000-000000000011', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'agent', '22222222-2222-2222-2222-222222222222',
     'Yes! We have a 20% off sale on all premium plans this month. Let me show you what''s available.', 'text', '{}', NOW() - INTERVAL '29 minutes');

-- Sample agent presence
INSERT INTO public.agent_presence (user_id, status, last_seen, current_sessions, metadata, updated_at) VALUES
    ('22222222-2222-2222-2222-222222222222', 'online', NOW() - INTERVAL '1 minute', 2, 
     '{"browser": "Chrome", "last_activity": "typing"}', NOW() - INTERVAL '1 minute'),
     
    ('44444444-4444-4444-4444-444444444444', 'away', NOW() - INTERVAL '15 minutes', 0,
     '{"browser": "Firefox", "auto_away_reason": "idle"}', NOW() - INTERVAL '15 minutes'),
     
    ('99999999-9999-9999-9999-999999999999', 'offline', NOW() - INTERVAL '3 hours', 0,
     '{"last_browser": "Safari"}', NOW() - INTERVAL '3 hours');

-- Sample visitor presence
INSERT INTO public.visitor_presence (visitor_id, website_id, session_id, last_seen, page_url, user_agent, ip_address, metadata, created_at) VALUES
    ('visitor_abc123', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', NOW() - INTERVAL '1 minute',
     'https://acme.com/pricing', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', '192.168.1.100',
     '{"country": "US", "city": "New York", "timezone": "America/New_York"}', NOW() - INTERVAL '15 minutes'),
     
    ('visitor_def456', '11111111-1111-1111-1111-111111111111', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', NOW() - INTERVAL '30 seconds',
     'https://acme.com/contact', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36', '192.168.1.101',
     '{"country": "CA", "city": "Toronto", "timezone": "America/Toronto"}', NOW() - INTERVAL '5 minutes'),
     
    ('visitor_jkl012', '55555555-5555-5555-5555-555555555555', 'dddddddd-dddd-dddd-dddd-dddddddddddd', NOW() - INTERVAL '2 minutes',
     'https://shop.example.com/products', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36', '192.168.1.102',
     '{"country": "AU", "city": "Sydney", "timezone": "Australia/Sydney"}', NOW() - INTERVAL '30 minutes');

-- Sample notification preferences
INSERT INTO public.notification_preferences (id, user_id, website_id, email_enabled, push_enabled, sound_enabled, new_chat_notify, new_message_notify, offline_message_notify, daily_summary_notify, created_at, updated_at) VALUES
    ('e0000001-0001-0001-0001-000000000001', '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 
     true, true, true, true, true, true, false, NOW() - INTERVAL '7 days', NOW() - INTERVAL '1 day'),
     
    ('e0000002-0002-0002-0002-000000000002', '22222222-2222-2222-2222-222222222222', '55555555-5555-5555-5555-555555555555',
     true, true, false, true, true, false, true, NOW() - INTERVAL '3 days', NOW() - INTERVAL '1 hour'),
     
    ('e0000003-0003-0003-0003-000000000003', '44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333',
     false, true, true, true, false, true, false, NOW() - INTERVAL '5 days', NOW() - INTERVAL '2 hours');

-- Sample webhook endpoints
INSERT INTO public.webhook_endpoints (id, website_id, name, url, secret, events, active, retry_policy, headers, last_success, created_at, updated_at) VALUES
    ('d0000001-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111111111', 
     'Slack Integration', 'https://example.com/slack-webhook-placeholder', 
     'slack_webhook_secret_123', ARRAY['chat.started', 'chat.ended', 'message.created'], true,
     '{"max_attempts": 3, "backoff": "exponential", "initial_delay": 1000}',
     '{"Content-Type": "application/json"}', NOW() - INTERVAL '1 hour', NOW() - INTERVAL '7 days', NOW() - INTERVAL '1 day'),
     
    ('d0000002-0002-0002-0002-000000000002', '33333333-3333-3333-3333-333333333333',
     'CRM Integration', 'https://api.crm-system.com/webhooks/livespark',
     'crm_secret_456', ARRAY['chat.started', 'chat.ended'], true,
     '{"max_attempts": 5, "backoff": "linear", "initial_delay": 2000}',
     '{"Authorization": "Bearer token123", "Content-Type": "application/json"}', 
     NOW() - INTERVAL '30 minutes', NOW() - INTERVAL '5 days', NOW() - INTERVAL '2 hours'),
     
    ('d0000003-0003-0003-0003-000000000003', '55555555-5555-5555-5555-555555555555',
     'Analytics Webhook', 'https://analytics.example.com/livespark/events',
     NULL, ARRAY['chat.started', 'message.created', 'chat.ended'], true,
     '{"max_attempts": 3, "backoff": "exponential"}', '{}',
     NULL, NOW() - INTERVAL '3 days', NOW() - INTERVAL '1 hour');

-- Sample message queue entries
INSERT INTO public.message_queue (id, message_type, payload, status, priority, retry_count, max_retries, scheduled_for, metadata, created_at, updated_at) VALUES
    ('c0000001-0001-0001-0001-000000000001', 'webhook', 
     '{"event_type": "chat.started", "website_id": "11111111-1111-1111-1111-111111111111", "data": {"session_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}}',
     'completed', 8, 0, 3, NOW() - INTERVAL '10 minutes', '{}', NOW() - INTERVAL '15 minutes', NOW() - INTERVAL '10 minutes'),
     
    ('c0000002-0002-0002-0002-000000000002', 'notification',
     '{"type": "new_chat", "session_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "website_id": "11111111-1111-1111-1111-111111111111"}',
     'pending', 5, 0, 3, NOW(), '{}', NOW() - INTERVAL '5 minutes', NOW() - INTERVAL '5 minutes'),
     
    ('c0000003-0003-0003-0003-000000000003', 'email',
     '{"to": "22222222-2222-2222-2222-222222222222", "template": "daily_summary", "data": {"website_id": "11111111-1111-1111-1111-111111111111"}}',
     'pending', 1, 0, 3, NOW() + INTERVAL '1 hour', '{}', NOW() - INTERVAL '1 hour', NOW() - INTERVAL '1 hour');

-- Sample typing indicators (these would normally be very short-lived)
INSERT INTO public.typing_indicators (id, session_id, user_type, user_id, is_typing, expires_at, created_at) VALUES
    ('b0000001-0001-0001-0001-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'agent', '22222222-2222-2222-2222-222222222222',
     true, NOW() + INTERVAL '10 seconds', NOW() - INTERVAL '3 seconds');

-- Sample file uploads
INSERT INTO public.file_uploads (id, session_id, user_id, filename, original_filename, file_size, mime_type, storage_path, bucket_name, upload_status, metadata, created_at, completed_at) VALUES
    ('a0000001-0001-0001-0001-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222',
     'pricing_sheet_20240101_123456.pdf', 'pricing_sheet.pdf', 245760, 'application/pdf',
     'attachments/22222222-2222-2222-2222-222222222222/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/pricing_sheet_20240101_123456.pdf',
     'attachments', 'completed', '{"original_size": 245760}', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '10 minutes');

-- Refresh table statistics after inserting seed data
ANALYZE public.websites;
ANALYZE public.agent_profiles;  
ANALYZE public.chat_sessions;
ANALYZE public.chat_messages;
ANALYZE public.agent_presence;
ANALYZE public.visitor_presence;

-- Success message
DO $$
BEGIN
    RAISE NOTICE 'LiveSpark seed data loaded successfully!';
    RAISE NOTICE 'Created:';
    RAISE NOTICE '  - 3 websites';
    RAISE NOTICE '  - 3 agent profiles'; 
    RAISE NOTICE '  - 4 chat sessions (2 active, 1 waiting, 1 closed)';
    RAISE NOTICE '  - 11 chat messages';
    RAISE NOTICE '  - 3 agent presence records';
    RAISE NOTICE '  - 3 visitor presence records';
    RAISE NOTICE '  - 3 notification preferences';
    RAISE NOTICE '  - 3 webhook endpoints';
    RAISE NOTICE '  - 3 message queue entries';
    RAISE NOTICE '  - 1 typing indicator';
    RAISE NOTICE '  - 1 file upload';
    RAISE NOTICE '';
    RAISE NOTICE 'Demo agent logins: john.smith@example.com, sarah.johnson@example.com, mike.wilson@example.com (password: password123)';
END $$;