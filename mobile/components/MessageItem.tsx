/**
 * MessageItem — renders one turn of the conversation.
 *
 * Design rule (from the spec): the USER gets a compact right-aligned bubble;
 * the ASSISTANT gets document-style flow (no bubble) + an action toolbar.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSettings } from '../state/SettingsContext';
import type { ChatTopic, Message } from '../state/ChatContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';
import Markdown from './Markdown';
import { SourceCard } from './SourceCard';
import { useToast } from './Toast';

type IconName = keyof typeof Ionicons.glyphMap;

interface Props {
  message: Message;
  isLast: boolean;
  isGenerating: boolean;
  onLike: (value: 'up' | 'down') => void;
  onRegenerate: () => void;
  /** Sends a suggested question as the next student message. */
  onFollowUp?: (text: string) => void;
  /** Topic of the previous answer in this chat, to detect a chapter switch. */
  previousTopic?: ChatTopic | null;
}

function ToolbarButton({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.toolBtn, { opacity: pressed ? 0.55 : 1 }]}
    >
      <Ionicons name={icon} size={17} color={active ? theme.colors.accent : theme.colors.textTertiary} />
    </Pressable>
  );
}

/** Tappable suggestion chips. Each tap sends the text as the next student message. */
function Chips({ label, items, onPick }: { label: string; items: string[]; onPick?: (text: string) => void }) {
  const theme = useTheme();
  const { colors } = theme;
  const { hapticsEnabled } = useSettings();
  if (!items.length || !onPick) return null;
  return (
    <View style={styles.followUps}>
      <Text style={[typography.micro, { color: colors.textTertiary, marginBottom: 6, letterSpacing: 1 }]}>{label}</Text>
      {items.map((q) => (
        <Pressable
          key={q}
          accessibilityRole="button"
          accessibilityLabel={`Ask: ${q}`}
          onPress={() => {
            if (hapticsEnabled) Haptics.selectionAsync();
            onPick(q);
          }}
          style={({ pressed }) => [
            styles.followUp,
            { borderColor: colors.border, backgroundColor: pressed ? colors.fill : colors.surface },
          ]}
        >
          <Ionicons name="arrow-forward-circle-outline" size={16} color={colors.accent} />
          <Text style={[typography.caption, { color: colors.textPrimary, flex: 1, marginLeft: spacing.sm }]}>{q}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function MessageItem({ message, isLast, isGenerating, onLike, onRegenerate, onFollowUp, previousTopic }: Props) {
  const theme = useTheme();
  const toast = useToast();
  const { hapticsEnabled } = useSettings();
  const { colors } = theme;

  const tap = (fn: () => void) => () => {
    if (hapticsEnabled) Haptics.selectionAsync();
    fn();
  };

  if (message.role === 'user') {
    return (
      <View style={styles.userRow}>
        <View style={[styles.userBubble, { backgroundColor: colors.userBubble }]}>
          {message.attachments?.length ? (
            <View style={styles.attachRow}>
              {message.attachments.map((a) => (
                <View key={a.id} style={[styles.attachChip, { backgroundColor: colors.fillStrong }]}>
                  <Ionicons
                    name={a.kind === 'image' ? 'image-outline' : 'document-text-outline'}
                    size={13}
                    color={colors.textSecondary}
                  />
                  <Text numberOfLines={1} style={[typography.micro, { color: colors.textSecondary, maxWidth: 140 }]}>
                    {a.name}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text style={[typography.body, { color: colors.userBubbleText }]}>{message.content}</Text>
        </View>
      </View>
    );
  }

  const streamingNow = isGenerating && isLast && !message.stopped && !message.isError && message.content === ''
    ? true
    : isGenerating && isLast;

  return (
    <View style={styles.assistantRow}>
      {/* Curio mark */}
      <View style={[styles.curioMark, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name="sparkles" size={13} color={colors.accent} />
      </View>

      <View style={styles.assistantBody}>
        {message.isError ? (
          <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
            <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
            <Text style={[typography.caption, { color: colors.danger, flex: 1, marginLeft: spacing.sm }]}>
              {message.content}
            </Text>
          </View>
        ) : message.content ? (
          <Markdown content={message.content} />
        ) : (
          <TypingIndicator />
        )}

        {/* Sources — full provenance with RAG (M3) */}
        {message.sources?.length ? (
          <View style={{ marginTop: spacing.sm }}>
            {message.sources.map((s, i) => (
              <SourceCard key={i} source={s} index={i} />
            ))}
          </View>
        ) : null}

        {/* Topic switch: the answer comes from a different chapter than the previous answer. */}
        {message.topic && previousTopic && message.topic.chapterTitle !== previousTopic.chapterTitle ? (
          <View style={[styles.switchNote, { backgroundColor: colors.accentSoft }]}>
            <Ionicons name="swap-horizontal-outline" size={14} color={colors.accent} />
            <Text style={[typography.caption, { color: colors.accent, marginLeft: spacing.sm, flex: 1 }]}>
              Switching to Chapter {message.topic.chapterNumber}: {message.topic.chapterTitle}
            </Text>
          </View>
        ) : null}

        {/* Chips: follow-ups (answered), options (unclear), closest sections (not covered). Only under the latest reply. */}
        {isLast && !isGenerating && !message.isError ? (
          <Chips
            label={message.status === 'clarification_required' ? 'DID YOU MEAN' : message.status === 'insufficient_context' ? 'CLOSEST IN THIS CHAPTER' : 'KEEP GOING'}
            items={message.status === 'insufficient_context' ? message.suggestions ?? [] : message.followUps ?? []}
            onPick={onFollowUp}
          />
        ) : null}

        {message.stopped ? (
          <View style={styles.stoppedRow}>
            <Ionicons name="pause-circle-outline" size={14} color={colors.textTertiary} />
            <Text style={[typography.micro, { color: colors.textTertiary, marginLeft: 4 }]}>GENERATION STOPPED</Text>
          </View>
        ) : null}

        {/* Action toolbar — appears under completed answers */}
        {!streamingNow && message.content && !message.isError ? (
          <View style={styles.toolbar}>
            <ToolbarButton
              icon="copy-outline"
              label="Copy"
              onPress={tap(async () => {
                await Clipboard.setStringAsync(message.content);
                toast('Copied to clipboard');
              })}
            />
            <ToolbarButton icon="thumbs-up-outline" label="Good answer" active={message.liked === 'up'} onPress={tap(() => onLike('up'))} />
            <ToolbarButton icon="thumbs-down-outline" label="Needs work" active={message.liked === 'down'} onPress={tap(() => onLike('down'))} />
            <ToolbarButton
              icon="volume-high-outline"
              label="Read aloud"
              onPress={tap(() => toast('Read aloud lands with the next milestone'))}
            />
            {isLast ? (
              <ToolbarButton icon="refresh-outline" label="Regenerate" onPress={tap(onRegenerate)} />
            ) : null}
            <ToolbarButton icon="share-outline" label="Share" onPress={tap(() => toast('Sharing arrives with accounts'))} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function TypingIndicator() {
  const theme = useTheme();
  return (
    <View style={styles.typing}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.typingDot, { backgroundColor: theme.colors.textTertiary, opacity: 0.4 + i * 0.25 }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  followUps: { marginTop: spacing.md, gap: spacing.sm },
  switchNote: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    marginTop: spacing.sm,
    borderRadius: radii.md,
  },
  followUp: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.lg },
  userBubble: {
    maxWidth: '86%',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md - 2,
    borderRadius: radii.lg,
    borderBottomRightRadius: radii.sm,
  },
  attachRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  attachChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  assistantRow: { flexDirection: 'row', marginTop: spacing.xl },
  curioMark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
    marginTop: 2,
  },
  assistantBody: { flex: 1, paddingRight: spacing.xs },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    marginLeft: -spacing.sm,
  },
  toolBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stoppedRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radii.md,
  },
  typing: { flexDirection: 'row', gap: 5, paddingVertical: spacing.sm },
  typingDot: { width: 7, height: 7, borderRadius: 4 },
});
