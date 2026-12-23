/**
 * Curio design tokens — the single source of truth for visual style.
 * Everything (components, screens, navigation themes) reads from here.
 *
 * Rules of the system:
 *  - ONE accent color, used only for primary actions / active states / links.
 *  - 4pt spacing grid. 12–18px radii. Inter type scale.
 *  - Shadows are rare and extremely subtle.
 */

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
} as const;

/** Inter font family names registered via expo-font in App.tsx. */
export const fontFamilies = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
}

/** Type scale — display / title / heading / body / label / caption / micro. */
export const typography = {
  display: { fontFamily: fontFamilies.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  title: { fontFamily: fontFamilies.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  heading: { fontFamily: fontFamilies.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  body: { fontFamily: fontFamilies.regular, fontSize: 16, lineHeight: 24 },
  bodyMedium: { fontFamily: fontFamilies.medium, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fontFamilies.medium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 18 },
  micro: { fontFamily: fontFamilies.semibold, fontSize: 11, lineHeight: 16, letterSpacing: 0.4 },
} as const satisfies Record<string, TypeStyle>;

/* ---------- Accent palettes (settings can swap the accent) ---------- */

export interface AccentPalette {
  key: string;
  name: string;
  base: string;
  soft: string;
  onBase: string;
}

export const accents: AccentPalette[] = [
  { key: 'indigo', name: 'Indigo', base: '#4F46E5', soft: '#ECECFB', onBase: '#FFFFFF' },
  { key: 'blue', name: 'Ocean', base: '#2563EB', soft: '#E4EDFD', onBase: '#FFFFFF' },
  { key: 'green', name: 'Forest', base: '#0E7A5F', soft: '#E0F2EC', onBase: '#FFFFFF' },
  { key: 'rose', name: 'Rose', base: '#C7375B', soft: '#FBE7EC', onBase: '#FFFFFF' },
  { key: 'amber', name: 'Amber', base: '#B45309', soft: '#FBEEDA', onBase: '#FFFFFF' },
];

export function getAccent(key: string): AccentPalette {
  return accents.find((a) => a.key === key) ?? accents[0];
}

/* ---------- Themes ---------- */

export type ThemeMode = 'light' | 'dark';

export interface ThemeColors {
  /* surfaces */
  background: string;
  surface: string;
  surfaceSecondary: string;
  fill: string;
  fillStrong: string;
  /* text */
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textInverse: string;
  /* lines & states */
  border: string;
  borderStrong: string;
  danger: string;
  dangerSoft: string;
  success: string;
  warning: string;
  /* accent (from AccentPalette) */
  accent: string;
  accentSoft: string;
  onAccent: string;
  /* components */
  userBubble: string;
  userBubbleText: string;
  codeBackground: string;
  overlay: string;
  tabBarActive: string;
}

export interface Theme {
  mode: ThemeMode;
  colors: ThemeColors;
}

const lightColors: Omit<ThemeColors, 'accent' | 'accentSoft' | 'onAccent'> = {
  background: '#FBFBFC',
  surface: '#FFFFFF',
  surfaceSecondary: '#F7F7F9',
  fill: '#F2F2F4',
  fillStrong: '#E8E8EC',
  textPrimary: '#171717',
  textSecondary: '#6E6E73',
  textTertiary: '#9B9BA1',
  textInverse: '#FFFFFF',
  border: '#E9E9EC',
  borderStrong: '#D8D8DE',
  danger: '#C0362C',
  dangerSoft: '#FBE9E7',
  success: '#0E7A5F',
  warning: '#B45309',
  userBubble: '#F0F0F3',
  userBubbleText: '#171717',
  codeBackground: '#F4F4F6',
  overlay: 'rgba(17, 17, 20, 0.32)',
  tabBarActive: '#171717',
};

const darkColors: Omit<ThemeColors, 'accent' | 'accentSoft' | 'onAccent'> = {
  background: '#161618',
  surface: '#1F1F22',
  surfaceSecondary: '#232327',
  fill: '#2A2A2E',
  fillStrong: '#34343A',
  textPrimary: '#F2F2F5',
  textSecondary: '#A8A8B0',
  textTertiary: '#77777F',
  textInverse: '#171717',
  border: '#2E2E34',
  borderStrong: '#3C3C44',
  danger: '#F08076',
  dangerSoft: '#3A2321',
  success: '#5BCBA6',
  warning: '#E0A458',
  userBubble: '#2A2A2E',
  userBubbleText: '#F2F2F5',
  codeBackground: '#232327',
  overlay: 'rgba(0, 0, 0, 0.5)',
  tabBarActive: '#F2F2F5',
};

export function buildTheme(mode: ThemeMode, accentKey: string): Theme {
  const accent = getAccent(accentKey);
  const base = mode === 'dark' ? darkColors : lightColors;
  return {
    mode,
    colors: {
      ...base,
      accent: mode === 'dark' ? lighten(accent.base, 0.18) : accent.base,
      accentSoft: mode === 'dark' ? '#26263A' : accent.soft,
      onAccent: accent.onBase,
    },
  };
}

/** Tiny helper: lighten a hex color toward white by ratio 0–1. */
function lighten(hex: string, ratio: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * ratio);
  const g = Math.round(((n >> 8) & 255) + (255 - ((n >> 8) & 255)) * ratio);
  const b = Math.round((n & 255) + (255 - (n & 255)) * ratio);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/* ---------- Shadows (rare, whisper-quiet) ---------- */

export const shadows = {
  subtle: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  floating: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 5,
  },
} as const;
