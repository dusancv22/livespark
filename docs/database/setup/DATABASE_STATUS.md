# LiveSpark Database Status

## ✅ Current Status

**Database Setup**: ✅ COMPLETE  
**Migrations**: ✅ Applied (6 migrations)  
**Schema**: ✅ Ready (tables, RLS policies, triggers)  
**Users**: ❌ Empty (0 users)  
**Data**: ❌ Empty (0 websites, 0 sessions, 0 messages)  

## 🎯 Next Steps

### Option 1: Quick Setup (Recommended)

1. **Get Service Role Key**:
   - Visit: https://supabase.com/dashboard/project/your-project-ref/settings/api
   - Copy the `service_role` key (keep secure!)

2. **Run Setup**:
   ```bash
   SUPABASE_SERVICE_ROLE_KEY="your_key" pnpm db:setup
   ```

3. **Start Dashboard**:
   ```bash
   pnpm dev
   ```

4. **Login**: Use any test user from the script output

### Option 2: Manual Approach

If you prefer to manage users manually:
- Create users through Supabase Auth Dashboard
- Run custom SQL to insert test data
- Manually verify RLS policies

## 📋 What Will Be Created

The `db:setup` script creates:
- ✅ 3 test users with authentication
- ✅ 3 sample websites
- ✅ 2 chat sessions (1 active, 1 waiting)
- ✅ 3 sample messages
- ✅ Agent profiles (auto-generated)

## 🔧 Available Scripts

```bash
pnpm db:check     # Check database status (no API key needed)
pnpm db:setup     # Create users and seed data (requires service key)
pnpm dev          # Start the dashboard
```

## 🏗️ Database Schema Overview

### Core Tables:
- `auth.users` - Supabase Auth users
- `agent_profiles` - Agent metadata (auto-created via trigger)
- `websites` - Customer websites using LiveSpark
- `chat_sessions` - Individual chat conversations
- `chat_messages` - Messages within sessions

### Additional Tables:
- `agent_presence` - Real-time agent status
- `visitor_presence` - Real-time visitor tracking
- `typing_indicators` - Show when someone is typing
- `file_uploads` - Handle file attachments
- `webhook_endpoints` - External integrations
- `message_queue` - Async message processing
- `notification_preferences` - User notification settings

### Security:
- ✅ Row Level Security (RLS) enabled on all tables
- ✅ Proper policies for agent/visitor access
- ✅ Auto-profile creation trigger
- ✅ Secure UUID generation

## 🚨 Important Notes

- **Service Role Key**: Never commit to git, gives admin access
- **RLS Policies**: Users must be created via Supabase Auth, not direct SQL
- **Test Data**: Use development keys only for seeding
- **Dashboard**: Requires authenticated users to display data

---

**Project**: LiveSpark v1.0.0  
**Environment**: Development  
**Supabase**: your-project-ref.supabase.co  
**Last Updated**: 2025-01-11