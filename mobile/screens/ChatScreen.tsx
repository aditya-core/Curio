/**
 * ChatScreen — home / new chat / active conversation (one screen, state-driven).
 *
 * States covered: first-time welcome, empty chat, active conversation,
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
import { useChat, type Message } from '../state/ChatContext';
import { STUDY_MODES, useSettings } from '../state/SettingsContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';
import { greetingForNow } from '../utils/time';

type IconName = keyof typeof Ionicons.glyphMap;

const STARTERS: { icon: IconName; title: string; subtitle: string; prompt: string }[] = [
  {
    icon: 'book-outline',
    title: 'Explain a chapter',
    subtitle: 'Nationalism in India, simplified',
    prompt: 'Explain the Non-Cooperation Movement in simple terms.',
  },
  {
    icon: 'help-circle-outline',
    title: 'Ask a follow-up',
    subtitle: 'Go deeper on anything',
    prompt: 'Why did they do that?',
  },
  {
    icon: 'git-compare-outline',
    title: 'Connect the dots',
    subtitle: 'History ↔ geography ↔ politics',
    prompt: 'How did geography influence where ancient civilisations developed?',
  },
  {
    icon: 'school-outline',
    title: 'Quiz me',
    subtitle: 'Test what you know',
    prompt: 'Quiz me on the causes of the Civil Disobedience Movement.',
  },
];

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

  const showWelcome = !activeId || activeMessages.length === 0;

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
          {showWelcome ? 'Curio' : activeMessages[0]?.content.slice(0, 28) ?? 'Curio'}
        </Text>
        <View style={{ flexDirection: 'row' }}>
          <IconButton name="create-outline" onPress={newConversation} accessibilityLabel="New chat" color={colors.textPrimary} />
        </View>
      </View>

      {showWelcome ? (
        <ScrollView contentContainerStyle={[styles.welcome, { paddingBottom: spacing.xxxl }]}>
          <Text style={[typography.display, { color: colors.textPrimary, marginTop: spacing.xxl }]}>
            {greetingForNow()}
          </Text>
          <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.sm }]}>
            What would you like to explore today?{'\n'}History, geography, politics — and the connections between them.
          </Text>

          <View style={styles.starters}>
            {STARTERS.map((s) => (
              <Pressable
                key={s.title}
                onPress={() => send(s.prompt)}
                style={({ pressed }) => [
                  styles.starter,
                  {
                    backgroundColor: pressed ? colors.fill : colors.surface,
                    borderColor: colors.border,
                  },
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
  starters: { marginTop: spacing.xxxl, gap: spacing.md },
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
