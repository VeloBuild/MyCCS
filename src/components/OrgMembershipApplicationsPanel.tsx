import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { OrgMembershipStatus } from '../../shared/core-schema';
import { formatManilaDateTime } from '../../shared/dept-org';
import type {
  Form,
  FormAnswerValue,
  OrgMembershipApplication,
} from '../../shared/forms';
import { RefreshIcon } from './AppIcons';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface OrgMembershipApplicationsPanelProps {
  applications: readonly OrgMembershipApplication[];
  form: Form | null;
  loading: boolean;
  mutating: boolean;
  errorMessage?: string | null;
  actionMessage?: string | null;
  onReview: (
    membershipId: string,
    status: 'approved' | 'rejected'
  ) => Promise<boolean> | Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
  onLoadApplications?: (status?: OrgMembershipStatus) => Promise<void> | void;
}

type ApplicationStatus = OrgMembershipApplication['status'];
type ApplicationFilter = 'all' | ApplicationStatus;

const FILTER_OPTIONS: ReadonlyArray<{
  id: ApplicationFilter;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
];

const STATUS_META: Record<
  ApplicationStatus,
  { label: string; bg: string; border: string; text: string }
> = {
  pending: {
    label: 'Pending',
    bg: CCS_CREST_COLORS.laurelGoldSoft,
    border: CCS_CREST_COLORS.laurelGoldBorder,
    text: CCS_CREST_COLORS.laurelGoldInk,
  },
  approved: {
    label: 'Approved',
    bg: CCS_CREST_COLORS.presentEmeraldSoft,
    border: CCS_CREST_COLORS.presentEmeraldBorder,
    text: CCS_CREST_COLORS.presentEmerald,
  },
  rejected: {
    label: 'Rejected',
    bg: CCS_CREST_COLORS.absentCrimsonSoft,
    border: CCS_CREST_COLORS.absentCrimsonBorder,
    text: CCS_CREST_COLORS.absentCrimson,
  },
};

function formatAnswerValue(value: FormAnswerValue): string {
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  if (typeof value === 'number') {
    return `${value} / 5`;
  }
  return value;
}

function buildDisplayAnswers(
  answersJson: OrgMembershipApplication['answersJson'],
  form: Form | null
): Array<{ fieldId: string; label: string; value: string }> {
  if (!answersJson) {
    return [];
  }

  const labelByFieldId = new Map<string, string>();
  const orderedFieldIds: string[] = [];
  if (form) {
    for (const field of form.schema_json.fields) {
      labelByFieldId.set(field.id, field.label);
      orderedFieldIds.push(field.id);
    }
  }

  const result: Array<{ fieldId: string; label: string; value: string }> = [];
  const seen = new Set<string>();

  for (const fieldId of orderedFieldIds) {
    if (Object.prototype.hasOwnProperty.call(answersJson, fieldId)) {
      const value = answersJson[fieldId];
      if (value !== undefined) {
        seen.add(fieldId);
        result.push({
          fieldId,
          label: labelByFieldId.get(fieldId) ?? fieldId,
          value: formatAnswerValue(value),
        });
      }
    }
  }

  for (const [fieldId, value] of Object.entries(answersJson)) {
    if (!seen.has(fieldId) && value !== undefined) {
      result.push({
        fieldId,
        label: labelByFieldId.get(fieldId) ?? fieldId,
        value: formatAnswerValue(value),
      });
    }
  }

  return result;
}

export function OrgMembershipApplicationsPanel({
  applications,
  form,
  loading,
  mutating,
  errorMessage,
  actionMessage,
  onReview,
  onRefresh,
  onLoadApplications,
}: OrgMembershipApplicationsPanelProps) {
  const [filter, setFilter] = useState<ApplicationFilter>(() =>
    !onLoadApplications &&
    applications.length > 0 &&
    !applications.some((app) => app.status === 'pending')
      ? 'all'
      : 'pending'
  );
  const userSelectedFilterRef = useRef(false);
  const loadedFilterRef = useRef<ApplicationFilter>(filter);
  const onLoadApplicationsRef = useRef(onLoadApplications);
  onLoadApplicationsRef.current = onLoadApplications;

  useEffect(() => {
    if (onLoadApplicationsRef.current) {
      loadedFilterRef.current = 'pending';
      void onLoadApplicationsRef.current('pending');
    }
  }, []);

  useEffect(() => {
    if (userSelectedFilterRef.current || loading) {
      return;
    }
    if (applications.some((app) => app.status === 'pending')) {
      setFilter('pending');
    } else if (!onLoadApplications && applications.length > 0) {
      setFilter('all');
    }
  }, [applications, loading, onLoadApplications]);

  const counts: Record<ApplicationFilter, number> = {
    all: applications.length,
    pending: applications.filter((app) => app.status === 'pending').length,
    approved: applications.filter((app) => app.status === 'approved').length,
    rejected: applications.filter((app) => app.status === 'rejected').length,
  };

  const filteredApplications =
    filter === 'all'
      ? applications
      : applications.filter((app) => app.status === filter);

  const handleSelectFilter = (nextFilter: ApplicationFilter) => {
    userSelectedFilterRef.current = true;
    setFilter(nextFilter);
    if (!onLoadApplications) {
      return;
    }
    if (
      nextFilter === 'all' ||
      nextFilter === 'approved' ||
      nextFilter === 'rejected' ||
      (nextFilter === 'pending' && loadedFilterRef.current !== 'pending')
    ) {
      loadedFilterRef.current = nextFilter;
      void onLoadApplications(nextFilter === 'all' ? undefined : nextFilter);
    }
  };

  const handleRefresh = () => {
    if (onLoadApplications && filter !== 'pending') {
      loadedFilterRef.current = filter;
      void onLoadApplications(filter === 'all' ? undefined : filter);
      return;
    }
    if (onRefresh) {
      loadedFilterRef.current = 'pending';
      void onRefresh();
      return;
    }
    if (onLoadApplications) {
      loadedFilterRef.current = filter;
      void onLoadApplications(filter === 'all' ? undefined : filter);
    }
  };

  const subHeadingText =
    filter === 'all' || !onLoadApplications
      ? `${counts.pending} pending • ${counts.all} total`
      : `${counts[filter]} ${filter}`;

  const emptyMessage =
    applications.length === 0
      ? filter === 'all'
        ? 'No membership applications have been submitted yet.'
        : `No ${filter} applications.`
      : `No ${filter} applications.`;

  return (
    <View style={styles.container} testID="org-applications-panel">
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={styles.heading}>Membership Applications</Text>
          <Text style={styles.subHeading}>{subHeadingText}</Text>
        </View>

        {onRefresh || onLoadApplications ? (
          <Pressable
            style={({ pressed }) => [
              styles.refreshButton,
              pressed && !loading && styles.pressed,
              loading && styles.disabledControl,
            ]}
            disabled={loading}
            onPress={handleRefresh}
            accessibilityRole="button"
            accessibilityLabel="Refresh membership applications"
            accessibilityState={{ disabled: loading }}
            testID="org-applications-refresh"
          >
            <RefreshIcon size={16} color={CCS_CREST_COLORS.crestNavy} />
            <Text style={styles.refreshButtonText}>Refresh</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filterRow} accessibilityRole="tablist">
        {FILTER_OPTIONS.map((option) => {
          const selected = filter === option.id;
          const showCount =
            !onLoadApplications || filter === 'all' || option.id === filter;
          const chipLabel = showCount
            ? `${option.label} (${counts[option.id]})`
            : option.label;
          return (
            <Pressable
              key={option.id}
              style={({ pressed }) => [
                styles.filterChip,
                selected && styles.filterChipSelected,
                pressed && styles.pressed,
              ]}
              onPress={() => handleSelectFilter(option.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={
                showCount
                  ? `Filter by ${option.label} applications (${counts[option.id]})`
                  : `Filter by ${option.label} applications`
              }
              testID={`applications-filter-${option.id}`}
            >
              <Text
                style={[
                  styles.filterChipText,
                  selected && styles.filterChipTextSelected,
                ]}
              >
                {chipLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {errorMessage ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      {actionMessage ? (
        <View
          style={styles.actionBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.actionBannerText}>{actionMessage}</Text>
        </View>
      ) : null}

      {loading && applications.length === 0 ? (
        <View style={styles.stateCard}>
          <ActivityIndicator size="small" color={CCS_CREST_COLORS.crestNavy} />
          <Text style={styles.stateText}>
            Loading membership applications...
          </Text>
        </View>
      ) : filteredApplications.length === 0 ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>Nothing to review</Text>
          <Text style={styles.stateText}>{emptyMessage}</Text>
        </View>
      ) : (
        <View style={styles.cardsStack}>
          {filteredApplications.map((app) => {
            const statusMeta = STATUS_META[app.status];
            const displayAnswers = buildDisplayAnswers(app.answersJson, form);
            const appliedAt = app.submittedAt ?? app.createdAt;

            return (
              <View
                key={app.membershipId}
                style={styles.appCard}
                testID={`application-card-${app.membershipId}`}
              >
                <View style={styles.appHeader}>
                  <View style={styles.applicantInfo}>
                    <Text style={styles.applicantName}>{app.displayName}</Text>
                    <Text style={styles.appliedAtText}>
                      {`Submitted ${formatManilaDateTime(appliedAt)}`}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.statusBadge,
                      {
                        backgroundColor: statusMeta.bg,
                        borderColor: statusMeta.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        { color: statusMeta.text },
                      ]}
                    >
                      {statusMeta.label}
                    </Text>
                  </View>
                </View>

                <View style={styles.answersSection}>
                  {displayAnswers.length === 0 ? (
                    <Text style={styles.noAnswersText}>
                      No form answers submitted.
                    </Text>
                  ) : (
                    displayAnswers.map((entry) => (
                      <View key={entry.fieldId} style={styles.answerRow}>
                        <Text style={styles.answerLabel}>{entry.label}</Text>
                        <Text style={styles.answerValue}>{entry.value}</Text>
                      </View>
                    ))
                  )}
                </View>

                {app.status === 'pending' ? (
                  <View style={styles.actionsRow}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.approveButton,
                        pressed && !mutating && styles.pressed,
                        mutating && styles.disabledControl,
                      ]}
                      disabled={mutating}
                      onPress={() =>
                        void onReview(app.membershipId, 'approved')
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Approve ${app.displayName}`}
                      accessibilityState={{ disabled: mutating }}
                      testID={`approve-application-${app.membershipId}`}
                    >
                      <Text style={styles.approveButtonText}>Approve</Text>
                    </Pressable>

                    <Pressable
                      style={({ pressed }) => [
                        styles.rejectButton,
                        pressed && !mutating && styles.pressed,
                        mutating && styles.disabledControl,
                      ]}
                      disabled={mutating}
                      onPress={() =>
                        void onReview(app.membershipId, 'rejected')
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Reject ${app.displayName}`}
                      accessibilityState={{ disabled: mutating }}
                      testID={`reject-application-${app.membershipId}`}
                    >
                      <Text style={styles.rejectButtonText}>Reject</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const MIN_ACTION_HEIGHT = Math.max(CCS_CREST_SIZES.minTouchHeight, 48);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: CCS_CREST_SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  heading: {
    ...CCS_CREST_TYPOGRAPHY.headline,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  subHeading: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkMuted,
  },
  refreshButton: {
    minHeight: MIN_ACTION_HEIGHT,
    minWidth: MIN_ACTION_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CCS_CREST_SPACING.xs,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
  },
  refreshButtonText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.crestNavy,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  filterChip: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipSelected: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderColor: CCS_CREST_COLORS.crestNavy,
  },
  filterChipText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  filterChipTextSelected: {
    color: CCS_CREST_COLORS.paperWhite,
    fontWeight: '700',
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  errorBannerText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.absentCrimson,
    fontWeight: '600',
  },
  actionBanner: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.presentEmeraldBorder,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  actionBannerText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.presentEmerald,
    fontWeight: '600',
  },
  stateCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderRadius: CCS_CREST_RADII.lg,
    padding: CCS_CREST_SPACING.xl,
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  stateTitle: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  stateText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkMuted,
    textAlign: 'center',
  },
  cardsStack: {
    gap: CCS_CREST_SPACING.md,
  },
  appCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderRadius: CCS_CREST_RADII.lg,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  appHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  applicantInfo: {
    flex: 1,
    gap: 2,
  },
  applicantName: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  appliedAtText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkMuted,
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  statusBadgeText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '700',
  },
  answersSection: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.sm,
  },
  noAnswersText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkMuted,
  },
  answerRow: {
    gap: 2,
  },
  answerLabel: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  answerValue: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  approveButton: {
    flex: 1,
    minWidth: 120,
    minHeight: MIN_ACTION_HEIGHT,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.presentEmerald,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: CCS_CREST_SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveButtonText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.paperWhite,
  },
  rejectButton: {
    flex: 1,
    minWidth: 120,
    minHeight: MIN_ACTION_HEIGHT,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.absentCrimson,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: CCS_CREST_SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectButtonText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.absentCrimson,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  disabledControl: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
});
