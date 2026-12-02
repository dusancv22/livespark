import { createClient } from '@supabase/supabase-js'
import type { Database } from '@livespark/shared'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase environment variables. Available env vars:', Object.keys(import.meta.env).filter(key => key.startsWith('VITE_')))
  throw new Error('Missing Supabase environment variables. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env.local file.')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
    redirectTo: window.location.origin
  },
  realtime: {
    params: {
      eventsPerSecond: 10
    }
  }
})

// Verify client initialization
supabase.auth.getSession().catch(error => {
  console.error('Supabase client initialization failed:', error)
})