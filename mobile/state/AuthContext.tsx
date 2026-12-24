/**
 * AuthContext — who is using the app, and how they want to learn.
 *
 * States:
 *  loading       → checking for a saved session (show branded loader)
 *  signed out    → LoginScreen (first-time users land HERE, never in chat)
 *  signed in, not onboarded → OnboardingScreen (the 4 questions)
 *  signed in + onboarded    → the main app
 *
 * DEMO MODE: if Supabase env vars aren't set yet, the login screen offers
 * "Continue in demo mode" so the app stays fully testable while the real
 * Google login is being configured (docs/AUTH-SETUP.md).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { useSettings } from './SettingsContext';

/**
 * Poll the backend's login relay for the one-time PKCE code (see signInWithGoogle).
 * Returns null on timeout/cancel. The code alone is worthless: exchanging it
 * requires the code_verifier that only this app instance created (PKCE).
 */
async function waitForLoginCode(
  apiBase: string,
  timeoutMs: number,
  wasBrowserClosed: () => boolean,
): Promise<string | null> {
  const startedAt = Date.now();
  let closedAt: number | null = null;
  while (Date.now() - startedAt < timeoutMs) {
    await new Promise((r) => setTimeout(r, 2000));
    try {
      const res = await fetch(`${apiBase}/auth/last-code`);
      if (res.ok) {
        const body = (await res.json()) as { code?: string | null };
        if (body.code) return body.code;
      }
    } catch {
      // transient network hiccup — keep polling
    }
    // If the user closed the browser tab and no code shows up shortly after,
    // they cancelled — don't keep them staring at a spinner for minutes.
    if (wasBrowserClosed()) {
      if (closedAt === null) closedAt = Date.now();
      else if (Date.now() - closedAt > 6000) return null;
    }
  }
  return null;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  class_level: number | null;
  learning_goal: string | null;
  interests: string[] | null;
  learning_style: string | null;
  preferred_language: string | null;
  onboarded: boolean;
}

export interface OnboardingAnswers {
  classLevel: number;
  goal: 'school-exams' | 'deep-understanding' | 'competitive' | 'helping-others';
  interests: string[];
  learningStyle: 'quick' | 'deep' | 'socratic';
}

interface AuthContextValue {
  loading: boolean;
  configured: boolean;
  demoMode: boolean;
  session: Session | null;
  profile: Profile | null;
  signedIn: boolean;
  signInWithGoogle: () => Promise<void>;
  continueInDemoMode: () => Promise<void>;
  signOut: () => Promise<void>;
  saveOnboarding: (answers: OnboardingAnswers) => Promise<void>;
  skipOnboarding: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_PROFILE_KEY = 'curio.demoProfile.v1';

const DEMO_USER_ID = 'demo-user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const configured = isSupabaseConfigured();
  const { set: setSetting } = useSettings();
  const mounted = useRef(true);

  /* ---------- profile helpers ---------- */

  const fetchProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    if (mounted.current && data) setProfile(data as Profile);
  }, []);

  const syncClassLevel = useCallback(
    (answers: Pick<OnboardingAnswers, 'classLevel' | 'learningStyle'>) => {
      // Keep the on-device settings in sync with the account so the whole app
      // (including default response mode) reflects onboarding immediately.
      setSetting('classLevel', answers.classLevel);
      setSetting('defaultMode', answers.learningStyle);
    },
    [setSetting],
  );

  /* ---------- boot: restore session (or demo) ---------- */

  useEffect(() => {
    mounted.current = true;
    (async () => {
      try {
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          setSession(data.session);
          if (data.session?.user) await fetchProfile(data.session.user.id);
        } else {
          const raw = await AsyncStorage.getItem(DEMO_PROFILE_KEY);
          if (raw) {
            setDemoMode(true);
            setProfile(JSON.parse(raw) as Profile);
          }
        }
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();
    return () => {
      mounted.current = false;
    };
  }, [fetchProfile]);

  /* ---------- auth state listener (token refresh, sign-out) ---------- */

  useEffect(() => {
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (newSession?.user) {
        // Defer the profile fetch one tick: supabase-js invokes this callback
        // while it is still processing the auth event, and updating state
        // synchronously from inside it can trigger React warnings. The profile
        // row may also be created by the DB trigger moments after signup, so
        // fetch now and once more shortly after, in case the trigger is racing.
        const userId = newSession.user.id;
        setTimeout(() => {
          void fetchProfile(userId);
          setTimeout(() => void fetchProfile(userId), 1500);
        }, 0);
      } else {
        setProfile(null);
      }
    });

    // Refresh tokens only while the app is foregrounded (Supabase RN best practice).
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') supabase!.auth.startAutoRefresh();
      else supabase!.auth.stopAutoRefresh();
    });

    return () => {
      sub.subscription.unsubscribe();
      appStateSub.remove();
    };
  }, [fetchProfile]);

  /* ---------- Google sign-in (PKCE login relay — no deep links) ---------- */

  /**
   * HOW THIS LOGIN WORKS (and why it cannot hang):
   *
   * The classic mobile OAuth flow depends on the OS handing the redirect back
   * into the app via a deep link (curio:// / exp://). On some devices that
   * handoff never happens — the browser spins forever, and no JavaScript can
   * repair a missing deep-link handler inside an already-built app.
   *
   * This flow uses plain http only:
   *  1. The app asks Supabase for a Google sign-in URL with redirectTo set to
   *     OUR BACKEND: http://<backend-ip>:3000/auth/return.
   *  2. The browser opens; the user completes Google login; Supabase redirects
   *     the browser to that plain http page — every browser can open it.
   *  3. The backend shows "✅ You are signed in" and stores the one-time code.
   *  4. The app polls the backend, picks the code up, and exchanges it for a
   *     session (PKCE: the code is useless without the code_verifier that only
   *     this app instance holds — see backend/src/index.ts).
   */
  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Supabase is not configured yet — see docs/AUTH-SETUP.md');

    const apiBase = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
    if (!apiBase) {
      throw new Error(
        'EXPO_PUBLIC_API_URL is not set in mobile/.env — add your laptop backend address, e.g. http://192.168.29.237:3000, then restart with npx expo start -c',
      );
    }
    const redirectTo = `${apiBase}/auth/return`;
    console.log('LOGIN RELAY >>>', redirectTo);

    // Clear any stale one-time code from a previous attempt.
    try {
      await fetch(`${apiBase}/auth/reset`);
    } catch {
      throw new Error(
        `Cannot reach the Curio backend at ${apiBase}. Is "npm run dev" running in the backend folder — and does the IP in mobile/.env match your laptop's current Wi-Fi IP?`,
      );
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data.url) throw new Error('No OAuth URL returned by Supabase');
    // auth-js >= 2.121 supports several PKCE flows at once; pass this flow's
    // id to the exchange below so OUR stored verifier is used, never another's.
    const flowId = data.flowId ?? undefined;

    // Open the browser WITHOUT waiting on a deep link back — that handoff is
    // exactly what some devices cannot do. The result arrives via the relay.
    let browserClosed = false;
    WebBrowser.openBrowserAsync(data.url)
      .then(() => {
        browserClosed = true;
      })
      .catch(() => {
        browserClosed = true;
      });

    const code = await waitForLoginCode(apiBase, 180_000, () => browserClosed);
    WebBrowser.dismissBrowser().catch(() => {});

    if (!code) {
      throw new Error(
        `Login timed out. If the browser got stuck loading after the Google login, set Supabase → Authentication → URL Configuration → Site URL (and Redirect URLs) to: ${redirectTo}`,
      );
    }

    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    );
    if (exchangeError) throw exchangeError;
    // onAuthStateChange above takes it from here → profile load → onboarding.
  }, []);

  /* ---------- demo mode ---------- */

  const continueInDemoMode = useCallback(async () => {
    const demoProfile: Profile = {
      id: DEMO_USER_ID,
      email: 'demo@curio.local',
      full_name: 'Curio Learner',
      avatar_url: null,
      class_level: null,
      learning_goal: null,
      interests: null,
      learning_style: null,
      preferred_language: 'English',
      onboarded: false,
    };
    setDemoMode(true);
    setProfile(demoProfile);
    await AsyncStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(demoProfile)).catch(() => {});
  }, []);

  /* ---------- sign out ---------- */

  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setDemoMode(false);
    await AsyncStorage.removeItem(DEMO_PROFILE_KEY).catch(() => {});
  }, []);

  /* ---------- onboarding ---------- */

  const persistProfile = useCallback(async (next: Profile) => {
    setProfile(next);
    if (demoMode || !supabase) {
      await AsyncStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(next)).catch(() => {});
      return;
    }
    // Upsert covers both "trigger created the row" and "row missing" cases.
    const { error } = await supabase.from('profiles').upsert({
      id: next.id,
      email: next.email,
      full_name: next.full_name,
      avatar_url: next.avatar_url,
      class_level: next.class_level,
      learning_goal: next.learning_goal,
      interests: next.interests,
      learning_style: next.learning_style,
      preferred_language: next.preferred_language,
      onboarded: next.onboarded,
    });
    if (error) throw new Error(`Could not save your profile: ${error.message}`);
  }, [demoMode]);

  const saveOnboarding = useCallback(
    async (answers: OnboardingAnswers) => {
      const current = profile;
      if (!current) throw new Error('No profile loaded');
      const next: Profile = {
        ...current,
        class_level: answers.classLevel,
        learning_goal: answers.goal,
        interests: answers.interests,
        learning_style: answers.learningStyle,
        onboarded: true,
      };
      await persistProfile(next);
      syncClassLevel(answers);
    },
    [profile, persistProfile, syncClassLevel],
  );

  const skipOnboarding = useCallback(async () => {
    if (!profile) return;
    await persistProfile({ ...profile, onboarded: true });
  }, [profile, persistProfile]);

  const value: AuthContextValue = {
    loading,
    configured,
    demoMode,
    session,
    profile,
    signedIn: !!session || demoMode,
    signInWithGoogle,
    continueInDemoMode,
    signOut,
    saveOnboarding,
    skipOnboarding,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
