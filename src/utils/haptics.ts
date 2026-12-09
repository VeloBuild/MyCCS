import { Platform, Vibration } from 'react-native';

export type HapticFeedbackKind =
  | 'selection'
  | 'light'
  | 'medium'
  | 'success'
  | 'warning'
  | 'error';

interface ExpoHapticsLike {
  selectionAsync?: () => Promise<void>;
  impactAsync?: (style: string) => Promise<void>;
  notificationAsync?: (type: string) => Promise<void>;
  ImpactFeedbackStyle?: {
    Light?: string;
    Medium?: string;
  };
  NotificationFeedbackType?: {
    Success?: string;
    Warning?: string;
    Error?: string;
  };
}

let cachedExpoHaptics: ExpoHapticsLike | null | undefined;

function getOptionalExpoHaptics(): ExpoHapticsLike | null {
  if (cachedExpoHaptics !== undefined) {
    return cachedExpoHaptics;
  }
  try {
    // Dynamic lookup avoids hard-requiring expo-haptics when running in Expo Go / Jest
    // without native haptic bindings while automatically lighting up when installed.
    const req = Function('return require')() as (id: string) => unknown;
    cachedExpoHaptics = req('expo-haptics') as ExpoHapticsLike;
  } catch {
    cachedExpoHaptics = null;
  }
  return cachedExpoHaptics;
}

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

  const expoHaptics = getOptionalExpoHaptics();
  if (expoHaptics) {
    try {
      switch (kind) {
        case 'selection':
          void expoHaptics.selectionAsync?.();
          return;
        case 'light':
          void expoHaptics.impactAsync?.(
            expoHaptics.ImpactFeedbackStyle?.Light ?? 'light'
          );
          return;
        case 'medium':
          void expoHaptics.impactAsync?.(
            expoHaptics.ImpactFeedbackStyle?.Medium ?? 'medium'
          );
          return;
        case 'success':
          void expoHaptics.notificationAsync?.(
            expoHaptics.NotificationFeedbackType?.Success ?? 'success'
          );
          return;
        case 'warning':
          void expoHaptics.notificationAsync?.(
            expoHaptics.NotificationFeedbackType?.Warning ?? 'warning'
          );
          return;
        case 'error':
          void expoHaptics.notificationAsync?.(
            expoHaptics.NotificationFeedbackType?.Error ?? 'error'
          );
          return;
      }
    } catch {
      // Fall through to Vibration fallback if native haptics throw.
    }
  }

  if (Platform.OS === 'android' && typeof Vibration?.vibrate === 'function') {
    try {
      Vibration.vibrate(FALLBACK_VIBRATION_MS[kind]);
    } catch {
      // Ignore hardware/permission vibration failures.
    }
  }
}
