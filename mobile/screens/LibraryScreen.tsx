/**
 * LibraryScreen — saved answers, uploaded files, shared conversations.
 * Search + filter + delete; compact file rows with type icons.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import { useNavigation } from '@react-navigation/native';
import { Chip, ScreenHeader } from '../components/ui';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';

type IconName = keyof typeof Ionicons.glyphMap;

type Kind = 'file' | 'saved' | 'shared';

interface LibraryItem {
  id: string;
  kind: Kind;
  title: string;
  meta: string;
  icon: IconName;
}

const SEED: LibraryItem[] = [
  { id: 'l1', kind: 'file', title: 'Nationalism in India — Ch 2.pdf', meta: 'PDF · 2.4 MB · Class 10 History', icon: 'document-text-outline' },
  { id: 'l2', kind: 'file', title: 'Resources and Development — Ch 1.pdf', meta: 'PDF · 1.8 MB · Class 10 Geography', icon: 'document-text-outline' },
  { id: 'l3', kind: 'saved', title: 'Why the Non-Cooperation Movement ended', meta: 'Saved yesterday · 240 words', icon: 'bookmark-outline' },
  { id: 'l4', kind: 'saved', title: 'Federalism explained with examples', meta: 'Saved 3 days ago · 310 words', icon: 'bookmark-outline' },
  { id: 'l5', kind: 'shared', title: 'Rivers and early civilisations', meta: 'Shared link · viewed 4 times', icon: 'share-social-outline' },
];

const FILTERS: { key: 'all' | Kind; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'file', label: 'Files' },
  { key: 'saved', label: 'Saved' },
  { key: 'shared', label: 'Shared' },
];

export function LibraryScreen() {
  const theme = useTheme();
  const navigation = useNavigation<DrawerNavigationProp<Record<string, object | undefined>>>();
  const { colors } = theme;

  const [items, setItems] = useState(SEED);
  const [filter, setFilter] = useState<'all' | Kind>('all');
  const [search, setSearch] = useState('');

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) => (filter === 'all' || i.kind === filter) && (!q || i.title.toLowerCase().includes(q)),
    );
  }, [items, filter, search]);

  const remove = (id: string, title: string) =>
    Alert.alert('Delete item', `Delete "${title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => setItems((prev) => prev.filter((i) => i.id !== id)) },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Library" onMenu={() => navigation.openDrawer()} />

      <View style={[styles.search, { backgroundColor: colors.fill }]}>
        <Ionicons name="search" size={17} color={colors.textTertiary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search library"
          placeholderTextColor={colors.textTertiary}
          style={[typography.label, { color: colors.textPrimary, flex: 1, paddingVertical: 0 }]}
        />
      </View>

      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} small selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </View>

      <FlatList
        data={visible}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingBottom: spacing.xxxl * 2 }}
        renderItem={({ item }) => (
          <Pressable
            onLongPress={() => remove(item.id, item.title)}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: pressed ? colors.fill : 'transparent', borderBottomColor: colors.border },
            ]}
          >
            <View style={[styles.iconWrap, { backgroundColor: colors.fill }]}>
              <Ionicons name={item.icon} size={19} color={colors.accent} />
            </View>
            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <Text numberOfLines={1} style={[typography.label, { color: colors.textPrimary }]}>
                {item.title}
              </Text>
              <Text style={[typography.caption, { color: colors.textTertiary, marginTop: 1 }]}>{item.meta}</Text>
            </View>
            <Ionicons name="ellipsis-horizontal" size={17} color={colors.textTertiary} />
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="folder-open-outline" size={34} color={colors.textTertiary} />
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.md }]}>Nothing here yet</Text>
            <Text style={[typography.caption, { color: colors.textTertiary, marginTop: 4, textAlign: 'center' }]}>
              Files you upload and answers you save will appear here.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
  filters: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { alignItems: 'center', marginTop: spacing.xxxl * 2, paddingHorizontal: spacing.xl },
});
