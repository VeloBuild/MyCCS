import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AnnouncementCreateInputSchema,
  canPublishAnnouncement,
  type Announcement,
  type AnnouncementCreateInput,
  type Organization,
  type RbacActor,
} from '../../shared/core-schema';
import {
  filterAnnouncementsFeed,
  formatManilaDate,
  isAnnouncementExpired,
  parseOptionalExpiryInput,
  type AnnouncementFilter,
} from '../../shared/dept-org';
import { MegaphoneIcon, PlusIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import { SwipeableActionRow } from './SwipeableActionRow';
import { canManageAnnouncement } from '../services/announcementActions';
import { useAppPreferences } from '../theme/appPreferences';
import { formatUserFacingError } from '../utils/userFacingError';
import {
  buildRefreshControl,
  SearchField,
  SegmentedControl,
} from './UiPrimitives';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface AnnouncementsFeedViewProps {
  announcements: readonly Announcement[];
  organizations: readonly Organization[];
  actor: RbacActor;
  busy?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  now?: Date;
  onPublishDepartmentAnnouncement?: (
    input: AnnouncementCreateInput
  ) => Promise<void>;
  onArchiveAnnouncement?: (announcement: Announcement) => void;
  onDeleteAnnouncement?: (announcement: Announcement) => void;
  reduceMotion?: boolean;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: AnnouncementFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'department', label: 'Department' },
  { id: 'my_orgs', label: 'My Orgs' },
];

export function AnnouncementsFeedView({
  announcements,
  organizations,
  actor,
  busy = false,
  refreshing = false,
  onRefresh,
  now,
  onPublishDepartmentAnnouncement,
  onArchiveAnnouncement,
  onDeleteAnnouncement,
  reduceMotion = false,
}: AnnouncementsFeedViewProps) {
  const { colors, isDark } = useAppPreferences();
  const [filter, setFilter] = useState<AnnouncementFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [expiresInput, setExpiresInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const submittingRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const referenceNow = now ?? new Date();
  const canPublishDepartment =
    Boolean(onPublishDepartmentAnnouncement) &&
    canPublishAnnouncement(actor, {
      organization_id: null,
      global_visibility: true,
    });

  const organizationsById = useMemo(
    () => new Map<string, Organization>(organizations.map((org) => [org.id, org])),
    [organizations]
  );

  const visibleAnnouncements = useMemo(() => {
    const filtered = filterAnnouncementsFeed(
      announcements,
      actor,
      filter,
      referenceNow
    );
    const q = searchQuery.trim().toLowerCase();
    if (q.length === 0) {
      return filtered;
    }
    return filtered.filter((item) => {
      const orgName = item.organization_id
        ? (organizationsById.get(item.organization_id)?.name ?? '')
        : 'department';
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        orgName.toLowerCase().includes(q)
      );
    });
  }, [announcements, actor, filter, referenceNow, searchQuery, organizationsById]);

  const handlePublish = async () => {
    if (!onPublishDepartmentAnnouncement || busy || submittingRef.current) {
      return;
    }

    setFormError(null);
    let expiresAt: string | null;
    try {
      expiresAt = parseOptionalExpiryInput(expiresInput);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Invalid expiration.');
      return;
    }

    if (expiresAt !== null && Date.parse(expiresAt) <= referenceNow.getTime()) {
      setFormError('Expiration date must be in the future.');
      return;
    }

    const parsed = AnnouncementCreateInputSchema.safeParse({
      organization_id: null,
      title,
      content,
      global_visibility: true,
      expires_at: expiresAt,
    });

    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? 'Invalid announcement fields.'
      );
      return;
    }

    submittingRef.current = true;
    try {
      await onPublishDepartmentAnnouncement(parsed.data);
      if (mountedRef.current) {
        setTitle('');
        setContent('');
        setExpiresInput('');
        setComposerOpen(false);
      }
    } catch (err) {
      if (mountedRef.current) {
        setFormError(
          formatUserFacingError(
            err,
            'We could not publish this notice. Please try again.'
          )
        );
      }
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={buildRefreshControl(refreshing, onRefresh)}
      testID="announcements-feed-view"
    >
      <View style={styles.innerColumn}>
        <View
          style={[
            styles.filterCard,
            { backgroundColor: colors.paperWhite, borderColor: colors.crestRule },
          ]}
        >
          <SegmentedControl
            value={filter}
            onChange={setFilter}
            options={FILTER_OPTIONS.map((opt) => ({
              id: opt.id,
              label: opt.label,
              testID: `feed-filter-${opt.id}`,
            }))}
          />
          <SearchField
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search notices or organizations..."
            testID="feed-search-input"
          />
          {canPublishDepartment ? (
            <AnimatedPressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
                busy && styles.buttonDisabled,
              ]}
              onPress={() => {
                setFormError(null);
                setComposerOpen((open) => !open);
              }}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              testID="dept-new-notice-button"
            >
              <View style={styles.inlineIconRow}>
                <PlusIcon size={15} color={CCS_CREST_COLORS.paperWhite} />
                <Text style={styles.primaryButtonText}>
                  {composerOpen
                    ? 'Close Notice Composer'
                    : 'New Department Notice'}
                </Text>
              </View>
            </AnimatedPressable>
          ) : null}
        </View>

        {canPublishDepartment && composerOpen ? (
          <View
            style={[
              styles.composerCard,
              { backgroundColor: colors.paperWhite, borderColor: colors.crestRule },
            ]}
            testID="dept-notice-composer"
          >
            <Text style={[styles.headline, { color: colors.inkPrimary }]}>
              New Department Notice
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                Title
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRule,
                    color: colors.inkPrimary,
                  },
                ]}
                value={title}
                onChangeText={setTitle}
                placeholder="Announcement headline"
                placeholderTextColor={colors.inkMuted}
                testID="dept-notice-title-input"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                Details
              </Text>
              <TextInput
                style={[
                  styles.input,
                  styles.multilineInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRule,
                    color: colors.inkPrimary,
                  },
                ]}
                value={content}
                onChangeText={setContent}
                multiline
                placeholder="Share department-wide details..."
                placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                testID="dept-notice-content-input"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Expiration (optional)</Text>
              <TextInput
                style={styles.input}
                value={expiresInput}
                onChangeText={setExpiresInput}
                placeholder="YYYY-MM-DD or ISO timestamp"
                placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                autoCapitalize="none"
                testID="dept-notice-expires-input"
              />
            </View>

            {formError ? (
              <View style={styles.errorBanner}>
                <Text
                  style={styles.errorText}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  testID="dept-notice-error"
                >
                  {formError}
                </Text>
              </View>
            ) : null}

            <View style={styles.actionRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  styles.actionFlex,
                  pressed && styles.primaryButtonPressed,
                  busy && styles.buttonDisabled,
                ]}
                onPress={() => void handlePublish()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                testID="dept-notice-publish-button"
              >
                <Text style={styles.primaryButtonText}>Publish Notice</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.pressed,
                  busy && styles.buttonDisabled,
                ]}
                onPress={() => {
                  setFormError(null);
                  setComposerOpen(false);
                }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                testID="dept-notice-cancel-button"
              >
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeading, { color: colors.inkPrimary }]}>
            Latest Updates
          </Text>
          <Text style={[styles.sectionCount, { color: colors.inkMuted }]}>
            {`${visibleAnnouncements.length} ${visibleAnnouncements.length === 1 ? 'post' : 'posts'}`}
          </Text>
        </View>

        <View style={styles.feedStack} testID="announcements-feed-list">
          {visibleAnnouncements.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.paperWhite, borderColor: colors.crestRule },
              ]}
              testID="announcements-empty"
            >
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: colors.circuitTint },
                ]}
                accessibilityElementsHidden
              >
                <MegaphoneIcon
                  size={22}
                  color={isDark ? colors.circuitBlue : CCS_CREST_COLORS.heroBlue}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
                Nothing here yet
              </Text>
              <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                No announcements match this filter.
              </Text>
            </View>
          ) : (
            visibleAnnouncements.map((item) => {
              const org = item.organization_id
                ? (organizationsById.get(item.organization_id) ?? null)
                : null;
              const scopeLabel =
                item.organization_id === null
                  ? 'Department-wide'
                  : org
                    ? item.global_visibility
                      ? `${org.name} · Department-wide`
                      : org.name
                    : 'Organization';
              const expired = isAnnouncementExpired(item, referenceNow);
              const canSwipeManage =
                (Boolean(onArchiveAnnouncement) || Boolean(onDeleteAnnouncement)) &&
                canManageAnnouncement(actor, item);

              const cardContent = (
                <View
                  style={[
                    styles.announcementCard,
                    {
                      backgroundColor: colors.paperWhite,
                      borderColor: colors.crestRule,
                    },
                  ]}
                  testID={`announcement-item-${item.id}`}
                >
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.scopeBadge,
                        item.organization_id === null
                          ? [
                              styles.deptBadge,
                              { backgroundColor: colors.circuitTint },
                            ]
                          : [
                              styles.orgBadge,
                              { backgroundColor: colors.slateWell },
                            ],
                      ]}
                    >
                      <Text
                        style={[
                          styles.scopeBadgeText,
                          item.organization_id === null
                            ? [styles.deptBadgeText, { color: colors.circuitBlue }]
                            : [styles.orgBadgeText, { color: colors.inkSecondary }],
                        ]}
                      >
                        {scopeLabel}
                      </Text>
                    </View>

                    {expired ? (
                      <View
                        style={[
                          styles.expiredBadge,
                          {
                            backgroundColor: colors.laurelGoldSoft,
                            borderColor: colors.laurelGoldBorder,
                          },
                        ]}
                        testID={`announcement-expired-badge-${item.id}`}
                      >
                        <Text
                          style={[
                            styles.expiredBadgeText,
                            { color: colors.laurelGoldInk },
                          ]}
                        >
                          Expired
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={[styles.itemTitle, { color: colors.inkPrimary }]}>
                    {item.title}
                  </Text>
                  <Text style={[styles.bodyText, { color: colors.inkSecondary }]}>
                    {item.content}
                  </Text>

                  <View
                    style={[
                      styles.metaFooter,
                      { borderTopColor: colors.crestRule },
                    ]}
                  >
                    <Text style={[styles.metaText, { color: colors.inkMuted }]}>
                      {`Published ${formatManilaDate(item.published_at)}`}
                    </Text>
                    {item.expires_at ? (
                      <Text
                        style={[styles.metaText, { color: colors.inkMuted }]}
                        testID={`announcement-expires-${item.id}`}
                      >
                        {`Expires ${formatManilaDate(item.expires_at)}`}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );

              if (!canSwipeManage) {
                return <View key={item.id}>{cardContent}</View>;
              }

              return (
                <SwipeableActionRow
                  key={item.id}
                  enabled={canSwipeManage}
                  itemLabel={item.title}
                  onArchive={
                    onArchiveAnnouncement
                      ? () => onArchiveAnnouncement(item)
                      : undefined
                  }
                  onDelete={
                    onDeleteAnnouncement
                      ? () => onDeleteAnnouncement(item)
                      : undefined
                  }
                  reduceMotion={reduceMotion}
                  testID={`announcement-swipe-${item.id}`}
                >
                  {cardContent}
                </SwipeableActionRow>
              );
            })
          )}
        </View>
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
  filterCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  composerCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.circuitBorder,
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionHeading: {
    ...CCS_CREST_TYPOGRAPHY.headline,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  sectionCount: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  feedStack: {
    gap: CCS_CREST_SPACING.md,
  },
  announcementCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.card,
  },
  emptyCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingVertical: CCS_CREST_SPACING.xxxl,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
    ...CCS_CREST_SHADOWS.card,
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
  emptyTitle: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  inlineIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  scopeBadge: {
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  deptBadge: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
  },
  orgBadge: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
  },
  scopeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  deptBadgeText: {
    color: CCS_CREST_COLORS.heroBlue,
  },
  orgBadgeText: {
    color: CCS_CREST_COLORS.inkSecondary,
  },
  expiredBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  expiredBadgeText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
    fontSize: 11,
    fontWeight: '700',
  },
  headline: {
    ...CCS_CREST_TYPOGRAPHY.headline,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  bodyText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  metaFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
    paddingTop: CCS_CREST_SPACING.sm,
    marginTop: 2,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  mutedText: {
    fontSize: 13.5,
    color: CCS_CREST_COLORS.inkMuted,
    textAlign: 'center',
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.inkMuted,
  },
  input: {
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.inputBg,
    color: CCS_CREST_COLORS.inkPrimary,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: 10,
    minHeight: CCS_CREST_SIZES.inputHeight,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 92,
    textAlignVertical: 'top',
  },
  actionRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
    marginTop: CCS_CREST_SPACING.xs,
  },
  actionFlex: {
    flex: 1,
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  primaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  errorText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
  },
});
