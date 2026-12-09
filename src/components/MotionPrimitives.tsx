import { useEffect, useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useAppPreferences } from '../theme/appPreferences';
import { triggerHaptic, type HapticFeedbackKind } from '../utils/haptics';
import {
  CCS_CREST_COLORS,
  CCS_CREST_MOTION,
  CCS_CREST_RADII,
  CCS_CREST_SPACING,
} from '../theme/ccsCrest';

export interface FadeSlideViewProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  distance?: number;
  duration?: number;
  delay?: number;
}

export function FadeSlideView({
  children,
  style,
  distance = CCS_CREST_MOTION.distance.base,
  duration = CCS_CREST_MOTION.duration.fast,
  delay = 0,
}: FadeSlideViewProps) {
  const { reduceMotion } = useAppPreferences();
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const translateY = useRef(
    new Animated.Value(reduceMotion ? 0 : distance)
  ).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active) return;
        if (reduced) {
          opacity.setValue(1);
          translateY.setValue(0);
          return;
        }
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 1,
            duration,
            delay,
            easing: CCS_CREST_MOTION.easing.smoothOut,
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 0,
            duration,
            delay,
            easing: CCS_CREST_MOTION.easing.smoothOut,
            useNativeDriver: true,
          }),
        ]).start();
      })
      .catch(() => {
        if (!active) return;
        opacity.setValue(1);
        translateY.setValue(0);
      });

    return () => {
      active = false;
    };
  }, [delay, distance, duration, opacity, reduceMotion, translateY]);

  return (
    <Animated.View
      style={[style, { opacity, transform: [{ translateY }] }]}
    >
      {children}
    </Animated.View>
  );
}

export interface BadgePopViewProps {
  children: ReactNode;
  pulseKey?: string | number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Notification badge pop (transitions.dev 03-notification-badge):
 * pops in with bounce easing and re-pulses when pulseKey updates.
 */
export function BadgePopView({
  children,
  pulseKey,
  style,
  testID,
}: BadgePopViewProps) {
  const { reduceMotion } = useAppPreferences();
  const scale = useRef(new Animated.Value(reduceMotion ? 1 : 0.6)).current;
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      scale.setValue(1);
      opacity.setValue(1);
      return;
    }
    scale.setValue(0.6);
    opacity.setValue(0);
    Animated.parallel([
      Animated.timing(scale, {
        toValue: 1,
        duration: CCS_CREST_MOTION.duration.fast,
        easing: CCS_CREST_MOTION.easing.bounce,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: CCS_CREST_MOTION.duration.quick,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, pulseKey, reduceMotion, scale]);

  return (
    <Animated.View
      style={[style, { opacity, transform: [{ scale }] }]}
      testID={testID}
    >
      {children}
    </Animated.View>
  );
}

export interface ErrorShakeViewProps {
  children: ReactNode;
  triggerKey: string | number | null | undefined;
  style?: StyleProp<ViewStyle>;
}

/**
 * Error state shake (transitions.dev 12-error-state-shake):
 * crisp horizontal per-segment shake when triggerKey becomes truthy/changes.
 */
export function ErrorShakeView({
  children,
  triggerKey,
  style,
}: ErrorShakeViewProps) {
  const { reduceMotion } = useAppPreferences();
  const translateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!triggerKey) {
      translateX.setValue(0);
      return;
    }
    triggerHaptic('error');
    if (reduceMotion) {
      translateX.setValue(0);
      return;
    }
    const seg = CCS_CREST_MOTION.duration.micro;
    const lg = CCS_CREST_MOTION.distance.base;
    const sm = CCS_CREST_MOTION.distance.small;
    Animated.sequence([
      Animated.timing(translateX, {
        toValue: -lg,
        duration: seg,
        easing: CCS_CREST_MOTION.easing.inOut,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: lg,
        duration: seg,
        easing: CCS_CREST_MOTION.easing.inOut,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: -sm,
        duration: seg,
        easing: CCS_CREST_MOTION.easing.inOut,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: seg,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
    ]).start();
  }, [reduceMotion, translateX, triggerKey]);

  return (
    <Animated.View style={[style, { transform: [{ translateX }] }]}>
      {children}
    </Animated.View>
  );
}

export interface SuccessCheckViewProps {
  children: ReactNode;
  triggerKey?: string | number | boolean;
  style?: StyleProp<ViewStyle>;
  withHaptic?: boolean;
}

/**
 * Success check celebration (transitions.dev 10-success-check):
 * fade + upright rotation + Y-bob with reduced-motion guard and optional success haptic.
 */
export function SuccessCheckView({
  children,
  triggerKey = true,
  style,
  withHaptic = true,
}: SuccessCheckViewProps) {
  const { reduceMotion } = useAppPreferences();
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const translateY = useRef(
    new Animated.Value(reduceMotion ? 0 : CCS_CREST_MOTION.distance.medium)
  ).current;
  const rotate = useRef(new Animated.Value(reduceMotion ? 0 : 1)).current;

  useEffect(() => {
    if (!triggerKey) {
      return;
    }
    if (withHaptic) {
      triggerHaptic('success');
    }
    if (reduceMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      rotate.setValue(0);
      return;
    }
    opacity.setValue(0);
    translateY.setValue(CCS_CREST_MOTION.distance.medium);
    rotate.setValue(1);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: CCS_CREST_MOTION.duration.verySlow,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: CCS_CREST_MOTION.duration.verySlow,
        easing: CCS_CREST_MOTION.easing.bounce,
        useNativeDriver: true,
      }),
      Animated.timing(rotate, {
        toValue: 0,
        duration: CCS_CREST_MOTION.duration.verySlow,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, reduceMotion, rotate, translateY, triggerKey, withHaptic]);

  const spin = rotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '45deg'],
  });

  return (
    <Animated.View
      style={[
        style,
        { opacity, transform: [{ translateY }, { rotate: spin }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  style?: PressableProps['style'];
  containerStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: HapticFeedbackKind | 'none';
  children: ReactNode;
}

const DEFAULT_PRESS_RETENTION_OFFSET = {
  top: 16,
  left: 16,
  right: 16,
  bottom: 16,
};

export function AnimatedPressable({
  style,
  containerStyle,
  scaleTo = CCS_CREST_MOTION.scale.medium,
  haptic = 'none',
  disabled,
  pressRetentionOffset = DEFAULT_PRESS_RETENTION_OFFSET,
  onPress,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: AnimatedPressableProps) {
  const { reduceMotion } = useAppPreferences();
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number, bounciness: number) => {
    if (reduceMotion) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: CCS_CREST_MOTION.spring.snappy.speed,
      bounciness,
    }).start();
  };

  return (
    <Animated.View style={[containerStyle, { transform: [{ scale }] }]}>
      <Pressable
        {...rest}
        disabled={disabled}
        pressRetentionOffset={pressRetentionOffset}
        style={style}
        onPress={(event) => {
          if (!disabled && haptic !== 'none') {
            triggerHaptic(haptic);
          }
          onPress?.(event);
        }}
        onPressIn={(event) => {
          if (!disabled) {
            animateTo(scaleTo, 0);
          }
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          animateTo(1, 4);
          onPressOut?.(event);
        }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function StackedCrestDeck({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[deckStyles.wrap, style]}>
      <View style={deckStyles.peekBack} accessibilityElementsHidden />
      <View style={deckStyles.peekMid} accessibilityElementsHidden />
      <View style={deckStyles.card}>{children}</View>
    </View>
  );
}

const deckStyles = StyleSheet.create({
  wrap: {
    position: 'relative',
    paddingTop: 12,
  },
  peekBack: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 24,
    borderTopLeftRadius: CCS_CREST_RADII.deck,
    borderTopRightRadius: CCS_CREST_RADII.deck,
    backgroundColor: CCS_CREST_COLORS.laurelGold,
  },
  peekMid: {
    position: 'absolute',
    top: 6,
    left: 10,
    right: 10,
    height: 24,
    borderTopLeftRadius: CCS_CREST_RADII.deck,
    borderTopRightRadius: CCS_CREST_RADII.deck,
    backgroundColor: CCS_CREST_COLORS.shieldCyan,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderRadius: CCS_CREST_RADII.deck,
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.sm,
  },
});

export interface LaunchFadeViewProps {
  children: ReactNode;
  revealed: boolean;
  reduceMotion: boolean;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Fades the app root in once `revealed` turns true (launch gate passed).
 * With `reduceMotion` the swap is immediate.
 */
export function LaunchFadeView({
  children,
  revealed,
  reduceMotion,
  duration = 200,
  style,
}: LaunchFadeViewProps) {
  const opacity = useRef(new Animated.Value(revealed && reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (!revealed) {
      return undefined;
    }
    if (reduceMotion) {
      opacity.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [revealed, reduceMotion, duration, opacity]);

  return <Animated.View style={[launchFadeStyles.fill, style, { opacity }]}>{children}</Animated.View>;
}

const launchFadeStyles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
