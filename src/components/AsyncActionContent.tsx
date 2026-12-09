import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { useAppPreferences } from '../theme/appPreferences';
import { CCS_CREST_MOTION, M3_MOTION } from '../theme/ccsCrest';

/** Idle -> Pressed (handled by AnimatedPressable) -> Pending -> Resolved. */
export type AsyncActionStatus = 'idle' | 'pending' | 'success' | 'error';

export interface AsyncActionContentProps {
  status: AsyncActionStatus;
  idleLabel: string;
  pendingLabel?: string;
  successLabel?: string;
  /** Recoverable error: tells the user what to do next, e.g. "Try again". */
  errorLabel?: string;
  color: string;
  labelStyle?: StyleProp<TextStyle>;
}

const FADE_MS = 150; // reduced-motion crossfade, per spec
const EXIT_MS = M3_MOTION.duration.short3; // emphasizedAccelerate out
const ENTER_MS = M3_MOTION.duration.medium1; // emphasizedDecelerate in

/**
 * Button content for the async lifecycle. Label <-> spinner <-> check/error
 * swap using only opacity + scale + rotate (compositor-safe). With Reduce Motion
 * the swap is a flat 150 ms opacity crossfade with no scale or rotation.
 * Announces Pending/Success/Error to VoiceOver/TalkBack.
 */
export function AsyncActionContent({
  status,
  idleLabel,
  pendingLabel,
  successLabel = 'Done',
  errorLabel = 'Try again',
  color,
  labelStyle,
}: AsyncActionContentProps) {
  const { reduceMotion } = useAppPreferences();
  const [shown, setShown] = useState<AsyncActionStatus>(status);
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const announcement =
      status === 'pending'
        ? (pendingLabel ?? 'Working')
        : status === 'success'
          ? successLabel
          : status === 'error'
            ? `Failed. ${errorLabel}`
            : null;
    if (announcement) {
      AccessibilityInfo.announceForAccessibility?.(announcement);
    }

    const exitDuration = reduceMotion ? FADE_MS : EXIT_MS;
    const enterDuration = reduceMotion ? FADE_MS : ENTER_MS;
    const exit = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: exitDuration,
        easing: M3_MOTION.easing.emphasizedAccelerate,
        useNativeDriver: true,
      }),
      ...(reduceMotion
        ? []
        : [
            Animated.timing(scale, {
              toValue: 0.8,
              duration: exitDuration,
              easing: M3_MOTION.easing.emphasizedAccelerate,
              useNativeDriver: true,
            }),
          ]),
    ]);
    exit.start(({ finished }) => {
      if (!finished) return; // interrupted by a newer status; it owns the swap
      setShown(status);
      scale.setValue(reduceMotion ? 1 : 0.8);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: enterDuration,
          easing: M3_MOTION.easing.emphasizedDecelerate,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: enterDuration,
          easing:
            status === 'success'
              ? CCS_CREST_MOTION.easing.bounce
              : M3_MOTION.easing.emphasizedDecelerate,
          useNativeDriver: true,
        }),
      ]).start();
    });
    return () => exit.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, reduceMotion]);

  return (
    <Animated.View
      style={[styles.wrap, { opacity, transform: [{ scale }] }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {shown === 'pending' ? (
        <View style={styles.row}>
          <ActivityIndicator size="small" color={color} />
          {pendingLabel ? (
            <Text style={[styles.label, { color }, labelStyle]}>
              {pendingLabel}
            </Text>
          ) : null}
        </View>
      ) : shown === 'success' ? (
        <View style={styles.row}>
          <View style={[styles.check, { borderColor: color }]} />
          <Text style={[styles.label, { color }, labelStyle]}>
            {successLabel}
          </Text>
        </View>
      ) : shown === 'error' ? (
        <View style={styles.row}>
          {/* Icon + text, never color alone. */}
          <Text style={[styles.errorGlyph, { color }]}>!</Text>
          <Text style={[styles.label, { color }, labelStyle]}>
            {errorLabel}
          </Text>
        </View>
      ) : (
        <Text style={[styles.label, { color }, labelStyle]}>{idleLabel}</Text>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 15, fontWeight: '700' },
  errorGlyph: { fontSize: 18, fontWeight: '800' },
  check: {
    width: 7,
    height: 13,
    borderRightWidth: 2.5,
    borderBottomWidth: 2.5,
    transform: [{ rotate: '45deg' }, { translateY: -2 }],
  },
});
