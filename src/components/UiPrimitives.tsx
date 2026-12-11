import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { CheckCircleIcon, CloseIcon, SearchIcon } from './AppIcons';
import {
  AnimatedPressable,
  FadeSlideView,
  SuccessCheckView,
} from './MotionPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import { triggerHaptic } from '../utils/haptics';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_MOTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
  M3_ELEVATION,
  M3_MOTION,
  M3_SHAPE,
  M3_SIZES,
  M3_STATE_LAYERS,
  M3_TYPOGRAPHY,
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
        duration: CCS_CREST_MOTION.duration.quick,
        easing: CCS_CREST_MOTION.easing.inOut,
        useNativeDriver: true,
      }),
      Animated.timing(expandedOpacity, {
        toValue: expanded ? 1 : 0,
        duration: CCS_CREST_MOTION.duration.quick,
        easing: CCS_CREST_MOTION.easing.inOut,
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
          duration: CCS_CREST_MOTION.duration.fast,
          easing: CCS_CREST_MOTION.easing.smoothOut,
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
  const { m3 } = useAppPreferences();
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
    Animated.timing(translateX, {
      toValue: target.x,
      duration: M3_MOTION.duration.medium1,
      easing: M3_MOTION.easing.standard,
      useNativeDriver: true,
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
        uiStyles.segmentedTrack,
        {
          backgroundColor: m3.surfaceContainerHigh,
        },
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
              backgroundColor: m3.surfaceContainerLowest,
              borderColor: m3.outlineVariant,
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
                  { backgroundColor: m3.surfaceContainerLowest },
                ],
              pressed && uiStyles.pressed,
            ]}
            onPress={() => {
              if (!active) {
                triggerHaptic('selection');
              }
              onChange(option.id);
            }}
            accessibilityRole="tab"
            accessibilityLabel={
              typeof option.badgeCount === 'number' && option.badgeCount > 0
                ? `${option.label}, ${option.badgeCount} items`
                : option.label
            }
            accessibilityHint={`Switch to ${option.label}`}
            accessibilityState={{ selected: active }}
            testID={option.testID}
          >
            <View style={uiStyles.segmentedLabelRow}>
              <Text
                style={[
                  uiStyles.segmentedText,
                  { color: m3.onSurfaceVariant },
                  active && [uiStyles.segmentedTextActive, { color: m3.onSurface }],
                ]}
                numberOfLines={1}
              >
                {option.label}
              </Text>
              {typeof option.badgeCount === 'number' && option.badgeCount > 0 ? (
                <View
                  style={[
                    uiStyles.segmentedBadge,
                    { backgroundColor: m3.tertiaryContainer },
                  ]}
                  testID={option.badgeTestID}
                >
                  <Text
                    style={[
                      uiStyles.segmentedBadgeText,
                      { color: m3.onTertiaryContainer },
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
  trailingAction?: ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Flat Minimalist Full-Pill Search Bar (TripGlide-inspired white pill on light canvas).
 */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  trailingAction,
  testID,
  style,
}: SearchFieldProps) {
  const { m3 } = useAppPreferences();
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      accessible={false}
      style={[
        uiStyles.searchWrap,
        {
          backgroundColor: m3.surfaceContainerLowest,
          borderColor: m3.outlineVariant,
        },
        style,
      ]}
    >
      <SearchIcon size={18} color={m3.onSurfaceVariant} />
      <TextInput
        ref={inputRef}
        style={[uiStyles.searchInput, { color: m3.onSurface }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={m3.onSurfaceVariant}
        accessibilityLabel={placeholder.replace(/\.+$/, '').replace(/…$/, '')}
        autoCorrect={false}
        autoCapitalize="none"
        inputMode="search"
        enterKeyHint="search"
        returnKeyType="search"
        clearButtonMode="never"
        testID={testID}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => {
            triggerHaptic('light');
            onChangeText('');
          }}
          style={[
            uiStyles.clearButton,
            { backgroundColor: m3.surfaceContainerHigh },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          accessibilityHint="Clears the current search query"
          hitSlop={10}
        >
          <CloseIcon size={14} color={m3.onSurfaceVariant} />
        </Pressable>
      ) : trailingAction ? (
        trailingAction
      ) : null}
    </Pressable>
  );
}

export interface MarkdownTextProps {
  source: string;
  bodyStyle?: StyleProp<TextStyle>;
  headingStyle?: StyleProp<TextStyle>;
  testID?: string;
}

type MarkdownBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'bullet'; text: string }
  | { kind: 'paragraph'; text: string };

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|\s)[*_](\S(?:.*?\S)?)[*_](?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

/**
 * Parses the small Markdown subset admins author in web-admin (headings,
 * bullet lists, paragraphs, inline emphasis) into plain blocks so raw `##`
 * or `**` syntax never leaks into the reading surface.
 */
export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({
        kind: 'paragraph',
        text: stripInlineMarkdown(paragraph.join(' ')),
      });
      paragraph = [];
    }
  };
  for (const rawLine of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (line.length === 0) {
      flushParagraph();
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      blocks.push({ kind: 'heading', text: stripInlineMarkdown(heading[1]) });
      continue;
    }
    const bullet = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (bullet) {
      flushParagraph();
      blocks.push({ kind: 'bullet', text: stripInlineMarkdown(bullet[1]) });
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph();
  return blocks;
}

/**
 * Read-only Markdown renderer for department and org copy.
 */
export function MarkdownText({
  source,
  bodyStyle,
  headingStyle,
  testID,
}: MarkdownTextProps) {
  const blocks = parseMarkdownBlocks(source);
  return (
    <View style={uiStyles.markdownStack} testID={testID}>
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <Text
              key={`h-${index}`}
              style={[uiStyles.markdownHeading, headingStyle]}
              accessibilityRole="header"
            >
              {block.text}
            </Text>
          );
        }
        if (block.kind === 'bullet') {
          return (
            <View key={`b-${index}`} style={uiStyles.markdownBulletRow}>
              <Text style={[bodyStyle, uiStyles.markdownBulletMark]}>
                {'•'}
              </Text>
              <Text style={[bodyStyle, uiStyles.markdownBulletText]}>
                {block.text}
              </Text>
            </View>
          );
        }
        return (
          <Text key={`p-${index}`} style={bodyStyle}>
            {block.text}
          </Text>
        );
      })}
    </View>
  );
}

/**
 * Shimmering placeholder block shown while content loads (keeps layout stable
 * and avoids a bare spinner). Honors the system Reduce Motion setting.
 */
export function SkeletonBlock({
  width = '100%',
  height = 14,
  radius = 8,
  style,
}: {
  width?: ViewStyle['width'];
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { m3 } = useAppPreferences();
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active || reduced) {
          return;
        }
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(pulse, {
              toValue: 1,
              duration: 800,
              useNativeDriver: true,
            }),
            Animated.timing(pulse, {
              toValue: 0.55,
              duration: 800,
              useNativeDriver: true,
            }),
          ])
        );
        loop.start();
      })
      .catch(() => {
        // Reduce Motion lookup is unavailable (e.g. Jest); keep static block.
      });
    return () => {
      active = false;
      loop?.stop();
    };
  }, [pulse]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: m3.surfaceContainerHigh,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

/** Card-shaped loading skeleton: avatar tile + two text lines. */
export function SkeletonCard({
  label,
  testID,
  style,
}: {
  label: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, m3 } = useAppPreferences();
  return (
    <View
      style={[
        uiStyles.skeletonCard,
        { backgroundColor: colors.paperWhite, borderColor: m3.outlineVariant },
        style,
      ]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      testID={testID}
    >
      <SkeletonBlock width={52} height={52} radius={16} />
      <View style={uiStyles.skeletonLines}>
        <SkeletonBlock width="62%" height={16} />
        <SkeletonBlock width="92%" height={12} />
        <SkeletonBlock width="48%" height={12} />
      </View>
    </View>
  );
}

export type StatTone = 'default' | 'success' | 'warning' | 'info';

export interface StatItem {
  value: string | number;
  label: string;
  testID?: string;
  tone?: StatTone;
}

/**
 * 3-column Miller's Law metric strip styled as an M3 Outlined Surface Card.
 */
export function StatStripCard({
  items,
  style,
}: {
  items: ReadonlyArray<StatItem>;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, m3 } = useAppPreferences();
  const toneColor: Record<StatTone, string> = {
    default: m3.onSurface,
    success: m3.success,
    warning: m3.onWarningContainer,
    info: m3.secondary,
  };
  return (
    <View style={[uiStyles.statCard, style]}>
      {items.map((item, idx) => (
        <View
          key={`${item.label}-${idx}`}
          style={[
            uiStyles.statCell,
            {
              backgroundColor: colors.paperWhite,
              borderColor: m3.outlineVariant,
            },
          ]}
          accessible
          accessibilityLabel={`${item.value} ${item.label}`}
          testID={item.testID}
        >
          <Text
            style={[
              uiStyles.statValue,
              { color: toneColor[item.tone ?? 'default'] },
            ]}
            maxFontSizeMultiplier={1.4}
          >
            {item.value}
          </Text>
          <Text
            style={[uiStyles.statLabel, { color: m3.onSurfaceVariant }]}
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
 * Material Design 3 (M3) Bottom Sheet Drag Handle (32×4dp pill).
 * Preserves exported symbol name `IosSheetGrabber` for backwards compatibility.
 */
export function IosSheetGrabber({ style }: { style?: StyleProp<ViewStyle> }) {
  const { m3 } = useAppPreferences();
  return (
    <View style={[uiStyles.grabberWrap, style]} accessibilityElementsHidden>
      <View
        style={[
          uiStyles.grabberPill,
          { backgroundColor: m3.onSurfaceVariant, opacity: 0.4 },
        ]}
      />
    </View>
  );
}

/**
 * Peak-End Rule confirmation banner styled as an M3 Tonal Surface Card.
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
  const { m3 } = useAppPreferences();
  return (
    <FadeSlideView>
      <View
        style={[
          uiStyles.peakCard,
          {
            backgroundColor: m3.surfaceContainerLowest,
            borderColor: m3.outlineVariant,
          },
        ]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        testID={testID}
      >
        <SuccessCheckView
          triggerKey={message}
          style={[
            uiStyles.peakIconTile,
            { backgroundColor: m3.primaryContainer },
          ]}
        >
          <View
            style={[uiStyles.peakIconInner, { backgroundColor: m3.primary }]}
            accessibilityElementsHidden
          >
            <CheckCircleIcon
              size={20}
              color={m3.onPrimary}
              strokeWidth={2.2}
            />
          </View>
        </SuccessCheckView>
        <View style={uiStyles.peakTextCol}>
          {title ? (
            <Text style={[uiStyles.peakTitle, { color: m3.onSurface }]}>
              {title}
            </Text>
          ) : null}
          <Text
            style={[uiStyles.peakMessage, { color: m3.onSurfaceVariant }]}
            selectable
          >
            {message}
          </Text>
          {actionLabel && onAction ? (
            <AnimatedPressable
              onPress={onAction}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              accessibilityHint={`Activate to ${actionLabel.toLowerCase()}`}
              style={uiStyles.peakLinkWrap}
            >
              <Text
                style={[uiStyles.peakLink, { color: m3.secondary }]}
              >{`${actionLabel} →`}</Text>
            </AnimatedPressable>
          ) : null}
        </View>
      </View>
    </FadeSlideView>
  );
}

export type M3ButtonVariant =
  | 'filled'
  | 'tonal'
  | 'outlined'
  | 'text'
  | 'elevated';

export interface M3ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: M3ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  leadingIcon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * Material Design 3 (M3) Common Button (Filled, Tonal, Outlined, Text, Elevated).
 * Full-pill container (M3_SHAPE.full), >=48dp touch height, M3 state-layer feedback.
 */
export function M3Button({
  label,
  onPress,
  variant = 'filled',
  disabled = false,
  loading = false,
  leadingIcon,
  style,
  labelStyle,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: M3ButtonProps) {
  const { m3 } = useAppPreferences();
  const isDisabled = disabled || loading;

  const containerStyle: ViewStyle =
    variant === 'filled'
      ? { backgroundColor: m3.primary, borderColor: 'transparent', borderWidth: 0 }
      : variant === 'tonal'
        ? {
            backgroundColor: m3.secondaryContainer,
            borderColor: 'transparent',
            borderWidth: 0,
          }
        : variant === 'outlined'
          ? {
              backgroundColor: m3.surfaceContainerHigh,
              borderColor: m3.outline,
              borderWidth: 0,
            }
          : variant === 'elevated'
            ? {
                backgroundColor: m3.surfaceContainerLow,
                borderColor: 'transparent',
                borderWidth: 0,
                ...M3_ELEVATION.level1,
              }
            : {
                backgroundColor: 'transparent',
                borderColor: 'transparent',
                borderWidth: 0,
              };

  const textColor =
    variant === 'filled'
      ? m3.onPrimary
      : variant === 'tonal'
        ? m3.onSecondaryContainer
        : m3.primary;

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={isDisabled}
      haptic={variant === 'text' ? 'none' : 'selection'}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID={testID}
      style={({ pressed }) => [
        uiStyles.m3Button,
        containerStyle,
        variant === 'text' && uiStyles.m3ButtonTextOnly,
        pressed && !isDisabled && { opacity: 1 - M3_STATE_LAYERS.pressed },
        isDisabled && { opacity: M3_STATE_LAYERS.disabledContent },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <View style={uiStyles.m3ButtonInner}>
          {leadingIcon ? leadingIcon : null}
          <Text
            style={[uiStyles.m3ButtonLabel, { color: textColor }, labelStyle]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

export type M3CardVariant = 'elevated' | 'filled' | 'outlined';

export interface M3CardProps {
  children: ReactNode;
  variant?: M3CardVariant;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Material Design 3 (M3) Card (Elevated, Filled, Outlined).
 */
export function M3Card({
  children,
  variant = 'outlined',
  style,
  testID,
}: M3CardProps) {
  const { m3 } = useAppPreferences();
  const variantStyle: ViewStyle =
    variant === 'elevated'
      ? {
          backgroundColor: m3.surfaceContainerLow,
          borderWidth: 0,
          borderColor: m3.outlineVariant,
          ...M3_ELEVATION.level0,
        }
      : variant === 'filled'
        ? {
            backgroundColor: m3.surfaceContainerHigh,
            borderWidth: 0,
            ...M3_ELEVATION.level0,
          }
        : {
            backgroundColor: m3.surfaceContainerLowest,
            borderWidth: 0,
            borderColor: m3.outlineVariant,
            ...M3_ELEVATION.level0,
          };

  return (
    <View style={[uiStyles.m3Card, variantStyle, style]} testID={testID}>
      {children}
    </View>
  );
}

export interface M3ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  leadingIcon?: ReactNode;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Flat Minimalist M3 Filter / Assist Pill Chip (full-pill borderless tonal fill,
 * solid primary fill when selected).
 */
export function M3Chip({
  label,
  selected = false,
  onPress,
  leadingIcon,
  disabled = false,
  style,
  testID,
}: M3ChipProps) {
  const { m3 } = useAppPreferences();
  return (
    <Pressable
      onPress={() => {
        if (!disabled) {
          triggerHaptic('selection');
          onPress?.();
        }
      }}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      style={({ pressed }) => [
        uiStyles.m3Chip,
        {
          backgroundColor: selected ? m3.primary : m3.surfaceContainerLowest,
          borderWidth: selected ? 0 : 1,
          borderColor: m3.outlineVariant,
        },
        pressed && !disabled && { opacity: 1 - M3_STATE_LAYERS.pressed },
        disabled && { opacity: M3_STATE_LAYERS.disabledContent },
        style,
      ]}
    >
      {leadingIcon ? leadingIcon : null}
      <Text
        style={[
          uiStyles.m3ChipLabel,
          { color: selected ? m3.onPrimary : m3.onSurfaceVariant },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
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
  heroInner: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
  },
  segmentedTrack: {
    flexDirection: 'row',
    position: 'relative',
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: M3_SHAPE.full,
    padding: 4,
    gap: 4,
  },
  segmentedActivePill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: M3_SHAPE.full,
    borderWidth: 0,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    ...M3_ELEVATION.level1,
  },
  segmentedTab: {
    flex: 1,
    minHeight: M3_SIZES.minTouchTarget,
    borderRadius: M3_SHAPE.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  segmentedTabActive: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
  },
  segmentedLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentedText: {
    ...M3_TYPOGRAPHY.labelLarge,
    fontSize: 13,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  segmentedTextActive: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontWeight: '800',
  },
  segmentedBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderRadius: M3_SHAPE.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 18,
    alignItems: 'center',
  },
  segmentedBadgeActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  segmentedBadgeText: {
    ...M3_TYPOGRAPHY.labelSmall,
    fontWeight: '700',
    color: CCS_CREST_COLORS.laurelGoldInk,
    fontVariant: ['tabular-nums'],
  },
  segmentedBadgeTextActive: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  pressed: {
    opacity: 1 - M3_STATE_LAYERS.pressed,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderRadius: M3_SHAPE.full,
    paddingLeft: CCS_CREST_SPACING.lg,
    paddingRight: CCS_CREST_SPACING.sm,
    minHeight: M3_SIZES.searchBarHeight,
    gap: CCS_CREST_SPACING.md,
  },
  searchInput: {
    flex: 1,
    ...M3_TYPOGRAPHY.bodyLarge,
    fontSize: 16,
    color: CCS_CREST_COLORS.inkPrimary,
    alignSelf: 'stretch',
    minHeight: M3_SIZES.minTouchTarget,
    paddingVertical: 10,
  },
  markdownStack: {
    gap: CCS_CREST_SPACING.sm,
  },
  markdownHeading: {
    ...M3_TYPOGRAPHY.titleMedium,
    marginTop: CCS_CREST_SPACING.xs,
  },
  markdownBulletRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
    paddingRight: CCS_CREST_SPACING.sm,
  },
  markdownBulletMark: {
    minWidth: 10,
  },
  markdownBulletText: {
    flex: 1,
  },
  clearButton: {
    width: 28,
    height: 28,
    borderRadius: M3_SHAPE.full,
    backgroundColor: CCS_CREST_COLORS.studioBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    padding: CCS_CREST_SPACING.lg,
    borderRadius: M3_SHAPE.large,
    borderCurve: 'continuous',
    borderWidth: 0,
  },
  skeletonLines: {
    flex: 1,
    gap: CCS_CREST_SPACING.sm,
  },
  statCard: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  statCell: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.md,
    minHeight: 96,
    borderRadius: M3_SHAPE.large,
    borderCurve: 'continuous',
    borderWidth: 0,
    gap: 2,
  },
  statValue: {
    ...M3_TYPOGRAPHY.headlineSmall,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: -1,
    color: CCS_CREST_COLORS.inkPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...M3_TYPOGRAPHY.labelMedium,
    color: CCS_CREST_COLORS.inkMuted,
  },
  grabberWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SPACING.sm,
  },
  grabberPill: {
    width: M3_SIZES.dragHandleWidth,
    height: M3_SIZES.dragHandleHeight,
    borderRadius: M3_SHAPE.full,
  },
  peakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: M3_SHAPE.large,
    borderCurve: 'continuous',
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...M3_ELEVATION.level0,
  },
  peakIconTile: {
    width: 48,
    height: 48,
    borderRadius: M3_SHAPE.medium,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peakIconInner: {
    width: 34,
    height: 34,
    borderRadius: M3_SHAPE.full,
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peakTextCol: {
    flex: 1,
    gap: 3,
  },
  peakTitle: {
    ...M3_TYPOGRAPHY.titleMedium,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  peakMessage: {
    ...M3_TYPOGRAPHY.bodyMedium,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  peakLinkWrap: {
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  peakLink: {
    ...M3_TYPOGRAPHY.labelLarge,
    color: CCS_CREST_COLORS.circuitBlue,
  },
  m3Button: {
    minHeight: 54,
    borderRadius: M3_SHAPE.full,
    paddingHorizontal: CCS_CREST_SPACING.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  m3ButtonTextOnly: {
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  m3ButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  m3ButtonLabel: {
    ...M3_TYPOGRAPHY.labelLarge,
  },
  m3Card: {
    borderRadius: 24,
    borderCurve: 'continuous',
    padding: CCS_CREST_SPACING.xl,
  },
  m3Chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    borderRadius: M3_SHAPE.full,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.sm,
  },
  m3ChipLabel: {
    ...M3_TYPOGRAPHY.labelLarge,
  },
});
