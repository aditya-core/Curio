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
import Constants from 'expo-constants';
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
import { Alert, AppState, Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { useSettings } from './SettingsContext';

WebBrowser.maybeCompleteAuthSession();

/**
 * Build the OAuth redirect URI — environment-aware.
 *
 * Three different worlds must all work:
 *  - WEB BROWSER (the app running as a website in Chrome — how the project is
 *    being tested right now): the redirect MUST be a real http(s) URL — the
 *    page's own origin. makeRedirectUri() produces https://… here, which a
 *    plain-http dev server can never serve, so we use window.location.origin
 *    directly. The origin (e.g. http://localhost:8081, http://192.168.x.x:8081)
 *    must be listed in Supabase → Authentication → URL Configuration.
 *  - Expo Go ('storeClient'): the app can ONLY receive exp:// links. Derive the
 *    URI from the Metro dev server that loaded this bundle.
 *  - An installed/built app ('bare' or 'standalone' — e.g. the future APK):
 *    receives deep links on its OWN scheme (curio://, from app.json).
 *
 * DEVICE EVIDENCE THAT PINNED THIS DOWN: the runtime reported
 * {executionEnvironment: 'bare', appOwnership: null} — Expo's WEB constants
 * module (ExponentConstants.web.js) is the ONLY code path that returns exactly
 * that pair. The "app" was Chrome running the web bundle, all along.
 */
function computeRedirectUri(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.origin;
  }

  const env = Constants.executionEnvironment;

  // Expo Go / expo-dev-client: only exp:// links come back into the app.
  if (env === 'storeClient') {
    // Expo Go sets expoConfig.hostUri to the Metro dev server, e.g. '192.168.1.10:8081'.
    const hostUri = Constants.expoConfig?.hostUri?.split('?')[0];
    if (hostUri) return `exp://${hostUri}`;

    // Fallback: Expo Go's linkingUri, e.g. 'exp://192.168.1.10:8081/--/'.
    const linkingUri = Constants.linkingUri ?? '';
    if (/^exps?:\/\//.test(linkingUri)) return linkingUri.replace(/\/--($|\/.*$)/, '');
  }

  // Bare / standalone builds: use the app's own registered scheme.
  return makeRedirectUri({ scheme: 'curio' });
}

/**
 * TEMP DEBUG (remove once phone login works): show a native alert and wait for
 * OK. Terminal console.logs only appear on the laptop — if the login flow dies
 * on the phone, the person holding the phone sees "nothing is happening".
 * These popups make every step visible ON the phone screen.
 */
function alertStep(title: string, message: string): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [{ text: 'OK', onPress: () => resolve() }], {
      cancelable: false,
    });
  });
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
        // Profile row may be created by the DB trigger moments after signup —
        // fetch now and once more shortly after, in case the trigger is racing.
        fetchProfile(newSession.user.id);
        setTimeout(() => fetchProfile(newSession.user.id), 1500);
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

  /* ---------- Google sign-in ---------- */

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Supabase is not configured yet — see docs/AUTH-SETUP.md');

    const redirectTo = computeRedirectUri();
    console.log('REDIRECT URI EXACT >>>', redirectTo);
    console.log(
      'ENV DEBUG >>>',
      JSON.stringify({
        executionEnvironment: Constants.executionEnvironment,
        appOwnership: Constants.appOwnership,
        hostUri: Constants.expoConfig?.hostUri,
        linkingUri: Constants.linkingUri,
      }),
    );

    // TEMP DEBUG: step 1 — prove the button handler runs, and show WHERE we are.
    await alertStep(
      'DEBUG 1/3',
      `Login button tapped.\n\nRedirect URI:\n${redirectTo}\n\nEnvironment: ${Constants.executionEnvironment}`,
    );

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data.url) throw new Error('No OAuth URL returned by Supabase');

    // TEMP DEBUG: step 2 — the browser is about to open.
    await alertStep('DEBUG 2/3', 'Opening the Google sign-in browser now…');

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

    // TEMP DEBUG: step 3 — what the browser handed back to the app.
    await alertStep(
      'DEBUG 3/3',
      `Browser finished.\nResult type: ${result.type}${
        result.type === 'success' ? `\n\nReturned URL:\n${result.url}` : ''
      }`,
    );

    // NOTE: this used to be a silent `return` — a dismissed/failed redirect made
    // the app do nothing at all, with zero feedback. That was the "nothing is
    // happening" black hole. Now it always surfaces.
    if (result.type !== 'success') {
      throw new Error(
        `Sign-in browser ended with "${result.type}" — the redirect back into the app did not complete. Redirect URI was: ${redirectTo}`,
      );
    }

    // Tokens arrive in the URL fragment: ...#access_token=...&refresh_token=...
    const fragment = result.url.includes('#')
      ? result.url.split('#')[1]
      : (result.url.split('?')[1] ?? '');
    const params = new URLSearchParams(fragment);
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');
    const oauthError = params.get('error_description') ?? params.get('error');
    if (oauthError) throw new Error(oauthError);
    if (!access_token || !refresh_token) throw new Error('Sign-in redirect did not return a session');

    await supabase.auth.setSession({ access_token, refresh_token });
    // onAuthStateChange above takes it from here.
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
