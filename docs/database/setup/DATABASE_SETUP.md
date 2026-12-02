# LiveSpark Database Setup Guide

This guide explains how to set up test users and seed data for the LiveSpark dashboard.

## Current Status

✅ **Database migrations are complete**  
❌ **No users or data exist yet**

The database is empty and needs test users + seed data for the dashboard to work properly.

## Quick Setup (Recommended)

### Step 1: Get Your Service Role Key

1. Go to [Supabase Dashboard → API Settings](https://supabase.com/dashboard/project/your-project-ref/settings/api)
2. Copy the **service_role** key (NOT the anon key)
3. Keep this key secure - it has admin access to your database

### Step 2: Run the Setup Script

```bash
# Set your service role key and run the script
SUPABASE_SERVICE_ROLE_KEY="your_service_role_key_here" npx tsx scripts/create-test-users-and-seed.ts
```

### Step 3: Start the Dashboard

```bash
pnpm dev
```

Navigate to http://localhost:3000 and login with any test user!

## Test User Credentials

After running the setup script, you can login with:

- **john.smith@livespark.dev** / password123
- **sarah.johnson@livespark.dev** / password123  
- **mike.wilson@livespark.dev** / password123

## What Gets Created

The setup script creates:

- ✅ 3 test agent users (via Supabase Auth)
- ✅ 3 sample websites with different configurations
- ✅ 2 chat sessions (1 active, 1 waiting)  
- ✅ 3 sample messages
- ✅ Agent profiles (auto-created via database trigger)

## Alternative: Manual Supabase Reset

If you prefer to use the full seed data:

```bash
# This requires Docker Desktop to be running
pnpm supabase start
pnpm supabase db reset
```

But this approach uses local development, while the script above works with your remote Supabase instance.

## Troubleshooting

### "Docker Desktop not found"
- The remote setup script doesn't need Docker
- Only use Docker commands if you want local development

### "Service role key invalid"
- Double-check you copied the service_role key, not the anon key
- Make sure there are no extra spaces in the key

### "Users already exist"
- The script will detect existing users and skip creation
- It's safe to run the script multiple times

### "RLS policy errors"
- The database schema includes Row Level Security
- Make sure users are created through Supabase Auth (not direct SQL)

## Security Notes

🔒 **Never commit your service role key to git**  
🔒 **The service role key gives admin access to your database**  
🔒 **Only use test/development keys for this setup**  

---

**Project**: LiveSpark v1.0.0  
**Supabase Project**: your-project-ref  
**Environment**: Development  