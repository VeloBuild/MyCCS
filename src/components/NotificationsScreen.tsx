import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { formatManilaDate } from '../../shared/dept-org';
import {
  parseNotificationDeepLink,
  type Notification,
  type NotificationType,
} from '../../shared/gmetrix';
import { BackIcon, BellIcon, CheckCircleIcon, ChevronIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import { buildRefreshControl } from './UiPrimitives';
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

export type NotificationFilterId = 'all' | 'unread' | NotificationType;

export interface NotificationsScreenProps {
  notifications: readonly Notification[];
  loading?: boolean;
  refreshing?: boolean;
  errorMessage?: string | null;
  isDark?: boolean;
  colors?: Record<string, string>;
  onRefresh?: () => void;
  onBack: () => void;
  onOpenNotification: (notification: Notification) => Promise<void> | void;
  onMarkAllRead?: () => Promise<void> | void;
  renderNotificationWrapper?: (
    notification: Notification,
    children: ReactNode
  ) => ReactNode;
}

interface FilterOption {
  id: NotificationFilterId;
  label: string;
}

const FILTER_OPTIONS: readonly FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'gmetrix_key', label: 'GMetrix' },
  { id: 'org_application', label: 'Orgs' },
  { id: 'event', label: 'Events' },
];

interface ResolvedPalette {
  canvas: string;
  surface: string;
  surfaceUnread: string;
  surfaceWell: string;
  rule: string;
  ruleUnread: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  accentOnSolid: string;
  goldInk: string;
  goldSoft: string;
  goldBorder: string;
  emeraldInk: string;
  emeraldSoft: string;
  emeraldBorder: string;
  crimsonInk: string;
  crimsonSoft: string;
  crimsonBorder: string;
}

function resolvePalette(
  isDark: boolean,
  colors?: Record<string, string>
): ResolvedPalette {
  const c = (key: string, fallback: string): string =>
    colors && typeof colors[key] === 'string' ? colors[key] : fallback;

  if (isDark) {
    return {
      canvas: c('crestCanvas', CCS_CREST_COLORS.auditoriumNavy),
      surface: c('paperWhite', CCS_CREST_COLORS.auditoriumElevated),
      surfaceUnread: c('circuitTint', '#173E6E'),
      surfaceWell: c('slateWell', '#0E2D52'),
      rule: c('crestRule', CCS_CREST_COLORS.auditoriumBorder),
      ruleUnread: c('circuitBorder', '#3B82F6'),
      inkPrimary: c('inkPrimary', CCS_CREST_COLORS.darkInk),
      inkSecondary: c('inkSecondary', '#C7D8EE'),
      inkMuted: c('inkMuted', CCS_CREST_COLORS.darkInkMuted),
      accent: c('circuitBlue', CCS_CREST_COLORS.scannerBeam),
      accentSoft: c('circuitTint', 'rgba(56, 189, 248, 0.16)'),
      accentBorder: c('circuitBorder', 'rgba(56, 189, 248, 0.42)'),
      accentOnSolid: '#081E38',
      goldInk: CCS_CREST_COLORS.scannerGoldText,
      goldSoft: CCS_CREST_COLORS.scannerGoldBg,
      goldBorder: CCS_CREST_COLORS.scannerGoldBorder,
      emeraldInk: '#6CE9A6',
      emeraldSoft: 'rgba(6, 118, 71, 0.28)',
      emeraldBorder: 'rgba(108, 233, 166, 0.4)',
      crimsonInk: '#FDA29B',
      crimsonSoft: 'rgba(180, 35, 24, 0.28)',
      crimsonBorder: 'rgba(253, 162, 155, 0.42)',
    };
  }

  return {
    canvas: c('crestCanvas', CCS_CREST_COLORS.crestCanvas),
    surface: c('paperWhite', CCS_CREST_COLORS.paperWhite),
    surfaceUnread: c('circuitTint', '#F3F8FF'),
    surfaceWell: c('slateWell', CCS_CREST_COLORS.slateWell),
    rule: c('crestRule', CCS_CREST_COLORS.crestRule),
    ruleUnread: c('circuitBorder', CCS_CREST_COLORS.circuitBorder),
    inkPrimary: c('inkPrimary', CCS_CREST_COLORS.inkPrimary),
    inkSecondary: c('inkSecondary', CCS_CREST_COLORS.inkSecondary),
    inkMuted: c('inkMuted', CCS_CREST_COLORS.inkMuted),
    accent: c('circuitBlue', CCS_CREST_COLORS.circuitBlue),
    accentSoft: c('circuitTint', CCS_CREST_COLORS.circuitTint),
    accentBorder: c('circuitBorder', CCS_CREST_COLORS.circuitBorder),
    accentOnSolid: CCS_CREST_COLORS.paperWhite,
    goldInk: c('laurelGoldInk', CCS_CREST_COLORS.laurelGoldInk),
    goldSoft: c('laurelGoldSoft', CCS_CREST_COLORS.laurelGoldSoft),
    goldBorder: c('laurelGoldBorder', CCS_CREST_COLORS.laurelGoldBorder),
    emeraldInk: c('presentEmerald', CCS_CREST_COLORS.presentEmerald),
    emeraldSoft: c('presentEmeraldSoft', CCS_CREST_COLORS.presentEmeraldSoft),
    emeraldBorder: c(
      'presentEmeraldBorder',
      CCS_CREST_COLORS.presentEmeraldBorder
    ),
    crimsonInk: c('absentCrimson', CCS_CREST_COLORS.absentCrimson),
    crimsonSoft: c('absentCrimsonSoft', CCS_CREST_COLORS.absentCrimsonSoft),
    crimsonBorder: c(
      'absentCrimsonBorder',
      CCS_CREST_COLORS.absentCrimsonBorder
    ),
  };
}

function formatNotificationTypeLabel(type: NotificationType): string {
  switch (type) {
    case 'gmetrix_key':
      return 'GMetrix Key';
    case 'org_application':
      return 'Organization';
    case 'event':
      return 'Event';
  }
}

function getTypePillColors(
  type: NotificationType,
  palette: ResolvedPalette
): { bg: string; border: string; text: string } {
  switch (type) {
    case 'gmetrix_key':
      return {
        bg: palette.goldSoft,
        border: palette.goldBorder,
        text: palette.goldInk,
      };
    case 'org_application':
      return {
        bg: palette.emeraldSoft,
        border: palette.emeraldBorder,
        text: palette.emeraldInk,
      };
    case 'event':
      return {
        bg: palette.accentSoft,
        border: palette.accentBorder,
        text: palette.accent,
      };
  }
}

function getEmptyStateCopy(filter: NotificationFilterId): {
  title: string;
  body: string;
} {
  switch (filter) {
    case 'unread':
      return {
        title: 'All caught up',
        body: 'You have no unread notifications right now.',
      };
    case 'gmetrix_key':
      return {
        title: 'No GMetrix notifications',
        body: 'Certification key releases and GMetrix updates will appear here.',
      };
    case 'org_application':
      return {
        title: 'No organization notifications',
        body: 'Membership updates and organization alerts will appear here.',
      };
    case 'event':
      return {
        title: 'No event notifications',
        body: 'Department symposium schedules and event reminders will appear here.',
      };
    case 'all':
    default:
      return {
        title: 'No notifications yet',
        body: 'GMetrix key releases, organization updates, and department events will show up here.',
      };
  }
}

export function NotificationsScreen({
  notifications,
  loading = false,
  refreshing = false,
  errorMessage = null,
  isDark = false,
  colors,
  onRefresh,
  onBack,
  onOpenNotification,
  onMarkAllRead,
  renderNotificationWrapper,
}: NotificationsScreenProps) {
  const [activeFilter, setActiveFilter] = useState<NotificationFilterId>('all');
  const [markingAll, setMarkingAll] = useState(false);

  const palette = useMemo(
    () => resolvePalette(isDark, colors),
    [isDark, colors]
  );

  const unreadCount = useMemo(
    () => notifications.filter((item) => item.read_at === null).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    switch (activeFilter) {
      case 'unread':
        return notifications.filter((item) => item.read_at === null);
      case 'gmetrix_key':
      case 'org_application':
      case 'event':
        return notifications.filter((item) => item.type === activeFilter);
      case 'all':
      default:
        return notifications;
    }
  }, [activeFilter, notifications]);

  const handleMarkAllRead = async () => {
    if (!onMarkAllRead || markingAll || unreadCount === 0) {
      return;
    }
    setMarkingAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  const emptyCopy = getEmptyStateCopy(activeFilter);

  return (
    <View
      style={[styles.screen, { backgroundColor: palette.canvas }]}
      testID="notifications-screen"
    >
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: palette.surface,
            borderBottomColor: palette.rule,
          },
        ]}
      >
        <View style={styles.topBarLeft}>
          <AnimatedPressable
            onPress={onBack}
            scaleTo={0.94}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            testID="notifications-back-button"
            style={({ pressed }) => [
              styles.backButton,
              {
                backgroundColor: palette.surfaceWell,
                borderColor: palette.rule,
              },
              pressed && styles.pressed,
            ]}
          >
            <BackIcon size={18} color={palette.inkPrimary} strokeWidth={2.2} />
          </AnimatedPressable>

          <View style={styles.titleGroup}>
            <Text
              style={[styles.screenTitle, { color: palette.inkPrimary }]}
              accessibilityRole="header"
            >
              Notifications
            </Text>
            {unreadCount > 0 ? (
              <View
                style={[
                  styles.unreadCountPill,
                  {
                    backgroundColor: palette.accentSoft,
                    borderColor: palette.accentBorder,
                  },
                ]}
                testID="notifications-unread-pill"
              >
                <Text
                  style={[styles.unreadCountText, { color: palette.accent }]}
                >
                  {`${unreadCount} unread`}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {unreadCount > 0 && onMarkAllRead ? (
          <AnimatedPressable
            onPress={() => void handleMarkAllRead()}
            disabled={markingAll}
            scaleTo={0.96}
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications as read"
            accessibilityState={{ disabled: markingAll, busy: markingAll }}
            testID="notifications-mark-all-read-button"
            style={({ pressed }) => [
              styles.markAllButton,
              {
                backgroundColor: palette.accentSoft,
                borderColor: palette.accentBorder,
              },
              pressed && styles.pressed,
              markingAll && styles.disabled,
            ]}
          >
            <CheckCircleIcon size={15} color={palette.accent} />
            <Text style={[styles.markAllText, { color: palette.accent }]}>
              {markingAll ? 'Marking...' : 'Mark all read'}
            </Text>
          </AnimatedPressable>
        ) : null}
      </View>

      <View
        style={[
          styles.filterBarContainer,
          {
            backgroundColor: palette.surface,
            borderBottomColor: palette.rule,
          },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScrollContent}
        >
          {FILTER_OPTIONS.map((option) => {
            const selected = activeFilter === option.id;
            return (
              <AnimatedPressable
                key={option.id}
                onPress={() => setActiveFilter(option.id)}
                scaleTo={0.96}
                accessibilityRole="button"
                accessibilityLabel={`Filter notifications by ${option.label}`}
                accessibilityState={{ selected }}
                testID={`notifications-filter-${option.id}`}
                style={({ pressed }) => [
                  styles.filterChip,
                  selected
                    ? {
                        backgroundColor: palette.accent,
                        borderColor: palette.accent,
                      }
                    : {
                        backgroundColor: palette.surfaceWell,
                        borderColor: palette.rule,
                      },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    {
                      color: selected
                        ? palette.accentOnSolid
                        : palette.inkSecondary,
                    },
                  ]}
                >
                  {option.label}
                </Text>
              </AnimatedPressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.listScroll}
        contentContainerStyle={styles.listContent}
        refreshControl={buildRefreshControl(refreshing, onRefresh, isDark)}
        testID="notifications-scroll-view"
      >
        <View style={styles.innerColumn}>
          {errorMessage ? (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: palette.crimsonSoft,
                  borderColor: palette.crimsonBorder,
                },
              ]}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID="notifications-error-banner"
            >
              <Text
                style={[styles.errorBannerText, { color: palette.crimsonInk }]}
              >
                {errorMessage}
              </Text>
            </View>
          ) : null}

          <View style={styles.cardStack} testID="notifications-list">
            {loading && notifications.length === 0 ? (
              <View
                style={[
                  styles.stateCard,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.rule,
                  },
                ]}
                testID="notifications-loading"
              >
                <ActivityIndicator size="small" color={palette.accent} />
                <Text style={[styles.mutedText, { color: palette.inkMuted }]}>
                  Loading notifications...
                </Text>
              </View>
            ) : filteredNotifications.length === 0 ? (
              <View
                style={[
                  styles.stateCard,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.rule,
                  },
                ]}
                testID="notifications-empty"
              >
                <View
                  style={[
                    styles.emptyIconCircle,
                    { backgroundColor: palette.accentSoft },
                  ]}
                  accessibilityElementsHidden
                >
                  <BellIcon size={22} color={palette.accent} />
                </View>
                <Text
                  style={[styles.emptyTitle, { color: palette.inkPrimary }]}
                >
                  {emptyCopy.title}
                </Text>
                <Text style={[styles.mutedText, { color: palette.inkMuted }]}>
                  {emptyCopy.body}
                </Text>
              </View>
            ) : (
              filteredNotifications.map((item) => {
                const isUnread = item.read_at === null;
                const typePill = getTypePillColors(item.type, palette);
                const formattedTimestamp = formatManilaDate(item.created_at);
                const parsedDeepLink = parseNotificationDeepLink(
                  item.deep_link
                );
                const deepLinkLabel =
                  parsedDeepLink === null
                    ? null
                    : parsedDeepLink.tab === 'orgs' ||
                        item.type === 'org_application' ||
                        item.deep_link.toLowerCase().startsWith('myccs://orgs/')
                      ? 'Open Organization'
                      : 'Open My Keys';

                const card = (
                  <AnimatedPressable
                    onPress={() => void onOpenNotification(item)}
                    scaleTo={0.985}
                    accessibilityRole="button"
                    accessibilityLabel={`${isUnread ? 'Unread' : 'Read'} ${formatNotificationTypeLabel(item.type)} notification: ${item.title}. ${formattedTimestamp}`}
                    testID={`notification-item-${item.id}`}
                    style={({ pressed }) => [
                      styles.itemCard,
                      {
                        backgroundColor: isUnread
                          ? palette.surfaceUnread
                          : palette.surface,
                        borderColor: isUnread
                          ? palette.ruleUnread
                          : palette.rule,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.cardTopRow}>
                      <View style={styles.cardTopLeft}>
                        {isUnread ? (
                          <View
                            style={[
                              styles.unreadDot,
                              { backgroundColor: palette.accent },
                            ]}
                            testID={`notification-unread-dot-${item.id}`}
                          />
                        ) : null}
                        <View
                          style={[
                            styles.typePill,
                            {
                              backgroundColor: typePill.bg,
                              borderColor: typePill.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.typePillText,
                              { color: typePill.text },
                            ]}
                          >
                            {formatNotificationTypeLabel(item.type)}
                          </Text>
                        </View>
                      </View>

                      <Text
                        style={[
                          styles.timestampText,
                          { color: palette.inkMuted },
                        ]}
                      >
                        {formattedTimestamp}
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.itemTitle,
                        { color: palette.inkPrimary },
                        isUnread && styles.itemTitleUnread,
                      ]}
                    >
                      {item.title}
                    </Text>

                    <Text
                      style={[
                        styles.itemBody,
                        { color: palette.inkSecondary },
                      ]}
                    >
                      {item.body}
                    </Text>

                    {deepLinkLabel ? (
                      <View style={styles.cardFooterRow}>
                        <Text
                          style={[
                            styles.actionLinkText,
                            { color: palette.accent },
                          ]}
                        >
                          {deepLinkLabel}
                        </Text>
                        <ChevronIcon size={14} color={palette.accent} />
                      </View>
                    ) : null}
                  </AnimatedPressable>
                );

                if (renderNotificationWrapper) {
                  return (
                    <Fragment key={item.id}>
                      {renderNotificationWrapper(item, card)}
                    </Fragment>
                  );
                }

                return <Fragment key={item.id}>{card}</Fragment>;
              })
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  topBar: {
    paddingTop: CCS_CREST_SAFE_AREA.top + CCS_CREST_SPACING.sm,
    paddingBottom: CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    flexShrink: 1,
  },
  backButton: {
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
    flexShrink: 1,
  },
  screenTitle: {
    ...CCS_CREST_TYPOGRAPHY.headline,
  },
  unreadCountPill: {
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: 3,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
  },
  unreadCountText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '700',
  },
  markAllButton: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.md,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  markAllText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '700',
  },
  filterBarContainer: {
    borderBottomWidth: 1,
  },
  filterScrollContent: {
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: CCS_CREST_SPACING.sm,
    gap: CCS_CREST_SPACING.sm,
    alignItems: 'center',
  },
  filterChip: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '700',
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingTop: CCS_CREST_SPACING.lg,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom + CCS_CREST_SPACING.xxl,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  errorBanner: {
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: CCS_CREST_SPACING.md,
  },
  errorBannerText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    fontWeight: '600',
  },
  cardStack: {
    gap: CCS_CREST_SPACING.md,
  },
  stateCard: {
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingVertical: CCS_CREST_SPACING.xxl,
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.card,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: CCS_CREST_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: CCS_CREST_SPACING.xs,
  },
  emptyTitle: {
    ...CCS_CREST_TYPOGRAPHY.title,
    textAlign: 'center',
  },
  mutedText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    textAlign: 'center',
  },
  itemCard: {
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  cardTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: CCS_CREST_RADII.pill,
  },
  typePill: {
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: 3,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
  },
  typePillText: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
  },
  timestampText: {
    ...CCS_CREST_TYPOGRAPHY.label,
  },
  itemTitle: {
    ...CCS_CREST_TYPOGRAPHY.title,
  },
  itemTitleUnread: {
    fontWeight: '800',
  },
  itemBody: {
    ...CCS_CREST_TYPOGRAPHY.body,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: CCS_CREST_SPACING.xs,
  },
  actionLinkText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '700',
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  disabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
});
