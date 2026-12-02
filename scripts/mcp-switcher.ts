import * as fs from 'fs';
import * as path from 'path';
import { homedir } from 'os';

const SETTINGS_PATH = path.join(homedir(), '.claude', 'settings.local.json');
const BACKUP_PATH = path.join(homedir(), '.claude', 'settings.local.backup.json');
const PROJECT_MCP_PATH = path.join(__dirname, '..', '.claude', 'mcp-config.json');
const MCP_SERVER_KEY = 'LiveSpark Supabase MCP';

interface Settings {
  permissions?: {
    allow?: string[];
    deny?: string[];
  };
  mcpServers?: Record<string, any>;
}

function getCurrentSettings(): Settings {
  if (fs.existsSync(SETTINGS_PATH)) {
    return JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
  }
  return {
    permissions: {
      allow: ['WebFetch(domain:docs.anthropic.com)'],
      deny: []
    }
  };
}

function saveSettings(settings: Settings): void {
  // Ensure directory exists
  const dir = path.dirname(SETTINGS_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2), 'utf8');
}

function activateLiveSparkMCP(): void {
  console.log('\n🚀 Activating LiveSpark Supabase MCP...\n');
  
  // Load project MCP config
  if (!fs.existsSync(PROJECT_MCP_PATH)) {
    console.error('❌ Error: Project MCP config not found');
    console.error(`   Expected at: ${PROJECT_MCP_PATH}`);
    process.exit(1);
  }
  
  const projectConfig = JSON.parse(fs.readFileSync(PROJECT_MCP_PATH, 'utf8'));
  
  // Load current settings
  const settings = getCurrentSettings();
  
  // Backup current settings
  fs.writeFileSync(BACKUP_PATH, JSON.stringify(settings, null, 2), 'utf8');
  
  // Add LiveSpark Supabase MCP server
  if (!settings.mcpServers) {
    settings.mcpServers = {};
  }
  
  settings.mcpServers[MCP_SERVER_KEY] = projectConfig.mcpServers[MCP_SERVER_KEY];
  
  // Save updated settings
  saveSettings(settings);
  
  console.log('✅ LiveSpark Supabase MCP activated!');
  console.log(`   Project: LiveSpark`);
  console.log(`   URL: ${projectConfig.mcpServers[MCP_SERVER_KEY].url}`);
  console.log('');
  console.log('⚠️  Please restart Claude for changes to take effect');
  console.log('');
}

function deactivateLiveSparkMCP(): void {
  console.log('\n🔄 Deactivating LiveSpark Supabase MCP...\n');
  
  const settings = getCurrentSettings();
  
  if (settings.mcpServers && settings.mcpServers[MCP_SERVER_KEY]) {
    delete settings.mcpServers[MCP_SERVER_KEY];
    
    // Remove mcpServers property if empty
    if (Object.keys(settings.mcpServers).length === 0) {
      delete settings.mcpServers;
    }
    
    saveSettings(settings);
    console.log('✅ LiveSpark Supabase MCP deactivated!');
    console.log('⚠️  Please restart Claude for changes to take effect');
  } else {
    console.log('ℹ️  LiveSpark Supabase MCP is not currently active');
  }
  console.log('');
}

function showStatus(): void {
  const settings = getCurrentSettings();
  
  console.log('\n=== MCP Server Status ===\n');
  
  if (settings.mcpServers && Object.keys(settings.mcpServers).length > 0) {
    console.log('Active MCP Servers:');
    for (const server of Object.keys(settings.mcpServers)) {
      if (server === MCP_SERVER_KEY) {
        console.log(`  • ${server} (LiveSpark Project) ✅`);
      } else {
        console.log(`  • ${server}`);
      }
    }
  } else {
    console.log('No MCP servers currently active');
  }
  
  console.log('');
  console.log('Usage:');
  console.log('  pnpm mcp:activate    - Activate LiveSpark Supabase MCP');
  console.log('  pnpm mcp:deactivate  - Deactivate LiveSpark Supabase MCP');
  console.log('  pnpm mcp:status      - Show current status');
  console.log('');
}

// Main execution
const action = process.argv[2] || 'status';

switch (action) {
  case 'activate':
    activateLiveSparkMCP();
    break;
  case 'deactivate':
    deactivateLiveSparkMCP();
    break;
  case 'status':
    showStatus();
    break;
  default:
    console.error(`Unknown action: ${action}`);
    console.log('Usage: tsx mcp-switcher.ts [activate|deactivate|status]');
    process.exit(1);
}
