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
import { makeRedirectUri } from 'expo-auth-session';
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
import { AppState, Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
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
): Promise<string | null> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    await new Promise((r) => setTimeout(r, 2000));
    const controller = new AbortController();
    const requestTimeout = setTimeout(() => controller.abort(), 8000);
    let response: Response;
    try {
      response = await fetch(`${apiBase}/auth/last-code`, { signal: controller.signal });
    } catch {
      // The app may briefly lose LAN connectivity while the browser is foregrounded.
      continue;
    } finally {
      clearTimeout(requestTimeout);
    }
    if (!response.ok) {
      throw new Error(`Login relay returned HTTP ${response.status}. Check EXPO_PUBLIC_API_URL.`);
    }
    const body = (await response.json()) as { code?: string | null };
    if (body.code) return body.code;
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
  /** Shows the onboarding questions again so the student can edit their answers. */
  reopenOnboarding: () => Promise<void>;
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

  const fetchProfile = useCallback(async (user: User): Promise<Profile> => {
    if (!supabase) throw new Error('Supabase is not configured');

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();
    if (error) throw new Error(`Could not load your profile: ${error.message}`);

    let loadedProfile = data as Profile | null;
    if (!loadedProfile) {
      const metadata = user.user_metadata ?? {};
      const { data: createdProfile, error: createError } = await supabase
        .from('profiles')
        .upsert({
          id: user.id,
          email: user.email ?? null,
          full_name:
            typeof metadata.full_name === 'string'
              ? metadata.full_name
              : typeof metadata.name === 'string'
                ? metadata.name
                : null,
          avatar_url:
            typeof metadata.avatar_url === 'string'
              ? metadata.avatar_url
              : typeof metadata.picture === 'string'
                ? metadata.picture
                : null,
          preferred_language: 'English',
          onboarded: false,
        })
        .select('*')
        .single();
      if (createError) throw new Error(`Could not create your profile: ${createError.message}`);
      loadedProfile = createdProfile as Profile;
    }

    if (mounted.current) setProfile(loadedProfile);
    return loadedProfile;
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
          if (data.session?.user) await fetchProfile(data.session.user);
        } else {
          const raw = await AsyncStorage.getItem(DEMO_PROFILE_KEY);
          if (raw) {
            setDemoMode(true);
            setProfile(JSON.parse(raw) as Profile);
          }
        }
      } catch (error) {
        console.error('Could not restore the signed-in profile.', error);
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
        // Defer profile loading until Supabase has finished its auth callback.
        // fetchProfile creates the row if the database trigger has not yet run.
        const user = newSession.user;
        setTimeout(() => {
          void fetchProfile(user).catch((error: unknown) => {
            console.error('Could not load the signed-in profile.', error);
          });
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
    const appReturnTo =
      Platform.OS === 'web' ? null : makeRedirectUri();

    // Clear any stale one-time code from a previous attempt.
    let resetResponse: Response;
    try {
      const resetUrl = new URL(`${apiBase}/auth/reset`);
      if (appReturnTo) resetUrl.searchParams.set('return_to', appReturnTo);
      resetResponse = await fetch(resetUrl.toString());
    } catch {
      throw new Error(
        `Cannot reach the Curio backend at ${apiBase}. Is "npm run dev" running in the backend folder — and does the IP in mobile/.env match your laptop's current Wi-Fi IP?`,
      );
    }
    if (!resetResponse.ok) {
      throw new Error(
        `The Curio backend at ${apiBase} did not respond as expected (HTTP ${resetResponse.status}). Set EXPO_PUBLIC_API_URL to your laptop's backend address on port 3000.`,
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

    // Android resolves openBrowserAsync as soon as Chrome opens, while iOS
    // may wait for it to close. Start polling independently of that promise.
    let browserOpenError: unknown;
    void WebBrowser.openBrowserAsync(data.url).catch((error: unknown) => {
      browserOpenError = error;
    });
    const code = await waitForLoginCode(apiBase, 180_000);

    if (!code) {
      if (browserOpenError instanceof Error) throw browserOpenError;
      throw new Error(
        `Login timed out or was cancelled. Confirm Supabase → Authentication → URL Configuration allows this exact redirect URL: ${redirectTo}, then try again.`,
      );
    }

    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    );
    if (exchangeError) throw exchangeError;
    const ackController = new AbortController();
    const ackTimeout = setTimeout(() => ackController.abort(), 5000);
    try {
      const ackResponse = await fetch(`${apiBase}/auth/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
        signal: ackController.signal,
      });
      if (!ackResponse.ok) {
        console.warn(`Could not acknowledge the completed login relay (HTTP ${ackResponse.status}).`);
      }
    } catch (error) {
      console.warn('Could not acknowledge the completed login relay.', error);
    } finally {
      clearTimeout(ackTimeout);
    }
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
      const current = profile ?? (session?.user ? await fetchProfile(session.user) : null);
      if (!current) throw new Error('No signed-in user is available. Please sign in again.');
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
    [profile, session, fetchProfile, persistProfile, syncClassLevel],
  );

  const skipOnboarding = useCallback(async () => {
    const current = profile ?? (session?.user ? await fetchProfile(session.user) : null);
    if (!current) throw new Error('No signed-in user is available. Please sign in again.');
    await persistProfile({ ...current, onboarded: true });
  }, [profile, session, fetchProfile, persistProfile]);

  const reopenOnboarding = useCallback(async () => {
    const current = profile ?? (session?.user ? await fetchProfile(session.user) : null);
    if (!current) throw new Error('No signed-in user is available. Please sign in again.');
    // RootNavigator shows onboarding whenever onboarded === false.
    await persistProfile({ ...current, onboarded: false });
  }, [profile, session, fetchProfile, persistProfile]);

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
    reopenOnboarding,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
