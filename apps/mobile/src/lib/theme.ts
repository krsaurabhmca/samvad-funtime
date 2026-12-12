export type ThemeMode = 'light' | 'dark';

export interface ThemePalette {
  mode: ThemeMode;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  inputBg: string;
  bubbleMine: string;
  bubbleOther: string;
  bubbleOtherText: string;
  accent: string;
  accentText: string;
  danger: string;
}

export const darkTheme: ThemePalette = {
  mode: 'dark',
  bg: '#020617',
  surface: '#0f172a',
  surfaceAlt: '#1e293b',
  border: '#1e293b',
  text: '#f8fafc',
  textMuted: '#94a3b8',
  inputBg: '#020617',
  bubbleMine: '#047857',
  bubbleOther: '#1e293b',
  bubbleOtherText: '#f8fafc',
  accent: '#059669',
  accentText: '#34d399',
  danger: '#fb7185',
};

export const lightTheme: ThemePalette = {
  mode: 'light',
  bg: '#f1f5f9',
  surface: '#ffffff',
  surfaceAlt: '#e2e8f0',
  border: '#e2e8f0',
  text: '#0f172a',
  textMuted: '#64748b',
  inputBg: '#f8fafc',
  bubbleMine: '#059669',
  bubbleOther: '#ffffff',
  bubbleOtherText: '#0f172a',
  accent: '#059669',
  accentText: '#047857',
  danger: '#e11d48',
};

export function getPalette(mode: ThemeMode): ThemePalette {
  return mode === 'light' ? lightTheme : darkTheme;
}
