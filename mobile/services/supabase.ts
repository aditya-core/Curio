/**
 * Supabase client — used by the mobile app for AUTH + the user's OWN profile row.
 *
 * SECURITY MODEL (read this once, remember it forever):
 * - The anon key below is SAFE in the app. It is public by design: Supabase
 *   grants it no special powers, and Row Level Security (see database/schema.sql)
 *   restricts it to "the signed-in user's own profile row, nothing else".
 * - The SERVICE ROLE key is the dangerous one — it bypasses RLS. It lives ONLY
 *   in backend/.env and must never appear in mobile code.
 */
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export function isSupabaseConfigured(): boolean {
  return (
    SUPABASE_URL.startsWith('https://') &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_ANON_KEY.includes('your-')
  );
}

// createClient throws on an empty URL, so guard: when unconfigured we export
// null and the app runs in demo mode instead (see AuthContext).
export const supabase = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: AsyncStorage,          // session survives app restarts
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,       // no browser URL in native apps
        // PKCE: the OAuth flow returns a one-time ?code= (query parameter)
        // instead of tokens in the URL fragment. This is what lets the login
        // relay work (see backend/src/index.ts /auth/return) — and it is the
        // recommended, more secure flow for native apps.
        flowType: 'pkce',
      },
    })
  : null;
