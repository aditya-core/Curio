/**
 * ModelSelectorSheet — bottom sheet for choosing Curio's response mode.
 * Same interaction pattern as ChatGPT's model picker; content is Curio's own:
 * Quick Answer / Deep Dive / Socratic.
 */
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STUDY_MODES, useSettings, type StudyMode } from '../state/SettingsContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, spacing, typography } from '../theme/tokens';

type IconName = keyof typeof Ionicons.glyphMap;

export function ModelSelectorSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { defaultMode, set } = useSettings();
  const { colors } = theme;

  const choose = (m: StudyMode) => {
    set('defaultMode', m);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
          <Text style={[typography.heading, { color: colors.textPrimary, marginHorizontal: spacing.lg, marginTop: spacing.lg }]}>
            How should Curio respond?
          </Text>
          <Text style={[typography.caption, { color: colors.textTertiary, marginHorizontal: spacing.lg, marginBottom: spacing.md }]}>
            You can change this any time.
          </Text>

          {STUDY_MODES.map((m) => {
            const selected = defaultMode === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => choose(m.key)}
                style={({ pressed }) => [
                  styles.option,
                  {
                    backgroundColor: selected ? colors.accentSoft : pressed ? colors.fill : 'transparent',
                  },
                ]}
              >
                <View style={[styles.iconWrap, { backgroundColor: selected ? colors.accent : colors.fill }]}>
                  <Ionicons name={m.icon as IconName} size={19} color={selected ? colors.onAccent : colors.textSecondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.bodyMedium, { color: colors.textPrimary }]}>{m.name}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 1 }]}>{m.description}</Text>
                </View>
                {selected ? <Ionicons name="checkmark-circle" size={21} color={colors.accent} /> : null}
              </Pressable>
            );
          })}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.sm,
  },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
