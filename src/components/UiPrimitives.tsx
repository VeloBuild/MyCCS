import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { CheckCircleIcon, CloseIcon, SearchIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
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
  return (
    <View style={[uiStyles.segmentedTrack, style]} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Pressable
            key={option.id}
            style={({ pressed }) => [
              uiStyles.segmentedTab,
              active && uiStyles.segmentedTabActive,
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
  return (
    <View style={[uiStyles.searchWrap, style]}>
      <SearchIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
      <TextInput
        style={uiStyles.searchInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={CCS_CREST_COLORS.inkMuted}
        autoCorrect={false}
        returnKeyType="search"
        testID={testID}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          style={uiStyles.clearButton}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
        >
          <CloseIcon size={13} color={CCS_CREST_COLORS.inkMuted} />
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
  return (
    <View style={[uiStyles.statCard, style]}>
      {items.map((item, idx) => (
        <View
          key={`${item.label}-${idx}`}
          style={[uiStyles.statCell, idx > 0 && uiStyles.statCellDivider]}
          testID={item.testID}
        >
          <Text style={uiStyles.statValue}>{item.value}</Text>
          <Text style={uiStyles.statLabel} numberOfLines={1}>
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
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.md,
    padding: 4,
    gap: 4,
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
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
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
