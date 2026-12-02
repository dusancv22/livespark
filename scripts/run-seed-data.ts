import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

// Load environment variables from .env.local
dotenv.config({ path: resolve(__dirname, '../.env.local') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

console.log('🌱 Running Seed Data Script to Fix Dashboard 404 Errors...\n');

// Check if credentials are provided
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('❌ Missing Supabase credentials!');
  console.error('Please set the following in your .env.local file:');
  console.error('  - VITE_SUPABASE_URL');
  console.error('  - SUPABASE_SERVICE_KEY');
  console.error('\nYou can find these in your Supabase project dashboard:');
  console.error('https://app.supabase.com -> Settings -> API');
  process.exit(1);
}

console.log('📋 Configuration:');
console.log(`  URL: ${SUPABASE_URL}`);
console.log(`  Service Key: ${SUPABASE_SERVICE_KEY.substring(0, 20)}...`);
console.log('');

// Create Supabase client with service key for full database access
const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

// We'll build this programmatically using Supabase client methods

async function runSeedData() {
  try {
    console.log('🔍 Checking database connection...');
    
    // Test connection first
    const { error: testError } = await supabase
      .from('agent_profiles')
      .select('count')
      .limit(1);
    
    if (testError) {
      console.error('❌ Database connection failed:', testError.message);
      return;
    }
    
    console.log('✅ Database connection successful');
    
    // Step 1: Get the most recent user
    console.log('\n🔍 Looking for users...');
    const { data: users, error: userError } = await supabase
      .from('agent_profiles')
      .select('user_id, created_at')
      .order('created_at', { ascending: false })
      .limit(1);
    
    if (userError) {
      console.error('❌ Error fetching users:', userError.message);
      return;
    }
    
    if (!users || users.length === 0) {
      console.error('❌ No users found in agent_profiles table');
      console.error('Please sign up first in the dashboard to create a user');
      return;
    }
    
    const userId = users[0].user_id;
    console.log(`✅ Found user: ${userId}`);
    
    // Step 2: Create a default website
    console.log('\n🌱 Creating default website...');
    const { data: website, error: websiteError } = await supabase
      .from('websites')
      .insert({
        name: 'My First Website',
        domain: 'example.com',
        owner_id: userId,
        widget_config: {
          theme: 'light',
          position: 'bottom-right',
          primaryColor: '#3B82F6',
          welcomeMessage: 'Hi! How can we help you today?',
          offlineMessage: 'We\'re currently offline. Please leave a message.'
        }
      })
      .select()
      .single();
    
    if (websiteError) {
      console.error('❌ Error creating website:', websiteError.message);
      return;
    }
    
    const websiteId = website.id;
    console.log(`✅ Created website: ${websiteId}`);
    
    // Step 3: Create sample chat sessions
    console.log('\n💬 Creating sample chat sessions...');
    
    const now = new Date();
    const thirtyMinutesAgo = new Date(now.getTime() - 30 * 60 * 1000);
    const twoMinutesAgo = new Date(now.getTime() - 2 * 60 * 1000);
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    
    // Session 1: Active conversation
    const { data: activeSession, error: activeError } = await supabase
      .from('chat_sessions')
      .insert({
        website_id: websiteId,
        visitor_id: 'visitor_' + Math.random().toString(36).substring(7),
        agent_id: userId,
        status: 'active',
        visitor_info: {
          name: 'John Doe',
          email: 'john@example.com',
          userAgent: 'Mozilla/5.0',
          location: 'New York, USA'
        },
        created_at: thirtyMinutesAgo.toISOString(),
        updated_at: twoMinutesAgo.toISOString()
      })
      .select()
      .single();
    
    if (activeError) {
      console.error('❌ Error creating active session:', activeError.message);
      return;
    }
    
    console.log(`✅ Created active session: ${activeSession.id}`);
    
    // Add messages to active session
    await supabase.from('chat_messages').insert([
      {
        session_id: activeSession.id,
        sender_type: 'visitor',
        sender_id: 'visitor_1',
        content: 'Hello, I need help with my order',
        message_type: 'text',
        created_at: thirtyMinutesAgo.toISOString()
      },
      {
        session_id: activeSession.id,
        sender_type: 'agent',
        sender_id: userId,
        content: 'Hi John! I\'d be happy to help. What\'s your order number?',
        message_type: 'text',
        created_at: new Date(thirtyMinutesAgo.getTime() + 2 * 60 * 1000).toISOString()
      },
      {
        session_id: activeSession.id,
        sender_type: 'visitor',
        sender_id: 'visitor_1',
        content: 'It\'s ORDER-12345',
        message_type: 'text',
        created_at: new Date(thirtyMinutesAgo.getTime() + 5 * 60 * 1000).toISOString()
      },
      {
        session_id: activeSession.id,
        sender_type: 'agent',
        sender_id: userId,
        content: 'Let me look that up for you...',
        message_type: 'text',
        created_at: new Date(thirtyMinutesAgo.getTime() + 6 * 60 * 1000).toISOString()
      },
      {
        session_id: activeSession.id,
        sender_type: 'visitor',
        sender_id: 'visitor_1',
        content: 'Thank you!',
        message_type: 'text',
        created_at: twoMinutesAgo.toISOString()
      }
    ]);
    
    // Session 2: Waiting for agent
    const { data: waitingSession, error: waitingError } = await supabase
      .from('chat_sessions')
      .insert({
        website_id: websiteId,
        visitor_id: 'visitor_' + Math.random().toString(36).substring(7),
        agent_id: null,
        status: 'waiting',
        visitor_info: {
          name: 'Sarah Smith',
          email: 'sarah@example.com',
          userAgent: 'Mozilla/5.0',
          location: 'Los Angeles, USA'
        },
        created_at: fiveMinutesAgo.toISOString(),
        updated_at: fiveMinutesAgo.toISOString()
      })
      .select()
      .single();
    
    if (waitingError) {
      console.error('❌ Error creating waiting session:', waitingError.message);
      return;
    }
    
    console.log(`✅ Created waiting session: ${waitingSession.id}`);
    
    // Add message to waiting session
    await supabase.from('chat_messages').insert({
      session_id: waitingSession.id,
      sender_type: 'visitor',
      sender_id: 'visitor_2',
      content: 'Is anyone available? I have a question about pricing.',
      message_type: 'text',
      created_at: fiveMinutesAgo.toISOString()
    });
    
    // Session 3: Closed conversation
    const { data: closedSession, error: closedError } = await supabase
      .from('chat_sessions')
      .insert({
        website_id: websiteId,
        visitor_id: 'visitor_' + Math.random().toString(36).substring(7),
        agent_id: userId,
        status: 'closed',
        visitor_info: {
          name: 'Mike Johnson',
          email: 'mike@example.com',
          userAgent: 'Mozilla/5.0',
          location: 'Chicago, USA'
        },
        created_at: twoHoursAgo.toISOString(),
        updated_at: oneHourAgo.toISOString()
      })
      .select()
      .single();
    
    if (closedError) {
      console.error('❌ Error creating closed session:', closedError.message);
      return;
    }
    
    console.log(`✅ Created closed session: ${closedSession.id}`);
    
    // Add messages to closed session
    await supabase.from('chat_messages').insert([
      {
        session_id: closedSession.id,
        sender_type: 'visitor',
        sender_id: 'visitor_3',
        content: 'Quick question about shipping times',
        message_type: 'text',
        created_at: twoHoursAgo.toISOString()
      },
      {
        session_id: closedSession.id,
        sender_type: 'agent',
        sender_id: userId,
        content: 'Standard shipping takes 3-5 business days',
        message_type: 'text',
        created_at: new Date(twoHoursAgo.getTime() + 5 * 60 * 1000).toISOString()
      },
      {
        session_id: closedSession.id,
        sender_type: 'visitor',
        sender_id: 'visitor_3',
        content: 'Perfect, thanks!',
        message_type: 'text',
        created_at: new Date(twoHoursAgo.getTime() + 10 * 60 * 1000).toISOString()
      },
      {
        session_id: closedSession.id,
        sender_type: 'agent',
        sender_id: userId,
        content: 'You\'re welcome! Have a great day!',
        message_type: 'text',
        created_at: new Date(twoHoursAgo.getTime() + 15 * 60 * 1000).toISOString()
      }
    ]);
    
    // Step 4: Update agent status to online
    console.log('\n👤 Setting agent status to online...');
    const { error: statusError } = await supabase
      .from('agent_profiles')
      .update({ status: 'online' })
      .eq('user_id', userId);
    
    if (statusError) {
      console.error('❌ Error updating agent status:', statusError.message);
      return;
    }
    
    console.log('✅ Agent status updated to online');
    
    // Verify the data was created
    console.log('\n🔍 Verifying created data...');
    
    // Check websites
    const { data: websites, error: websiteCheckError } = await supabase
      .from('websites')
      .select('*');
    
    if (websiteCheckError) {
      console.error('❌ Error checking websites:', websiteCheckError.message);
    } else {
      console.log(`✅ Websites in database: ${websites?.length || 0}`);
    }
    
    // Check chat sessions
    const { data: sessions, error: sessionCheckError } = await supabase
      .from('chat_sessions')
      .select('*');
    
    if (sessionCheckError) {
      console.error('❌ Error checking sessions:', sessionCheckError.message);
    } else {
      console.log(`✅ Chat sessions in database: ${sessions?.length || 0}`);
      if (sessions?.length) {
        const statusCounts = sessions.reduce((acc, session) => {
          acc[session.status] = (acc[session.status] || 0) + 1;
          return acc;
        }, {} as Record<string, number>);
        console.log(`   Status breakdown: ${JSON.stringify(statusCounts)}`);
      }
    }
    
    // Check messages
    const { data: messages, error: messageCheckError } = await supabase
      .from('chat_messages')
      .select('*');
    
    if (messageCheckError) {
      console.error('❌ Error checking messages:', messageCheckError.message);
    } else {
      console.log(`✅ Chat messages in database: ${messages?.length || 0}`);
    }
    
    console.log('\n🎉 Seed data creation complete!');
    console.log('\n📝 What was created:');
    console.log('  • 1 default website ("My First Website")');
    console.log('  • 3 chat sessions (active, waiting, closed)');
    console.log('  • 10 sample messages across all sessions');
    console.log('  • Agent status set to "online"');
    console.log('\n✨ Your dashboard should now work without 404 errors!');
    console.log('🔗 Try refreshing your dashboard at: http://localhost:3001');
    
  } catch (error) {
    console.error('❌ Unexpected error:', error);
  }
}

runSeedData().catch(console.error);