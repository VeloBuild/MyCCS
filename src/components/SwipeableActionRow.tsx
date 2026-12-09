import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
} from 'react-native';
import { useAppPreferences } from '../theme/appPreferences';
import { triggerHaptic } from '../utils/haptics';
import {
  CCS_CREST_COLORS,
  CCS_CREST_RADII,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
} from '../theme/ccsCrest';
import { ArchiveIcon, TrashIcon } from './AppIcons';

export interface SwipeableActionRowProps {
  children: React.ReactNode;
  enabled?: boolean;
  itemLabel: string;
  onArchive?: () => void;
  onDelete?: () => void;
  archiveLabel?: string;
  deleteLabel?: string;
  showQuickActionButtons?: boolean;
  reduceMotion?: boolean;
  testID?: string;
}

const ACTION_PANEL_WIDTH = 96;
const REVEAL_THRESHOLD = 56;
const FULL_SWIPE_THRESHOLD = 136;
const MAX_SWIPE_DISTANCE = 176;

export function SwipeableActionRow({
  children,
  enabled = true,
  itemLabel,
  onArchive,
  onDelete,
  archiveLabel = 'Archive',
  deleteLabel = 'Delete',
  showQuickActionButtons = false,
  reduceMotion = false,
  testID,
}: SwipeableActionRowProps) {
  const { colors, isDark } = useAppPreferences();
  const translateX = useRef(new Animated.Value(0)).current;
  const offsetRef = useRef(0);
  const [isSwipedOpen, setIsSwipedOpen] = useState(false);

  const underlayOpacity = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [-REVEAL_THRESHOLD, -4, 0, 4, REVEAL_THRESHOLD],
        outputRange: [1, 0.9, 0, 0.9, 1],
        extrapolate: 'clamp',
      }),
    [translateX]
  );

  const hasArchive = Boolean(onArchive);
  const hasDelete = Boolean(onDelete);
  const isActive = enabled && (hasArchive || hasDelete);
  const archiveBg = isDark ? colors.circuitBlue : colors.heroBlueDeep;
  const archiveInk = isDark ? colors.crestCanvas : colors.paperWhite;
  const deleteInk = isDark ? colors.crestCanvas : colors.paperWhite;

  const animateTo = useCallback(
    (toValue: number) => {
      offsetRef.current = toValue;
      setIsSwipedOpen(toValue !== 0);
      if (reduceMotion) {
        translateX.setValue(toValue);
        return;
      }

      Animated.spring(translateX, {
        toValue,
        useNativeDriver: true,
        bounciness: 0,
        speed: 20,
      }).start();
    },
    [reduceMotion, translateX]
  );

  const triggerArchive = useCallback(() => {
    triggerHaptic('success');
    animateTo(0);
    onArchive?.();
  }, [animateTo, onArchive]);

  const triggerDelete = useCallback(() => {
    triggerHaptic('medium');
    animateTo(0);
    onDelete?.();
  }, [animateTo, onDelete]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => {
          if (!isActive) {
            return false;
          }
          const absDx = Math.abs(gestureState.dx);
          const absDy = Math.abs(gestureState.dy);
          if (absDx <= 10 || absDx <= absDy * 1.5) {
            return false;
          }
          if (gestureState.dx > 0 && !hasArchive && offsetRef.current === 0) {
            return false;
          }
          if (gestureState.dx < 0 && !hasDelete && offsetRef.current === 0) {
            return false;
          }
          return true;
        },
        onPanResponderMove: (_, gestureState) => {
          const nextX = offsetRef.current + gestureState.dx;
          const minX = hasDelete ? -MAX_SWIPE_DISTANCE : 0;
          const maxX = hasArchive ? MAX_SWIPE_DISTANCE : 0;
          const clamped = Math.max(minX, Math.min(maxX, nextX));
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_, gestureState) => {
          const finalX = offsetRef.current + gestureState.dx;

          if (hasArchive && (finalX >= FULL_SWIPE_THRESHOLD || gestureState.vx >= 0.85)) {
            triggerArchive();
            return;
          }

          if (hasDelete && (finalX <= -FULL_SWIPE_THRESHOLD || gestureState.vx <= -0.85)) {
            triggerDelete();
            return;
          }

          if (hasArchive && finalX >= REVEAL_THRESHOLD) {
            triggerHaptic('light');
            animateTo(ACTION_PANEL_WIDTH);
            return;
          }

          if (hasDelete && finalX <= -REVEAL_THRESHOLD) {
            triggerHaptic('light');
            animateTo(-ACTION_PANEL_WIDTH);
            return;
          }

          animateTo(0);
        },
        onPanResponderTerminate: () => {
          animateTo(0);
        },
      }),
    [animateTo, hasArchive, hasDelete, isActive, translateX, triggerArchive, triggerDelete]
  );

  const accessibilityActions = useMemo<AccessibilityActionInfo[]>(() => {
    const actions: AccessibilityActionInfo[] = [];
    if (hasArchive) {
      actions.push({
        name: 'archive',
        label: `${archiveLabel} ${itemLabel}`,
      });
    }
    if (hasDelete) {
      actions.push({
        name: 'delete',
        label: `${deleteLabel} ${itemLabel}`,
      });
    }
    return actions;
  }, [archiveLabel, deleteLabel, hasArchive, hasDelete, itemLabel]);

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'archive') {
        triggerArchive();
      } else if (event.nativeEvent.actionName === 'delete') {
        triggerDelete();
      }
    },
    [triggerArchive, triggerDelete]
  );

  if (!isActive) {
    return <>{children}</>;
  }

  const archiveTestId = testID ? `${testID}-archive-action` : undefined;
  const deleteTestId = testID ? `${testID}-delete-action` : undefined;
  const swipeArchiveTestId =
    showQuickActionButtons && testID ? `${testID}-swipe-archive` : archiveTestId;
  const swipeDeleteTestId =
    showQuickActionButtons && testID ? `${testID}-swipe-delete` : deleteTestId;

  return (
    <View
      testID={testID}
      accessible={false}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={handleAccessibilityAction}
      accessibilityHint={
        hasArchive && hasDelete
          ? `Swipe right to ${archiveLabel.toLowerCase()} or left to ${deleteLabel.toLowerCase()}`
          : hasArchive
            ? `Swipe right to ${archiveLabel.toLowerCase()}`
            : `Swipe left to ${deleteLabel.toLowerCase()}`
      }
      style={styles.wrapper}
    >
      <View style={styles.swipeContainer}>
        <Animated.View
          style={[styles.underlay, { opacity: underlayOpacity }]}
          pointerEvents={isSwipedOpen ? 'auto' : 'none'}
          accessibilityElementsHidden={showQuickActionButtons || !isSwipedOpen}
          importantForAccessibility={
            showQuickActionButtons || !isSwipedOpen
              ? 'no-hide-descendants'
              : 'auto'
          }
        >
          {hasArchive ? (
            <Pressable
              testID={swipeArchiveTestId}
              onPress={triggerArchive}
              accessibilityRole="button"
              accessibilityLabel={`${archiveLabel} ${itemLabel}`}
              style={({ pressed }) => [
                styles.swipeActionButton,
                { backgroundColor: archiveBg },
                pressed && styles.pressed,
              ]}
            >
              <ArchiveIcon size={22} color={archiveInk} strokeWidth={2} />
            </Pressable>
          ) : null}

          {hasDelete ? (
            <Pressable
              testID={swipeDeleteTestId}
              onPress={triggerDelete}
              accessibilityRole="button"
              accessibilityLabel={`${deleteLabel} ${itemLabel}`}
              style={({ pressed }) => [
                styles.swipeActionButton,
                { backgroundColor: colors.absentCrimson },
                pressed && styles.pressed,
              ]}
            >
              <TrashIcon size={22} color={deleteInk} strokeWidth={2} />
            </Pressable>
          ) : null}
        </Animated.View>

        <Animated.View
          style={[
            styles.foreground,
            {
              transform: [{ translateX }],
            },
          ]}
          {...panResponder.panHandlers}
        >
          {children}
        </Animated.View>
      </View>

      {showQuickActionButtons ? (
        <View style={styles.quickActionsBar}>
          {hasArchive ? (
            <Pressable
              testID={archiveTestId}
              onPress={triggerArchive}
              accessibilityRole="button"
              accessibilityLabel={`${archiveLabel} ${itemLabel}`}
              style={({ pressed }) => [
                styles.quickActionButton,
                {
                  backgroundColor: colors.laurelGoldSoft,
                  borderColor: colors.laurelGoldBorder,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[styles.quickArchiveText, { color: colors.laurelGoldInk }]}
              >
                {archiveLabel}
              </Text>
            </Pressable>
          ) : null}

          {hasDelete ? (
            <Pressable
              testID={deleteTestId}
              onPress={triggerDelete}
              accessibilityRole="button"
              accessibilityLabel={`${deleteLabel} ${itemLabel}`}
              style={({ pressed }) => [
                styles.quickActionButton,
                {
                  backgroundColor: colors.absentCrimsonSoft,
                  borderColor: colors.absentCrimsonBorder,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[styles.quickDeleteText, { color: colors.absentCrimson }]}
              >
                {deleteLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  swipeContainer: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: CCS_CREST_RADII.deck,
  },
  underlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    padding: 6,
  },
  swipeActionButton: {
    width: ACTION_PANEL_WIDTH,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.deck,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.sm,
  },
  foreground: {
    width: '100%',
  },
  quickActionsBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    marginTop: CCS_CREST_SPACING.sm,
  },
  quickActionButton: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    minWidth: 84,
    paddingHorizontal: CCS_CREST_SPACING.md,
    borderRadius: CCS_CREST_RADII.sm,
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickArchiveButton: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderColor: CCS_CREST_COLORS.laurelGoldBorder,
  },
  quickArchiveText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
    fontSize: 13,
    fontWeight: '700',
  },
  quickDeleteButton: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
  },
  quickDeleteText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
