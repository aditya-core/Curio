/**
 * ThemeProvider — derives the active Theme from settings + system appearance.
 * Components use `useTheme()`; nothing hard-codes colors.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useSettings } from '../state/SettingsContext';
import { buildTheme, type Theme } from './tokens';

const ThemeContext = createContext<Theme>(buildTheme('light', 'indigo'));

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { themeMode, accentKey } = useSettings();
  const system = useColorScheme();

  const theme = useMemo(() => {
    const resolved = themeMode === 'system' ? (system === 'dark' ? 'dark' : 'light') : themeMode;
    return buildTheme(resolved, accentKey);
  }, [themeMode, accentKey, system]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
