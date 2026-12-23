/**
 * ExploreScreen — discovery: subjects + learning tools (Curio-adapted).
 * Tapping a tool opens a new chat with the prompt prefilled.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import { useNavigation } from '@react-navigation/native';
import { ScreenHeader } from '../components/ui';
import { useChat } from '../state/ChatContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';

type IconName = keyof typeof Ionicons.glyphMap;

const SUBJECTS: { icon: IconName; name: string; detail: string }[] = [
  { icon: 'time-outline', name: 'History', detail: 'Classes 8–12 · NCERT' },
  { icon: 'earth-outline', name: 'Geography', detail: 'Classes 8–12 · NCERT' },
  { icon: 'business-outline', name: 'Political Science', detail: 'Classes 9–12 · NCERT' },
];

const TOOLS: { icon: IconName; title: string; desc: string; prompt: string }[] = [
  {
    icon: 'bulb-outline',
    title: 'Explain a concept',
    desc: 'Break down any idea simply',
    prompt: 'Explain this concept in simple terms with an everyday example: ',
  },
  {
    icon: 'document-text-outline',
    title: 'Summarize a chapter',
    desc: 'Key points in minutes',
    prompt: 'Summarize the key points of this chapter: ',
  },
  {
    icon: 'git-compare-outline',
    title: 'Compare events',
    desc: 'Similarities and differences',
    prompt: 'Compare these two events or movements: ',
  },
  {
    icon: 'school-outline',
    title: 'Quiz me',
    desc: 'Questions from your syllabus',
    prompt: 'Quiz me with 5 questions on: ',
  },
  {
    icon: 'git-network-outline',
    title: 'Timeline builder',
    desc: 'Events in order, with causes',
    prompt: 'Build a timeline of events with causes and effects for: ',
  },
  {
    icon: 'chatbox-ellipses-outline',
    title: 'Everyday connections',
    desc: 'Link textbooks to real life',
    prompt: 'How does this topic connect to everyday life in India today? ',
  },
];

export function ExploreScreen() {
  const theme = useTheme();
  const navigation = useNavigation<DrawerNavigationProp<Record<string, object | undefined>>>();
  const { send, newConversation } = useChat();
  const { colors } = theme;

  const startTool = (prompt: string) => {
    newConversation();
    send(prompt);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Explore" onMenu={() => navigation.openDrawer()} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl * 2 }}>
        <Text style={[typography.body, { color: colors.textSecondary, marginHorizontal: spacing.lg, marginTop: spacing.md }]}>
          Subjects and tools to spark your curiosity.
        </Text>

        {/* Subjects — horizontal cards */}
        <Text style={[typography.micro, { color: colors.textTertiary, margin: spacing.lg, marginBottom: spacing.sm }]}>
          SUBJECTS
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
          {SUBJECTS.map((s) => (
            <View key={s.name} style={[styles.subjectCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.subjectIcon, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name={s.icon} size={22} color={colors.accent} />
              </View>
              <Text style={[typography.bodyMedium, { color: colors.textPrimary, marginTop: spacing.md }]}>{s.name}</Text>
              <Text style={[typography.caption, { color: colors.textTertiary, marginTop: 2 }]}>{s.detail}</Text>
            </View>
          ))}
        </ScrollView>

        {/* Tools grid */}
        <Text style={[typography.micro, { color: colors.textTertiary, margin: spacing.lg, marginBottom: spacing.sm }]}>
          LEARNING TOOLS
        </Text>
        <View style={styles.grid}>
          {TOOLS.map((t) => (
            <Pressable
              key={t.title}
              onPress={() => startTool(t.prompt)}
              style={({ pressed }) => [
                styles.toolCard,
                {
                  backgroundColor: pressed ? colors.fill : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={[styles.toolIcon, { backgroundColor: colors.fill }]}>
                <Ionicons name={t.icon} size={19} color={colors.accent} />
              </View>
              <Text style={[typography.label, { color: colors.textPrimary, marginTop: spacing.md }]}>{t.title}</Text>
              <Text style={[typography.caption, { color: colors.textTertiary, marginTop: 2 }]}>{t.desc}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  subjectCard: {
    width: 170,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  subjectIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  toolCard: {
    width: '47.5%',
    minWidth: 150,
    flexGrow: 1,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  toolIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
