/**
 * App settings — persisted user preferences (theme, accent, haptics, …).
 * AsyncStorage-backed so choices survive app restarts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ThemeMode } from '../theme/tokens';

export type StudyMode = 'quick' | 'deep' | 'socratic';

export interface AppSettings {
  themeMode: ThemeMode | 'system';
  accentKey: string;
  hapticsEnabled: boolean;
  enterToSend: boolean;
  defaultMode: StudyMode;
  classLevel: number; // 8–12
  customInstructions: string;
  preferredLanguage: string;
  chatHistoryEnabled: boolean;
}

const DEFAULTS: AppSettings = {
  themeMode: 'system',
  accentKey: 'indigo',
  hapticsEnabled: true,
  enterToSend: true,
  defaultMode: 'quick',
  classLevel: 10,
  customInstructions: '',
  preferredLanguage: 'English',
  chatHistoryEnabled: true,
};

const STORAGE_KEY = 'curio.settings.v1';

interface SettingsContextValue extends AppSettings {
  set: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  ready: boolean;
}

const SettingsContext = createContext<SettingsContextValue>({
  ...DEFAULTS,
  set: () => {},
  ready: false,
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULTS);
  const [ready, setReady] = useState(false);

  // Load once at startup.
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) setSettings({ ...DEFAULTS, ...JSON.parse(raw) });
      } catch {
        // Corrupt storage → fall back to defaults silently.
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  return (
    <SettingsContext.Provider value={{ ...settings, set, ready }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}

export const STUDY_MODES: {
  key: StudyMode;
  name: string;
  description: string;
  icon: string;
}[] = [
  {
    key: 'quick',
    name: 'Quick Answer',
    description: 'Short, clear replies for fast understanding.',
    icon: 'flash-outline',
  },
  {
    key: 'deep',
    name: 'Deep Dive',
    description: 'Detailed explanations with context and connections.',
    icon: 'water-outline',
  },
  {
    key: 'socratic',
    name: 'Socratic',
    description: 'Guides you with questions before revealing answers.',
    icon: 'help-buoy-outline',
  },
];
