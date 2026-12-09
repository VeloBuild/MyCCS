import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { formatManilaDate } from '../../shared/dept-org';
import {
  maskCertificationKey,
  parseNotificationDeepLink,
  type Certification,
  type DecryptedCertificationKey,
  type Notification,
  type NotificationType,
} from '../../shared/gmetrix';
import {
  BellIcon,
  CertsIcon,
  ChevronIcon,
  KeyIcon,
  RefreshIcon,
} from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import {
  buildRefreshControl,
  SegmentedControl,
  SkeletonCard,
} from './UiPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_MONO_FONT,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export type KeysSectionId = 'my_keys' | 'directory' | 'notifications';

export interface CertificationsAndKeysViewProps {
  section: KeysSectionId;
  certifications: readonly Certification[];
  keys: readonly DecryptedCertificationKey[];
  notifications: readonly Notification[];
  loading?: boolean;
  certificationsLoading?: boolean;
  notificationsLoading?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  keysError?: string | null;
  certificationsError?: string | null;
  notificationsError?: string | null;
  onSelectSection: (section: KeysSectionId) => void;
  onMarkKeyViewed: (keyId: string) => Promise<void> | void;
  onOpenNotification: (notification: Notification) => Promise<void> | void;
}

const SECTION_TABS: ReadonlyArray<{ id: KeysSectionId; label: string }> = [
  { id: 'my_keys', label: 'My Keys' },
  { id: 'directory', label: 'Directory' },
  { id: 'notifications', label: 'Alerts' },
];

const MONO_FONT_FAMILY = CCS_CREST_MONO_FONT;

export interface CertificationProviderGroup {
  key: string;
  provider: string;
  items: Certification[];
}

export function groupCertificationsByProvider(
  certifications: readonly Certification[]
): CertificationProviderGroup[] {
  const groups = new Map<string, CertificationProviderGroup>();

  for (const cert of certifications) {
    const displayProvider = cert.provider.trim() || 'Other';
    const key = displayProvider.toLowerCase();
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(cert);
    } else {
      groups.set(key, {
        key,
        provider: displayProvider,
        items: [cert],
      });
    }
  }

  return Array.from(groups.values());
}

function formatNotificationTypeLabel(type: NotificationType): string {
  switch (type) {
    case 'gmetrix_key':
      return 'Access Key';
    case 'org_application':
      return 'Organization';
    case 'event':
      return 'Event';
  }
}

export function CertificationsAndKeysView({
  section,
  certifications,
  keys,
  notifications,
  loading = false,
  certificationsLoading,
  notificationsLoading,
  refreshing = false,
  onRefresh,
  keysError = null,
  certificationsError = null,
  notificationsError = null,
  onSelectSection,
  onMarkKeyViewed,
  onOpenNotification,
}: CertificationsAndKeysViewProps) {
  const { colors, isDark } = useAppPreferences();
  const isCertificationsLoading = certificationsLoading ?? loading;
  const isNotificationsLoading = notificationsLoading ?? loading;
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>(
    {}
  );
  const viewedTriggeredRef = useRef<Set<string>>(new Set());

  const accentColor = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionPressedBg = isDark
    ? colors.circuitBlueDeep
    : colors.heroBlueDeep;
  const primaryActionInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const cardSurfaceStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRule,
  };
  const errorBannerThemeStyle = {
    backgroundColor: colors.absentCrimsonSoft,
    borderColor: colors.absentCrimsonBorder,
  };

  const unreadCount = notifications.filter(
    (item) => item.read_at === null
  ).length;

  /**
   * Error state. With cached items on screen, show a compact banner above
   * them; with nothing loaded, replace the empty state so the user is never
   * told "nothing assigned" when the fetch actually failed.
   */
  const renderLoadError = ({
    message,
    testID,
    title,
    hasItems,
  }: {
    message: string;
    testID: string;
    title: string;
    hasItems: boolean;
  }) => {
    const retryButton = onRefresh ? (
      <Pressable
        onPress={onRefresh}
        disabled={refreshing}
        accessibilityRole="button"
        accessibilityLabel="Try loading again"
        accessibilityState={{ disabled: refreshing, busy: refreshing }}
        testID={`${testID}-retry`}
        style={({ pressed }) => [
          hasItems ? styles.errorRetryInline : styles.errorRetryButton,
          !hasItems && {
            borderColor: colors.absentCrimsonBorder,
            backgroundColor: colors.paperWhite,
          },
          (pressed || refreshing) && styles.errorRetryPressed,
        ]}
      >
        {refreshing ? (
          <ActivityIndicator size="small" color={colors.absentCrimson} />
        ) : (
          <RefreshIcon size={16} color={colors.absentCrimson} />
        )}
        <Text style={[styles.errorRetryText, { color: colors.absentCrimson }]}>
          {refreshing ? 'Retrying…' : 'Try again'}
        </Text>
      </Pressable>
    ) : null;

    if (hasItems) {
      return (
        <View
          style={[styles.errorBanner, styles.errorBannerRow, errorBannerThemeStyle]}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID={testID}
        >
          <Text
            style={[
              styles.errorBannerText,
              styles.errorBannerTextFlex,
              { color: colors.absentCrimson },
            ]}
          >
            {`Showing saved data. ${message}`}
          </Text>
          {retryButton}
        </View>
      );
    }

    return (
      <View
        style={[styles.emptyCard, styles.errorCard, errorBannerThemeStyle]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        testID={testID}
      >
        <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
          {title}
        </Text>
        <Text
          style={[styles.mutedText, styles.centeredText, { color: colors.inkSecondary }]}
        >
          {message}
        </Text>
        {retryButton}
      </View>
    );
  };

  const handleToggleReveal = (key: DecryptedCertificationKey) => {
    const nextRevealed = !revealedKeyIds[key.id];
    setRevealedKeyIds((current) => ({
      ...current,
      [key.id]: nextRevealed,
    }));

    if (
      nextRevealed &&
      key.viewedAt === null &&
      !viewedTriggeredRef.current.has(key.id)
    ) {
      viewedTriggeredRef.current.add(key.id);
      void Promise.resolve(onMarkKeyViewed(key.id)).catch(() => {
        viewedTriggeredRef.current.delete(key.id);
      });
    }
  };

  const renderMyKeysSection = () => (
    <View style={styles.sectionStack} testID="keys-section-view-my_keys">
      {keysError
        ? renderLoadError({
            message: keysError,
            testID: 'keys-error-banner',
            title: "Couldn't load your access keys",
            hasItems: keys.length > 0,
          })
        : null}

      <View style={styles.cardStack} testID="my-keys-list">
        {loading && keys.length === 0 ? (
          <View style={styles.cardStack} testID="keys-loading">
            <SkeletonCard label="Loading your access keys" />
            <SkeletonCard label="Loading your access keys" />
          </View>
        ) : keys.length === 0 && keysError ? null : keys.length === 0 ? (
          <View style={[styles.emptyCard, cardSurfaceStyle]} testID="keys-empty">
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.circuitTint },
              ]}
              accessibilityElementsHidden
            >
              <KeyIcon size={22} color={accentColor} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
              No access keys assigned yet
            </Text>
            <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
              Assigned certification access keys for your institutional account
              will appear here.
            </Text>
          </View>
        ) : (
          keys.map((key) => {
            const isRevealed = Boolean(revealedKeyIds[key.id]);
            const isViewed = key.viewedAt !== null;

            return (
              <View
                key={key.id}
                style={[styles.itemCard, cardSurfaceStyle]}
                testID={`cert-key-item-${key.id}`}
              >
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.providerBadge,
                      { backgroundColor: colors.circuitTint },
                    ]}
                  >
                    <Text
                      style={[styles.providerBadgeText, { color: accentColor }]}
                    >
                      {key.certificationProvider}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      isViewed
                        ? [
                            styles.viewedBadge,
                            { backgroundColor: colors.presentEmeraldSoft },
                          ]
                        : [
                            styles.newBadge,
                            { backgroundColor: colors.laurelGoldSoft },
                          ],
                    ]}
                    testID={`cert-key-status-${key.id}`}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        isViewed
                          ? [
                              styles.viewedBadgeText,
                              { color: colors.presentEmerald },
                            ]
                          : [
                              styles.newBadgeText,
                              { color: colors.laurelGoldInk },
                            ],
                      ]}
                    >
                      {isViewed ? 'Viewed' : 'New'}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.itemTitle, { color: colors.inkPrimary }]}>
                  {key.certificationTitle}
                </Text>

                <View
                  style={[
                    styles.keyWell,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.crestRule,
                    },
                    isRevealed && [
                      styles.keyWellRevealed,
                      {
                        backgroundColor: colors.circuitTint,
                        borderColor: colors.circuitBorder,
                      },
                    ],
                  ]}
                >
                  <Text
                    style={[styles.keyWellMicro, { color: colors.inkMuted }]}
                  >
                    {isRevealed ? 'ACCESS KEY UNLOCKED' : 'PROTECTED KEY'}
                  </Text>
                  <Text
                    style={[
                      styles.keyCodeText,
                      { color: colors.inkPrimary },
                      isRevealed && [
                        styles.keyCodeTextRevealed,
                        {
                          color: isDark
                            ? colors.inkPrimary
                            : colors.crestNavy,
                        },
                      ],
                    ]}
                    selectable={isRevealed}
                    testID={`cert-key-value-${key.id}`}
                  >
                    {isRevealed
                      ? key.keyCode
                      : maskCertificationKey(key.keyCode)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.keyFooterRow,
                    { borderTopColor: colors.crestRule },
                  ]}
                >
                  <View style={styles.metaColumn}>
                    <Text style={[styles.metaText, { color: colors.inkMuted }]}>
                      {`Assigned ${formatManilaDate(key.assignedAt)}`}
                    </Text>
                    {key.viewedAt ? (
                      <Text
                        style={[styles.metaText, { color: colors.inkMuted }]}
                      >
                        {`Viewed ${formatManilaDate(key.viewedAt)}`}
                      </Text>
                    ) : null}
                  </View>

                  <AnimatedPressable
                    style={({ pressed }) => [
                      isRevealed
                        ? [
                            styles.secondaryButton,
                            {
                              backgroundColor: colors.paperWhite,
                              borderColor: colors.crestRuleStrong,
                            },
                          ]
                        : [
                            styles.primaryButton,
                            { backgroundColor: primaryActionBg },
                          ],
                      pressed &&
                        (isRevealed
                          ? styles.pressed
                          : [
                              styles.primaryButtonPressed,
                              { backgroundColor: primaryActionPressedBg },
                            ]),
                    ]}
                    onPress={() => handleToggleReveal(key)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isRevealed }}
                    testID={`reveal-key-${key.id}`}
                  >
                    <View style={styles.inlineIconRow}>
                      <KeyIcon
                        size={14}
                        color={isRevealed ? colors.inkPrimary : primaryActionInk}
                      />
                      <Text
                        style={
                          isRevealed
                            ? [
                                styles.secondaryButtonText,
                                { color: colors.inkPrimary },
                              ]
                            : [
                                styles.primaryButtonText,
                                { color: primaryActionInk },
                              ]
                        }
                      >
                        {isRevealed ? 'Hide Key' : 'Reveal Key'}
                      </Text>
                    </View>
                  </AnimatedPressable>
                </View>
              </View>
            );
          })
        )}
      </View>
    </View>
  );

  const renderDirectorySection = () => (
    <View style={styles.sectionStack} testID="keys-section-view-directory">
      {certificationsError
        ? renderLoadError({
            message: certificationsError,
            testID: 'certifications-error-banner',
            title: "Couldn't load the certification directory",
            hasItems: certifications.length > 0,
          })
        : null}

      <View style={styles.cardStack} testID="certifications-directory-list">
        {isCertificationsLoading && certifications.length === 0 ? (
          <View
            style={[styles.emptyCard, cardSurfaceStyle]}
            testID="certifications-loading"
          >
            <ActivityIndicator size="small" color={accentColor} />
            <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
              Loading certification directory...
            </Text>
          </View>
        ) : certifications.length === 0 && certificationsError ? null : certifications.length === 0 ? (
          <View
            style={[styles.emptyCard, cardSurfaceStyle]}
            testID="certifications-empty"
          >
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.circuitTint },
              ]}
              accessibilityElementsHidden
            >
              <CertsIcon size={22} color={accentColor} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
              No active certifications
            </Text>
            <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
              Department-supported certification programs will appear here when
              published.
            </Text>
          </View>
        ) : (
          groupCertificationsByProvider(certifications).map((group) => (
            <View
              key={group.key}
              style={styles.providerGroup}
              testID={`certification-provider-group-${group.key}`}
            >
              <View
                style={styles.providerDividerRow}
                accessibilityRole="header"
                testID={`certification-provider-divider-${group.key}`}
              >
                <View
                  style={[
                    styles.providerDividerPill,
                    {
                      backgroundColor: colors.circuitTint,
                      borderColor: colors.circuitBorder,
                    },
                  ]}
                >
                  <Text
                    style={[styles.providerDividerText, { color: accentColor }]}
                  >
                    {group.provider}
                  </Text>
                </View>
                <View
                  style={[
                    styles.providerDividerLine,
                    { backgroundColor: colors.crestRule },
                  ]}
                  accessibilityElementsHidden
                />
                <Text
                  style={[
                    styles.providerDividerCount,
                    { color: colors.inkMuted },
                  ]}
                >
                  {`${group.items.length}`}
                </Text>
              </View>

              {group.items.map((cert) => (
                <View
                  key={cert.id}
                  style={[styles.itemCard, cardSurfaceStyle]}
                  testID={`certification-item-${cert.id}`}
                >
                  <View style={styles.certHeaderRow}>
                    <View
                      style={[
                        styles.iconTile,
                        { backgroundColor: colors.circuitTint },
                      ]}
                      accessibilityElementsHidden
                    >
                      <CertsIcon size={18} color={accentColor} />
                    </View>
                    <View style={styles.certHeaderText}>
                      <View
                        style={[
                          styles.providerBadge,
                          { backgroundColor: colors.circuitTint },
                        ]}
                      >
                        <Text
                          style={[
                            styles.providerBadgeText,
                            { color: accentColor },
                          ]}
                        >
                          {cert.provider}
                        </Text>
                      </View>
                      <Text
                        style={[styles.itemTitle, { color: colors.inkPrimary }]}
                      >
                        {cert.title}
                      </Text>
                    </View>
                  </View>
                  {cert.description.trim().length > 0 ? (
                    <Text
                      style={[styles.bodyText, { color: colors.inkSecondary }]}
                    >
                      {cert.description}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ))
        )}
      </View>
    </View>
  );

  const renderNotificationsSection = () => (
    <View style={styles.sectionStack} testID="keys-section-view-notifications">
      {notificationsError
        ? renderLoadError({
            message: notificationsError,
            testID: 'notifications-error-banner',
            title: "Couldn't load your alerts",
            hasItems: notifications.length > 0,
          })
        : null}

      <View style={styles.cardStack} testID="notifications-list">
        {isNotificationsLoading && notifications.length === 0 ? (
          <View
            style={[styles.emptyCard, cardSurfaceStyle]}
            testID="notifications-loading"
          >
            <ActivityIndicator size="small" color={accentColor} />
            <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
              Loading alerts...
            </Text>
          </View>
        ) : notifications.length === 0 && notificationsError ? null : notifications.length === 0 ? (
          <View
            style={[styles.emptyCard, cardSurfaceStyle]}
            testID="notifications-empty"
          >
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.circuitTint },
              ]}
              accessibilityElementsHidden
            >
              <BellIcon size={22} color={accentColor} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
              No alerts yet
            </Text>
            <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
              Certification key releases and department updates will show up in
              this inbox.
            </Text>
          </View>
        ) : (
          notifications.map((item) => {
            const isUnread = item.read_at === null;
            const parsedDeepLink = parseNotificationDeepLink(item.deep_link);
            const deepLinkLabel =
              parsedDeepLink === null
                ? null
                : parsedDeepLink.tab === 'orgs' ||
                    item.type === 'org_application' ||
                    item.deep_link.toLowerCase().startsWith('myccs://orgs/')
                  ? 'Open Organization'
                  : 'Open My Keys';

            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [
                  styles.itemCard,
                  cardSurfaceStyle,
                  isUnread && [
                    styles.itemCardUnread,
                    { borderColor: colors.circuitBorder },
                  ],
                  pressed && styles.pressed,
                ]}
                onPress={() => void onOpenNotification(item)}
                accessibilityRole="button"
                testID={`notification-item-${item.id}`}
              >
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.statusBadge,
                      isUnread
                        ? [
                            styles.unreadBadge,
                            { backgroundColor: colors.laurelGoldSoft },
                          ]
                        : [
                            styles.readBadge,
                            { backgroundColor: colors.slateWell },
                          ],
                    ]}
                    testID={`notification-status-${item.id}`}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        isUnread
                          ? [
                              styles.unreadBadgeText,
                              { color: colors.laurelGoldInk },
                            ]
                          : [styles.readBadgeText, { color: colors.inkMuted }],
                      ]}
                    >
                      {isUnread ? 'Unread' : 'Read'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.typeBadge,
                      { backgroundColor: colors.slateWell },
                    ]}
                  >
                    <Text
                      style={[
                        styles.typeBadgeText,
                        { color: colors.inkSecondary },
                      ]}
                    >
                      {formatNotificationTypeLabel(item.type)}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.itemTitle, { color: colors.inkPrimary }]}>
                  {item.title}
                </Text>
                <Text
                  style={[styles.bodyText, { color: colors.inkSecondary }]}
                >
                  {item.body}
                </Text>

                <View
                  style={[
                    styles.notificationMetaRow,
                    { borderTopColor: colors.crestRule },
                  ]}
                >
                  <Text style={[styles.metaText, { color: colors.inkMuted }]}>
                    {formatManilaDate(item.created_at)}
                  </Text>
                  {deepLinkLabel ? (
                    <View style={styles.inlineIconRow}>
                      <Text
                        style={[styles.actionLinkText, { color: accentColor }]}
                      >
                        {deepLinkLabel}
                      </Text>
                      <ChevronIcon size={14} color={accentColor} />
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>
    </View>
  );

  return (
    <ScrollView
      style={{ backgroundColor: colors.crestCanvas }}
      contentContainerStyle={styles.content}
      refreshControl={buildRefreshControl(refreshing, onRefresh)}
      testID="certifications-and-keys-view"
    >
      <View style={styles.innerColumn}>
        <View style={styles.switcherGroup}>
          <SegmentedControl
            value={section}
            onChange={onSelectSection}
            options={SECTION_TABS.map((tab) => ({
              id: tab.id,
              label: tab.label,
              testID: `keys-section-${tab.id}`,
              badgeCount: tab.id === 'notifications' ? unreadCount : undefined,
              badgeTestID:
                tab.id === 'notifications'
                  ? 'keys-alerts-unread-badge'
                  : undefined,
            }))}
          />
        </View>

        {section === 'my_keys' ? renderMyKeysSection() : null}
        {section === 'directory' ? renderDirectorySection() : null}
        {section === 'notifications' ? renderNotificationsSection() : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SIZES.floatingNavClearance,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    gap: CCS_CREST_SPACING.lg,
  },
  switcherGroup: {
    width: '100%',
  },
  sectionStack: {
    gap: CCS_CREST_SPACING.md,
  },
  cardStack: {
    gap: CCS_CREST_SPACING.md,
  },
  providerGroup: {
    gap: CCS_CREST_SPACING.md,
  },
  providerDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    paddingTop: CCS_CREST_SPACING.xs,
  },
  providerDividerPill: {
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: 4,
    flexShrink: 1,
  },
  providerDividerText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  providerDividerLine: {
    flex: 1,
    height: 1,
    minWidth: 16,
  },
  providerDividerCount: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  itemCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.card,
  },
  itemCardUnread: {
    borderColor: CCS_CREST_COLORS.circuitBorder,
  },
  emptyCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingVertical: CCS_CREST_SPACING.xxxl,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
    ...CCS_CREST_SHADOWS.card,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  inlineIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: CCS_CREST_SPACING.xs,
  },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  certHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  certHeaderText: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 4,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
  },
  errorBannerText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
  },
  errorBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  errorBannerTextFlex: {
    flex: 1,
  },
  errorCard: {
    gap: CCS_CREST_SPACING.sm,
  },
  centeredText: {
    textAlign: 'center',
  },
  errorRetryButton: {
    marginTop: CCS_CREST_SPACING.sm,
    minHeight: 48,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  errorRetryInline: {
    minHeight: 48,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorRetryPressed: {
    opacity: 0.72,
  },
  errorRetryText: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
    textAlign: 'center',
  },
  mutedText: {
    fontSize: 13.5,
    color: CCS_CREST_COLORS.inkMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  providerBadge: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  providerBadgeText: {
    color: CCS_CREST_COLORS.heroBlue,
    fontSize: 11,
    fontWeight: '700',
  },
  typeBadge: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  typeBadgeText: {
    color: CCS_CREST_COLORS.inkSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  viewedBadge: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
  },
  viewedBadgeText: {
    color: CCS_CREST_COLORS.presentEmerald,
  },
  newBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
  },
  newBadgeText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
  },
  unreadBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
  },
  unreadBadgeText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
  },
  readBadge: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
  },
  readBadgeText: {
    color: CCS_CREST_COLORS.inkMuted,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  bodyText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  keyWell: {
    backgroundColor: CCS_CREST_COLORS.inputBg,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.md,
    gap: 4,
  },
  keyWellRevealed: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.circuitBorder,
  },
  keyWellMicro: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    fontSize: 10,
    color: CCS_CREST_COLORS.inkMuted,
  },
  keyCodeText: {
    fontFamily: MONO_FONT_FAMILY,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: CCS_CREST_COLORS.inkPrimary,
    fontVariant: ['tabular-nums'],
  },
  keyCodeTextRevealed: {
    color: CCS_CREST_COLORS.crestNavy,
  },
  keyFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.md,
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
    paddingTop: CCS_CREST_SPACING.md,
  },
  metaColumn: {
    flex: 1,
    gap: 2,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  notificationMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.md,
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
    paddingTop: CCS_CREST_SPACING.sm,
  },
  actionLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: CCS_CREST_COLORS.heroBlue,
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: 44,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  primaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontWeight: '700',
    fontSize: 13,
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: 44,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontWeight: '600',
    fontSize: 13,
  },
});
