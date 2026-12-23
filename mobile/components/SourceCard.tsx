/**
 * SourceCard — Curio's signature element (full metadata arrives with RAG in M3).
 * Compact, tappable provenance: Class · Subject · Chapter · Pages.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';
import type { Source } from '../types';
import { useToast } from './Toast';

export function SourceCard({ source, index }: { source: Source; index: number }) {
  const theme = useTheme();
  const toast = useToast();
  const pages =
    source.pageStart != null && source.pageEnd != null
      ? `Pages ${source.pageStart}–${source.pageEnd}`
      : source.pageStart != null
        ? `Page ${source.pageStart}`
        : null;

  return (
    <Pressable
      onPress={() => toast('Source preview arrives with the RAG milestone')}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.colors.accentSoft, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <View style={[styles.badge, { backgroundColor: theme.colors.accent }]}>
        <Text style={[typography.micro, { color: theme.colors.onAccent }]}>{index + 1}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[typography.label, { color: theme.colors.accent }]}>
          Class {source.class} · {source.subject}
        </Text>
        <Text numberOfLines={1} style={[typography.caption, { color: theme.colors.textPrimary, marginTop: 1 }]}>
          {source.chapter}
        </Text>
        {pages ? (
          <Text style={[typography.caption, { color: theme.colors.textTertiary, marginTop: 1 }]}>{pages}</Text>
        ) : null}
      </View>
      <Ionicons name="book-outline" size={16} color={theme.colors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
});
