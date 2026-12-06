import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { CCS_CREST_COLORS } from './ccsCrest';

export type ThemePreference = 'system' | 'light' | 'dark';
export type FontScaleOption = 'default' | 'large' | 'extra_large';

export type CcsCrestPalette = Record<keyof typeof CCS_CREST_COLORS, string>;

export const FONT_SCALE_MULTIPLIER: Record<FontScaleOption, number> = {
  default: 1,
  large: 1.15,
  extra_large: 1.3,
};

/**
 * Dark-mode palette matching all keys of CCS_CREST_COLORS with WCAG >= 4.5:1 text contrast.
 */
export const CCS_CREST_DARK_COLORS: CcsCrestPalette = {
  // 60% Dominant: Deep Navy Canvas & Elevated Slate-Navy Cards
  crestCanvas: '#081426',
  paperWhite: '#10223D',
  slateWell: '#162C4E',
  studioBlue: '#1C355D',

  // 30% Structural: Deep Navy Chrome & Accessible Electric Blue Accents
  crestNavy: '#15335C',
  heroBlue: '#0B2545',
  heroBlueDeep: '#1D4ED8',
  heroBlueGlow: 'rgba(96, 165, 250, 0.28)',
  heroCyanGlow: 'rgba(56, 189, 248, 0.22)',
  heroFrostBg: 'rgba(255, 255, 255, 0.12)',
  heroFrostBorder: 'rgba(255, 255, 255, 0.24)',
  circuitBlue: '#60A5FA',
  circuitBlueDeep: '#3B82F6',
  circuitTint: '#132C4F',
  circuitBorder: '#2E5B94',
  shieldCyan: '#38BDF8',

  // <=10% Laurel Gold & Accessible Semantic Status
  laurelGold: '#FACC15',
  laurelGoldWeave: '#FDE047',
  laurelGoldInk: '#FDE047',
  laurelGoldSoft: 'rgba(250, 204, 21, 0.16)',
  laurelGoldBorder: 'rgba(250, 204, 21, 0.45)',
  presentEmerald: '#34D399',
  presentEmeraldSoft: 'rgba(52, 211, 153, 0.16)',
  presentEmeraldBorder: 'rgba(52, 211, 153, 0.45)',
  absentCrimson: '#F87171',
  absentCrimsonSoft: 'rgba(248, 113, 113, 0.16)',
  absentCrimsonBorder: 'rgba(248, 113, 113, 0.45)',

  // Neutral Rules & Crisp Dark-Mode Typography Inks (>=4.5:1 AA contrast)
  crestRule: '#223C63',
  crestRuleStrong: '#335382',
  inputBg: '#0C1B33',
  inkPrimary: '#F4F8FD',
  inkSecondary: '#B7CAE3',
  inkMuted: '#8FA9C9',

  // Auditorium Dark Mode (Offline QR Door Scanner)
  auditoriumNavy: '#050E1C',
  auditoriumElevated: '#10223D',
  auditoriumBorder: '#2B4D7E',
  darkInk: '#F4F8FD',
  darkInkMuted: '#A8C0DF',
  scannerBeam: '#38BDF8',
  scannerGoldText: '#FDE047',
  scannerGoldBg: 'rgba(250, 204, 21, 0.22)',
  scannerGoldBorder: 'rgba(253, 224, 71, 0.55)',
};

export function getThemeColors(
  isDark: boolean,
  highContrast = false
): CcsCrestPalette {
  const base: CcsCrestPalette = isDark
    ? { ...CCS_CREST_DARK_COLORS }
    : { ...CCS_CREST_COLORS };

  if (!highContrast) {
    return base;
  }

  if (isDark) {
    return {
      ...base,
      crestCanvas: '#000000',
      paperWhite: '#0A1628',
      slateWell: '#112240',
      inputBg: '#050C18',
      crestRule: '#60A5FA',
      crestRuleStrong: '#93C5FD',
      circuitBlue: '#93C5FD',
      circuitBorder: '#93C5FD',
      laurelGold: '#FDE047',
      inkPrimary: '#FFFFFF',
      inkSecondary: '#E2EEFF',
      inkMuted: '#C7DDF7',
    };
  }

  return {
    ...base,
    crestCanvas: '#FFFFFF',
    paperWhite: '#FFFFFF',
    slateWell: '#E8EEF7',
    inputBg: '#FFFFFF',
    crestRule: '#334155',
    crestRuleStrong: '#0B192C',
    circuitBlue: '#003A99',
    circuitBorder: '#003A99',
    inkPrimary: '#000000',
    inkSecondary: '#162436',
    inkMuted: '#263850',
  };
}

export interface PersistedAppPreferences {
  themeMode: ThemePreference;
  fontScale: FontScaleOption;
  highContrast: boolean;
  reduceMotion: boolean;
}

const PREFERENCES_STORAGE_KEY = 'myccs.app_preferences.v1';

const DEFAULT_PREFERENCES: PersistedAppPreferences = {
  themeMode: 'system',
  fontScale: 'default',
  highContrast: false,
  reduceMotion: false,
};

let memoryFallbackPreferences: string | null = null;

function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

function isValidFontScaleOption(value: unknown): value is FontScaleOption {
  return value === 'default' || value === 'large' || value === 'extra_large';
}

function parsePersistedPreferences(
  raw: string | null
): Partial<PersistedAppPreferences> | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: Partial<PersistedAppPreferences> = {};
    if (isValidThemePreference(parsed.themeMode)) {
      result.themeMode = parsed.themeMode;
    }
    if (isValidFontScaleOption(parsed.fontScale)) {
      result.fontScale = parsed.fontScale;
    }
    if (typeof parsed.highContrast === 'boolean') {
      result.highContrast = parsed.highContrast;
    }
    if (typeof parsed.reduceMotion === 'boolean') {
      result.reduceMotion = parsed.reduceMotion;
    }
    return result;
  } catch {
    return null;
  }
}

async function readStoredPreferences(): Promise<string | null> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const stored = await SecureStore.getItemAsync(PREFERENCES_STORAGE_KEY);
      if (stored !== null && stored !== undefined) {
        memoryFallbackPreferences = stored;
        return stored;
      }
    }
  } catch {
    // Gracefully degrade to in-memory storage on web or restricted test environments.
  }
  return memoryFallbackPreferences;
}

async function writeStoredPreferences(
  prefs: PersistedAppPreferences
): Promise<void> {
  const serialized = JSON.stringify(prefs);
  memoryFallbackPreferences = serialized;
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(PREFERENCES_STORAGE_KEY, serialized);
    }
  } catch {
    // In-memory fallback already updated.
  }
}

export function resetMemoryPreferencesForTesting(): void {
  memoryFallbackPreferences = null;
}

export interface AppPreferencesContextValue {
  themeMode: ThemePreference;
  isDark: boolean;
  fontScale: FontScaleOption;
  fontMultiplier: number;
  highContrast: boolean;
  reduceMotion: boolean;
  colors: CcsCrestPalette;
  isHydrated: boolean;
  setThemeMode: (mode: ThemePreference) => void;
  setFontScale: (scale: FontScaleOption) => void;
  setHighContrast: (enabled: boolean) => void;
  setReduceMotion: (enabled: boolean) => void;
}

const DEFAULT_CONTEXT_VALUE: AppPreferencesContextValue = {
  themeMode: DEFAULT_PREFERENCES.themeMode,
  isDark: false,
  fontScale: DEFAULT_PREFERENCES.fontScale,
  fontMultiplier: FONT_SCALE_MULTIPLIER.default,
  highContrast: DEFAULT_PREFERENCES.highContrast,
  reduceMotion: DEFAULT_PREFERENCES.reduceMotion,
  colors: getThemeColors(false, false),
  isHydrated: true,
  setThemeMode: () => {},
  setFontScale: () => {},
  setHighContrast: () => {},
  setReduceMotion: () => {},
};

const AppPreferencesContext =
  createContext<AppPreferencesContextValue>(DEFAULT_CONTEXT_VALUE);

export interface AppPreferencesProviderProps {
  children: ReactNode;
  initialPreferences?: Partial<PersistedAppPreferences>;
}

export function AppPreferencesProvider({
  children,
  initialPreferences,
}: AppPreferencesProviderProps) {
  const systemScheme = useColorScheme();
  const [prefs, setPrefs] = useState<PersistedAppPreferences>({
    ...DEFAULT_PREFERENCES,
    ...initialPreferences,
  });
  const [isHydrated, setIsHydrated] = useState(false);
  const userOverrodeReduceMotionRef = useRef(
    typeof initialPreferences?.reduceMotion === 'boolean'
  );

  useEffect(() => {
    let active = true;

    async function hydrate() {
      const raw = await readStoredPreferences();
      const stored = parsePersistedPreferences(raw);

      let osReduceMotion: boolean | null = null;
      try {
        if (typeof AccessibilityInfo.isReduceMotionEnabled === 'function') {
          osReduceMotion = await AccessibilityInfo.isReduceMotionEnabled();
        }
      } catch {
        osReduceMotion = null;
      }

      if (!active) {
        return;
      }

      if (stored && typeof stored.reduceMotion === 'boolean') {
        userOverrodeReduceMotionRef.current = true;
      }

      setPrefs((current) => ({
        themeMode: stored?.themeMode ?? current.themeMode,
        fontScale: stored?.fontScale ?? current.fontScale,
        highContrast: stored?.highContrast ?? current.highContrast,
        reduceMotion:
          stored?.reduceMotion ??
          (userOverrodeReduceMotionRef.current
            ? current.reduceMotion
            : (osReduceMotion ?? current.reduceMotion)),
      }));
      setIsHydrated(true);
    }

    void hydrate();

    let subscription: { remove: () => void } | undefined;
    try {
      if (typeof AccessibilityInfo.addEventListener === 'function') {
        subscription = AccessibilityInfo.addEventListener(
          'reduceMotionChanged',
          (enabled: boolean) => {
            if (!userOverrodeReduceMotionRef.current) {
              setPrefs((current) => ({ ...current, reduceMotion: enabled }));
            }
          }
        );
      }
    } catch {
      subscription = undefined;
    }

    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  const updatePrefs = useCallback(
    (updater: (prev: PersistedAppPreferences) => PersistedAppPreferences) => {
      setPrefs((prev) => {
        const next = updater(prev);
        void writeStoredPreferences(next);
        return next;
      });
    },
    []
  );

  const setThemeMode = useCallback(
    (themeMode: ThemePreference) => {
      updatePrefs((prev) => ({ ...prev, themeMode }));
    },
    [updatePrefs]
  );

  const setFontScale = useCallback(
    (fontScale: FontScaleOption) => {
      updatePrefs((prev) => ({ ...prev, fontScale }));
    },
    [updatePrefs]
  );

  const setHighContrast = useCallback(
    (highContrast: boolean) => {
      updatePrefs((prev) => ({ ...prev, highContrast }));
    },
    [updatePrefs]
  );

  const setReduceMotion = useCallback(
    (reduceMotion: boolean) => {
      userOverrodeReduceMotionRef.current = true;
      updatePrefs((prev) => ({ ...prev, reduceMotion }));
    },
    [updatePrefs]
  );

  const isDark =
    prefs.themeMode === 'dark' ||
    (prefs.themeMode === 'system' && systemScheme === 'dark');

  const colors = useMemo(
    () => getThemeColors(isDark, prefs.highContrast),
    [isDark, prefs.highContrast]
  );

  const fontMultiplier = FONT_SCALE_MULTIPLIER[prefs.fontScale];

  const value = useMemo<AppPreferencesContextValue>(
    () => ({
      themeMode: prefs.themeMode,
      isDark,
      fontScale: prefs.fontScale,
      fontMultiplier,
      highContrast: prefs.highContrast,
      reduceMotion: prefs.reduceMotion,
      colors,
      isHydrated,
      setThemeMode,
      setFontScale,
      setHighContrast,
      setReduceMotion,
    }),
    [
      prefs.themeMode,
      isDark,
      prefs.fontScale,
      fontMultiplier,
      prefs.highContrast,
      prefs.reduceMotion,
      colors,
      isHydrated,
      setThemeMode,
      setFontScale,
      setHighContrast,
      setReduceMotion,
    ]
  );

  return (
    <AppPreferencesContext.Provider value={value}>
      {children}
    </AppPreferencesContext.Provider>
  );
}

export function useAppPreferences(): AppPreferencesContextValue {
  return useContext(AppPreferencesContext);
}
