import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CCS_CREST_COLORS,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
} from '../theme/ccsCrest';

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
  if (!toast) {
    return null;
  }

  const undoText = toast.undoLabel?.trim() || 'Undo';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { bottom: bottomOffset }]}
    >
      <View
        testID="undo-toast"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          styles.container,
          isDark ? styles.containerDark : styles.containerLight,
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
          <Pressable
            testID="undo-toast-button"
            onPress={onUndo}
            accessibilityRole="button"
            accessibilityLabel="Undo last action"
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
          </Pressable>

          {onDismiss ? (
            <Pressable
              testID="undo-toast-dismiss"
              onPress={onDismiss}
              accessibilityRole="button"
              accessibilityLabel="Dismiss notification"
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
            </Pressable>
          ) : null}
        </View>
      </View>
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
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    paddingVertical: CCS_CREST_SPACING.sm,
    paddingLeft: CCS_CREST_SPACING.lg,
    paddingRight: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.floating,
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
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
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
    gap: CCS_CREST_SPACING.sm,
  },
  undoButton: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    minWidth: 64,
    paddingHorizontal: CCS_CREST_SPACING.md,
    borderRadius: CCS_CREST_RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoButtonLight: {
    backgroundColor: CCS_CREST_COLORS.auditoriumElevated,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.scannerGoldBorder,
  },
  undoButtonDark: {
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
  },
  undoButtonText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  undoButtonTextLight: {
    color: CCS_CREST_COLORS.scannerGoldText,
  },
  undoButtonTextDark: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  dismissButton: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissButtonLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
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
    opacity: 0.78,
  },
});
