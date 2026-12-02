import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

// Supabase client factory function - apps should provide their own configuration
export const createSupabaseClient = (supabaseUrl: string, supabaseKey: string): SupabaseClient<Database> => {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Supabase URL and key are required to create a client');
  }

  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
};

// Connection management utilities
export const connectWithRetry = async (client: SupabaseClient<Database>, retries = 3, delay = 1000): Promise<void> => {
  for (let i = 0; i < retries; i++) {
    try {
      // Test connection by getting current session
      await client.auth.getSession();
      return;
    } catch (error) {
      if (i === retries - 1) {
        throw new Error(`Failed to connect to Supabase after ${retries} retries: ${error}`);
      }
      await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
    }
  }
};

// Auth helpers
export const getCurrentUser = async (client: SupabaseClient<Database>) => {
  const { data: { user }, error } = await client.auth.getUser();
  if (error) throw error;
  return user;
};

export const signOut = async (client: SupabaseClient<Database>) => {
  const { error } = await client.auth.signOut();
  if (error) throw error;
};

// Type-safe database queries
export type DatabaseTables = Database['public']['Tables'];
export type TableName = keyof DatabaseTables;
export type TableRow<T extends TableName> = DatabaseTables[T]['Row'];
export type TableInsert<T extends TableName> = DatabaseTables[T]['Insert'];
export type TableUpdate<T extends TableName> = DatabaseTables[T]['Update'];