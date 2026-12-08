import { Appearance } from 'react-native';

const light = {
  brand50: '#eef3ff',
  brand100: '#dce6ff',
  brand500: '#3b6cf6',
  brand600: '#254fe8',
  brand700: '#1d3cc8',
  brand900: '#17233b',
  bg: '#f8fafc',
  surface: '#ffffff',
  border: '#e2e8f0',
  text: '#0f172a',
  textMuted: '#64748b',
  textFaint: '#6b7b92',
  success: '#059669',
  successBg: '#d1fae5',
  warning: '#d97706',
  warningBg: '#fef3c7',
  danger: '#dc2626',
  dangerBg: '#fee2e2',
  info: '#2563eb',
  infoBg: '#dbeafe',
  neutralBg: '#f1f5f9',
};

const dark: typeof light = {
  brand50: '#16264d',
  brand100: '#1c2f63',
  brand500: '#6a93ff',
  brand600: '#3b63e8',
  brand700: '#8fb0ff',
  brand900: '#e6edf7',
  bg: '#0b1220',
  surface: '#111a2e',
  border: '#25324a',
  text: '#e6edf7',
  textMuted: '#a3b3cc',
  textFaint: '#7a8aa6',
  success: '#34d399',
  successBg: '#0f3a2c',
  warning: '#fbbf24',
  warningBg: '#43310c',
  danger: '#f87171',
  dangerBg: '#4a1a1a',
  info: '#60a5fa',
  infoBg: '#16305c',
  neutralBg: '#1a2640',
};

// The palette follows the device appearance when the app starts; styles are created once per launch.
export const isDark = Appearance.getColorScheme() === 'dark';
export const colors: typeof light = isDark ? dark : light;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const toneColors: Record<Tone, { fg: string; bg: string }> = {
  success: { fg: colors.success, bg: colors.successBg },
  warning: { fg: colors.warning, bg: colors.warningBg },
  danger: { fg: colors.danger, bg: colors.dangerBg },
  info: { fg: colors.info, bg: colors.infoBg },
  neutral: { fg: colors.textMuted, bg: colors.neutralBg },
};

export const shadow = {
  shadowColor: '#0f172a',
  shadowOpacity: 0.06,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
} as const;
