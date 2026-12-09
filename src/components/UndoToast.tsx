import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useAppPreferences } from '../theme/appPreferences';
import { triggerHaptic } from '../utils/haptics';
import {
  CCS_CREST_COLORS,
  CCS_CREST_MOTION,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  M3_ELEVATION,
  M3_MOTION,
  M3_SHAPE,
  M3_SIZES,
  M3_STATE_LAYERS,
  M3_TYPOGRAPHY,
} from '../theme/ccsCrest';
import { AnimatedPressable } from './MotionPrimitives';

export interface UndoToastItem {
  id: string;
  message: string;
  undoLabel?: string;
}

export interface UndoToastProps {
  toast: UndoToastItem | null;
  onUndo: () => void;
  onDismiss?: () => void;
  bottomOffset?: number;
  isDark?: boolean;
}

const DEFAULT_BOTTOM_OFFSET = CCS_CREST_SIZES.bottomNavHeight + CCS_CREST_SPACING.lg;

export function UndoToast({
  toast,
  onUndo,
  onDismiss,
  bottomOffset = DEFAULT_BOTTOM_OFFSET,
  isDark = false,
}: UndoToastProps) {
  const { reduceMotion } = useAppPreferences();
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const translateY = useRef(
    new Animated.Value(reduceMotion ? 0 : CCS_CREST_MOTION.distance.medium)
  ).current;
  const scale = useRef(
    new Animated.Value(reduceMotion ? 1 : CCS_CREST_MOTION.scale.medium)
  ).current;
  const dragY = useRef(new Animated.Value(0)).current;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Boolean(onDismiss) &&
          gesture.dy > 8 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) {
            dragY.setValue(gesture.dy);
          }
        },
        onPanResponderRelease: (_, gesture) => {
          if (onDismiss && (gesture.dy > 28 || gesture.vy > 0.45)) {
            triggerHaptic('light');
            dragY.setValue(0);
            onDismiss();
            return;
          }
          if (reduceMotion) {
            dragY.setValue(0);
            return;
          }
          Animated.spring(dragY, {
            toValue: 0,
            useNativeDriver: true,
            speed: CCS_CREST_MOTION.spring.sheet.speed,
            bounciness: CCS_CREST_MOTION.spring.sheet.bounciness,
          }).start();
        },
        onPanResponderTerminate: () => {
          dragY.setValue(0);
        },
      }),
    [dragY, onDismiss, reduceMotion]
  );

  useEffect(() => {
    if (!toast) {
      return;
    }
    dragY.setValue(0);
    if (reduceMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      scale.setValue(1);
      return;
    }
    opacity.setValue(0);
    translateY.setValue(CCS_CREST_MOTION.distance.medium);
    scale.setValue(CCS_CREST_MOTION.scale.medium);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: M3_MOTION.duration.medium1,
        easing: M3_MOTION.easing.emphasizedDecelerate,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: M3_MOTION.duration.medium1,
        easing: M3_MOTION.easing.emphasizedDecelerate,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: M3_MOTION.duration.medium1,
        easing: M3_MOTION.easing.emphasizedDecelerate,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, reduceMotion, scale, toast, translateY]);

  if (!toast) {
    return null;
  }

  const undoText = toast.undoLabel?.trim() || 'Undo';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { bottom: bottomOffset }]}
    >
      <Animated.View
        testID="undo-toast"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityHint={
          onDismiss
            ? 'Swipe down to dismiss, or choose Undo to reverse this action'
            : 'Choose Undo to reverse this action'
        }
        {...panResponder.panHandlers}
        style={[
          styles.container,
          isDark ? styles.containerDark : styles.containerLight,
          {
            opacity,
            transform: [
              { translateY: Animated.add(translateY, dragY) },
              { scale },
            ],
          },
        ]}
      >
        <Text
          style={[
            styles.message,
            isDark ? styles.messageDark : styles.messageLight,
          ]}
        >
          {toast.message}
        </Text>

        <View style={styles.actions}>
          <AnimatedPressable
            testID="undo-toast-button"
            onPress={onUndo}
            haptic="selection"
            scaleTo={CCS_CREST_MOTION.scale.large}
            accessibilityRole="button"
            accessibilityLabel="Undo last action"
            accessibilityHint="Reverses the most recent change"
            hitSlop={6}
            style={({ pressed }) => [
              styles.undoButton,
              isDark ? styles.undoButtonDark : styles.undoButtonLight,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text
              style={[
                styles.undoButtonText,
                isDark ? styles.undoButtonTextDark : styles.undoButtonTextLight,
              ]}
            >
              {undoText}
            </Text>
          </AnimatedPressable>

          {onDismiss ? (
            <AnimatedPressable
              testID="undo-toast-dismiss"
              onPress={onDismiss}
              haptic="light"
              scaleTo={CCS_CREST_MOTION.scale.large}
              accessibilityRole="button"
              accessibilityLabel="Dismiss notification"
              accessibilityHint="Closes this banner"
              hitSlop={6}
              style={({ pressed }) => [
                styles.dismissButton,
                isDark ? styles.dismissButtonDark : styles.dismissButtonLight,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text
                style={[
                  styles.dismissButtonText,
                  isDark ? styles.dismissTextDark : styles.dismissTextLight,
                ]}
              >
                ×
              </Text>
            </AnimatedPressable>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: CCS_CREST_SPACING.lg,
    right: CCS_CREST_SPACING.lg,
    alignItems: 'center',
    zIndex: 50,
  },
  container: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.md,
    borderRadius: M3_SHAPE.medium,
    borderCurve: 'continuous',
    borderWidth: 0,
    paddingVertical: CCS_CREST_SPACING.sm,
    paddingLeft: CCS_CREST_SPACING.lg,
    paddingRight: CCS_CREST_SPACING.sm,
    ...M3_ELEVATION.level3,
  },
  containerLight: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderColor: CCS_CREST_COLORS.auditoriumBorder,
  },
  containerDark: {
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
  },
  message: {
    flex: 1,
    flexShrink: 1,
    ...M3_TYPOGRAPHY.bodyMedium,
    fontWeight: '500',
  },
  messageLight: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  messageDark: {
    color: CCS_CREST_COLORS.inkPrimary,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
  },
  undoButton: {
    minHeight: M3_SIZES.minTouchTarget,
    minWidth: 64,
    paddingHorizontal: CCS_CREST_SPACING.md,
    borderRadius: M3_SHAPE.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoButtonLight: {
    backgroundColor: 'transparent',
  },
  undoButtonDark: {
    backgroundColor: 'transparent',
  },
  undoButtonText: {
    ...M3_TYPOGRAPHY.labelLarge,
    fontWeight: '700',
  },
  undoButtonTextLight: {
    color: CCS_CREST_COLORS.scannerGoldText,
  },
  undoButtonTextDark: {
    color: CCS_CREST_COLORS.circuitBlue,
  },
  dismissButton: {
    minHeight: M3_SIZES.minTouchTarget,
    minWidth: M3_SIZES.minTouchTarget,
    borderRadius: M3_SHAPE.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissButtonLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  dismissButtonDark: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
  },
  dismissButtonText: {
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '700',
  },
  dismissTextLight: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  dismissTextDark: {
    color: CCS_CREST_COLORS.inkPrimary,
  },
  buttonPressed: {
    opacity: 1 - M3_STATE_LAYERS.pressed,
  },
});
