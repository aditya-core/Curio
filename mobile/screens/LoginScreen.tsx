/**
 * LoginScreen — the first screen anyone ever sees (no session → here).
 * Premium, minimal: Curio wordmark, value props, one Google button.
 * If Supabase isn't configured yet, offers demo mode + points to the setup doc.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../state/AuthContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, shadows, spacing, typography } from '../theme/tokens';
import { useToast } from '../components/Toast';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * TEMP diagnostic (remove once phone login is verified): proves ON SCREEN which
 * build is running and which login relay URL the app actually baked in. If this
 * line is missing from the login screen, the pulled code is not running.
 */
function relayLabel(): string {
  const base = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
  return base ? `login v2 · relay: ${base}/auth/return` : 'login v2 · EXPO_PUBLIC_API_URL not set!';
}

const VALUE_PROPS: { icon: IconName; text: string }[] = [
  { icon: 'book-outline', text: 'Grounded in NCERT — not guesswork' },
  { icon: 'chatbubbles-outline', text: 'Conversations, not lectures' },
  { icon: 'sparkles-outline', text: 'Curiosity-driven, at your pace' },
];

export function LoginScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { configured, signInWithGoogle, continueInDemoMode } = useAuth();
  const [busy, setBusy] = useState(false);
  const { colors } = theme;

  const onGoogle = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Sign-in failed — try again');
    } finally {
      setBusy(false);
    }
  };

  const onDemo = async () => {
    setBusy(true);
    try {
      await continueInDemoMode();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.hero}>
        <View style={[styles.logoMark, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name="sparkles" size={30} color={colors.accent} />
        </View>
        <Text style={[typography.display, { color: colors.textPrimary, marginTop: spacing.lg }]}>Curio</Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.xs }]}>
          NCERT conversations, made natural
        </Text>

        <View style={styles.props}>
          {VALUE_PROPS.map((p) => (
            <View key={p.text} style={styles.propRow}>
              <Ionicons name={p.icon} size={17} color={colors.accent} />
              <Text style={[typography.caption, { color: colors.textSecondary, marginLeft: spacing.md }]}>{p.text}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.actions}>
        {configured ? (
          <>
            <Pressable
              onPress={onGoogle}
              disabled={busy}
              style={({ pressed }) => [
                styles.googleBtn,
                shadows.subtle,
                { backgroundColor: colors.surface, borderColor: colors.borderStrong, opacity: busy ? 0.7 : pressed ? 0.85 : 1 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <>
                  <Ionicons name="logo-google" size={19} color="#DB4437" />
                  <Text style={[typography.bodyMedium, { color: colors.textPrimary, marginLeft: spacing.md }]}>
                    Continue with Google
                  </Text>
                </>
              )}
            </Pressable>
            <Text style={[typography.micro, { color: colors.textTertiary, textAlign: 'center', marginTop: spacing.lg, lineHeight: 16 }]}>
              By continuing you agree to Curio's Terms and Privacy Policy.{'\n'}Your data stays yours — we never sell it.
            </Text>
            <Text style={[typography.micro, { color: colors.textTertiary, textAlign: 'center', marginTop: spacing.sm }]}>
              {relayLabel()}
            </Text>
          </>
        ) : (
          <>
            <View style={[styles.notice, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="construct-outline" size={18} color={colors.accent} />
              <Text style={[typography.caption, { color: colors.textPrimary, flex: 1, marginLeft: spacing.md }]}>
                Google sign-in isn't configured yet.{'\n'}See docs/AUTH-SETUP.md to connect Supabase — or explore the app now.
              </Text>
            </View>
            <Pressable
              onPress={onDemo}
              disabled={busy}
              style={({ pressed }) => [
                styles.demoBtn,
                { backgroundColor: colors.accent, opacity: busy ? 0.7 : pressed ? 0.85 : 1 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <Text style={[typography.bodyMedium, { color: colors.onAccent }]}>Continue in demo mode</Text>
              )}
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between', paddingHorizontal: spacing.xl },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logoMark: {
    width: 72,
    height: 72,
    borderRadius: radii.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  props: { marginTop: spacing.xxxl, gap: spacing.md },
  propRow: { flexDirection: 'row', alignItems: 'center' },
  actions: { paddingBottom: spacing.xl, gap: spacing.md },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    borderRadius: radii.lg,
    marginBottom: spacing.sm,
  },
  demoBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    borderRadius: radii.pill,
  },
});
