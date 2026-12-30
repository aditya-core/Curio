/**
 * Composer — the central interaction component (ChatGPT/DeepSeek pattern).
 * Floating rounded container: [+] attachments · expanding input · mic · send/stop.
 * Fixed above the keyboard; respects safe areas.
 */
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../state/SettingsContext';
import { useTheme } from '../theme/ThemeProvider';
import { radii, shadows, spacing, typography } from '../theme/tokens';
import type { Attachment } from '../services/api';
import { useToast } from './Toast';

interface Props {
  value: string;
  onChangeText: (t: string) => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  generating: boolean;
}

type IconName = keyof typeof Ionicons.glyphMap;

export function Composer({ value, onChangeText, onSend, onStop, generating }: Props) {
  const theme = useTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { hapticsEnabled, enterToSend } = useSettings();
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [height, setHeight] = useState(44);
  const { colors } = theme;

  const tap = (fn: () => void) => () => {
    if (hapticsEnabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    fn();
  };

  const canSend = value.trim().length > 0 || attachments.length > 0;

  const submit = () => {
    if (!canSend || generating) return;
    onSend(value.trim() || 'Please look at the attached file.', attachments);
    onChangeText(''); // clear the box once the message is sent
    setAttachments([]);
    setHeight(44);
  };

  const pickImage = async () => {
    setMenuOpen(false);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast('Photo library permission is required');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setAttachments((prev) => [
        ...prev,
        { id: `${Date.now()}`, name: a.fileName ?? 'image.jpg', kind: 'image', size: a.fileSize, uri: a.uri },
      ]);
    }
  };

  const pickDocument = async () => {
    setMenuOpen(false);
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setAttachments((prev) => [
        ...prev,
        { id: `${Date.now()}`, name: a.name, kind: 'document', size: a.size ?? undefined, uri: a.uri },
      ]);
    }
  };

  return (
    <View style={[styles.wrapper, { paddingBottom: Math.max(insets.bottom, spacing.md), backgroundColor: colors.background }]}>
      {/* attachment chips */}
      {attachments.length > 0 ? (
        <View style={styles.chipsRow}>
          {attachments.map((a) => (
            <View key={a.id} style={[styles.fileChip, { backgroundColor: colors.fill, borderColor: colors.border }]}>
              <Ionicons name={a.kind === 'image' ? 'image-outline' : 'document-text-outline'} size={14} color={colors.textSecondary} />
              <Text numberOfLines={1} style={[typography.caption, { color: colors.textSecondary, maxWidth: 150 }]}>
                {a.name}
              </Text>
              <Pressable
                hitSlop={8}
                onPress={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
              >
                <Ionicons name="close-circle" size={15} color={colors.textTertiary} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={[styles.bar, shadows.floating, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {/* attachment + */}
        <Pressable onPress={tap(() => setMenuOpen(true))} hitSlop={6} style={styles.sideBtn} accessibilityLabel="Add attachment">
          <Ionicons name="add" size={24} color={colors.textSecondary} />
        </Pressable>

        <TextInput
          style={[styles.input, { height: Math.min(Math.max(height, 44), 132), color: colors.textPrimary }]}
          value={value}
          onChangeText={onChangeText}
          onContentSizeChange={(e) => setHeight(e.nativeEvent.contentSize.height + 18)}
          placeholder="Message Curio…"
          placeholderTextColor={colors.textTertiary}
          multiline
          returnKeyType={enterToSend ? 'send' : 'default'}
          blurOnSubmit={enterToSend}
          onSubmitEditing={() => {
            if (enterToSend) submit();
          }}
        />

        {/* mic (visual affordance; voice input lands later) */}
        <Pressable
          onPress={tap(() => toast('Voice input is coming soon'))}
          hitSlop={6}
          style={styles.sideBtn}
          accessibilityLabel="Voice input"
        >
          <Ionicons name="mic-outline" size={22} color={colors.textTertiary} />
        </Pressable>

        {/* send ↔ stop morph */}
        {generating ? (
          <Pressable
            onPress={tap(onStop)}
            style={[styles.sendBtn, { backgroundColor: colors.fillStrong }]}
            accessibilityLabel="Stop generating"
          >
            <View style={[styles.stopIcon, { backgroundColor: colors.textPrimary }]} />
          </Pressable>
        ) : (
          <Pressable
            onPress={submit}
            disabled={!canSend}
            style={[styles.sendBtn, { backgroundColor: canSend ? colors.accent : colors.fillStrong }]}
            accessibilityLabel="Send message"
          >
            <Ionicons name="arrow-up" size={20} color={canSend ? colors.onAccent : colors.textTertiary} />
          </Pressable>
        )}
      </View>

      {/* attachment menu — bottom sheet */}
      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={() => setMenuOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg }]}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.borderStrong }]} />
            <Text style={[typography.heading, { color: colors.textPrimary, margin: spacing.lg }]}>Add to your message</Text>

            <SheetOption icon="image-outline" label="Upload image" hint="Photos, diagrams, textbook pages" onPress={pickImage} />
            <SheetOption icon="document-text-outline" label="Upload document" hint="PDF notes, worksheets" onPress={pickDocument} />
            <SheetOption icon="camera-outline" label="Camera" hint="Coming soon" disabled onPress={() => setMenuOpen(false)} />
            <SheetOption icon="mic-outline" label="Voice message" hint="Coming soon" disabled onPress={() => setMenuOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function SheetOption({
  icon,
  label,
  hint,
  onPress,
  disabled,
}: {
  icon: IconName;
  label: string;
  hint: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.sheetOption,
        {
          backgroundColor: pressed && !disabled ? theme.colors.fill : 'transparent',
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      <View style={[styles.sheetIcon, { backgroundColor: theme.colors.fill }]}>
        <Ionicons name={icon} size={20} color={theme.colors.textSecondary} />
      </View>
      <View>
        <Text style={[typography.bodyMedium, { color: theme.colors.textPrimary }]}>{label}</Text>
        <Text style={[typography.caption, { color: theme.colors.textTertiary }]}>{hint}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  sideBtn: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    paddingTop: 11,
    paddingBottom: 11,
    paddingHorizontal: spacing.sm,
    fontSize: 16,
    lineHeight: 21,
    maxHeight: 132,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    margin: 3,
    marginLeft: 0,
  },
  stopIcon: { width: 13, height: 13, borderRadius: 3 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.sm,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: spacing.md,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
  },
  sheetIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
