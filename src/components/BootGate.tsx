import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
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
  /** OS appearance at launch; the native splash uses the same signal, so the handoff matches. */
  systemDark: boolean;
}

/**
 * Launch shell. Holds the native splash (expo-splash-screen) until the first JS frame
 * is ready, then:
 * - animated (default): mounts react-native-animated-splash-screen with the splash mark
 *   (reversed variant in dark mode) on the matching canvas, hides the native splash once
 *   that library is mounted, and plays its scale+fade reveal when the boot gates settle
 *   (or the boot timeout fires). The reveal length is fixed by the library at 1000 ms.
 * - reduced motion: skips the library and swaps the app in immediately at ready.
 *
 * The launch plan is chosen once after preferences hydrate and never changes afterwards,
 * so the app tree is not remounted and the splash does not swap variants mid-launch.
 * Must render inside AppPreferencesProvider.
 */
export function BootGate({ cacheRestored, sessionSettled, children }: BootGateProps) {
  const { isHydrated, reduceMotion } = useAppPreferences();
  const systemDark = useColorScheme() === 'dark';
  const { ready } = useBootGate({
    prefsHydrated: isHydrated,
    cacheRestored,
    sessionSettled,
  });

  // Before hydration the plan is unknown; if the boot timeout fires first, fall back to animated.
  let candidate: LaunchPlan | null = null;
  if (isHydrated) {
    candidate = { mode: reduceMotion ? 'reduced' : 'animated', systemDark };
  } else if (ready) {
    candidate = { mode: 'animated', systemDark };
  }

  const [frozenPlan, setFrozenPlan] = useState<LaunchPlan | null>(null);
  const plan = frozenPlan ?? candidate;

  // Only the first non-null candidate is frozen; later changes are ignored.
  const candidateMode = candidate?.mode ?? null;
  const candidateSystemDark = candidate?.systemDark ?? false;
  useEffect(() => {
    if (frozenPlan === null && candidateMode !== null) {
      setFrozenPlan({ mode: candidateMode, systemDark: candidateSystemDark });
    }
  }, [frozenPlan, candidateMode, candidateSystemDark]);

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
      isLoaded={ready}
      logoImage={plan.systemDark ? splashLogoReversed : splashLogo}
      backgroundColor={plan.systemDark ? SPLASH_BACKGROUND_DARK : SPLASH_BACKGROUND_LIGHT}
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
