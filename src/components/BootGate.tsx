import { useEffect, useRef, type ReactNode } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { useBootGate } from '../hooks/useBootGate';
import { useAppPreferences } from '../theme/appPreferences';
import { LaunchFadeView } from './MotionPrimitives';

export interface BootGateProps {
  cacheRestored: boolean;
  sessionSettled: boolean;
  children: ReactNode;
}

/**
 * Holds the native splash until preferences, query cache, and session restore settle
 * (or the boot timeout fires), hides the splash once, then fades the app root in.
 * Must render inside AppPreferencesProvider.
 */
export function BootGate({ cacheRestored, sessionSettled, children }: BootGateProps) {
  const { isHydrated, reduceMotion } = useAppPreferences();
  const { ready } = useBootGate({
    prefsHydrated: isHydrated,
    cacheRestored,
    sessionSettled,
  });
  const splashHiddenRef = useRef(false);

  useEffect(() => {
    if (!ready || splashHiddenRef.current) {
      return;
    }
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  return (
    <LaunchFadeView revealed={ready} reduceMotion={reduceMotion}>
      {children}
    </LaunchFadeView>
  );
}
