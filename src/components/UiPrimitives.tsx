import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { CheckCircleIcon, CloseIcon, SearchIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export function buildRefreshControl(
  refreshing: boolean | undefined,
  onRefresh: (() => void) | undefined,
  dark = false
) {
  if (!onRefresh) {
    return undefined;
  }
  const color = dark ? CCS_CREST_COLORS.scannerBeam : CCS_CREST_COLORS.crestNavy;
  return (
    <RefreshControl
      refreshing={Boolean(refreshing)}
      onRefresh={onRefresh}
      tintColor={color}
      colors={[color]}
      testID="hub-refresh-control"
    />
  );
}

export interface CurvedHeroHeaderProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  includeSafeArea?: boolean;
  compact?: boolean;
}

/**
 * QRowdControl-inspired Cobalt Curved Hero Banner.
 * Aesthetic-Usability Effect + Law of Proximity: establishes clear visual hierarchy
 * and figure-ground separation over the cool ice-white canvas.
 */
export function CurvedHeroHeader({
  children,
  style,
  includeSafeArea = true,
  compact = false,
}: CurvedHeroHeaderProps) {
  return (
    <View
      style={[
        uiStyles.heroContainer,
        includeSafeArea && uiStyles.heroSafeTop,
        compact && uiStyles.heroCompact,
        style,
      ]}
    >
      <View style={uiStyles.heroCircleLg} accessibilityElementsHidden />
      <View style={uiStyles.heroCircleSm} accessibilityElementsHidden />
      <View style={uiStyles.heroInner}>{children}</View>
    </View>
  );
}

export interface MorphingCurvedHeroHeaderProps {
  expanded: boolean;
  compactContent: ReactNode;
  expandedContent: ReactNode;
  style?: StyleProp<ViewStyle>;
  includeSafeArea?: boolean;
}

/**
 * Persistent CurvedHeroHeader that smoothly morphs its rounded container height
 * and crossfades inner content when switching between standard tabs and Profile.
 */
export function MorphingCurvedHeroHeader({
  expanded,
  compactContent,
  expandedContent,
  style,
  includeSafeArea = true,
}: MorphingCurvedHeroHeaderProps) {
  const [heights, setHeights] = useState<{
    compact: number | null;
    expanded: number | null;
  }>({ compact: null, expanded: null });
  const hasAnimatedOnceRef = useRef(false);
  const heightAnim = useRef(new Animated.Value(0)).current;
  const compactOpacity = useRef(new Animated.Value(expanded ? 0 : 1)).current;
  const expandedOpacity = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const reducedMotionRef = useRef(false);

  const topInset = includeSafeArea
    ? CCS_CREST_SAFE_AREA.top + CCS_CREST_SPACING.md
    : CCS_CREST_SPACING.lg;
  const compactPadBottom = CCS_CREST_SPACING.xl;
  const expandedPadBottom = CCS_CREST_SPACING.xxl + 10;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (active) {
          reducedMotionRef.current = reduced;
        }
      })
      .catch(() => {
        // Ignore if unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  const canMorphHeight =
    heights.compact !== null && heights.expanded !== null;
  const targetHeight = canMorphHeight
    ? topInset +
      (expanded
        ? (heights.expanded ?? 0) + expandedPadBottom
        : (heights.compact ?? 0) + compactPadBottom)
    : null;

  useEffect(() => {
    if (reducedMotionRef.current) {
      compactOpacity.setValue(expanded ? 0 : 1);
      expandedOpacity.setValue(expanded ? 1 : 0);
      if (targetHeight !== null) {
        hasAnimatedOnceRef.current = true;
        heightAnim.setValue(targetHeight);
      }
      return;
    }

    Animated.parallel([
      Animated.timing(compactOpacity, {
        toValue: expanded ? 0 : 1,
        duration: 180,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
      Animated.timing(expandedOpacity, {
        toValue: expanded ? 1 : 0,
        duration: 180,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
    ]).start();

    if (targetHeight !== null) {
      if (!hasAnimatedOnceRef.current) {
        hasAnimatedOnceRef.current = true;
        heightAnim.setValue(targetHeight);
      } else {
        Animated.timing(heightAnim, {
          toValue: targetHeight,
          duration: 240,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          useNativeDriver: false,
        }).start();
      }
    }
  }, [
    compactOpacity,
    expanded,
    expandedOpacity,
    heightAnim,
    targetHeight,
  ]);

  const handleMeasure =
    (key: 'compact' | 'expanded') => (event: LayoutChangeEvent) => {
      const next = Math.ceil(event.nativeEvent.layout.height);
      setHeights((prev) =>
        prev[key] === next ? prev : { ...prev, [key]: next }
      );
    };

  return (
    <Animated.View
      style={[
        uiStyles.heroContainer,
        includeSafeArea && uiStyles.heroSafeTop,
        expanded ? uiStyles.heroExpandedPad : uiStyles.heroCompact,
        canMorphHeight ? { height: heightAnim } : null,
        style,
      ]}
    >
      <View style={uiStyles.heroCircleLg} accessibilityElementsHidden />
      <View style={uiStyles.heroCircleSm} accessibilityElementsHidden />
      <View style={uiStyles.heroInner}>
        <Animated.View
          onLayout={handleMeasure('compact')}
          pointerEvents={expanded ? 'none' : 'auto'}
          accessibilityElementsHidden={expanded}
          style={[
            expanded ? uiStyles.heroLayerOverlay : null,
            { opacity: compactOpacity },
          ]}
        >
          {compactContent}
        </Animated.View>
        <Animated.View
          onLayout={handleMeasure('expanded')}
          pointerEvents={expanded ? 'auto' : 'none'}
          accessibilityElementsHidden={!expanded}
          style={[
            !expanded ? uiStyles.heroLayerOverlay : null,
            { opacity: expandedOpacity },
          ]}
        >
          {expandedContent}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  badgeCount?: number;
  badgeTestID?: string;
  testID?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Pill-in-track Segmented Control (Jakob's Law + Hick's Law).
 * Keeps primary mode switching clean, scannable, and finger-friendly (>=44px).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: SegmentedControlProps<T>) {
  const { colors, isDark } = useAppPreferences();
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.id === value)
  );
  const layoutsRef = useRef<Record<number, { x: number; width: number }>>({});
  const [activeLayout, setActiveLayout] = useState<{
    x: number;
    width: number;
  } | null>(null);
  const hasPositionedRef = useRef(false);
  const translateX = useRef(new Animated.Value(0)).current;
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (active) {
          reducedMotionRef.current = reduced;
        }
      })
      .catch(() => {
        // Ignore if unavailable (e.g. Jest/web).
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const target = layoutsRef.current[activeIndex];
    if (!target) {
      return;
    }
    setActiveLayout(target);
    if (!hasPositionedRef.current || reducedMotionRef.current) {
      hasPositionedRef.current = true;
      translateX.setValue(target.x);
      return;
    }
    Animated.spring(translateX, {
      toValue: target.x,
      useNativeDriver: true,
      speed: 28,
      bounciness: 3,
    }).start();
  }, [activeIndex, translateX]);

  const handleTabLayout = (index: number) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    const prev = layoutsRef.current[index];
    if (prev && prev.x === x && prev.width === width) {
      return;
    }
    layoutsRef.current[index] = { x, width };
    if (index === activeIndex) {
      setActiveLayout({ x, width });
      if (!hasPositionedRef.current) {
        hasPositionedRef.current = true;
        translateX.setValue(x);
      } else if (reducedMotionRef.current) {
        translateX.setValue(x);
      } else {
        Animated.spring(translateX, {
          toValue: x,
          useNativeDriver: true,
          speed: 28,
          bounciness: 3,
        }).start();
      }
    }
  };

  return (
    <View
      style={[
        uiStyles.segmentedTrack,
        { backgroundColor: colors.slateWell },
        style,
      ]}
      accessibilityRole="tablist"
    >
      {activeLayout ? (
        <Animated.View
          pointerEvents="none"
          style={[
            uiStyles.segmentedActivePill,
            {
              backgroundColor: isDark
                ? colors.circuitBlueDeep
                : CCS_CREST_COLORS.heroBlue,
              width: activeLayout.width,
              transform: [{ translateX }],
            },
          ]}
        />
      ) : null}
      {options.map((option, index) => {
        const active = option.id === value;
        return (
          <Pressable
            key={option.id}
            onLayout={handleTabLayout(index)}
            style={({ pressed }) => [
              uiStyles.segmentedTab,
              active &&
                !activeLayout && [
                  uiStyles.segmentedTabActive,
                  isDark && { backgroundColor: colors.circuitBlueDeep },
                ],
              pressed && uiStyles.pressed,
            ]}
            onPress={() => onChange(option.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            testID={option.testID}
          >
            <View style={uiStyles.segmentedLabelRow}>
              <Text
                style={[
                  uiStyles.segmentedText,
                  { color: colors.inkSecondary },
                  active && uiStyles.segmentedTextActive,
                ]}
                numberOfLines={1}
              >
                {option.label}
              </Text>
              {typeof option.badgeCount === 'number' && option.badgeCount > 0 ? (
                <View
                  style={[
                    uiStyles.segmentedBadge,
                    active && uiStyles.segmentedBadgeActive,
                  ]}
                  testID={option.badgeTestID}
                >
                  <Text
                    style={[
                      uiStyles.segmentedBadgeText,
                      active && uiStyles.segmentedBadgeTextActive,
                    ]}
                  >
                    {option.badgeCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SearchFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Familiar mobile search bar (Jakob's Law + Fitts's Law).
 */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  testID,
  style,
}: SearchFieldProps) {
  const { colors } = useAppPreferences();
  return (
    <View
      style={[
        uiStyles.searchWrap,
        { backgroundColor: colors.inputBg, borderColor: colors.crestRule },
        style,
      ]}
    >
      <SearchIcon size={16} color={colors.inkMuted} />
      <TextInput
        style={[uiStyles.searchInput, { color: colors.inkPrimary }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkMuted}
        autoCorrect={false}
        returnKeyType="search"
        testID={testID}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          style={[uiStyles.clearButton, { backgroundColor: colors.slateWell }]}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
        >
          <CloseIcon size={13} color={colors.inkMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface StatItem {
  value: string | number;
  label: string;
  testID?: string;
}

/**
 * 3-column Miller's Law metric strip inspired by Profile screen.
 */
export function StatStripCard({
  items,
  style,
}: {
  items: ReadonlyArray<StatItem>;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppPreferences();
  return (
    <View
      style={[
        uiStyles.statCard,
        { backgroundColor: colors.paperWhite, borderColor: colors.crestRule },
        style,
      ]}
    >
      {items.map((item, idx) => (
        <View
          key={`${item.label}-${idx}`}
          style={[
            uiStyles.statCell,
            idx > 0 && [
              uiStyles.statCellDivider,
              { borderLeftColor: colors.crestRule },
            ],
          ]}
          testID={item.testID}
        >
          <Text style={[uiStyles.statValue, { color: colors.inkPrimary }]}>
            {item.value}
          </Text>
          <Text
            style={[uiStyles.statLabel, { color: colors.inkMuted }]}
            numberOfLines={1}
          >
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Peak-End Rule confirmation banner/card inspired by "07 Registered".
 */
export function PeakSuccessBanner({
  title,
  message,
  actionLabel,
  onAction,
  testID,
}: {
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}) {
  return (
    <View
      style={uiStyles.peakCard}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <View style={uiStyles.peakIconTile} accessibilityElementsHidden>
        <View style={uiStyles.peakIconInner}>
          <CheckCircleIcon
            size={20}
            color={CCS_CREST_COLORS.paperWhite}
            strokeWidth={2.2}
          />
        </View>
      </View>
      <View style={uiStyles.peakTextCol}>
        {title ? <Text style={uiStyles.peakTitle}>{title}</Text> : null}
        <Text style={uiStyles.peakMessage}>{message}</Text>
        {actionLabel && onAction ? (
          <AnimatedPressable
            onPress={onAction}
            accessibilityRole="button"
            style={uiStyles.peakLinkWrap}
          >
            <Text style={uiStyles.peakLink}>{`${actionLabel} →`}</Text>
          </AnimatedPressable>
        ) : null}
      </View>
    </View>
  );
}

const uiStyles = StyleSheet.create({
  heroContainer: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderBottomLeftRadius: CCS_CREST_RADII.hero,
    borderBottomRightRadius: CCS_CREST_RADII.hero,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingBottom: CCS_CREST_SPACING.xxl + 10,
    paddingTop: CCS_CREST_SPACING.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  heroSafeTop: {
    paddingTop: CCS_CREST_SAFE_AREA.top + CCS_CREST_SPACING.md,
  },
  heroCompact: {
    paddingBottom: CCS_CREST_SPACING.xl,
  },
  heroExpandedPad: {
    paddingBottom: CCS_CREST_SPACING.xxl + 10,
  },
  heroLayerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  heroCircleLg: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: CCS_CREST_COLORS.heroBlueGlow,
    top: -68,
    right: -46,
  },
  heroCircleSm: {
    position: 'absolute',
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: CCS_CREST_COLORS.heroCyanGlow,
    bottom: -52,
    left: -26,
  },
  heroInner: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
  },
  segmentedTrack: {
    flexDirection: 'row',
    position: 'relative',
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.md,
    padding: 4,
    gap: 4,
  },
  segmentedActivePill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: CCS_CREST_RADII.sm,
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    ...CCS_CREST_SHADOWS.card,
  },
  segmentedTab: {
    flex: 1,
    minHeight: 42,
    borderRadius: CCS_CREST_RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.sm,
  },
  segmentedTabActive: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    ...CCS_CREST_SHADOWS.card,
  },
  segmentedLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  segmentedText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
  },
  segmentedTextActive: {
    color: CCS_CREST_COLORS.paperWhite,
    fontWeight: '700',
  },
  segmentedBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 18,
    alignItems: 'center',
  },
  segmentedBadgeActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  segmentedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: CCS_CREST_COLORS.laurelGoldInk,
    fontVariant: ['tabular-nums'],
  },
  segmentedBadgeTextActive: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CCS_CREST_COLORS.inputBg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.md,
    minHeight: 46,
    gap: CCS_CREST_SPACING.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: CCS_CREST_COLORS.inkPrimary,
    paddingVertical: 8,
  },
  clearButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: CCS_CREST_COLORS.slateWell,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statCard: {
    flexDirection: 'row',
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingVertical: CCS_CREST_SPACING.lg,
    ...CCS_CREST_SHADOWS.card,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.sm,
    gap: 2,
  },
  statCellDivider: {
    borderLeftWidth: 1,
    borderLeftColor: CCS_CREST_COLORS.crestRule,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
    color: CCS_CREST_COLORS.inkPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  peakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.circuitBorder,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  peakIconTile: {
    width: 48,
    height: 48,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peakIconInner: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peakTextCol: {
    flex: 1,
    gap: 3,
  },
  peakTitle: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  peakMessage: {
    ...CCS_CREST_TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 19,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  peakLinkWrap: {
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  peakLink: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.heroBlue,
  },
});
