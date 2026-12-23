/**
 * Curio — app entry. Provider stack:
 * SafeArea → GestureHandler → Settings → Theme → Toast → Auth → Chat → Navigation.
 */
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from './components/Toast';
import { RootNavigator } from './navigation/RootNavigator';
import { AuthProvider, useAuth } from './state/AuthContext';
import { ChatProvider } from './state/ChatContext';
import { SettingsProvider } from './state/SettingsContext';
import { ThemeProvider, useTheme } from './theme/ThemeProvider';
import { fontFamilies, typography } from './theme/tokens';

export function BrandedLoader() {
  const theme = useTheme();
  return (
    <View style={[styles.loader, { backgroundColor: theme.colors.background }]}>
      <Text style={[typography.display, { color: theme.colors.textPrimary }]}>Curio</Text>
      <Text style={[typography.caption, { color: theme.colors.textSecondary, marginTop: 6 }]}>
        NCERT conversations, made natural
      </Text>
      <ActivityIndicator style={{ marginTop: 28 }} color={theme.colors.accent} />
    </View>
  );
}

function ThemedApp() {
  const theme = useTheme();
  const { loading: authLoading } = useAuth();
  if (authLoading) return <BrandedLoader />;
  return (
    <>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <ToastProvider>
        <ChatProvider>
          <RootNavigator />
        </ChatProvider>
      </ToastProvider>
    </>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    [fontFamilies.regular]: Inter_400Regular,
    [fontFamilies.medium]: Inter_500Medium,
    [fontFamilies.semibold]: Inter_600SemiBold,
    [fontFamilies.bold]: Inter_700Bold,
  });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <ThemeProvider>
            <AuthProvider>{fontsLoaded ? <ThemedApp /> : <BrandedLoader />}</AuthProvider>
          </ThemeProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loader: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
