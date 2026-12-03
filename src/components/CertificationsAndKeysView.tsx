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
import { BellIcon, CertsIcon, ChevronIcon, KeyIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import { SegmentedControl } from './UiPrimitives';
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

export function CertificationsAndKeysView({
  section,
  certifications,
  keys,
  notifications,
  loading = false,
  keysError = null,
  certificationsError = null,
  notificationsError = null,
  onSelectSection,
  onMarkKeyViewed,
  onOpenNotification,
}: CertificationsAndKeysViewProps) {
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>(
    {}
  );
  const viewedTriggeredRef = useRef<Set<string>>(new Set());

  const unreadCount = notifications.filter(
    (item) => item.read_at === null
  ).length;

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
      {keysError ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="keys-error-banner"
        >
          <Text style={styles.errorBannerText}>{keysError}</Text>
        </View>
      ) : null}

      <View style={styles.cardStack} testID="my-keys-list">
        {loading && keys.length === 0 ? (
          <View style={styles.emptyCard} testID="keys-loading">
            <ActivityIndicator size="small" color={CCS_CREST_COLORS.heroBlue} />
            <Text style={styles.mutedText}>Loading your GMetrix keys...</Text>
          </View>
        ) : keys.length === 0 ? (
          <View style={styles.emptyCard} testID="keys-empty">
            <View style={styles.emptyIconCircle} accessibilityElementsHidden>
              <KeyIcon size={22} color={CCS_CREST_COLORS.heroBlue} />
            </View>
            <Text style={styles.emptyTitle}>No GMetrix keys assigned yet</Text>
            <Text style={styles.mutedText}>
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
                style={styles.itemCard}
                testID={`cert-key-item-${key.id}`}
              >
                <View style={styles.badgeRow}>
                  <View style={styles.providerBadge}>
                    <Text style={styles.providerBadgeText}>
                      {key.certificationProvider}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      isViewed ? styles.viewedBadge : styles.newBadge,
                    ]}
                    testID={`cert-key-status-${key.id}`}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        isViewed ? styles.viewedBadgeText : styles.newBadgeText,
                      ]}
                    >
                      {isViewed ? 'Viewed' : 'New'}
                    </Text>
                  </View>
                </View>

                <Text style={styles.itemTitle}>{key.certificationTitle}</Text>

                <View
                  style={[
                    styles.keyWell,
                    isRevealed && styles.keyWellRevealed,
                  ]}
                >
                  <Text style={styles.keyWellMicro}>
                    {isRevealed ? 'ACCESS KEY UNLOCKED' : 'PROTECTED KEY'}
                  </Text>
                  <Text
                    style={[
                      styles.keyCodeText,
                      isRevealed && styles.keyCodeTextRevealed,
                    ]}
                    selectable={isRevealed}
                    testID={`cert-key-value-${key.id}`}
                  >
                    {isRevealed
                      ? key.keyCode
                      : maskCertificationKey(key.keyCode)}
                  </Text>
                </View>

                <View style={styles.keyFooterRow}>
                  <View style={styles.metaColumn}>
                    <Text style={styles.metaText}>
                      {`Assigned ${formatManilaDate(key.assignedAt)}`}
                    </Text>
                    {key.viewedAt ? (
                      <Text style={styles.metaText}>
                        {`Viewed ${formatManilaDate(key.viewedAt)}`}
                      </Text>
                    ) : null}
                  </View>

                  <AnimatedPressable
                    style={({ pressed }) => [
                      isRevealed ? styles.secondaryButton : styles.primaryButton,
                      pressed &&
                        (isRevealed
                          ? styles.pressed
                          : styles.primaryButtonPressed),
                    ]}
                    onPress={() => handleToggleReveal(key)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isRevealed }}
                    testID={`reveal-key-${key.id}`}
                  >
                    <View style={styles.inlineIconRow}>
                      <KeyIcon
                        size={14}
                        color={
                          isRevealed
                            ? CCS_CREST_COLORS.inkPrimary
                            : CCS_CREST_COLORS.paperWhite
                        }
                      />
                      <Text
                        style={
                          isRevealed
                            ? styles.secondaryButtonText
                            : styles.primaryButtonText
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
      {certificationsError ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="certifications-error-banner"
        >
          <Text style={styles.errorBannerText}>{certificationsError}</Text>
        </View>
      ) : null}

      <View style={styles.cardStack} testID="certifications-directory-list">
        {loading && certifications.length === 0 ? (
          <View style={styles.emptyCard} testID="certifications-loading">
            <ActivityIndicator size="small" color={CCS_CREST_COLORS.heroBlue} />
            <Text style={styles.mutedText}>
              Loading certification directory...
            </Text>
          </View>
        ) : certifications.length === 0 ? (
          <View style={styles.emptyCard} testID="certifications-empty">
            <View style={styles.emptyIconCircle} accessibilityElementsHidden>
              <CertsIcon size={22} color={CCS_CREST_COLORS.heroBlue} />
            </View>
            <Text style={styles.emptyTitle}>No active certifications</Text>
            <Text style={styles.mutedText}>
              Department-supported certification programs will appear here when
              published.
            </Text>
          </View>
        ) : (
          certifications.map((cert) => (
            <View
              key={cert.id}
              style={styles.itemCard}
              testID={`certification-item-${cert.id}`}
            >
              <View style={styles.certHeaderRow}>
                <View style={styles.iconTile} accessibilityElementsHidden>
                  <CertsIcon size={18} color={CCS_CREST_COLORS.heroBlue} />
                </View>
                <View style={styles.certHeaderText}>
                  <View style={styles.providerBadge}>
                    <Text style={styles.providerBadgeText}>{cert.provider}</Text>
                  </View>
                  <Text style={styles.itemTitle}>{cert.title}</Text>
                </View>
              </View>
              {cert.description.trim().length > 0 ? (
                <Text style={styles.bodyText}>{cert.description}</Text>
              ) : null}
            </View>
          ))
        )}
      </View>
    </View>
  );

  const renderNotificationsSection = () => (
    <View style={styles.sectionStack} testID="keys-section-view-notifications">
      {notificationsError ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="notifications-error-banner"
        >
          <Text style={styles.errorBannerText}>{notificationsError}</Text>
        </View>
      ) : null}

      <View style={styles.cardStack} testID="notifications-list">
        {loading && notifications.length === 0 ? (
          <View style={styles.emptyCard} testID="notifications-loading">
            <ActivityIndicator size="small" color={CCS_CREST_COLORS.heroBlue} />
            <Text style={styles.mutedText}>Loading alerts...</Text>
          </View>
        ) : notifications.length === 0 ? (
          <View style={styles.emptyCard} testID="notifications-empty">
            <View style={styles.emptyIconCircle} accessibilityElementsHidden>
              <BellIcon size={22} color={CCS_CREST_COLORS.heroBlue} />
            </View>
            <Text style={styles.emptyTitle}>No alerts yet</Text>
            <Text style={styles.mutedText}>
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
                  isUnread && styles.itemCardUnread,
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
                      isUnread ? styles.unreadBadge : styles.readBadge,
                    ]}
                    testID={`notification-status-${item.id}`}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        isUnread
                          ? styles.unreadBadgeText
                          : styles.readBadgeText,
                      ]}
                    >
                      {isUnread ? 'Unread' : 'Read'}
                    </Text>
                  </View>
                  <View style={styles.typeBadge}>
                    <Text style={styles.typeBadgeText}>
                      {formatNotificationTypeLabel(item.type)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.bodyText}>{item.body}</Text>

                <View style={styles.notificationMetaRow}>
                  <Text style={styles.metaText}>
                    {formatManilaDate(item.created_at)}
                  </Text>
                  {deepLinkLabel ? (
                    <View style={styles.inlineIconRow}>
                      <Text style={styles.actionLinkText}>{deepLinkLabel}</Text>
                      <ChevronIcon size={14} color={CCS_CREST_COLORS.heroBlue} />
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
      contentContainerStyle={styles.content}
      testID="certifications-and-keys-view"
    >
      <View style={styles.innerColumn}>
        <View style={styles.switcherCard}>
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
    paddingTop: CCS_CREST_SPACING.lg,
    paddingBottom: CCS_CREST_SPACING.xxxl,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    gap: CCS_CREST_SPACING.lg,
  },
  switcherCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  sectionStack: {
    gap: CCS_CREST_SPACING.md,
  },
  cardStack: {
    gap: CCS_CREST_SPACING.md,
  },
  itemCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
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
    borderWidth: 1,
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
    borderWidth: 1,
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
    borderWidth: 1,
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
