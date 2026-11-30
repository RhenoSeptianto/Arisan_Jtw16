import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const AUTH_INTERNAL_DOMAIN =
  (import.meta.env.VITE_AUTH_INTERNAL_DOMAIN as string | undefined) || 'jtw16.local';

export const MEMBER_SHARED_USERNAME =
  (import.meta.env.VITE_MEMBER_SHARED_USERNAME as string | undefined) || 'anggota';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-id') &&
    !supabaseAnonKey.includes('your-supabase-anon-key'),
);

/**
 * Mengubah username pengurus (misal: "admin", "bendahara1") menjadi format
 * email internal Supabase Auth tanpa menampilkan email di UI.
 */
export function usernameToInternalEmail(username: string): string {
  const normalized = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  if (!normalized) {
    throw new Error('Username tidak valid.');
  }
  return `${normalized}@${AUTH_INTERNAL_DOMAIN}`;
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);
