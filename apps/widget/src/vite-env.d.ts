/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. http://127.0.0.1:54321 for a local Supabase CLI stack */
  readonly VITE_SUPABASE_URL: string;
  /** Supabase anon (public) key. Never put the service_role key here: it ships to every visitor. */
  readonly VITE_SUPABASE_ANON_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
