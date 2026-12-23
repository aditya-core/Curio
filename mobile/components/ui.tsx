/**
 * UI primitives — the reusable building blocks of the design system.
 * IconButton / Chip / Avatar / Divider / SectionTitle / ScreenHeader / SwitchRow
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radii, shadows, spacing, typography } from '../theme/tokens';

type IconName = keyof typeof Ionicons.glyphMap;

interface IconButtonProps {
  name: IconName;
  onPress: () => void;
  size?: number;
  color?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export function IconButton({ name, onPress, size = 22, color, disabled, accessibilityLabel, style }: IconButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? name}
      hitSlop={8}
      style={({ pressed }) => [
        styles.iconButton,
        { opacity: disabled ? 0.35 : pressed ? 0.55 : 1 },
        style,
      ]}
    >
      <Ionicons name={name} size={size} color={color ?? theme.colors.textSecondary} />
    </Pressable>
  );
}

export function Chip({
  label,
  icon,
  selected,
  onPress,
  small,
}: {
  label: string;
  icon?: IconName;
  selected?: boolean;
  onPress?: () => void;
  small?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        small && styles.chipSmall,
        {
          backgroundColor: selected ? theme.colors.accentSoft : theme.colors.surface,
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={small ? 13 : 15}
          color={selected ? theme.colors.accent : theme.colors.textSecondary}
          style={{ marginRight: spacing.xs + 2 }}
        />
      ) : null}
      <Text
        style={[
          small ? typography.micro : typography.label,
          { color: selected ? theme.colors.accent : theme.colors.textPrimary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const theme = useTheme();
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.colors.accentSoft,
        },
      ]}
    >
      <Text style={[typography.label, { color: theme.colors.accent, fontSize: size * 0.38 }]}>
        {initials}
      </Text>
    </View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border, marginLeft: inset }} />;
}

export function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text style={[typography.micro, styles.sectionTitle, { color: theme.colors.textTertiary }]}>
      {children.toUpperCase()}
    </Text>
  );
}

export function ScreenHeader({
  title,
  onMenu,
  right,
}: {
  title: string;
  onMenu?: () => void;
  right?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.header, { borderBottomColor: theme.colors.border, backgroundColor: theme.colors.background }]}>
      <View style={styles.headerSide}>
        {onMenu ? <IconButton name="menu" onPress={onMenu} accessibilityLabel="Open menu" color={theme.colors.textPrimary} /> : null}
      </View>
      <Text numberOfLines={1} style={[typography.heading, { color: theme.colors.textPrimary, flexShrink: 1 }]}>
        {title}
      </Text>
      <View style={[styles.headerSide, styles.headerSideRight]}>{right}</View>
    </View>
  );
}

/** Settings-style row: icon + title (+ value), tappable. */
export function Row({
  icon,
  title,
  value,
  onPress,
  right,
  danger,
}: {
  icon?: IconName;
  title: string;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  danger?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress && !right}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed && onPress ? theme.colors.fill : 'transparent' },
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={20}
          color={danger ? theme.colors.danger : theme.colors.textSecondary}
          style={{ marginRight: spacing.md }}
        />
      ) : null}
      <Text style={[typography.body, { color: danger ? theme.colors.danger : theme.colors.textPrimary, flex: 1 }]}>
        {title}
      </Text>
      {value ? (
        <Text style={[typography.label, { color: theme.colors.textSecondary, marginLeft: spacing.sm }]}>{value}</Text>
      ) : null}
      {right ?? (onPress ? (
        <Ionicons name="chevron-forward" size={17} color={theme.colors.textTertiary} style={{ marginLeft: spacing.xs }} />
      ) : null)}
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  chipSmall: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  sectionTitle: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: 52,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerSide: { minWidth: 40 },
  headerSideRight: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
    ...shadows.subtle,
  },
});
