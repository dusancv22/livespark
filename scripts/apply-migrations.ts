import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { resolve } from 'path';
import { readFileSync } from 'fs';

// Load environment variables from .env.local
dotenv.config({ path: resolve(__dirname, '../.env.local') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

console.log('🔧 Applying Database Migrations...\n');

// Check if credentials are provided
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('❌ Missing Supabase credentials!');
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

const migrationFiles = [
  '20240101000000_initial_schema.sql',
  '20240102000000_performance_indexes.sql',
  '20240103000000_presence_system.sql',
  '20240104000000_message_queue.sql',
  '20240105000000_storage_buckets.sql',
  '20240106000000_rate_limiting_notifications.sql'
];

async function applyMigrations() {
  try {
    console.log('🔍 Testing database connection...');
    
    // Test basic connectivity
    const { error: testError } = await supabase
      .from('information_schema.tables')
      .select('table_name')
      .limit(1);
    
    if (testError) {
      console.error('❌ Database connection failed:', testError.message);
      return;
    }
    
    console.log('✅ Database connection successful');
    
    // Apply each migration
    for (const migrationFile of migrationFiles) {
      const migrationPath = resolve(__dirname, `../supabase/migrations/${migrationFile}`);
      
      console.log(`\n📄 Applying migration: ${migrationFile}`);
      
      try {
        const migrationSQL = readFileSync(migrationPath, 'utf-8');
        
        // Split the SQL by statements and execute each one
        const statements = migrationSQL
          .split(';')
          .map(s => s.trim())
          .filter(s => s.length > 0);
        
        for (let i = 0; i < statements.length; i++) {
          const statement = statements[i] + ';';
          
          // Skip comments and empty statements
          if (statement.startsWith('--') || statement.trim() === ';') {
            continue;
          }
          
          try {
            const { error } = await supabase.rpc('exec_sql', { sql: statement });
            
            if (error) {
              // Try with a different approach - create a custom RPC function
              console.log(`   ⚠️ RPC exec_sql not available, trying direct execution...`);
              
              // For CREATE statements, try using a raw POST request
              const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/exec_sql`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
                  'apikey': SUPABASE_SERVICE_KEY
                },
                body: JSON.stringify({ sql: statement })
              });
              
              if (!response.ok) {
                // If RPC doesn't exist, we'll need to create it first
                console.log(`   📝 Statement ${i + 1}: ${statement.substring(0, 50)}...`);
                console.log(`   ⚠️ Could not execute directly. You may need to run this in Supabase SQL Editor.`);
              } else {
                console.log(`   ✅ Statement ${i + 1} executed successfully`);
              }
            } else {
              console.log(`   ✅ Statement ${i + 1} executed successfully`);
            }
          } catch (err) {
            console.log(`   ⚠️ Statement ${i + 1} had an issue: ${err}`);
          }
        }
        
        console.log(`✅ Migration ${migrationFile} completed`);
        
      } catch (fileError) {
        console.error(`❌ Error reading migration file ${migrationFile}:`, fileError);
        continue;
      }
    }
    
    console.log('\n🎉 All migrations processing complete!');
    console.log('\n📝 Next steps:');
    console.log('  1. Verify the tables exist in Supabase dashboard');
    console.log('  2. If some migrations failed, copy-paste them manually into SQL Editor');
    console.log('  3. Run the seed data script: npx tsx scripts/run-seed-data.ts');
    
  } catch (error) {
    console.error('❌ Unexpected error:', error);
  }
}

applyMigrations().catch(console.error);