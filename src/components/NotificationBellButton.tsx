import { StyleSheet, Text } from 'react-native';
import { BellIcon } from './AppIcons';
import { AnimatedPressable, BadgePopView } from './MotionPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
} from '../theme/ccsCrest';

export interface NotificationBellButtonProps {
  unreadCount: number;
  onPress: () => void;
  active?: boolean;
  variant?: 'hero' | 'surface';
  testID?: string;
}

export function NotificationBellButton({
  unreadCount,
  onPress,
  active = false,
  variant = 'hero',
  testID = 'notification-bell-button',
}: NotificationBellButtonProps) {
  const { colors } = useAppPreferences();
  const safeUnread =
    Number.isFinite(unreadCount) && unreadCount > 0
      ? Math.floor(unreadCount)
      : 0;
  const badgeText = safeUnread > 99 ? '99+' : String(safeUnread);
  const accessibilityLabel =
    safeUnread > 0
      ? `Notifications, ${safeUnread} unread`
      : 'Notifications';

  const isHero = variant === 'hero';
  const iconColor = isHero
    ? CCS_CREST_COLORS.paperWhite
    : active
      ? colors.circuitBlue
      : colors.inkPrimary;

  return (
    <AnimatedPressable
      onPress={onPress}
      scaleTo={0.94}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        isHero
          ? styles.heroButton
          : {
              backgroundColor: colors.paperWhite,
              borderColor: colors.crestRule,
            },
        active &&
          (isHero
            ? styles.heroButtonActive
            : {
                backgroundColor: colors.circuitTint,
                borderColor: colors.circuitBorder,
              }),
        pressed && styles.pressed,
      ]}
    >
      <BellIcon size={20} color={iconColor} strokeWidth={1.9} />
      {safeUnread > 0 ? (
        <BadgePopView
          pulseKey={safeUnread}
          style={[
            styles.badge,
            { backgroundColor: colors.absentCrimson },
            isHero
              ? styles.badgeHeroRing
              : { borderColor: colors.paperWhite },
          ]}
          testID={`${testID}-badge`}
        >
          <Text style={styles.badgeText} allowFontScaling={false}>
            {badgeText}
          </Text>
        </BadgePopView>
      ) : null}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'relative',
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    borderRadius: CCS_CREST_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0,
  },
  heroButton: {
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
  },
  heroButtonActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderColor: CCS_CREST_COLORS.laurelGoldWeave,
  },
  surfaceButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRule,
  },
  surfaceButtonActive: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.circuitBorder,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.absentCrimson,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  badgeHeroRing: {
    borderColor: CCS_CREST_COLORS.crestNavy,
  },
  badgeSurfaceRing: {
    borderColor: CCS_CREST_COLORS.paperWhite,
  },
  badgeText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
    textAlign: 'center',
  },
});
