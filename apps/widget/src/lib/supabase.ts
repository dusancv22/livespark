// Import only what we need from Supabase for smaller bundle
import { createClient } from '@supabase/supabase-js';

// Supabase configuration for widget (public access for visitors)
// Set in apps/widget/.env.local (see apps/widget/.env.example). Inlined by Vite at build time.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Create Supabase client optimized for minimal bundle size
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    debug: false,
  },
  realtime: {
    params: {
      eventsPerSecond: 5,
    },
  },
  global: {
    headers: {
      'x-livespark-client': 'widget',
    },
  },
  db: {
    schema: 'public',
  },
});

// Connection health check with retry
export const connectWithRetry = async (retries = 3, delay = 1000): Promise<boolean> => {
  for (let i = 0; i < retries; i++) {
    try {
      // Simple health check by querying a system table
      await supabase.from('chat_sessions').select('id').limit(1);
      return true;
    } catch (error) {
      if (i === retries - 1) {
        console.error('Failed to connect to Supabase after', retries, 'retries:', error);
        return false;
      }
      await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
    }
  }
  return false;
};

// Type definitions for the widget (simplified from full database schema)
export interface DatabaseTables {
  chat_sessions: {
    Row: {
      id: string;
      website_id: string;
      visitor_id: string;
      agent_id: string | null;
      status: 'waiting' | 'active' | 'closed';
      visitor_info: Record<string, any> | null;
      started_at: string;
      ended_at: string | null;
      created_at: string;
      updated_at: string;
    };
    Insert: {
      id?: string;
      website_id: string;
      visitor_id: string;
      agent_id?: string | null;
      status?: 'waiting' | 'active' | 'closed';
      visitor_info?: Record<string, any> | null;
      started_at?: string;
      ended_at?: string | null;
    };
  };
  chat_messages: {
    Row: {
      id: string;
      session_id: string;
      sender_type: 'visitor' | 'agent';
      sender_id: string;
      content: string;
      message_type: 'text' | 'image' | 'file';
      metadata: Record<string, any> | null;
      created_at: string;
    };
    Insert: {
      id?: string;
      session_id: string;
      sender_type: 'visitor' | 'agent';
      sender_id: string;
      content: string;
      message_type?: 'text' | 'image' | 'file';
      metadata?: Record<string, any> | null;
    };
  };
}