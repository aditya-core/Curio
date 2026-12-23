/**
 * ProfileScreen — account + personalization + app preferences + privacy + about.
 * Theme / accent / class level / enter-to-send / haptics are REAL settings
 * (persisted via SettingsContext); account & sync arrive with the auth milestone.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import { useNavigation } from '@react-navigation/native';
import { Avatar, Card, Chip, Row, ScreenHeader, SectionTitle } from '../components/ui';
import { useToast } from '../components/Toast';
import { useAuth } from '../state/AuthContext';
import { useChat } from '../state/ChatContext';
import { STUDY_MODES, useSettings } from '../state/SettingsContext';
import { useTheme } from '../theme/ThemeProvider';
import { accents, radii, spacing, typography } from '../theme/tokens';

export function ProfileScreen() {
  const theme = useTheme();
  const navigation = useNavigation<DrawerNavigationProp<Record<string, object | undefined>>>();
  const toast = useToast();
  const settings = useSettings();
  const { clearAll } = useChat();
  const { profile, demoMode, signOut } = useAuth();
  const { colors } = theme;

  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [instructions, setInstructions] = useState(settings.customInstructions);

  const themeLabel = settings.themeMode === 'system' ? 'System' : settings.themeMode === 'dark' ? 'Dark' : 'Light';
  const modeLabel = STUDY_MODES.find((m) => m.key === settings.defaultMode)?.name ?? 'Quick Answer';
  const displayName = profile?.full_name ?? 'Curio Learner';
  const classLabel = profile?.class_level ? `Class ${profile.class_level}` : null;

  const confirmSignOut = () =>
    Alert.alert('Sign out', 'You can sign back in any time with Google.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          toast('Signed out');
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Profile" onMenu={() => navigation.openDrawer()} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl * 2 }}>
        {/* Account */}
        <View style={styles.profileRow}>
          <Avatar name={displayName} size={56} />
          <View style={{ marginLeft: spacing.lg, flex: 1 }}>
            <Text style={[typography.heading, { color: colors.textPrimary }]}>{displayName}</Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
              {demoMode ? 'Demo mode · not signed in' : (profile?.email ?? 'Signed in with Google')}
              {classLabel ? ` · ${classLabel}` : ''}
            </Text>
          </View>
          {demoMode ? (
            <Chip label="Sign in" small onPress={() => toast('Connect Supabase in docs/AUTH-SETUP.md to enable Google sign-in')} />
          ) : null}
        </View>

        <SectionTitle>Account</SectionTitle>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <Row icon="mail-outline" title="Email" value={profile?.email ?? 'Not linked'} />
          <Row icon="school-outline" title="Class" value={classLabel ?? 'Not set'} onPress={() => navigation.navigate('ProfileTab')} />
          <Row icon="card-outline" title="Subscription" value="Free plan" onPress={() => toast('Curio Plus is on the roadmap')} />
          <Row
            icon="log-out-outline"
            title={demoMode ? 'Leave demo mode' : 'Sign out'}
            danger={!demoMode}
            onPress={confirmSignOut}
          />
        </Card>

        {/* Personalization */}
        <SectionTitle>Personalization</SectionTitle>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <Row
            icon="contrast-outline"
            title="Theme"
            value={themeLabel}
            onPress={() => {
              const order: ('light' | 'dark' | 'system')[] = ['light', 'dark', 'system'];
              const next = order[(order.indexOf(settings.themeMode) + 1) % order.length];
              settings.set('themeMode', next);
            }}
          />
          <View style={styles.accentRow}>
            <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>Accent color</Text>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              {accents.map((a) => (
                <Pressable
                  key={a.key}
                  onPress={() => settings.set('accentKey', a.key)}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: a.base,
                      borderWidth: settings.accentKey === a.key ? 3 : 0,
                      borderColor: colors.textPrimary,
                    },
                  ]}
                />
              ))}
            </View>
          </View>
          <Row
            icon="reader-outline"
            title="Custom instructions"
            value={settings.customInstructions ? 'Set' : 'None'}
            onPress={() => {
              setInstructions(settings.customInstructions);
              setInstructionsOpen(true);
            }}
          />
          <Row icon="language-outline" title="Preferred language" value={settings.preferredLanguage} onPress={() => toast('More languages coming soon')} />
          <View style={styles.accentRow}>
            <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>Class level</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              {[8, 9, 10, 11, 12].map((n) => (
                <Chip key={n} label={String(n)} small selected={settings.classLevel === n} onPress={() => settings.set('classLevel', n)} />
              ))}
            </View>
          </View>
        </Card>

        {/* App preferences */}
        <SectionTitle>App preferences</SectionTitle>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <Row icon="options-outline" title="Default mode" value={modeLabel} onPress={() => {
            const order = STUDY_MODES.map((m) => m.key);
            const next = order[(order.indexOf(settings.defaultMode) + 1) % order.length];
            settings.set('defaultMode', next);
          }} />
          <Row
            icon="return-down-forward-outline"
            title="Enter to send"
            right={
              <Switch
                value={settings.enterToSend}
                onValueChange={(v) => settings.set('enterToSend', v)}
                trackColor={{ true: colors.accent, false: colors.fillStrong }}
                thumbColor="#FFFFFF"
              />
            }
          />
          <Row
            icon="pulse-outline"
            title="Haptic feedback"
            right={
              <Switch
                value={settings.hapticsEnabled}
                onValueChange={(v) => settings.set('hapticsEnabled', v)}
                trackColor={{ true: colors.accent, false: colors.fillStrong }}
                thumbColor="#FFFFFF"
              />
            }
          />
          <Row icon="notifications-outline" title="Notifications" value="Off" onPress={() => toast('Notification settings arrive with accounts')} />
        </Card>

        {/* Privacy */}
        <SectionTitle>Privacy</SectionTitle>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <Row
            icon="time-outline"
            title="Save chat history"
            right={
              <Switch
                value={settings.chatHistoryEnabled}
                onValueChange={(v) => settings.set('chatHistoryEnabled', v)}
                trackColor={{ true: colors.accent, false: colors.fillStrong }}
                thumbColor="#FFFFFF"
              />
            }
          />
          <Row icon="download-outline" title="Export conversations" onPress={() => toast('Export arrives with accounts')} />
          <Row
            icon="trash-outline"
            title="Delete all conversations"
            danger
            onPress={() =>
              Alert.alert('Delete all conversations', 'This removes every conversation except pinned ones. Continue?', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete all',
                  style: 'destructive',
                  onPress: () => {
                    clearAll();
                    toast('Conversations deleted');
                  },
                },
              ])
            }
          />
        </Card>

        {/* About */}
        <SectionTitle>About</SectionTitle>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <Row icon="information-circle-outline" title="Version" value="0.1.0" />
          <Row icon="document-outline" title="Terms of service" onPress={() => toast('Coming soon')} />
          <Row icon="shield-checkmark-outline" title="Privacy policy" onPress={() => toast('Coming soon')} />
          <Row icon="help-buoy-outline" title="Help & support" onPress={() => toast('Coming soon')} />
        </Card>

        <Text style={[typography.micro, { color: colors.textTertiary, textAlign: 'center', marginTop: spacing.xxl }]}>
          CURIO · NCERT CONVERSATIONS, MADE NATURAL
        </Text>
      </ScrollView>

      {/* custom instructions modal */}
      <Modal visible={instructionsOpen} transparent animationType="fade" onRequestClose={() => setInstructionsOpen(false)}>
        <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modal, { backgroundColor: colors.surface }]}>
            <Text style={[typography.heading, { color: colors.textPrimary }]}>Custom instructions</Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.xs }]}>
              Tell Curio how you like to learn — e.g. "Always give examples from Indian history."
            </Text>
            <TextInput
              value={instructions}
              onChangeText={setInstructions}
              multiline
              style={[styles.textArea, { borderColor: colors.border, color: colors.textPrimary }]}
              placeholder="Your preferences…"
              placeholderTextColor={colors.textTertiary}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.lg }}>
              <Pressable onPress={() => setInstructionsOpen(false)} hitSlop={8}>
                <Text style={[typography.label, { color: colors.textSecondary, padding: spacing.sm }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  settings.set('customInstructions', instructions.trim());
                  setInstructionsOpen(false);
                  toast('Preferences saved');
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

const styles = StyleSheet.create({
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  accentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
  },
  swatch: { width: 26, height: 26, borderRadius: 13 },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  modal: { borderRadius: radii.lg, padding: spacing.xl },
  textArea: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: radii.md,
    padding: spacing.md,
    marginTop: spacing.lg,
    minHeight: 110,
    textAlignVertical: 'top',
  },
});
