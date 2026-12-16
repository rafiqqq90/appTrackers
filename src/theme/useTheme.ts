import { colorScheme } from 'nativewind';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { themeStorage } from './themeStorage';

export type ThemeMode = 'dark';

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode?: ThemeMode) => void;
}

function applyDarkScheme() {
  colorScheme.set('dark');
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = 'dark';
  }
}

export const useThemeStore = create<ThemeState>((set) => ({
  mode: 'dark',
  setMode: () => {
    applyDarkScheme();
    themeStorage.set('dark');
    set({ mode: 'dark' });
  },
}));

/** Call once at app start to enforce Dark Mode across the app. */
export function initializeTheme() {
  useThemeStore.getState().setMode('dark');
}

const darkColors = {
  primary: '#F4F4F5',
  accent: '#939BF5',
  tabActive: '#FFFFFF',
  tabActiveIcon: '#FFFFFF',
  icon: '#71717A',
  iconStrong: '#A1A1AA',
  iconMuted: '#52525B',
  background: '#0A0A0B',
  card: '#141416',
  elevated: '#1C1C1F',
  border: '#242428',
  tabBarBg: 'rgba(10, 10, 11, 0.82)',
  tabBarBorder: 'rgba(255, 255, 255, 0.07)',
  text: '#F4F4F5',
  danger: '#EF4444',
  warning: '#F59E0B',
  success: '#10B981',
  placeholder: '#52525B',
};

export type ThemeColors = typeof darkColors;

/** Resolved dark-mode colors for places that need raw values (icons, navigation, SVG, etc). */
export function useThemeColors() {
  return { isDark: true as const, colors: darkColors };
}
