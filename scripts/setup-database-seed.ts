#!/usr/bin/env node

/**
 * LiveSpark Database Seed Setup Script
 * 
 * This script:
 * 1. Checks current auth.users count
 * 2. Creates test users if needed (using Supabase Auth Admin API)
 * 3. Runs the seed data to populate the dashboard
 */

import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

// Environment configuration
const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example)');
  process.exit(1);
}

// Note: For production, you'd use the service role key to create users
// This is for development only
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Test users that match the seed data
const TEST_USERS = [
  {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'john.smith@example.com',
    password: 'password123',
    display_name: 'John Smith',
    role: 'agent'
  },
  {
    id: '44444444-4444-4444-4444-444444444444', 
    email: 'sarah.johnson@example.com',
    password: 'password123',
    display_name: 'Sarah Johnson',
    role: 'agent'
  },
  {
    id: '99999999-9999-9999-9999-999999999999',
    email: 'mike.wilson@example.com', 
    password: 'password123',
    display_name: 'Mike Wilson',
    role: 'agent'
  }
];

async function main() {
  console.log('🚀 LiveSpark Database Seed Setup');
  console.log('==================================');
  
  // Create Supabase clients
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  
  // Check if we have service role key for user creation
  if (!SUPABASE_SERVICE_ROLE_KEY) {
    console.log('⚠️  No service role key provided. Will check existing data only.');
    console.log('   To create test users, set SUPABASE_SERVICE_ROLE_KEY environment variable.');
  }
  
  const adminClient = SUPABASE_SERVICE_ROLE_KEY 
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      })
    : null;

  try {
    // Step 1: Check current auth users
    console.log('\n📊 Checking current database state...');
    
    const { data: authUsersCount, error: authError } = await supabase
      .rpc('count_auth_users');
    
    if (authError) {
      // Try direct query if RPC doesn't exist
      console.log('RPC not found, attempting direct query...');
      const { count } = await supabase
        .from('auth.users')
        .select('*', { count: 'exact', head: true });
      
      console.log(`Current auth.users count: ${count || 0}`);
    } else {
      console.log(`Current auth.users count: ${authUsersCount}`);
    }

    // Check existing tables
    const { data: websitesCount } = await supabase
      .from('websites')
      .select('*', { count: 'exact', head: true });
      
    const { data: sessionsCount } = await supabase
      .from('chat_sessions')
      .select('*', { count: 'exact', head: true });
      
    const { data: messagesCount } = await supabase
      .from('chat_messages') 
      .select('*', { count: 'exact', head: true });

    console.log(`Current websites: ${websitesCount?.count || 0}`);
    console.log(`Current chat sessions: ${sessionsCount?.count || 0}`);
    console.log(`Current messages: ${messagesCount?.count || 0}`);

    // Step 2: Create test users if we have admin client and no users exist
    if (adminClient && (websitesCount?.count || 0) === 0) {
      console.log('\n👥 Creating test users...');
      
      for (const user of TEST_USERS) {
        console.log(`Creating user: ${user.email}`);
        
        const { data: userData, error: userError } = await adminClient.auth.admin.createUser({
          email: user.email,
          password: user.password,
          user_metadata: {
            display_name: user.display_name,
            role: user.role
          },
          email_confirm: true
        });

        if (userError) {
          console.error(`❌ Error creating user ${user.email}:`, userError.message);
        } else {
          console.log(`✅ Created user: ${user.email} (ID: ${userData.user?.id})`);
        }
      }
    }

    // Step 3: Run seed data if tables are empty
    if ((websitesCount?.count || 0) === 0) {
      console.log('\n🌱 Loading seed data...');
      
      // Read and execute seed file
      const seedPath = path.join(__dirname, '..', 'supabase', 'seed.sql');
      
      if (fs.existsSync(seedPath)) {
        const seedSQL = fs.readFileSync(seedPath, 'utf8');
        
        // Note: We can't directly execute the full SQL file through the client
        // In a real scenario, you'd run this through the Supabase CLI or break it into parts
        console.log('📁 Seed file found, but requires manual execution.');
        console.log('💡 Please run: pnpm supabase db reset --linked');
        console.log('   This will reset the database and apply all migrations + seed data.');
        
      } else {
        console.log('❌ Seed file not found at:', seedPath);
      }
      
    } else {
      console.log('\n✅ Database already contains data. Skipping seed.');
    }

    // Step 4: Verify setup
    console.log('\n🔍 Verifying setup...');
    
    const { data: finalWebsites } = await supabase
      .from('websites')
      .select('name, domain')
      .limit(3);
      
    const { data: finalProfiles } = await supabase
      .from('agent_profiles') 
      .select('display_name, status')
      .limit(3);

    if (finalWebsites?.length) {
      console.log('\n🏢 Sample websites:');
      finalWebsites.forEach(site => {
        console.log(`  • ${site.name} - ${site.domain}`);
      });
    }

    if (finalProfiles?.length) {
      console.log('\n👨‍💼 Sample agent profiles:');
      finalProfiles.forEach(profile => {
        console.log(`  • ${profile.display_name} (${profile.status})`);
      });
    }

    console.log('\n✨ Setup complete!');
    console.log('\n📋 Next steps:');
    console.log('1. If no data was loaded, run: pnpm supabase db reset --linked');
    console.log('2. Start the dashboard: pnpm dev');
    console.log('3. Login with any of the test users created above');

  } catch (error) {
    console.error('❌ Error during setup:', error);
    process.exit(1);
  }
}

// Helper function to create RPC if it doesn't exist
async function createCountRPC(supabase: any) {
  const rpcSQL = `
    CREATE OR REPLACE FUNCTION count_auth_users()
    RETURNS INTEGER AS $$
    BEGIN
      RETURN (SELECT COUNT(*) FROM auth.users)::INTEGER;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER;
  `;
  
  const { error } = await supabase.rpc('exec_sql', { sql: rpcSQL });
  return error;
}

if (require.main === module) {
  main().catch(console.error);
}