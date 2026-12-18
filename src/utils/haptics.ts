import { Platform, Vibration } from 'react-native';

export type HapticFeedbackKind =
  | 'selection'
  | 'light'
  | 'medium'
  | 'success'
  | 'warning'
  | 'error';

const FALLBACK_VIBRATION_MS: Record<HapticFeedbackKind, number | number[]> = {
  selection: 8,
  light: 12,
  medium: 20,
  success: [0, 14, 40, 18],
  warning: [0, 18, 45, 18],
  error: [0, 22, 40, 22, 40, 22],
};

/**
 * Triggers platform-appropriate tactile feedback on user-initiated actions
 * and state changes. Always paired with visual feedback; safely no-ops on web,
 * Jest, or devices without haptic hardware.
 */
export function triggerHaptic(kind: HapticFeedbackKind): void {
  if (Platform.OS === 'web') {
    return;
  }
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    return;
  }

  if (Platform.OS === 'android' && typeof Vibration?.vibrate === 'function') {
    try {
      Vibration.vibrate(FALLBACK_VIBRATION_MS[kind]);
    } catch {
      // Ignore hardware/permission vibration failures.
    }
  }
}
