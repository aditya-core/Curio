/**
 * ExploreScreen — community learning.
 *   • Curio picks: topics you (admin) pinned, and topics that learners reached 2+ hours on.
 *   • Popular now: topics that several learners studied in the last 30 days.
 * Tapping a topic opens a new chat about it. No one's chats are shown here.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, ScreenHeader, SectionTitle } from '../components/ui';
import { ApiError, fetchExplore } from '../services/api';
import type { ExploreData, ExploreTopic } from '../types';
import { useAuth } from '../state/AuthContext';
import { useChat } from '../state/ChatContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';

export function ExploreScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const navigation = useNavigation<any>();
  const { session, demoMode } = useAuth();
  const { newConversation, setDraft } = useChat();
  const token = session?.access_token ?? null;

  const [data, setData] = useState<ExploreData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setError(null);
      setData(await fetchExplore(token));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load Explore. Check your connection.');
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const openTopic = (t: ExploreTopic) => {
    newConversation();
    setDraft(`Help me understand ${t.topic} (${t.subject}).`);
    navigation.navigate('ChatTab');
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const card = { marginHorizontal: spacing.lg };

  const renderTopic = (t: ExploreTopic, i: number) => (
    <Pressable
      key={`${t.subject}-${t.topic}-${i}`}
      onPress={() => openTopic(t)}
      style={({ pressed }) => [
        styles.topic,
        { borderColor: colors.border, backgroundColor: pressed ? colors.fill : 'transparent' },
      ]}
    >
      <View style={{ flex: 1 }}>
        <View style={styles.badgeRow}>
          <Text style={[typography.micro, { color: colors.accent }]}>{t.subject.toUpperCase()}</Text>
          {t.source === 'admin' ? (
            <Text style={[typography.micro, { color: colors.warning, marginLeft: spacing.sm }]}>CURIO PICK</Text>
          ) : null}
        </View>
        <Text style={[typography.label, { color: colors.textPrimary, marginTop: 2 }]}>{t.topic}</Text>
        {t.note ? (
          <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>{t.note}</Text>
        ) : t.learners ? (
          <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
            {t.learners} learners · {t.minutes} min studied
          </Text>
        ) : (
          <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>Reached 2+ hours of study</Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );

  let body: React.ReactNode;
  if (demoMode || !token) {
    body = (
      <Card style={card}>
        <Text style={[typography.body, { color: colors.textPrimary }]}>Sign in to explore what other learners study.</Text>
      </Card>
    );
  } else if (error && !data) {
    body = (
      <Card style={card}>
        <Text style={[typography.body, { color: colors.textPrimary }]}>{error}</Text>
        <Pressable onPress={load} style={[styles.button, { backgroundColor: colors.accent, marginTop: spacing.md }]}>
          <Text style={[typography.label, { color: colors.onAccent }]}>Try again</Text>
        </Pressable>
      </Card>
    );
  } else if (!data) {
    body = (
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
        <View style={{ height: 88, borderRadius: radii.lg, backgroundColor: colors.fill }} />
        <View style={{ height: 88, borderRadius: radii.lg, backgroundColor: colors.fill }} />
      </View>
    );
  } else {
    body = (
      <>
        <Text style={[typography.caption, { color: colors.textSecondary, paddingHorizontal: spacing.lg }]}>
          Topics other learners study most. A topic appears here once someone has studied it for 2+ hours.
        </Text>

        <SectionTitle>Curio picks</SectionTitle>
        <Card style={card}>
          {data.curated.length === 0 ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Nothing published yet. Keep studying, and topics will appear here at 2 hours.
            </Text>
          ) : (
            data.curated.map(renderTopic)
          )}
        </Card>

        <SectionTitle>Popular now</SectionTitle>
        <Card style={card}>
          {data.popular.length === 0 ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Popular topics appear when at least two learners study the same topic this month.
            </Text>
          ) : (
            data.popular.map(renderTopic)
          )}
        </Card>
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Explore" onMenu={() => navigation.openDrawer()} />
      <ScrollView
        contentContainerStyle={{ paddingVertical: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.sm }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  topic: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: radii.sm ?? 10, paddingHorizontal: spacing.xs },
  badgeRow: { flexDirection: 'row', alignItems: 'center' },
  button: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: radii.md ?? 12, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
});
