/**
 * OnboardingScreen — 4 quick questions right after first login.
 * Answers are saved to the user's Supabase profile and later personalise
 * every Curio answer ("so my API can be more personalised").
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth, type OnboardingAnswers } from '../state/AuthContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';
import { useToast } from '../components/Toast';

type IconName = keyof typeof Ionicons.glyphMap;

const CLASSES = [8, 9, 10, 11, 12];

const GOALS: { key: OnboardingAnswers['goal']; icon: IconName; title: string; desc: string }[] = [
  { key: 'school-exams', icon: 'school-outline', title: 'School exams', desc: 'Score well in class and board exams' },
  { key: 'deep-understanding', icon: 'bulb-outline', title: 'Deep understanding', desc: 'Really get why things happened' },
  { key: 'competitive', icon: 'ribbon-outline', title: 'Competitive exams', desc: 'Strong foundation for the future' },
  { key: 'helping-others', icon: 'people-outline', title: 'Helping others learn', desc: 'Teach juniors, siblings, or friends' },
];

const SUBJECTS = ['History', 'Geography', 'Political Science'];

const STYLES: { key: OnboardingAnswers['learningStyle']; icon: IconName; title: string; desc: string }[] = [
  { key: 'quick', icon: 'flash-outline', title: 'Quick answers', desc: 'Short and clear, straight to the point' },
  { key: 'deep', icon: 'water-outline', title: 'Deep dives', desc: 'Detailed, with context and connections' },
  { key: 'socratic', icon: 'help-buoy-outline', title: 'Guide me with questions', desc: 'Make me think before you tell me' },
];

export function OnboardingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { profile, saveOnboarding, skipOnboarding } = useAuth();
  const { colors } = theme;

  // Prefilled from the saved profile, so "Edit my answers" from Profile keeps what was chosen.
  const [step, setStep] = useState(0);
  const [classLevel, setClassLevel] = useState<number>(profile?.class_level ?? 10);
  const [goal, setGoal] = useState<OnboardingAnswers['goal'] | null>(
    (profile?.learning_goal as OnboardingAnswers['goal'] | null) ?? null,
  );
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? []);
  const [style, setStyle] = useState<OnboardingAnswers['learningStyle'] | null>(
    (profile?.learning_style as OnboardingAnswers['learningStyle'] | null) ?? null,
  );
  const [saving, setSaving] = useState(false);

  const firstName = profile?.full_name?.split(' ')[0] ?? 'there';

  const canContinue =
    step === 0 ? classLevel != null : step === 1 ? goal != null : step === 2 ? interests.length > 0 : style != null;

  const next = async () => {
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    setSaving(true);
    try {
      await saveOnboarding({
        classLevel,
        goal: goal ?? 'deep-understanding',
        interests,
        learningStyle: style ?? 'quick',
      });
      toast(`You're all set, ${firstName}!`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save — try again');
    } finally {
      setSaving(false);
    }
  };

  const skip = async () => {
    try {
      await skipOnboarding();
    } catch {
      toast('Could not skip — try again');
    }
  };

  const toggleInterest = (s: string) =>
    setInterests((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top + spacing.lg }]}>
      {/* header: progress + skip */}
      <View style={styles.header}>
        <View style={styles.dots}>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={[
                styles.dot,
                { backgroundColor: i <= step ? colors.accent : colors.fillStrong, width: i === step ? 22 : 8 },
              ]}
            />
          ))}
        </View>
        <Pressable onPress={skip} hitSlop={8}>
          <Text style={[typography.label, { color: colors.textTertiary }]}>Skip for now</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {step === 0 && (
          <>
            <Text style={[typography.display, { color: colors.textPrimary }]}>
              Hi {firstName}! 👋{'\n'}Which class are you in?
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.sm }]}>
              Curio grounds every answer in your NCERT textbook.
            </Text>
            <View style={styles.classRow}>
              {CLASSES.map((n) => (
                <Pressable
                  key={n}
                  onPress={() => setClassLevel(n)}
                  style={[
                    styles.classChip,
                    {
                      backgroundColor: classLevel === n ? colors.accent : colors.surface,
                      borderColor: classLevel === n ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text style={[typography.heading, { color: classLevel === n ? colors.onAccent : colors.textPrimary }]}>
                    {n}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {step === 1 && (
          <>
            <Text style={[typography.display, { color: colors.textPrimary }]}>
              How do you plan to use Curio?
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.sm }]}>
              This shapes how Curio talks to you.
            </Text>
            <View style={styles.options}>
              {GOALS.map((g) => {
                const selected = goal === g.key;
                return (
                  <OptionCard
                    key={g.key}
                    icon={g.icon}
                    title={g.title}
                    desc={g.desc}
                    selected={selected}
                    onPress={() => setGoal(g.key)}
                  />
                );
              })}
            </View>
          </>
        )}

        {step === 2 && (
          <>
            <Text style={[typography.display, { color: colors.textPrimary }]}>
              Which subjects spark your curiosity?
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.sm }]}>
              Pick all that interest you.
            </Text>
            <View style={styles.options}>
              {SUBJECTS.map((s) => {
                const selected = interests.includes(s);
                const icon: IconName =
                  s === 'History' ? 'time-outline' : s === 'Geography' ? 'earth-outline' : 'business-outline';
                return (
                  <OptionCard
                    key={s}
                    icon={icon}
                    title={s}
                    desc={selected ? 'Selected' : 'Tap to select'}
                    selected={selected}
                    onPress={() => toggleInterest(s)}
                  />
                );
              })}
            </View>
          </>
        )}

        {step === 3 && (
          <>
            <Text style={[typography.display, { color: colors.textPrimary }]}>
              How do you like to learn?
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.sm }]}>
              You can change this any time in chat.
            </Text>
            <View style={styles.options}>
              {STYLES.map((s) => (
                <OptionCard
                  key={s.key}
                  icon={s.icon}
                  title={s.title}
                  desc={s.desc}
                  selected={style === s.key}
                  onPress={() => setStyle(s.key)}
                />
              ))}
            </View>
          </>
        )}
      </ScrollView>

      {/* footer nav */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
        {step > 0 ? (
          <Pressable onPress={() => setStep(step - 1)} style={styles.backBtn} hitSlop={8}>
            <Ionicons name="arrow-back" size={20} color={colors.textSecondary} />
            <Text style={[typography.label, { color: colors.textSecondary, marginLeft: spacing.sm }]}>Back</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Pressable
          onPress={next}
          disabled={!canContinue || saving}
          style={({ pressed }) => [
            styles.nextBtn,
            {
              backgroundColor: canContinue ? colors.accent : colors.fillStrong,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          {saving ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <>
              <Text style={[typography.bodyMedium, { color: canContinue ? colors.onAccent : colors.textTertiary }]}>
                {step === 3 ? 'Start exploring' : 'Continue'}
              </Text>
              <Ionicons
                name={step === 3 ? 'sparkles' : 'arrow-forward'}
                size={18}
                color={canContinue ? colors.onAccent : colors.textTertiary}
                style={{ marginLeft: spacing.sm }}
              />
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function OptionCard({
  icon,
  title,
  desc,
  selected,
  onPress,
}: {
  icon: IconName;
  title: string;
  desc: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: selected ? colors.accentSoft : pressed ? colors.fill : colors.surface,
          borderColor: selected ? colors.accent : colors.border,
        },
      ]}
    >
      <View style={[styles.optionIcon, { backgroundColor: selected ? colors.accent : colors.fill }]}>
        <Ionicons name={icon} size={19} color={selected ? colors.onAccent : colors.textSecondary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[typography.bodyMedium, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 1 }]}>{desc}</Text>
      </View>
      {selected ? <Ionicons name="checkmark-circle" size={21} color={colors.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
  },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 8, borderRadius: 4 },
  body: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxxl, paddingBottom: spacing.xl },
  classRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xxl, flexWrap: 'wrap' },
  classChip: {
    width: 58,
    height: 58,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  options: { marginTop: spacing.xl, gap: spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  optionIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.lg,
    borderRadius: radii.pill,
  },
});
