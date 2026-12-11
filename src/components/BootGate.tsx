import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import LottieView from 'lottie-react-native';
import * as SplashScreen from 'expo-splash-screen';
import splashLottieLight from '../../assets/splash/splash-light.json';
import splashLottieDark from '../../assets/splash/splash-dark.json';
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

/** Lottie frames (60 fps): 0-90 builds the mark and grows the dot to fill the screen; 90-132 is the mask wipe. */
export const SPLASH_INTRO_END_FRAME = 90;
export const SPLASH_END_FRAME = 132;

type LaunchMode = 'animated' | 'reduced';

interface LaunchPlan {
  mode: LaunchMode;
  /** Stored theme at launch (resolved against the OS when set to system). */
  dark: boolean;
}

/**
 * Launch shell. Holds the native splash (expo-splash-screen) until the first JS frame
 * is ready, then:
 * - animated (default): overlays a Lottie (splash-light/dark.json) above the app. It builds the
 *   mark, grows the dot to fill the screen and holds there until the boot gates settle, then
 *   plays a mask wipe (cubic-bezier(0.22, 1, 0.36, 1)) that reveals the app. The native splash
 *   is hidden once the overlay is mounted.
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

  const lottieRef = useRef<LottieView>(null);
  const [introDone, setIntroDone] = useState(false);
  const [overlayGone, setOverlayGone] = useState(false);
  const wipeStartedRef = useRef(false);
  const introStartedRef = useRef(false);

  useEffect(() => {
    if (plan?.mode !== 'animated' || introStartedRef.current) {
      return;
    }
    introStartedRef.current = true;
    lottieRef.current?.play(0, SPLASH_INTRO_END_FRAME);
  }, [plan?.mode]);

  // Hold on the full-screen dot until the boot gates settle, then play the mask wipe.
  useEffect(() => {
    if (plan?.mode !== 'animated' || !ready || !introDone || wipeStartedRef.current) {
      return;
    }
    wipeStartedRef.current = true;
    lottieRef.current?.play(SPLASH_INTRO_END_FRAME, SPLASH_END_FRAME);
  }, [plan?.mode, ready, introDone]);

  const splashHiddenRef = useRef(false);
  useEffect(() => {
    if (plan === null || splashHiddenRef.current) {
      return;
    }
    // Animated: the Lottie overlay draws the same mark, so hide the native splash once it is mounted.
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
    <View style={styles.fill}>
      <View style={styles.fill}>{children}</View>
      {overlayGone ? null : (
        <View pointerEvents="auto" style={styles.overlay} testID="boot-splash-overlay">
          <LottieView
            ref={lottieRef}
            source={plan.dark ? splashLottieDark : splashLottieLight}
            autoPlay={false}
            loop={false}
            resizeMode="cover"
            style={styles.fill}
            onAnimationFinish={() => {
              if (wipeStartedRef.current) {
                setOverlayGone(true);
              } else {
                setIntroDone(true);
              }
            }}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
  },
});
