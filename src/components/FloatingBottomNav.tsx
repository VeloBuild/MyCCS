import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { triggerHaptic } from '../utils/haptics';
import {
  CCS_CREST_COLORS,
  CCS_CREST_SPACING,
  M3_ELEVATION,
  M3_MOTION,
  M3_SHAPE,
  M3_STATE_LAYERS,
} from '../theme/ccsCrest';

export interface FloatingNavTabConfig<T extends string> {
  id: T;
  label: string;
}

export interface FloatingBottomNavProps<T extends string> {
  items: ReadonlyArray<FloatingNavTabConfig<T>>;
  activeId: T | null;
  onSelect: (id: T) => void;
  renderIcon: (id: T, color: string) => ReactNode;
  bottomInset: number;
  barBackgroundColor: string;
  barBorderColor: string;
  activeContentColor: string;
  activeHighlightColor?: string;
  inactiveContentColor?: string;
  reduceMotion: boolean;
  unreadBadgeTabId?: T;
  unreadCount?: number;
}

export function FloatingBottomNav<T extends string>({
  items,
  activeId,
  onSelect,
  renderIcon,
  bottomInset,
  barBackgroundColor,
  barBorderColor,
  activeContentColor,
  activeHighlightColor = CCS_CREST_COLORS.paperWhite,
  inactiveContentColor = 'rgba(255, 255, 255, 0.84)',
  reduceMotion,
  unreadBadgeTabId,
  unreadCount = 0,
}: FloatingBottomNavProps<T>) {
  const activeIndex =
    activeId === null ? -1 : items.findIndex((item) => item.id === activeId);
  const layoutsRef = useRef<Record<number, { x: number; width: number }>>({});
  const [activeLayout, setActiveLayout] = useState<{
    x: number;
    width: number;
  } | null>(null);
  const hasPositionedRef = useRef(false);
  const prevActiveIndexRef = useRef<number>(-1);
  const translateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (activeIndex < 0) {
      setActiveLayout(null);
      prevActiveIndexRef.current = -1;
      return;
    }

    const target = layoutsRef.current[activeIndex];
    if (!target) {
      prevActiveIndexRef.current = activeIndex;
      return;
    }

    setActiveLayout(target);
    if (
      !hasPositionedRef.current ||
      prevActiveIndexRef.current < 0 ||
      reduceMotion
    ) {
      hasPositionedRef.current = true;
      prevActiveIndexRef.current = activeIndex;
      translateX.setValue(target.x);
      return;
    }

    prevActiveIndexRef.current = activeIndex;
    const anim = Animated.timing(translateX, {
      toValue: target.x,
      duration: M3_MOTION.duration.medium1,
      easing: M3_MOTION.easing.standard,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [activeIndex, reduceMotion, translateX]);

  const handleTabLayout = (index: number) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    const prev = layoutsRef.current[index];
    if (prev && prev.x === x && prev.width === width) {
      return;
    }
    layoutsRef.current[index] = { x, width };
    if (index === activeIndex) {
      setActiveLayout({ x, width });
      if (
        !hasPositionedRef.current ||
        prevActiveIndexRef.current < 0 ||
        reduceMotion
      ) {
        hasPositionedRef.current = true;
        prevActiveIndexRef.current = activeIndex;
        translateX.setValue(x);
      } else {
        prevActiveIndexRef.current = activeIndex;
        Animated.timing(translateX, {
          toValue: x,
          duration: M3_MOTION.duration.medium1,
          easing: M3_MOTION.easing.standard,
          useNativeDriver: true,
        }).start();
      }
    }
  };

  return (
    <View
      style={[
        styles.floatWrap,
        { paddingBottom: bottomInset + CCS_CREST_SPACING.sm },
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.bar,
          {
            backgroundColor: barBackgroundColor,
            borderColor: barBorderColor,
          },
        ]}
        accessibilityRole="tablist"
        testID="hub-bottom-nav"
      >
        {activeLayout && activeId !== null ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeHighlight,
              {
                backgroundColor: activeHighlightColor,
                width: activeLayout.width,
                transform: [{ translateX }],
              },
            ]}
            testID={`tab-${activeId}-indicator`}
          />
        ) : null}

        {items.map((item, index) => {
          const isActive = activeId === item.id;
          const itemUnreadCount =
            unreadBadgeTabId === item.id ? unreadCount : 0;
          const unreadSuffix =
            itemUnreadCount > 0 ? `, ${itemUnreadCount} unread alerts` : '';
          const iconColor = isActive
            ? activeContentColor
            : inactiveContentColor;

          return (
            <Pressable
              key={item.id}
              onLayout={handleTabLayout(index)}
              onPress={() => {
                triggerHaptic('selection');
                onSelect(item.id);
              }}
              style={({ pressed }) => [
                styles.tabPressable,
                isActive &&
                  !activeLayout && {
                    backgroundColor: activeHighlightColor,
                  },
                pressed && styles.tabPressed,
              ]}
              accessibilityRole="tab"
              accessibilityLabel={`${item.label}${unreadSuffix}`}
              accessibilityHint={`Switch to ${item.label} tab`}
              accessibilityState={{ selected: isActive }}
              testID={`tab-${item.id}`}
            >
              <View style={styles.iconWrap}>
                {renderIcon(item.id, iconColor)}
                {itemUnreadCount > 0 ? (
                  <View
                    style={styles.unreadBadge}
                    testID={`tab-${item.id}-unread-badge`}
                  >
                    <Text style={styles.unreadBadgeText}>
                      {itemUnreadCount > 99 ? '99+' : itemUnreadCount}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  floatWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingTop: CCS_CREST_SPACING.xs,
    alignItems: 'center',
  },
  bar: {
    position: 'relative',
    width: '100%',
    maxWidth: 420,
    minHeight: 62,
    borderRadius: M3_SHAPE.full,
    borderWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    gap: 4,
    ...M3_ELEVATION.level3,
  },
  tabPressable: {
    flex: 1,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: M3_SHAPE.full,
  },
  tabPressed: {
    opacity: 1 - M3_STATE_LAYERS.pressed,
  },
  activeHighlight: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    left: 0,
    borderRadius: M3_SHAPE.full,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
  },
  iconWrap: {
    position: 'relative',
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadge: {
    position: 'absolute',
    top: -6,
    right: -8,
    backgroundColor: CCS_CREST_COLORS.absentCrimson,
    borderRadius: M3_SHAPE.full,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 9.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
