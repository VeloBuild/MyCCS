import { useContext } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { CCS_CREST_SAFE_AREA } from './ccsCrest';

export interface SafeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const FALLBACK_INSETS: SafeInsets = {
  top: CCS_CREST_SAFE_AREA.top,
  bottom: CCS_CREST_SAFE_AREA.bottom,
  left: 0,
  right: 0,
};

/**
 * Real device safe-area insets (Dynamic Island, notch, Android gesture bar,
 * edge-to-edge system bars). Falls back to the static crest defaults when no
 * `SafeAreaProvider` is mounted (isolated unit renders, Storybook-style hosts).
 */
export function useSafeInsets(): SafeInsets {
  const insets = useContext(SafeAreaInsetsContext);
  if (!insets) {
    return FALLBACK_INSETS;
  }
  return {
    top: insets.top,
    // Gesture-nav handles report ~0; keep a small floor so bottom chrome never
    // sits flush against the screen edge.
    bottom: Math.max(insets.bottom, 8),
    left: insets.left,
    right: insets.right,
  };
}
