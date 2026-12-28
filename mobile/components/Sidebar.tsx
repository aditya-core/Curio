/**
 * Sidebar — the navigation drawer (ChatGPT pattern), adapted for Curio:
 * search, New chat, grouped history (Pinned / Today / Previous 7 days / Older /
 * Archived), per-conversation actions, profile footer.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DrawerContentComponentProps } from '@react-navigation/drawer';
import { useAuth } from '../state/AuthContext';
import { useChat, type ConversationMeta } from '../state/ChatContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';
import { formatRelativeTime, historyGroup } from '../utils/time';
import { Avatar, Divider, IconButton, SectionTitle } from './ui';
import { useToast } from './Toast';

type IconName = keyof typeof Ionicons.glyphMap;

export function Sidebar(props: DrawerContentComponentProps) {
  // Chat actions must bring the chat screen back, even when Profile (or another drawer screen) is showing.
  const goToChat = () => props.navigation.navigate('Main', { screen: 'ChatTab' });
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const {
    conversations,
    activeId,
    openConversation,
    newConversation,
    renameConversation,
    togglePin,
    toggleArchive,
    deleteConversation,
  } = useChat();
  const { profile, demoMode } = useAuth();
  const { colors } = theme;
  const userName = profile?.full_name ?? 'Curio Learner';

  const [search, setSearch] = useState('');
  const [actionFor, setActionFor] = useState<ConversationMeta | null>(null);
  const [renameFor, setRenameFor] = useState<ConversationMeta | null>(null);
  const [renameText, setRenameText] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => !q || c.title.toLowerCase().includes(q));
  }, [conversations, search]);

  const pinned = filtered.filter((c) => c.pinned && !c.archived);
  const groups = {
    today: filtered.filter((c) => !c.pinned && !c.archived && historyGroup(c.updatedAt) === 'today'),
    week: filtered.filter((c) => !c.pinned && !c.archived && historyGroup(c.updatedAt) === 'week'),
    older: filtered.filter((c) => !c.pinned && !c.archived && historyGroup(c.updatedAt) === 'older'),
    archived: filtered.filter((c) => c.archived),
  };

  const open = (id: string) => {
    openConversation(id);
    props.navigation.closeDrawer();
    goToChat();
  };

  const sections: { title: string; items: ConversationMeta[] }[] = [
    { title: 'Pinned', items: pinned },
    { title: 'Today', items: groups.today },
    { title: 'Previous 7 days', items: groups.week },
    { title: 'Older', items: groups.older },
    { title: 'Archived', items: groups.archived },
  ].filter((s) => s.items.length > 0);

  const renderSection = ({ item }: { item: { title: string; items: ConversationMeta[] } }) => (
    <View>
      <SectionTitle>{item.title}</SectionTitle>
      {item.items.map((c) => (
        <Pressable
          key={c.id}
          onPress={() => open(c.id)}
          onLongPress={() => setActionFor(c)}
          style={({ pressed }) => [
            styles.convoRow,
            {
              backgroundColor: activeId === c.id ? colors.accentSoft : pressed ? colors.fill : 'transparent',
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              typography.label,
              {
                color: activeId === c.id ? colors.accent : colors.textPrimary,
                flex: 1,
                fontWeight: activeId === c.id ? '600' : '400',
              },
            ]}
          >
            {c.title}
          </Text>
          {c.pinned ? <Ionicons name="bookmark" size={13} color={colors.textTertiary} style={{ marginRight: 6 }} /> : null}
          <Text style={[typography.micro, { color: colors.textTertiary }]}>{formatRelativeTime(c.updatedAt)}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.surface, paddingTop: insets.top + spacing.md }]}>
      {/* header */}
      <View style={styles.header}>
        <Text style={[typography.title, { color: colors.textPrimary }]}>Curio</Text>
        <IconButton name="close" onPress={() => props.navigation.closeDrawer()} accessibilityLabel="Close menu" />
      </View>

      {/* search */}
      <View style={[styles.search, { backgroundColor: colors.fill }]}>
        <Ionicons name="search" size={17} color={colors.textTertiary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search conversations"
          placeholderTextColor={colors.textTertiary}
          style={[typography.label, { color: colors.textPrimary, flex: 1, paddingVertical: 0 }]}
        />
      </View>

      {/* new chat */}
      <Pressable
        onPress={() => {
          newConversation();
          props.navigation.closeDrawer();
          goToChat();
        }}
        style={({ pressed }) => [
          styles.newChat,
          { backgroundColor: colors.accent, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Ionicons name="add" size={19} color={colors.onAccent} />
        <Text style={[typography.label, { color: colors.onAccent, marginLeft: spacing.sm }]}>Start session</Text>
      </Pressable>

      {/* history */}
      <FlatList
        style={{ flex: 1 }}
        data={sections}
        keyExtractor={(s) => s.title}
        renderItem={renderSection}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="chatbubbles-outline" size={30} color={colors.textTertiary} />
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.md, textAlign: 'center' }]}>
              {search ? 'No conversations match your search.' : 'No conversations yet. Start your first chat!'}
            </Text>
          </View>
        }
      />

      {/* profile footer */}
      <View style={{ paddingBottom: Math.max(insets.bottom, spacing.md) }}>
        <Divider />
        <Pressable
          onPress={() => {
            props.navigation.closeDrawer();
            props.navigation.navigate('ProfileScreen');
          }}
          style={({ pressed }) => [styles.profile, { backgroundColor: pressed ? colors.fill : 'transparent' }]}
        >
          <Avatar name={userName} />
          <View style={{ flex: 1, marginLeft: spacing.md }}>
            <Text numberOfLines={1} style={[typography.label, { color: colors.textPrimary }]}>{userName}</Text>
            <Text style={[typography.micro, { color: colors.textTertiary }]}>
              {demoMode ? 'DEMO MODE' : 'FREE PLAN'}
            </Text>
          </View>
          <Ionicons name="settings-outline" size={19} color={colors.textTertiary} />
        </Pressable>
      </View>

      {/* long-press action sheet */}
      <Modal visible={!!actionFor} transparent animationType="fade" onRequestClose={() => setActionFor(null)}>
        <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={() => setActionFor(null)}>
          <Pressable style={[styles.actionSheet, { backgroundColor: colors.surface }]}>
            <Text numberOfLines={1} style={[typography.caption, { color: colors.textTertiary, padding: spacing.lg }]}>
              {actionFor?.title}
            </Text>
            <Divider />
            <ActionItem icon="create-outline" label="Rename" onPress={() => {
              if (actionFor) {
                setRenameText(actionFor.title);
                setRenameFor(actionFor);
                setActionFor(null);
              }
            }} />
            <ActionItem
              icon="bookmark-outline"
              label={actionFor?.pinned ? 'Unpin' : 'Pin'}
              onPress={() => {
                if (actionFor) togglePin(actionFor.id);
                setActionFor(null);
              }}
            />
            <ActionItem icon="share-outline" label="Share" onPress={() => { setActionFor(null); toast('Sharing arrives with accounts'); }} />
            <ActionItem
              icon="archive-outline"
              label={actionFor?.archived ? 'Unarchive' : 'Archive'}
              onPress={() => {
                if (actionFor) toggleArchive(actionFor.id);
                setActionFor(null);
              }}
            />
            <ActionItem
              icon="trash-outline"
              label="Delete"
              danger
              onPress={() => {
                const c = actionFor;
                setActionFor(null);
                if (c) {
                  Alert.alert('Delete conversation', `Delete "${c.title}"? This cannot be undone.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => deleteConversation(c.id) },
                  ]);
                }
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* rename modal */}
      <Modal visible={!!renameFor} transparent animationType="fade" onRequestClose={() => setRenameFor(null)}>
        <View style={[styles.backdrop, { backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.xl }]}>
          <View style={[styles.renameBox, { backgroundColor: colors.surface }]}>
            <Text style={[typography.heading, { color: colors.textPrimary }]}>Rename conversation</Text>
            <TextInput
              value={renameText}
              onChangeText={setRenameText}
              style={[styles.renameInput, { borderColor: colors.border, color: colors.textPrimary }]}
              autoFocus
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.lg }}>
              <Pressable onPress={() => setRenameFor(null)} hitSlop={8}>
                <Text style={[typography.label, { color: colors.textSecondary, padding: spacing.sm }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (renameFor && renameText.trim()) renameConversation(renameFor.id, renameText.trim());
                  setRenameFor(null);
                }}
                hitSlop={8}
              >
                <Text style={[typography.label, { color: colors.accent, padding: spacing.sm }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ActionItem({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        { backgroundColor: pressed ? theme.colors.fill : 'transparent' },
      ]}
    >
      <Ionicons name={icon} size={19} color={danger ? theme.colors.danger : theme.colors.textSecondary} />
      <Text style={[typography.body, { color: danger ? theme.colors.danger : theme.colors.textPrimary, marginLeft: spacing.md }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.md,
  },
  newChat: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
  },
  convoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md - 2,
    borderRadius: radii.sm,
  },
  empty: { alignItems: 'center', marginTop: spacing.xxxl * 2, paddingHorizontal: spacing.xl },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backdrop: { flex: 1 },
  actionSheet: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    top: '30%',
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
  },
  renameBox: {
    borderRadius: radii.lg,
    padding: spacing.xl,
  },
  renameInput: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
  },
});
