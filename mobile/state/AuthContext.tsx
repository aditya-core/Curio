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
import Constants from 'expo-constants';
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
// import { AppState } from 'react-native';
import { Alert, AppState, Linking, Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { useSettings } from './SettingsContext';

WebBrowser.maybeCompleteAuthSession();

/**
 * Build the OAuth redirect URI — environment-aware.
 * - WEB BROWSER (the app running as a website in Chrome): redirect back to the
 *   page's own origin. That origin must be listed in Supabase → URL Configuration.
 * - Expo Go ('storeClient'): only exp:// links come back into the app.
 * - Installed/built app ('bare'/'standalone'): its own scheme, curio://.
 */
function computeRedirectUri(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.origin;
  }

  const linkingUri = Constants.linkingUri ?? '';
  const isExpoGo =
    Constants.appOwnership === 'expo' || /^exps?:\/\//i.test(linkingUri);

  if (isExpoGo) {
    return makeRedirectUri({ path: 'auth/callback' });
  }

  return makeRedirectUri({ scheme: 'curio', path: 'auth/callback' });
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

  /* ---------- Google sign-in ---------- */

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Supabase is not configured yet — see docs/AUTH-SETUP.md');

    const redirectTo = computeRedirectUri();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data.url) throw new Error('No OAuth URL returned by Supabase');

    let resolveRedirect: (url: string) => void = () => {};
    const redirectPromise = new Promise<string>((resolve) => {
      resolveRedirect = resolve;
    });
    const linkingSubscription =
      Platform.OS === 'web'
        ? null
        : Linking.addEventListener('url', ({ url }) => {
            if (url.startsWith(redirectTo)) resolveRedirect(url);
          });

    let callbackUrl: string | null = null;
    try {
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === 'success') {
        callbackUrl = result.url;
      } else if (result.type === 'dismiss' && Platform.OS !== 'web') {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl?.startsWith(redirectTo)) {
          callbackUrl = initialUrl;
        } else {
          callbackUrl = await Promise.race([
            redirectPromise,
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
          ]);
        }
      } else {
        throw new Error(
          `Sign-in browser ended with "${result.type}" — the redirect back into the app did not complete. Redirect URI was: ${redirectTo}`,
        );
      }
    } finally {
      linkingSubscription?.remove();
    }

    if (!callbackUrl) {
      throw new Error(
        `Google sign-in closed without returning to the app. Check that this exact redirect URI is allowed in Supabase: ${redirectTo}`,
      );
    }

    const [urlWithoutFragment, fragment = ''] = callbackUrl.split('#', 2);
    const query = urlWithoutFragment.split('?')[1] ?? '';
    const queryParams = new URLSearchParams(query);
    const fragmentParams = new URLSearchParams(fragment);
    const oauthError =
      queryParams.get('error_description') ??
      fragmentParams.get('error_description') ??
      queryParams.get('error') ??
      fragmentParams.get('error');
    if (oauthError) throw new Error(oauthError);

    const code = queryParams.get('code');
    if (code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
      return;
    }

    const access_token = fragmentParams.get('access_token') ?? queryParams.get('access_token');
    const refresh_token = fragmentParams.get('refresh_token') ?? queryParams.get('refresh_token');
    if (!access_token || !refresh_token) {
      throw new Error('Sign-in redirect did not return an authorization code or session');
    }

    const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
    if (sessionError) throw sessionError;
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
