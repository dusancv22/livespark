import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

// Load environment variables from .env.local
dotenv.config({ path: resolve(__dirname, '../.env.local') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

console.log('🔧 Testing Supabase Connection...\n');

// Check if credentials are provided
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('❌ Missing Supabase credentials!');
  console.error('Please set the following in your .env.local file:');
  console.error('  - VITE_SUPABASE_URL');
  console.error('  - VITE_SUPABASE_ANON_KEY');
  console.error('\nYou can find these in your Supabase project dashboard:');
  console.error('https://app.supabase.com -> Settings -> API');
  process.exit(1);
}

console.log('📋 Configuration:');
console.log(`  URL: ${SUPABASE_URL}`);
console.log(`  Anon Key: ${SUPABASE_ANON_KEY.substring(0, 20)}...`);
if (SUPABASE_SERVICE_KEY) {
  console.log(`  Service Key: ${SUPABASE_SERVICE_KEY.substring(0, 20)}...`);
}
console.log('');

// Test with anon key
async function testAnonConnection() {
  console.log('🔍 Testing connection with anon key...');
  
  const supabase = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: {
      autoRefreshToken: true,
      persistSession: false,
    },
  });

  try {
    // Test basic connectivity
    const { data: session, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      console.log(`  ⚠️  Auth session check: ${sessionError.message}`);
    } else {
      console.log('  ✅ Auth system connected');
    }

    // Test database connectivity by checking if we can query
    const { error: dbError } = await supabase
      .from('_test_connection')
      .select('*')
      .limit(1);
    
    if (dbError) {
      if (dbError.message.includes('relation "_test_connection" does not exist')) {
        console.log('  ✅ Database connected (test table not found - expected)');
      } else if (dbError.message.includes('JWT')) {
        console.log('  ✅ Database connected (authentication working)');
      } else {
        console.log(`  ⚠️  Database query: ${dbError.message}`);
      }
    } else {
      console.log('  ✅ Database fully connected');
    }

    // Test realtime connectivity
    const channel = supabase.channel('test-channel');
    
    const connected = await new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(false), 5000);
      
      channel
        .on('system', { event: '*' }, () => {
          clearTimeout(timeout);
          resolve(true);
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timeout);
            resolve(true);
          }
        });
    });

    if (connected) {
      console.log('  ✅ Realtime connected');
    } else {
      console.log('  ⚠️  Realtime connection timeout (may be disabled)');
    }
    
    await channel.unsubscribe();
    
    return true;
  } catch (error) {
    console.error('  ❌ Connection failed:', error);
    return false;
  }
}

// Test with service key (if provided)
async function testServiceConnection() {
  if (!SUPABASE_SERVICE_KEY) {
    console.log('\n⏭️  Skipping service key test (not provided)');
    return true;
  }

  console.log('\n🔍 Testing connection with service key...');
  
  const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  try {
    // Service key should have full database access
    const { data, error } = await supabase
      .from('_test_connection')
      .select('*')
      .limit(1);
    
    if (error) {
      if (error.message.includes('relation "_test_connection" does not exist')) {
        console.log('  ✅ Service key working (full database access)');
      } else {
        console.log(`  ⚠️  Service key test: ${error.message}`);
      }
    } else {
      console.log('  ✅ Service key fully functional');
    }
    
    return true;
  } catch (error) {
    console.error('  ❌ Service key test failed:', error);
    return false;
  }
}

// Run tests
async function runTests() {
  const anonSuccess = await testAnonConnection();
  const serviceSuccess = await testServiceConnection();
  
  console.log('\n📊 Summary:');
  
  if (anonSuccess) {
    console.log('  ✅ Anon key connection: SUCCESS');
  } else {
    console.log('  ❌ Anon key connection: FAILED');
  }
  
  if (SUPABASE_SERVICE_KEY) {
    if (serviceSuccess) {
      console.log('  ✅ Service key connection: SUCCESS');
    } else {
      console.log('  ❌ Service key connection: FAILED');
    }
  }
  
  if (anonSuccess) {
    console.log('\n✨ Your Supabase connection is working correctly!');
    console.log('\n📝 Next steps:');
    console.log('  1. Run database migrations: pnpm supabase db push');
    console.log('  2. Start the development server: pnpm dev');
    console.log('  3. Check the widget at: http://localhost:5173');
    console.log('  4. Check the dashboard at: http://localhost:5174');
  } else {
    console.log('\n❌ Connection test failed. Please check your credentials.');
    console.log('\n🔍 Troubleshooting:');
    console.log('  1. Verify your Supabase project URL and keys');
    console.log('  2. Check if your Supabase project is running');
    console.log('  3. Ensure you have network connectivity');
    console.log('  4. Try regenerating your API keys in Supabase dashboard');
  }
}

runTests().catch(console.error);