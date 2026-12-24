/**
 * PlanPicker — Free / Go / Pro cards with real limits from the backend.
 * Go is the recommended plan (highlighted). Paid plans are not sold inside
 * the app yet (store billing arrives with the Play Store build), so tapping
 * Go or Pro explains that instead of doing nothing.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchMyPlan, fetchPlanCatalog } from '../services/api';
import type { PlanCatalogItem, PlanState } from '../types';
import { useAuth } from '../state/AuthContext';
import { useToast } from './Toast';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';

export function PlanPicker() {
  const theme = useTheme();
  const { colors } = theme;
  const toast = useToast();
  const { session, demoMode } = useAuth();
  const token = session?.access_token ?? null;

  const [catalog, setCatalog] = useState<PlanCatalogItem[] | null>(null);
  const [state, setState] = useState<PlanState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPlanCatalog()
      .then((c) => !cancelled && setCatalog(c))
      .catch(() => !cancelled && setError('Could not load plans. Check your connection.'));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      setState(null);
      return;
    }
    let cancelled = false;
    fetchMyPlan(token)
      .then((s) => !cancelled && setState(s))
      .catch(() => !cancelled && setState(null));
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (error) {
    return <Text style={[typography.caption, { color: colors.textSecondary, paddingHorizontal: spacing.lg }]}>{error}</Text>;
  }
  if (!catalog) {
    return <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.accent} />;
  }

  return (
    <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
      {state ? (
        <Text style={[typography.caption, { color: colors.textSecondary }]}>
          Today: {state.used} of {state.limit} questions used on {state.name}.
          {state.remaining === 0 ? ' Limit reached for today.' : ''}
        </Text>
      ) : demoMode ? (
        <Text style={[typography.caption, { color: colors.textSecondary }]}>Sign in to see your plan and daily usage.</Text>
      ) : null}

      {catalog.map((plan) => {
        const current = state?.plan === plan.key;
        const recommended = plan.highlight;
        const border = recommended ? colors.accent : colors.border;
        return (
          <Pressable
            key={plan.key}
            accessibilityRole="button"
            accessibilityLabel={`${plan.name} plan, ${plan.dailyQuestions} questions a day`}
            onPress={() => {
              if (current) return toast(`You are on the ${plan.name} plan`);
              toast('Paid plans open with the Play Store release. For now Curio sets your plan.');
            }}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: border,
                borderWidth: recommended ? 2 : 1,
              },
            ]}
          >
            <View style={styles.titleRow}>
              <Text style={[typography.heading, { color: colors.textPrimary, flex: 1 }]}>{plan.name}</Text>
              {recommended ? (
                <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                  <Text style={[typography.micro, { color: '#FFFFFF' }]}>MOST POPULAR</Text>
                </View>
              ) : null}
              {current ? (
                <View style={[styles.badge, { backgroundColor: colors.fillStrong }]}>
                  <Text style={[typography.micro, { color: colors.textPrimary }]}>YOUR PLAN</Text>
                </View>
              ) : null}
            </View>

            <Text style={[typography.body, { color: colors.textPrimary, marginTop: spacing.xs }]}>
              <Text style={{ fontWeight: '700' }}>{plan.dailyQuestions}</Text> questions a day
            </Text>

            <View style={{ marginTop: spacing.sm, gap: 4 }}>
              {plan.features.map((f) => (
                <View key={f} style={styles.feature}>
                  <Ionicons name="checkmark-circle" size={15} color={colors.accent} />
                  <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>{f}</Text>
                </View>
              ))}
            </View>

            {!current ? (
              <Text style={[typography.label, { color: colors.accent, marginTop: spacing.md }]}>
                {recommended ? 'Choose Go' : `Choose ${plan.name}`}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, padding: spacing.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { borderRadius: radii.sm ?? 6, paddingHorizontal: 8, paddingVertical: 3 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
