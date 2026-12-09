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
import { CCS_CREST_COLORS, CCS_CREST_RADII, CCS_CREST_SPACING } from '../theme/ccsCrest';

export interface FadeSlideViewProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  distance?: number;
  duration?: number;
}

export function FadeSlideView({
  children,
  style,
  distance = 8,
  duration = 210,
}: FadeSlideViewProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(distance)).current;

  useEffect(() => {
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
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 0,
            duration,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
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
  }, [distance, duration, opacity, translateY]);

  return (
    <Animated.View
      style={[style, { opacity, transform: [{ translateY }] }]}
    >
      {children}
    </Animated.View>
  );
}

export interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  style?: PressableProps['style'];
  containerStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  children: ReactNode;
}

export function AnimatedPressable({
  style,
  containerStyle,
  scaleTo = 0.975,
  disabled,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: AnimatedPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 38,
      bounciness: 4,
    }).start();
  };

  return (
    <Animated.View style={[containerStyle, { transform: [{ scale }] }]}>
      <Pressable
        {...rest}
        disabled={disabled}
        style={style}
        onPressIn={(event) => {
          if (!disabled) {
            animateTo(scaleTo);
          }
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          animateTo(1);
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
