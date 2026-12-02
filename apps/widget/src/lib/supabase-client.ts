// Supabase client for the LiveSpark widget.
//
// Built from the three official Supabase clients the widget uses: database (PostgREST),
// Realtime and Auth. createClient() from @supabase/supabase-js would also bundle the Storage
// and Functions clients, which the widget never calls, and that alone pushed the widget past
// its 50 KB gzip budget. The wiring below mirrors what createClient() does for these three.

import { AuthClient, RealtimeClient } from '@supabase/supabase-js';
import type { RealtimeChannel, RealtimeChannelOptions } from '@supabase/supabase-js';
import { PostgrestClient } from '@supabase/postgrest-js';

// Set in apps/widget/.env.local (see apps/widget/.env.example). Inlined by Vite at build time.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const auth = new AuthClient({
  url: `${SUPABASE_URL}/auth/v1`,
  headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  // Each visitor gets an anonymous Supabase session (see ensureVisitorAuth). Use our own
  // storage key so it never collides with a Supabase session of the host website.
  storageKey: 'livespark-visitor-auth',
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: false,
});

/** The visitor's session token, or the anon key before the visitor has signed in. */
const getAccessToken = async (): Promise<string> => {
  const { data } = await auth.getSession();
  return data.session?.access_token ?? SUPABASE_ANON_KEY;
};

/** fetch for database requests: sends the API key and the current access token. */
const fetchWithAuth: typeof fetch = async (input, init) => {
  const headers = new Headers(init?.headers);
  if (!headers.has('apikey')) headers.set('apikey', SUPABASE_ANON_KEY);
  if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${await getAccessToken()}`);
  return fetch(input, { ...init, headers });
};

const rest = new PostgrestClient(`${SUPABASE_URL}/rest/v1`, {
  headers: { apikey: SUPABASE_ANON_KEY },
  schema: 'public',
  fetch: fetchWithAuth,
});

const realtime = new RealtimeClient(`${SUPABASE_URL.replace(/^http/, 'ws')}/realtime/v1`, {
  params: { apikey: SUPABASE_ANON_KEY, eventsPerSecond: 10 },
  accessToken: getAccessToken,
});

// Keep Realtime on the current token, as createClient() does
let lastAccessToken: string | undefined;
auth.onAuthStateChange((event, session) => {
  if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.access_token !== lastAccessToken) {
    lastAccessToken = session?.access_token;
    void realtime.setAuth();
  } else if (event === 'SIGNED_OUT') {
    lastAccessToken = undefined;
    void realtime.setAuth();
  }
});

/** The subset of the supabase-js client API that the widget uses. */
export const supabase = {
  auth,
  realtime,
  from: (relation: string) => rest.from(relation),
  rpc: (fn: string, args?: Record<string, unknown>) => rest.rpc(fn, args),
  channel: (name: string, options: RealtimeChannelOptions = { config: {} }) => realtime.channel(name, options),
  removeChannel: (channel: RealtimeChannel) => realtime.removeChannel(channel),
};

/**
 * Returns true when this browser already holds a visitor session.
 * Registered visitors need it: their database rows belong to that session's user.
 */
export const hasVisitorAuth = async (): Promise<boolean> => {
  const { data } = await supabase.auth.getSession();
  return !!data.session?.user;
};

/**
 * Makes sure this browser has an anonymous Supabase session and returns its user id.
 *
 * Row-level security uses that id (auth.uid()) to let a visitor register, create chat
 * sessions and read messages for their own conversations only. Requires anonymous
 * sign-ins to be enabled in the Supabase project.
 */
export const ensureVisitorAuth = async (): Promise<string> => {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) {
    return data.session.user.id;
  }

  const { data: signIn, error } = await supabase.auth.signInAnonymously();
  if (error || !signIn.user) {
    throw new Error(`Could not start a visitor session: ${error?.message ?? 'no user returned'}`);
  }
  return signIn.user.id;
};

// Error handling utilities
export const getHumanReadableError = (error: any): string => {
  if (error.code === 'PGRST000') {
    return 'Service temporarily unavailable. Please try again.';
  }
  if (error.code === 'PGRST116') {
    return 'Service is busy. Please wait a moment and try again.';
  }
  if (error.message?.includes('network') || error.message?.includes('fetch')) {
    return 'Connection lost. Attempting to reconnect...';
  }
  if (error.code === '42P01') {
    return 'Service configuration error. Please contact support.';
  }
  if (error.message?.includes('timeout')) {
    return 'Request timed out. Please try again.';
  }
  if (error.message?.includes('rate limit')) {
    return 'Too many requests. Please wait a moment and try again.';
  }
  
  return error.message || 'An unexpected error occurred. Please try again.';
};

export const isRetryableError = (error: any): boolean => {
  const retryableCodes = ['PGRST000', 'PGRST001', 'PGRST116', '08000', '08003', '08006'];
  return retryableCodes.includes(error.code) || 
         error.message?.includes('network') ||
         error.message?.includes('timeout') ||
         error.message?.includes('fetch') ||
         error.code === 'NetworkError' ||
         error.name === 'AbortError';
};

// Enhanced retry utility with exponential backoff
export const withRetry = async <T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  initialDelay = 1000,
  backoffMultiplier = 2,
  context = 'operation'
): Promise<T> => {
  let lastError: any;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        console.log(`🔄 Retrying ${context} (attempt ${attempt + 1}/${maxRetries + 1})`);
      }
      return await fn();
    } catch (error) {
      lastError = error;
      
      if (attempt === maxRetries) {
        console.error(`❌ ${context} failed after ${maxRetries + 1} attempts:`, error);
        throw error;
      }
      
      if (!isRetryableError(error)) {
        console.error(`❌ ${context} failed with non-retryable error:`, error);
        throw error;
      }
      
      const delay = Math.min(initialDelay * Math.pow(backoffMultiplier, attempt), 30000);
      console.log(`⏳ ${context} failed, retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
};

// Enhanced visitor registration validation with comprehensive error handling
export const validateVisitorRegistration = async (sessionId: string): Promise<{
  isValid: boolean;
  error?: string;
  canRetry?: boolean;
}> => {
  if (!sessionId || typeof sessionId !== 'string') {
    return {
      isValid: false,
      error: 'Invalid session ID format',
      canRetry: false
    };
  }

  try {
    console.log('🔐 Validating visitor registration for session:', sessionId);
    
    const result = await withRetry(
      async () => {
        const { data, error } = await supabase.rpc('is_visitor_registered', {
          session_uuid: sessionId
        });
        
        if (error) {
          throw error;
        }
        
        return data;
      },
      2,  // 2 retries for RPC calls
      1500,
      1.5,
      'visitor registration validation'
    );
    
    const isValid = result === true;
    console.log(isValid ? '✅ Visitor registration validated' : '❌ Visitor not registered');
    return { isValid };
    
  } catch (error) {
    console.error('❌ Visitor registration validation failed:', error);
    
    const humanError = getHumanReadableError(error);
    const canRetry = isRetryableError(error);
    
    return {
      isValid: false,
      error: humanError,
      canRetry
    };
  }
};

// Enhanced health check with detailed error reporting
export const healthCheck = async (): Promise<{
  isHealthy: boolean;
  error?: string;
  latency?: number;
}> => {
  const startTime = Date.now();
  
  try {
    // Simple connectivity test - just check if we can query the table
    const { error } = await supabase
      .from('chat_sessions')
      .select('id')
      .limit(1);
    
    const latency = Date.now() - startTime;
    
    if (error) {
      return {
        isHealthy: false,
        error: getHumanReadableError(error),
        latency
      };
    }
    
    return { isHealthy: true, latency };
  } catch (error) {
    const latency = Date.now() - startTime;
    return {
      isHealthy: false,
      error: getHumanReadableError(error),
      latency
    };
  }
};

// Enhanced connection retry with detailed feedback
export const connectWithRetry = async (retries = 3, delay = 1000): Promise<{
  success: boolean;
  error?: string;
  latency?: number;
  attempts: number;
}> => {
  let lastError: string | undefined;
  let bestLatency: number | undefined;
  
  for (let i = 0; i < retries; i++) {
    try {
      console.log(`🔄 Connection attempt ${i + 1}/${retries}`);
      
      const healthResult = await healthCheck();
      
      if (healthResult.latency !== undefined) {
        bestLatency = bestLatency === undefined ? healthResult.latency : Math.min(bestLatency, healthResult.latency);
      }
      
      if (healthResult.isHealthy) {
        console.log(`✅ Connection successful (${healthResult.latency}ms)`);
        return {
          success: true,
          latency: healthResult.latency,
          attempts: i + 1
        };
      }
      
      lastError = healthResult.error || 'Health check failed';
      throw new Error(lastError);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      lastError = errorMessage;
      console.error(`❌ Connection attempt ${i + 1} failed:`, errorMessage);
    }
    
    if (i < retries - 1) {
      const waitTime = Math.min(delay * Math.pow(2, i), 10000);
      console.log(`⏳ Retrying connection in ${waitTime}ms...`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
  }
  
  console.error(`❌ All ${retries} connection attempts failed`);
  return {
    success: false,
    error: lastError || 'Connection failed after all attempts',
    latency: bestLatency,
    attempts: retries
  };
};

// RPC call wrapper with comprehensive error handling
export const callRPCWithErrorHandling = async <T>(
  rpcName: string,
  params: Record<string, any>,
  context = 'RPC call'
): Promise<{
  data: T | null;
  error?: string;
  canRetry?: boolean;
}> => {
  try {
    console.log(`🔧 Executing ${rpcName}:`, params);
    
    const result = await withRetry(
      async () => {
        const { data, error } = await supabase.rpc(rpcName, params);
        
        if (error) {
          throw error;
        }
        
        return data;
      },
      3,
      1000,
      2,
      `${context} (${rpcName})`
    );
    
    console.log(`✅ ${rpcName} completed successfully`);
    return { data: result };
    
  } catch (error) {
    console.error(`❌ ${rpcName} failed:`, error);
    
    const humanError = getHumanReadableError(error);
    const canRetry = isRetryableError(error);
    
    return {
      data: null,
      error: humanError,
      canRetry
    };
  }
};