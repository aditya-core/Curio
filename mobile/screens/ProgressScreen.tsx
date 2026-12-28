/**
 * ProgressScreen — the learning dashboard (last tab).
 * 5-second rule: today's ring and streak are at the top. Then the heatmap,
 * the 7-day trend, subjects, and topics. Every empty state has a next action.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, ScreenHeader, SectionTitle } from '../components/ui';
import { ProgressRing } from '../components/ProgressRing';
import { ApiError, fetchProgress } from '../services/api';
import type { ProgressData } from '../types';
import { useAuth } from '../state/AuthContext';
import { useChat } from '../state/ChatContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';

function hours(minutes: number): string {
  return minutes >= 60 ? `${(minutes / 60).toFixed(1)} h` : `${minutes} min`;
}

function dayLabel(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
}

export function ProgressScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const navigation = useNavigation<any>();
  const { session, demoMode } = useAuth();
  const { newConversation } = useChat();
  const token = session?.access_token ?? null;

  const [data, setData] = useState<ProgressData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setError(null);
      setData(await fetchProgress(token));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your progress. Check your connection.');
    }
  }, [token]);

  // Reload every time the tab opens, so finished sessions show up at once.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const startFocus = () => {
    newConversation();
    navigation.navigate('ChatTab');
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const card = { marginHorizontal: spacing.lg };

  let body: React.ReactNode;
  if (demoMode || !token) {
    body = (
      <Card style={card}>
        <Text style={[typography.body, { color: colors.textPrimary }]}>Sign in to track your progress.</Text>
        <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.xs }]}>
          Your study time is saved to your account so it follows you across phones.
        </Text>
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
    // Skeleton while loading
    body = (
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
        <View style={[styles.skeleton, { height: 170, backgroundColor: colors.fill }]} />
        <View style={[styles.skeleton, { height: 120, backgroundColor: colors.fill }]} />
        <View style={[styles.skeleton, { height: 160, backgroundColor: colors.fill }]} />
      </View>
    );
  } else {
    const goal = data.today.goalMinutes;
    const pct = data.today.minutes / goal;
    const maxTrend = Math.max(goal / 2, ...data.trend.map((d) => d.minutes));
    const maxSubject = Math.max(1, ...data.subjects.map((s) => s.minutes));

    body = (
      <>
        {/* HERO: today's ring + streak */}
        <Card style={{ ...card, flexDirection: 'row', alignItems: 'center', padding: spacing.lg }}>
          <ProgressRing progress={pct} color={colors.accent} track={colors.fill}>
            <Text style={[typography.title, { color: colors.textPrimary }]}>{data.today.minutes}</Text>
            <Text style={[typography.micro, { color: colors.textTertiary }]}>of {goal} MIN</Text>
          </ProgressRing>
          <View style={{ flex: 1, marginLeft: spacing.lg }}>
            <View style={styles.streakRow}>
              <Ionicons name="flame" size={22} color={data.streak.days > 0 ? colors.warning : colors.textTertiary} />
              <Text style={[typography.heading, { color: colors.textPrimary, marginLeft: 6 }]}>
                {data.streak.days} {data.streak.days === 1 ? 'day' : 'days'}
              </Text>
            </View>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>
              {data.streak.days > 0 ? 'Study streak' : 'No streak yet'}
              {data.streak.freezesUsedThisWeek > 0
                ? ` · ${data.streak.freezesUsedThisWeek} rest day${data.streak.freezesUsedThisWeek > 1 ? 's' : ''} used`
                : ''}
            </Text>
            {data.today.minutes === 0 ? (
              <Pressable onPress={startFocus} style={[styles.button, { backgroundColor: colors.accent, marginTop: spacing.md }]}>
                <Ionicons name="play" size={14} color={colors.onAccent} />
                <Text style={[typography.label, { color: colors.onAccent, marginLeft: 6 }]}>Start 25-min focus</Text>
              </Pressable>
            ) : (
              <Text style={[typography.caption, { color: colors.success, marginTop: spacing.md }]}>
                {pct >= 1 ? 'Goal reached today. Well done.' : `${goal - data.today.minutes} min to today's goal`}
              </Text>
            )}
          </View>
        </Card>

        {/* STATS */}
        <View style={[styles.statRow, card]}>
          <Stat label="Total" value={hours(data.totalMinutes)} colors={colors} />
          <Stat label="Last 7 days" value={hours(data.weekMinutes)} colors={colors} />
          <Stat label="Topics" value={String(data.topics.length)} colors={colors} />
        </View>

        {/* HEATMAP: last 4 weeks */}
        <SectionTitle>Last 4 weeks</SectionTitle>
        <Card style={card}>
          <View style={styles.heatGrid}>
            {data.heatmap.map((d) => (
              <View
                key={d.day}
                accessibilityLabel={`${d.day}: ${d.minutes} minutes`}
                style={[styles.heatCell, { backgroundColor: colors.accent, opacity: intensity(d.minutes) }]}
              />
            ))}
          </View>
          <View style={styles.legend}>
            <Text style={[typography.micro, { color: colors.textTertiary }]}>Less</Text>
            {[0, 30, 60, 120].map((m) => (
              <View key={m} style={[styles.legendCell, { backgroundColor: colors.accent, opacity: intensity(m) }]} />
            ))}
            <Text style={[typography.micro, { color: colors.textTertiary }]}>More</Text>
          </View>
        </Card>

        {/* TREND: last 7 days */}
        <SectionTitle>Last 7 days</SectionTitle>
        <Card style={card}>
          <View style={styles.trendRow}>
            {data.trend.map((d) => {
              const h = d.minutes === 0 ? 4 : Math.max(8, (d.minutes / maxTrend) * 96);
              return (
                <View key={d.day} style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={[typography.micro, { color: colors.textTertiary, marginBottom: 4 }]}>
                    {d.minutes > 0 ? d.minutes : ''}
                  </Text>
                  <View
                    style={{
                      width: 14,
                      height: h,
                      borderRadius: 7,
                      backgroundColor: d.minutes > 0 ? colors.accent : colors.fill,
                    }}
                  />
                  <Text style={[typography.micro, { color: colors.textTertiary, marginTop: 6 }]}>{dayLabel(d.day)}</Text>
                </View>
              );
            })}
          </View>
        </Card>

        {/* SUBJECTS */}
        <SectionTitle>Subjects</SectionTitle>
        <Card style={card}>
          {data.subjects.length === 0 ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Subjects appear here after your first study session.
            </Text>
          ) : (
            data.subjects.map((s) => (
              <View key={s.subject} style={{ marginBottom: spacing.md }}>
                <View style={styles.rowBetween}>
                  <Text style={[typography.label, { color: colors.textPrimary }]}>{s.subject}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>{hours(s.minutes)}</Text>
                </View>
                <View style={[styles.bar, { backgroundColor: colors.fill }]}>
                  <View style={[styles.barFill, { width: `${(s.minutes / maxSubject) * 100}%`, backgroundColor: colors.accent }]} />
                </View>
              </View>
            ))
          )}
        </Card>

        {/* TOPICS: micro-milestones toward publishing at 2 hours */}
        <SectionTitle>Topics · 2 hours publishes to Explore</SectionTitle>
        <Card style={card}>
          {data.topics.length === 0 ? (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              Your topics appear here as you study. Each one fills toward 2 hours.
            </Text>
          ) : (
            data.topics.map((t) => {
              const p = Math.min(1, t.minutes / 120);
              return (
                <View key={`${t.subject}-${t.topic}`} style={{ marginBottom: spacing.md }}>
                  <View style={styles.rowBetween}>
                    <Text numberOfLines={1} style={[typography.label, { color: colors.textPrimary, flex: 1 }]}>
                      {t.topic}
                    </Text>
                    {t.published ? (
                      <Text style={[typography.micro, { color: colors.success }]}>ON EXPLORE</Text>
                    ) : (
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>{hours(t.minutes)} / 2 h</Text>
                    )}
                  </View>
                  <Text style={[typography.micro, { color: colors.textTertiary }]}>{t.subject}</Text>
                  <View style={[styles.bar, { backgroundColor: colors.fill, marginTop: 4 }]}>
                    <View style={[styles.barFill, { width: `${p * 100}%`, backgroundColor: t.published ? colors.success : colors.accent }]} />
                  </View>
                </View>
              );
            })
          )}
        </Card>
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Progress" onMenu={() => navigation.openDrawer()} />
      <ScrollView
        contentContainerStyle={{ paddingVertical: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {body}
      </ScrollView>
    </View>
  );
}

/** Heatmap shade from minutes studied (0 = empty). */
function intensity(minutes: number): number {
  if (minutes <= 0) return 0.08;
  if (minutes < 30) return 0.3;
  if (minutes < 60) return 0.55;
  if (minutes < 120) return 0.8;
  return 1;
}

function Stat({ label, value, colors }: { label: string; value: string; colors: { surface: string; border: string; textPrimary: string; textTertiary: string } }) {
  return (
    <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[typography.heading, { color: colors.textPrimary }]}>{value}</Text>
      <Text style={[typography.micro, { color: colors.textTertiary, marginTop: 2 }]}>{label.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  streakRow: { flexDirection: 'row', alignItems: 'center' },
  button: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: radii.md ?? 12, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  statRow: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, borderRadius: radii.lg, borderWidth: 1, paddingVertical: spacing.md, alignItems: 'center' },
  heatGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  heatCell: { width: `${(100 - 6 * 6) / 7}%`, aspectRatio: 1, borderRadius: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.md, justifyContent: 'flex-end' },
  legendCell: { width: 12, height: 12, borderRadius: 3 },
  trendRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 150 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 6 },
  barFill: { height: 8, borderRadius: 4 },
  skeleton: { borderRadius: radii.lg, marginHorizontal: spacing.lg },
});
