import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppThemeMode, BoardThemeId, PieceStyleId } from '../types/chess';

const PREFS_KEY = 'crownchess_ui_prefs_v1';

export interface AppPalette {
  mode: AppThemeMode;
  bg: string;
  bgElevated: string;
  card: string;
  cardBorder: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  accent: string;
  danger: string;
  warning: string;
  tabBar: string;
  inputBg: string;
}

const DARK_PALETTE: AppPalette = {
  mode: 'dark',
  bg: '#0E1410',
  bgElevated: '#151E18',
  card: '#1B251F',
  cardBorder: '#2A3930',
  text: '#F3F7F4',
  textMuted: '#9CB0A2',
  primary: '#81B64C',
  primaryText: '#0A1208',
  accent: '#38BDF8',
  danger: '#EF4444',
  warning: '#F59E0B',
  tabBar: '#121A15',
  inputBg: '#121A15',
};

const LIGHT_PALETTE: AppPalette = {
  mode: 'light',
  bg: '#F4F6F2',
  bgElevated: '#FFFFFF',
  card: '#FFFFFF',
  cardBorder: '#DDE4DA',
  text: '#162018',
  textMuted: '#5B6E60',
  primary: '#5E9134',
  primaryText: '#FFFFFF',
  accent: '#0284C7',
  danger: '#DC2626',
  warning: '#D97706',
  tabBar: '#FFFFFF',
  inputBg: '#EDF1EA',
};

interface UiPreferences {
  themeMode: AppThemeMode;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  is3DMode: boolean;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  evalBarEnabled: boolean;
  roastVoiceEnabled: boolean;
  serverUrlOverride: string;
}

const DEFAULT_PREFS: UiPreferences = {
  themeMode: 'dark',
  boardTheme: 'chesscom',
  pieceStyle: 'wooden_glass',
  is3DMode: false,
  soundEnabled: true,
  hapticsEnabled: true,
  evalBarEnabled: false,
  roastVoiceEnabled: true,
  serverUrlOverride: '',
};

interface ThemeContextValue extends UiPreferences {
  palette: AppPalette;
  updatePref: <K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  ...DEFAULT_PREFS,
  palette: DARK_PALETTE,
  updatePref: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(DEFAULT_PREFS);

  useEffect(() => {
    AsyncStorage.getItem(PREFS_KEY)
      .then((raw) => {
        if (raw) {
          setPrefs((prev) => ({ ...prev, ...JSON.parse(raw) }));
        }
      })
      .catch(() => {});
  }, []);

  const updatePref = <K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const palette = prefs.themeMode === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

  return (
    <ThemeContext.Provider value={{ ...prefs, palette, updatePref }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
