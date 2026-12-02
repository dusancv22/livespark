# LiveSpark Supabase MCP Server Configuration

## Overview

The Supabase MCP (Model Context Protocol) server enables Claude to directly interact with your Supabase database through a secure interface. This allows for database queries, schema management, real-time operations, and more directly from Claude.

This setup uses a **project-specific approach** to avoid conflicts with other Supabase projects you may have.

## Configuration Management

### Project Configuration
Located at: `.claude/mcp-config.json`

This file contains the LiveSpark-specific Supabase MCP configuration. It uses the
hosted Supabase MCP URL scoped to the LiveSpark project via `project_ref`.

### MCP Switcher
The project includes a switcher script that allows you to activate/deactivate the LiveSpark Supabase MCP server without conflicts with other projects.

## Features

The Supabase MCP server provides access to:

- **Database Operations**
  - Execute SQL queries
  - Insert, update, delete data
  - Create and modify tables
  - Manage database schemas

- **Real-time Features**
  - Subscribe to database changes
  - Manage real-time channels
  - Handle presence

- **Storage**
  - Upload and manage files
  - Create and manage buckets
  - Handle file permissions

- **Authentication**
  - Manage users
  - Handle authentication flows
  - Configure auth settings

- **Edge Functions**
  - Deploy serverless functions
  - Manage function configurations
  - Monitor function logs

## Usage

### Activating the LiveSpark Supabase MCP

1. **Activate the server** for this project:
   ```bash
   pnpm mcp:activate
   ```

2. **Restart Claude** for the changes to take effect

3. Claude will now have access to your LiveSpark Supabase instance

### Deactivating the LiveSpark Supabase MCP

When switching to another project:
```bash
pnpm mcp:deactivate
```

### Checking Status

To see which MCP servers are currently active:
```bash
pnpm mcp:status
```

### What Claude Can Do

Once activated, Claude can:
- Query your database
- Create tables and schemas
- Manage data
- Set up real-time subscriptions
- Deploy edge functions

## Security Notes

- The MCP config is project-scoped using `project_ref`
- The hosted MCP server uses OAuth; no service role key is stored in this repo
- Keep read-only mode enabled if you only need query access
- Never expose the service role key in client-side code

## Testing Connection

To verify your Supabase connection is working:

```bash
# Run the connection test script
pnpm supabase:test
```

Expected output:
- ✅ Auth system connected
- ✅ Database connected
- ✅ Realtime connected

## Troubleshooting

### MCP Server Not Available
1. Make sure you've activated it: `pnpm mcp:activate`
2. Restart Claude after activation
3. Check status with: `pnpm mcp:status`
4. Verify the MCP URL (including `project_ref`) is correct in `.claude/mcp-config.json`

### Switching Between Projects
If you have multiple Supabase projects:
1. Deactivate current: `pnpm mcp:deactivate`
2. Navigate to other project
3. Activate that project's MCP server
4. Restart Claude

### Connection Issues
1. Check your internet connection
2. Verify Supabase project is active
3. Ensure credentials are correct in `.env.local`
4. Try regenerating API keys in Supabase dashboard

### Database Queries Failing
1. Check Row Level Security (RLS) policies
2. Verify table names and schemas
3. Ensure proper permissions are set

## Environment Variables

The following environment variables are used:

- `VITE_SUPABASE_URL`: Your Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: Anonymous key for frontend
- `SUPABASE_SERVICE_KEY`: Service role key for backend-only scripts (not used by MCP)

## Important Commands

```bash
# Test Supabase connection
pnpm supabase:test

# Start local Supabase instance
pnpm supabase:start

# Run database migrations
pnpm supabase:migrate

# Generate TypeScript types
pnpm supabase:types

# Deploy edge functions
pnpm supabase:functions:deploy
```

## Next Steps

1. Create your database schema
2. Set up Row Level Security policies
3. Configure real-time subscriptions
4. Deploy edge functions for serverless logic

## Resources

- [Supabase Documentation](https://supabase.com/docs)
- [MCP Protocol Specification](https://modelcontextprotocol.io)
- [Supabase MCP Server](https://github.com/supabase-community/supabase-mcp)
