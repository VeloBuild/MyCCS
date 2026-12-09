import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import AnimatedSplash from 'react-native-animated-splash-screen';
import splashLogo from '../../assets/splash/splash-icon.png';
import splashLogoReversed from '../../assets/splash/splash-icon-reversed.png';
import { useBootGate } from '../hooks/useBootGate';
import { CCS_CREST_DARK_COLORS, useAppPreferences } from '../theme/appPreferences';
import { CCS_CREST_COLORS } from '../theme/ccsCrest';
import { LaunchFadeView } from './MotionPrimitives';

export interface BootGateProps {
  cacheRestored: boolean;
  sessionSettled: boolean;
  children: ReactNode;
}

/** Matches the native splash logo width set by the expo-splash-screen plugin default (100). */
export const SPLASH_LOGO_SIZE = 100;

/** Same hex values as the expo-splash-screen plugin entry in app.json (light and dark). */
export const SPLASH_BACKGROUND_LIGHT = CCS_CREST_COLORS.crestCanvas;
export const SPLASH_BACKGROUND_DARK = CCS_CREST_DARK_COLORS.crestCanvas;

type LaunchMode = 'animated' | 'reduced';

interface LaunchPlan {
  mode: LaunchMode;
  /** Stored theme at launch (resolved against the OS when set to system). */
  dark: boolean;
}

/**
 * Launch shell. Holds the native splash (expo-splash-screen) until the first JS frame
 * is ready, then:
 * - animated (default): mounts react-native-animated-splash-screen with the splash mark
 *   (reversed variant in dark mode) on the matching canvas, hides the native splash once
 *   that library is mounted, and plays its scale+fade reveal when the boot gates settle
 *   (or the boot timeout fires). The reveal length is fixed by the library at 1000 ms.
 * - reduced motion: skips the library and swaps the app in immediately at ready. This is
 *   also used when the boot timeout fires before preferences hydrate, since motion
 *   preferences are then unknown.
 *
 * The launch plan is chosen once and never changes afterwards, so the app tree is not
 * remounted and the splash does not swap variants mid-launch.
 * Must render inside AppPreferencesProvider.
 */
export function BootGate({ cacheRestored, sessionSettled, children }: BootGateProps) {
  const { isHydrated, reduceMotion, isDark } = useAppPreferences();
  const { ready } = useBootGate({
    prefsHydrated: isHydrated,
    cacheRestored,
    sessionSettled,
  });

  let candidate: LaunchPlan | null = null;
  if (isHydrated) {
    candidate = { mode: reduceMotion ? 'reduced' : 'animated', dark: isDark };
  } else if (ready) {
    candidate = { mode: 'reduced', dark: false };
  }

  const [frozenPlan, setFrozenPlan] = useState<LaunchPlan | null>(null);
  const plan = frozenPlan ?? candidate;

  // Only the first non-null candidate is frozen; later changes are ignored.
  const candidateMode = candidate?.mode ?? null;
  const candidateDark = candidate?.dark ?? false;
  useEffect(() => {
    if (frozenPlan === null && candidateMode !== null) {
      setFrozenPlan({ mode: candidateMode, dark: candidateDark });
    }
  }, [frozenPlan, candidateMode, candidateDark]);

  // The library only animates on a false-to-true change of isLoaded. If it mounted with
  // isLoaded already true, its reveal would never start and the children would stay hidden.
  // So it always mounts with isLoaded false and flips to `ready` after its first commit.
  const [libraryMounted, setLibraryMounted] = useState(false);
  const planMode = plan?.mode ?? null;
  useEffect(() => {
    if (planMode === 'animated') {
      setLibraryMounted(true);
    }
  }, [planMode]);

  const splashHiddenRef = useRef(false);
  useEffect(() => {
    if (plan === null || splashHiddenRef.current) {
      return;
    }
    // Animated: the library draws the same mark, so hide the native splash once it is mounted.
    // Reduced: nothing else draws the splash, so hide it once the gates settle.
    if (plan.mode === 'reduced' && !ready) {
      return;
    }
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => undefined);
  }, [plan, ready]);

  if (plan === null) {
    return null;
  }

  if (plan.mode === 'reduced') {
    return (
      <LaunchFadeView revealed={ready} reduceMotion>
        {children}
      </LaunchFadeView>
    );
  }

  return (
    <AnimatedSplash
      isLoaded={ready && libraryMounted}
      logoImage={plan.dark ? splashLogoReversed : splashLogo}
      backgroundColor={plan.dark ? SPLASH_BACKGROUND_DARK : SPLASH_BACKGROUND_LIGHT}
      logoWidth={SPLASH_LOGO_SIZE}
      logoHeight={SPLASH_LOGO_SIZE}
      preload
    >
      <View style={styles.fill}>{children}</View>
    </AnimatedSplash>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
