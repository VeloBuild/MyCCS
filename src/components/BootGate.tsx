import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import AnimatedSplash from 'react-native-animated-splash-screen';
import splashLogo from '../../assets/splash-icon.png';
import { useBootGate } from '../hooks/useBootGate';
import { useAppPreferences } from '../theme/appPreferences';
import { CCS_CREST_COLORS } from '../theme/ccsCrest';
import { LaunchFadeView } from './MotionPrimitives';

export interface BootGateProps {
  cacheRestored: boolean;
  sessionSettled: boolean;
  children: ReactNode;
}

/** Matches the native splash logo width set by the expo-splash-screen plugin default (100). */
export const SPLASH_LOGO_SIZE = 100;

type LaunchMode = 'animated' | 'reduced';

/**
 * Launch shell. Holds the native splash (expo-splash-screen) until the first JS frame
 * is ready, then:
 * - animated (default): mounts react-native-animated-splash-screen with the same logo
 *   on the crest canvas, hides the native splash once that library is mounted, and
 *   plays its reveal when the boot gates settle (or the boot timeout fires).
 * - reduced motion: skips the library and swaps the app in immediately at ready.
 *
 * The mode is chosen once after preferences hydrate and never changes afterwards, so
 * the app tree is not remounted when preferences or OS settings change mid-launch.
 * Must render inside AppPreferencesProvider.
 */
export function BootGate({ cacheRestored, sessionSettled, children }: BootGateProps) {
  const { isHydrated, reduceMotion } = useAppPreferences();
  const { ready } = useBootGate({
    prefsHydrated: isHydrated,
    cacheRestored,
    sessionSettled,
  });

  // Before hydration the mode is unknown; if the boot timeout fires first, fall back to animated.
  const candidateMode: LaunchMode | null = isHydrated
    ? reduceMotion
      ? 'reduced'
      : 'animated'
    : ready
      ? 'animated'
      : null;
  const [frozenMode, setFrozenMode] = useState<LaunchMode | null>(null);
  const mode = frozenMode ?? candidateMode;

  useEffect(() => {
    if (frozenMode === null && candidateMode !== null) {
      setFrozenMode(candidateMode);
    }
  }, [frozenMode, candidateMode]);

  const splashHiddenRef = useRef(false);
  useEffect(() => {
    if (mode === null || splashHiddenRef.current) {
      return;
    }
    // Animated: the library draws the same logo, so hide the native splash once it is mounted.
    // Reduced: nothing else draws the splash, so hide it once the gates settle.
    if (mode === 'reduced' && !ready) {
      return;
    }
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => undefined);
  }, [mode, ready]);

  if (mode === null) {
    return null;
  }

  if (mode === 'reduced') {
    return (
      <LaunchFadeView revealed={ready} reduceMotion>
        {children}
      </LaunchFadeView>
    );
  }

  return (
    <AnimatedSplash
      isLoaded={ready}
      logoImage={splashLogo}
      backgroundColor={CCS_CREST_COLORS.crestCanvas}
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
