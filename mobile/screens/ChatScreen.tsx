/**
 * ChatScreen (the Learn tab) — landing with Start session, empty session, active conversation.
 *
 * States covered: landing, empty session, active conversation,
 * AI generating (typing dots → progressive text), stopped, error + retry.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import { useNavigation } from '@react-navigation/native';
import { Composer } from '../components/Composer';
import { MessageItem } from '../components/MessageItem';
import { ModelSelectorSheet } from '../components/ModelSelectorSheet';
import { IconButton } from '../components/ui';
import { useChat, type ChatTopic, type Message } from '../state/ChatContext';
import { STUDY_MODES, useSettings } from '../state/SettingsContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';
import { greetingForNow } from '../utils/time';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Topics Curio can teach right now. The user only names a topic; the backend
 * finds the right source material. This list is the on-screen menu for now and
 * will come from the database once RAG topics are loaded.
 */
const TOPICS: { icon: IconName; title: string; subtitle: string; prompt: string }[] = [
  {
    icon: 'flag-outline',
    title: 'Nationalism in India',
    subtitle: 'Class 10 History · NCERT',
    prompt: 'I want to study Nationalism in India. Give me a short overview and ask what I would like to explore.',
  },
];

/** The topic of the nearest earlier answer in this chat (for the chapter-switch note). */
function previousTopicFor(msgs: Message[], index: number): ChatTopic | null {
  for (let i = index - 1; i >= 0; i--) {
    if (msgs[i].role === 'assistant' && msgs[i].topic) return msgs[i].topic ?? null;
  }
  return null;
}

export function ChatScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<DrawerNavigationProp<Record<string, object | undefined>>>();
  const { colors } = theme;
  const {
    activeId,
    activeMessages,
    isGenerating,
    draft,
    setDraft,
    send,
    stop,
    regenerate,
    likeMessage,
    newConversation,
  } = useChat();
  const { defaultMode } = useSettings();
  const [modeSheet, setModeSheet] = useState(false);
  // True after the student taps Start session, so the empty session shows the topic prompt.
  const [sessionStarted, setSessionStarted] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);
  const [nearBottom, setNearBottom] = useState(true);

  const modeName = STUDY_MODES.find((m) => m.key === defaultMode)?.name ?? 'Quick Answer';

  // Auto-scroll only while the user is near the bottom (never yank them up).
  useEffect(() => {
    if (nearBottom && activeMessages.length > 0) {
      const t = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
      return () => clearTimeout(t);
    }
  }, [activeMessages, nearBottom]);

  const hasMessages = activeMessages.length > 0;
  const showLanding = !hasMessages && !sessionStarted;
  const showEmptySession = !hasMessages && sessionStarted;
  const showWelcome = showLanding || showEmptySession;

  const startSession = () => {
    newConversation();
    setSessionStarted(true);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      {/* header */}
      <View
        style={[
          styles.header,
          { paddingTop: insets.top + spacing.sm, borderBottomColor: colors.border, backgroundColor: colors.background },
        ]}
      >
        <IconButton name="menu" onPress={() => navigation.openDrawer()} accessibilityLabel="Open conversations" color={colors.textPrimary} />
        <Text numberOfLines={1} style={[typography.heading, { color: colors.textPrimary, flex: 1, textAlign: 'center' }]}>
          {!hasMessages ? 'Learn' : activeMessages[0]?.content.slice(0, 28) ?? 'Learn'}
        </Text>
        <View style={{ flexDirection: 'row' }}>
          <IconButton name="create-outline" onPress={startSession} accessibilityLabel="Start session" color={colors.textPrimary} />
        </View>
      </View>

      {showWelcome ? (
        <ScrollView contentContainerStyle={[styles.welcome, { paddingBottom: spacing.xxxl }]}>
          <Text style={[typography.display, { color: colors.textPrimary, marginTop: spacing.xl }]}>
            {showLanding ? 'Learn' : 'What do you want to study?'}
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.sm }]}>
            {showLanding
              ? 'Curio teaches a focused set of topics from your textbooks, and does it well. Pick a topic to start a session.'
              : 'Pick a topic below, or type the topic name in the message box.'}
          </Text>

          <Text style={[typography.micro, { color: colors.textTertiary, marginTop: spacing.xxl, letterSpacing: 1 }]}>
            AVAILABLE NOW
          </Text>
          <View style={styles.starters}>
            {TOPICS.map((s) => (
              <Pressable
                key={s.title}
                onPress={() => {
                  setSessionStarted(true);
                  send(s.prompt);
                }}
                style={({ pressed }) => [
                  styles.starter,
                  { backgroundColor: pressed ? colors.fill : colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={[styles.starterIcon, { backgroundColor: colors.accentSoft }]}>
                  <Ionicons name={s.icon} size={18} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>{s.title}</Text>
                  <Text style={[typography.caption, { color: colors.textTertiary, marginTop: 1 }]}>{s.subtitle}</Text>
                </View>
                <Ionicons name="arrow-forward" size={15} color={colors.textTertiary} />
              </Pressable>
            ))}
          </View>

          {showLanding ? (
            <Pressable
              onPress={startSession}
              accessibilityRole="button"
              style={({ pressed }) => [styles.startButton, { backgroundColor: colors.accent, opacity: pressed ? 0.9 : 1 }]}
            >
              <Ionicons name="play" size={18} color={colors.onAccent} />
              <Text style={[typography.label, { color: colors.onAccent, marginLeft: spacing.sm }]}>Start session</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          data={activeMessages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.messages}
          onScroll={(e) => {
            const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
            setNearBottom(contentOffset.y + layoutMeasurement.height >= contentSize.height - 120);
          }}
          scrollEventThrottle={200}
          renderItem={({ item, index }) => (
            <MessageItem
              message={item}
              isLast={index === activeMessages.length - 1}
              isGenerating={isGenerating}
              onLike={(v) => likeMessage(item.id, v)}
              onRegenerate={regenerate}
              onFollowUp={(text) => send(text)}
              previousTopic={previousTopicFor(activeMessages, index)}
            />
          )}
          ListFooterComponent={<View style={{ height: spacing.lg }} />}
        />
      )}

      {/* mode chip row + composer */}
      <View style={{ backgroundColor: colors.background }}>
        <View style={styles.modeRow}>
          <Pressable onPress={() => setModeSheet(true)} style={[styles.modeChip, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Ionicons name="options-outline" size={14} color={colors.textSecondary} />
            <Text style={[typography.micro, { color: colors.textSecondary, marginLeft: 5 }]}>{modeName.toUpperCase()}</Text>
            <Ionicons name="chevron-down" size={12} color={colors.textTertiary} style={{ marginLeft: 3 }} />
          </Pressable>
        </View>
        <Composer value={draft} onChangeText={setDraft} onSend={send} onStop={stop} generating={isGenerating} />
      </View>

      <ModelSelectorSheet visible={modeSheet} onClose={() => setModeSheet(false)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  welcome: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxxl },
  starters: { marginTop: spacing.md, gap: spacing.md },
  startButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xxl,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
  },
  starter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  starterIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messages: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  modeRow: { flexDirection: 'row', justifyContent: 'center', paddingBottom: spacing.sm },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
});
