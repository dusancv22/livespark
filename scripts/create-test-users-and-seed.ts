#!/usr/bin/env node

/**
 * LiveSpark Test Users and Seed Data Script
 * 
 * This script creates test users and populates the database for dashboard development.
 * It works with the remote Supabase instance.
 * 
 * Usage:
 * - Set SUPABASE_SERVICE_ROLE_KEY environment variable
 * - Run: npx tsx scripts/create-test-users-and-seed.ts
 */

import { createClient } from '@supabase/supabase-js';

// Read from the environment (see .env.example)
const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example)');
  process.exit(1);
}

// Test users matching the seed data UUIDs
const TEST_USERS = [
  {
    email: 'john.smith@livespark.dev',
    password: 'password123',
    display_name: 'John Smith',
    expected_id: '22222222-2222-2222-2222-222222222222'
  },
  {
    email: 'sarah.johnson@livespark.dev', 
    password: 'password123',
    display_name: 'Sarah Johnson',
    expected_id: '44444444-4444-4444-4444-444444444444'
  },
  {
    email: 'mike.wilson@livespark.dev',
    password: 'password123', 
    display_name: 'Mike Wilson',
    expected_id: '99999999-9999-9999-9999-999999999999'
  }
];

async function main() {
  console.log('🚀 Creating LiveSpark Test Users and Seed Data');
  console.log('==============================================');

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  
  if (!serviceRoleKey) {
    console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable is required');
    console.log('\n📋 To get your service role key:');
    console.log('1. Local: run `supabase status`. Hosted: Supabase dashboard > Project Settings > API');
    console.log('2. Copy the "service_role" key (not the anon key)');
    console.log('3. Run: SUPABASE_SERVICE_ROLE_KEY="your_key_here" npx tsx scripts/create-test-users-and-seed.ts');
    process.exit(1);
  }

  // Create admin client for user management
  const adminClient = createClient(SUPABASE_URL, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  try {
    console.log('\n👥 Creating test users...');
    
    const createdUsers: Array<{email: string, id: string}> = [];

    for (const userData of TEST_USERS) {
      console.log(`\nCreating: ${userData.email}`);
      
      const { data, error } = await adminClient.auth.admin.createUser({
        email: userData.email,
        password: userData.password,
        user_metadata: {
          display_name: userData.display_name
        },
        email_confirm: true
      });

      if (error) {
        if (error.message.includes('already been registered')) {
          console.log(`⚠️  User already exists: ${userData.email}`);
          
          // Try to find existing user
          const { data: existingUsers } = await adminClient.auth.admin.listUsers();
          const existingUser = existingUsers?.users?.find(u => u.email === userData.email);
          if (existingUser) {
            createdUsers.push({ email: userData.email, id: existingUser.id });
            console.log(`✅ Found existing user: ${userData.email} (${existingUser.id})`);
          }
        } else {
          console.error(`❌ Error creating ${userData.email}:`, error.message);
        }
      } else {
        const userId = data.user?.id;
        if (userId) {
          createdUsers.push({ email: userData.email, id: userId });
          console.log(`✅ Created: ${userData.email} (${userId})`);
        }
      }
    }

    console.log(`\n✅ User creation complete! Created ${createdUsers.length} users.`);

    // Now create the seed data with actual user IDs
    console.log('\n🌱 Creating seed data...');

    // Map actual user IDs to expected IDs for seed data
    const userIdMapping: Record<string, string> = {};
    TEST_USERS.forEach((testUser, index) => {
      if (createdUsers[index]) {
        userIdMapping[testUser.expected_id] = createdUsers[index].id;
      }
    });

    // Create websites with actual user IDs
    if (createdUsers.length > 0) {
      const websitesData = [
        {
          id: '11111111-1111-1111-1111-111111111111',
          name: 'Acme Corp Website',
          domain: 'acme.com',
          owner_id: createdUsers.find(u => u.email.includes('john'))?.id || createdUsers[0].id,
          widget_config: {
            theme: 'modern',
            color: '#2563eb',
            position: 'bottom-right',
            greeting: 'Hi! How can we help you today?'
          }
        },
        {
          id: '33333333-3333-3333-3333-333333333333',
          name: 'Tech Startup Landing',
          domain: 'techstartup.io',
          owner_id: createdUsers.find(u => u.email.includes('sarah'))?.id || createdUsers[0].id,
          widget_config: {
            theme: 'minimal',
            color: '#10b981',
            position: 'bottom-left',
            greeting: 'Welcome! Need any assistance?'
          }
        },
        {
          id: '55555555-5555-5555-5555-555555555555',
          name: 'E-commerce Store',
          domain: 'shop.example.com',
          owner_id: createdUsers.find(u => u.email.includes('john'))?.id || createdUsers[0].id,
          widget_config: {
            theme: 'friendly',
            color: '#f59e0b',
            position: 'bottom-right',
            greeting: 'Hi there! Looking for something specific?'
          }
        }
      ];

      const { error: websitesError } = await adminClient
        .from('websites')
        .insert(websitesData);

      if (websitesError) {
        console.error('❌ Error creating websites:', websitesError.message);
      } else {
        console.log('✅ Created 3 test websites');
      }

      // Create sample chat sessions
      const sessionsData = [
        {
          id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          website_id: '11111111-1111-1111-1111-111111111111',
          visitor_id: 'visitor_abc123',
          agent_id: createdUsers.find(u => u.email.includes('john'))?.id,
          status: 'active',
          visitor_info: {
            page: '/pricing',
            referrer: 'https://google.com',
            country: 'US',
            browser: 'Chrome'
          },
          started_at: new Date(Date.now() - 15 * 60 * 1000).toISOString()
        },
        {
          id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          website_id: '11111111-1111-1111-1111-111111111111',
          visitor_id: 'visitor_def456',
          agent_id: null,
          status: 'waiting',
          visitor_info: {
            page: '/contact',
            referrer: 'https://facebook.com',
            country: 'CA',
            browser: 'Firefox'
          },
          started_at: new Date(Date.now() - 5 * 60 * 1000).toISOString()
        }
      ];

      const { error: sessionsError } = await adminClient
        .from('chat_sessions')
        .insert(sessionsData);

      if (sessionsError) {
        console.error('❌ Error creating chat sessions:', sessionsError.message);
      } else {
        console.log('✅ Created 2 test chat sessions');
      }

      // Create sample messages
      const messagesData = [
        {
          session_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          sender_type: 'visitor',
          sender_id: 'visitor_abc123',
          content: 'Hi, I have a question about your pricing plans.',
          message_type: 'text',
          created_at: new Date(Date.now() - 15 * 60 * 1000).toISOString()
        },
        {
          session_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          sender_type: 'agent',
          sender_id: createdUsers.find(u => u.email.includes('john'))?.id || createdUsers[0].id,
          content: 'Hello! I\'d be happy to help you with pricing information. What specific plan are you interested in?',
          message_type: 'text',
          created_at: new Date(Date.now() - 14 * 60 * 1000).toISOString()
        },
        {
          session_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          sender_type: 'visitor',
          sender_id: 'visitor_def456',
          content: 'Hello, is anyone available to chat?',
          message_type: 'text',
          created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString()
        }
      ];

      const { error: messagesError } = await adminClient
        .from('chat_messages')
        .insert(messagesData);

      if (messagesError) {
        console.error('❌ Error creating messages:', messagesError.message);
      } else {
        console.log('✅ Created 3 test messages');
      }
    }

    // Verify the setup
    console.log('\n🔍 Verifying setup...');

    const { count: websiteCount } = await adminClient
      .from('websites')
      .select('*', { count: 'exact', head: true });

    const { count: sessionCount } = await adminClient
      .from('chat_sessions')
      .select('*', { count: 'exact', head: true });

    const { count: messageCount } = await adminClient
      .from('chat_messages')
      .select('*', { count: 'exact', head: true });

    console.log(`📊 Database contains:`);
    console.log(`   • ${createdUsers.length} auth users`);
    console.log(`   • ${websiteCount || 0} websites`);
    console.log(`   • ${sessionCount || 0} chat sessions`);
    console.log(`   • ${messageCount || 0} messages`);

    console.log('\n✨ Setup complete!');
    console.log('\n📋 Test user credentials:');
    TEST_USERS.forEach(user => {
      console.log(`   • ${user.email} / ${user.password}`);
    });

    console.log('\n🎯 Next steps:');
    console.log('1. Start the dashboard: pnpm dev');
    console.log('2. Navigate to http://localhost:3000');
    console.log('3. Login with any of the test users above');
    console.log('4. You should see sample websites and chat sessions!');

  } catch (error) {
    console.error('❌ Script failed:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(console.error);
}