/**
 * Supabase admin client — BACKEND ONLY, uses the SERVICE ROLE key.
 *
 * The service role key bypasses Row Level Security, which is exactly why it
 * can never ship in the mobile app. Here we use it for one narrow job:
 * verify the caller's Supabase JWT and read THEIR OWN profile row, so chat
 * answers can be personalised. If Supabase isn't configured, everything
 * degrades gracefully (personalisation is simply skipped).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cached: SupabaseClient | null = null;
let attempted = false;

/**
 * What kind of key is in SUPABASE_SERVICE_ROLE_KEY?
 *   'service_role' → correct (full backend access)
 *   'anon' / 'publishable' → WRONG key for the backend (public key)
 *   'secret' → new-style secret key, correct
 *   null → not set / unrecognised
 * Only the role NAME is returned, never the key.
 */
export function serviceKeyRole(): 'service_role' | 'anon' | 'publishable' | 'secret' | 'unknown' | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!key || key.includes('your-')) return null;
  if (key.startsWith('sb_publishable_')) return 'publishable';
  if (key.startsWith('sb_secret_')) return 'secret';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { role?: string };
      if (payload.role === 'service_role') return 'service_role';
      if (payload.role === 'anon') return 'anon';
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

/** Service-role client, or null when Supabase is not configured. Backend only. */
export function getAdmin(): SupabaseClient | null {
  if (attempted) return cached;
  attempted = true;
  const url = process.env.SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url.startsWith('https://') || !key || key.includes('your-')) {
    return null; // not configured → personalisation disabled, chat still works
  }
  cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}

/**
 * Identity comes ONLY from a verified Supabase JWT, never from the request body.
 * Returns the user id, or null if the token is missing/invalid.
 */
export async function verifyUserId(authHeader?: string): Promise<string | null> {
  const supabase = getAdmin();
  if (!supabase || !authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

const GOAL_LABELS: Record<string, string> = {
  'school-exams': 'preparing for school exams',
  'deep-understanding': 'building deep understanding',
  competitive: 'preparing for competitive exams',
  'helping-others': 'learning to help others',
};

const STYLE_LABELS: Record<string, string> = {
  quick: 'quick, clear answers',
  deep: 'detailed deep dives',
  socratic: 'being guided with questions before answers',
};

/**
 * Verify a Supabase access token (Authorization: Bearer …) and build a short
 * "about this student" block from their profile. Never trusts anything from
 * the request body — identity comes only from the verified JWT.
 */
export async function getPersonalisationFromToken(authHeader?: string): Promise<string | null> {
  const supabase = getAdmin();
  if (!supabase || !authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData.user) return null;

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, class_level, learning_goal, interests, learning_style, preferred_language')
      .eq('id', userData.user.id)
      .single();

    if (!profile) return null;

    const lines: string[] = [];
    if (profile.full_name) lines.push(`The student's name is ${profile.full_name.split(' ')[0]}.`);
    if (profile.class_level) lines.push(`They are in Class ${profile.class_level}.`);
    if (profile.learning_goal) lines.push(`Their goal: ${GOAL_LABELS[profile.learning_goal] ?? profile.learning_goal}.`);
    if (Array.isArray(profile.interests) && profile.interests.length > 0)
      lines.push(`They are most curious about: ${profile.interests.join(', ')}.`);
    if (profile.learning_style)
      lines.push(`They prefer: ${STYLE_LABELS[profile.learning_style] ?? profile.learning_style}.`);
    if (profile.preferred_language && profile.preferred_language !== 'English')
      lines.push(`Preferred language: ${profile.preferred_language}.`);

    return lines.length > 0 ? lines.join(' ') : null;
  } catch (err) {
    console.error('Personalisation lookup failed (continuing without it):', err);
    return null;
  }
}
