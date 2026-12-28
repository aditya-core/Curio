/**
 * RootNavigator — app shell with the AUTH GATE:
 *   no session      → LoginScreen (first-time users land HERE, never in chat)
 *   session, new    → OnboardingScreen (4 personalisation questions)
 *   session, ready  → main app (Drawer → Bottom tabs: Chat · Explore · Library · Profile)
 */
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createDrawerNavigator } from '@react-navigation/drawer';
import { DefaultTheme, NavigationContainer, type Theme as NavTheme } from '@react-navigation/native';
import { Sidebar } from '../components/Sidebar';
import { LoginScreen } from '../screens/LoginScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { ExploreScreen } from '../screens/ExploreScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { ProgressScreen } from '../screens/ProgressScreen';
import { useAuth } from '../state/AuthContext';
import { useTheme } from '../theme/ThemeProvider';
import { fontFamilies } from '../theme/tokens';

type IconName = keyof typeof Ionicons.glyphMap;

const Tab = createBottomTabNavigator();
const Drawer = createDrawerNavigator();

function MainTabs() {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.tabBarActive,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 62,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontFamily: fontFamilies.medium,
          fontSize: 11,
          marginBottom: 8,
        },
        tabBarIcon: ({ color, focused }) => {
          const map: Record<string, IconName> = {
            ChatTab: focused ? 'chatbubble' : 'chatbubble-outline',
            ExploreTab: focused ? 'compass' : 'compass-outline',
            LibraryTab: focused ? 'folder' : 'folder-outline',
            ProgressTab: focused ? 'stats-chart' : 'stats-chart-outline',
          };
          return <Ionicons name={map[route.name]} size={21} color={color} />;
        },
      })}
    >
      <Tab.Screen name="ChatTab" component={ChatScreen} options={{ title: 'Learn' }} />
      <Tab.Screen name="ExploreTab" component={ExploreScreen} options={{ title: 'Explore' }} />
      <Tab.Screen name="LibraryTab" component={LibraryScreen} options={{ title: 'Library' }} />
      <Tab.Screen name="ProgressTab" component={ProgressScreen} options={{ title: 'Progress' }} />
    </Tab.Navigator>
  );
}

function MainApp() {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <Drawer.Navigator
      drawerContent={(props) => <Sidebar {...props} />}
      screenOptions={{
        headerShown: false,
        drawerType: 'front',
        drawerStyle: { width: 320, backgroundColor: colors.surface },
        overlayColor: colors.overlay,
        swipeEdgeWidth: 60,
      }}
    >
      <Drawer.Screen name="Main" component={MainTabs} />
      {/* Profile lives behind the hamburger (profile name / gear), not in the tab bar */}
      <Drawer.Screen name="ProfileScreen" component={ProfileScreen} options={{ title: 'Profile' }} />
    </Drawer.Navigator>
  );
}

export function RootNavigator() {
  const theme = useTheme();
  const { colors } = theme;
  const { signedIn, profile } = useAuth();

  const navTheme: NavTheme = {
    ...DefaultTheme,
    dark: theme.mode === 'dark',
    colors: {
      ...DefaultTheme.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.surface,
      text: colors.textPrimary,
      border: colors.border,
      notification: colors.accent,
    },
  };

  // The auth gate: this one conditional implements "login page first".
  const content = !signedIn ? (
    <LoginScreen />
  ) : !profile?.onboarded ? (
    <OnboardingScreen />
  ) : (
    <MainApp />
  );

  return <NavigationContainer theme={navTheme}>{content}</NavigationContainer>;
}
