import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { lightColors, darkColors, ThemeColors } from './colors';

export type ThemePreference = 'system' | 'light' | 'dark';

interface ThemeContextValue {
  colors: ThemeColors;
  isDark: boolean;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

const THEME_STORAGE_KEY = 'cut-the-crap-theme';

const ThemeContext = createContext<ThemeContextValue>({
  colors: lightColors,
  isDark: false,
  preference: 'system',
  setPreference: () => undefined,
});

async function loadPreference(): Promise<ThemePreference> {
  const saved = Platform.OS === 'web'
    ? localStorage.getItem(THEME_STORAGE_KEY)
    : await SecureStore.getItemAsync(THEME_STORAGE_KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

async function savePreference(preference: ThemePreference): Promise<void> {
  if (Platform.OS === 'web') {
    if (preference === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, preference);
    return;
  }
  if (preference === 'system') {
    await SecureStore.deleteItemAsync(THEME_STORAGE_KEY);
  } else {
    await SecureStore.setItemAsync(THEME_STORAGE_KEY, preference);
  }
}

/**
 * Provides theme colors based on the saved preference or the system scheme.
 * Wrap the app root with this provider.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const preferenceChanged = useRef(false);

  useEffect(() => {
    let active = true;
    loadPreference()
      .then((saved) => {
        if (active && !preferenceChanged.current) setPreferenceState(saved);
      })
      .catch((error: unknown) => {
        // eslint-disable-next-line no-console
        if (__DEV__) console.warn('Failed to load appearance preference:', error);
      });
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    preferenceChanged.current = true;
    setPreferenceState(next);
    savePreference(next).catch((error: unknown) => {
      // eslint-disable-next-line no-console
      if (__DEV__) console.warn('Failed to save appearance preference:', error);
    });
  }, []);

  const isDark = preference === 'system'
    ? systemScheme === 'dark'
    : preference === 'dark';
  const colors = isDark ? darkColors : lightColors;
  const value = useMemo(
    () => ({ colors, isDark, preference, setPreference }),
    [colors, isDark, preference, setPreference],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

/** Returns the current theme colors (light or dark). */
export function useThemeColors(): ThemeColors {
  return useContext(ThemeContext).colors;
}

/** Returns true when the active theme is dark. */
export function useIsDarkMode(): boolean {
  return useContext(ThemeContext).isDark;
}

export function useThemePreference() {
  const { preference, setPreference } = useContext(ThemeContext);
  return { preference, setPreference };
}
