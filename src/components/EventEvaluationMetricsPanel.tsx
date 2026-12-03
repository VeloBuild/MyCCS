import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {
  EventEvaluationFieldMetric,
  EventEvaluationMetrics,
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

export interface EventEvaluationMetricsPanelProps {
  metrics: EventEvaluationMetrics | null;
  loading: boolean;
  errorMessage?: string | null;
  onRefresh?: () => Promise<void> | void;
}

function assertNever(value: never): never {
  throw new Error(`Unhandled evaluation metric type: ${JSON.stringify(value)}`);
}

function clampPercentage(percentage: number): number {
  if (!Number.isFinite(percentage)) {
    return 0;
  }
  return Math.min(100, Math.max(0, percentage));
}

function renderFieldMetricBody(field: EventEvaluationFieldMetric) {
  switch (field.type) {
    case 'rating_1_5': {
      const sortedBuckets = [...field.distribution].sort(
        (a, b) => b.rating - a.rating
      );
      return (
        <View style={styles.metricBody}>
          <View style={styles.ratingSummaryRow}>
            <Text style={styles.averageRatingValue}>
              {field.averageRating !== null
                ? `${field.averageRating.toFixed(1)} / 5.0`
                : 'No ratings'}
            </Text>
            <Text style={styles.answeredCountText}>
              {`${field.answeredCount} answered`}
            </Text>
          </View>

          <View style={styles.barsList}>
            {sortedBuckets.map((bucket) => {
              const fillWidth = `${clampPercentage(bucket.percentage)}%` as const;
              return (
                <View key={bucket.rating} style={styles.barRow}>
                  <Text style={styles.ratingBarLabel}>
                    {`${bucket.rating} ★`}
                  </Text>
                  <View style={[styles.barTrack, styles.barTrackInline]}>
                    <View
                      style={[
                        styles.barFill,
                        styles.barFillGold,
                        { width: fillWidth },
                      ]}
                    />
                  </View>
                  <Text style={styles.barCountText}>
                    {`${bucket.count} (${Math.round(bucket.percentage)}%)`}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      );
    }

    case 'single_choice':
    case 'multi_choice': {
      return (
        <View style={styles.metricBody}>
          <Text style={styles.answeredCountText}>
            {`${field.answeredCount} answered`}
          </Text>

          <View style={styles.barsList}>
            {field.options.map((bucket) => {
              const fillWidth = `${clampPercentage(bucket.percentage)}%` as const;
              return (
                <View key={bucket.option} style={styles.optionMetricRow}>
                  <View style={styles.optionMetricHeader}>
                    <Text style={styles.optionName}>{bucket.option}</Text>
                    <Text style={styles.barCountText}>
                      {`${bucket.count} (${Math.round(bucket.percentage)}%)`}
                    </Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        styles.barFillBlue,
                        { width: fillWidth },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      );
    }

    case 'short_text': {
      return (
        <View style={styles.metricBody}>
          <Text style={styles.answeredCountText}>
            {`${field.totalTextCount} ${
              field.totalTextCount === 1 ? 'response' : 'responses'
            }`}
          </Text>

          {field.totalTextCount > field.responses.length ? (
            <Text style={styles.truncationNote}>
              {`Showing ${field.responses.length} of ${field.totalTextCount} text responses.`}
            </Text>
          ) : null}

          {field.responses.length === 0 ? (
            <Text style={styles.noResponsesText}>
              No text answers provided.
            </Text>
          ) : (
            <View style={styles.textResponsesList}>
              {field.responses.map((response, index) => (
                <View
                  key={`${field.fieldId}-resp-${index}`}
                  style={styles.textResponseItem}
                >
                  <Text style={styles.textResponseBody}>{response}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      );
    }

    default:
      return assertNever(field);
  }
}

export function EventEvaluationMetricsPanel({
  metrics,
  loading,
  errorMessage,
  onRefresh,
}: EventEvaluationMetricsPanelProps) {
  const hasForm = Boolean(metrics && metrics.formId);

  return (
    <View style={styles.container} testID="event-metrics-panel">
      <View style={styles.summaryCard}>
        <View style={styles.summaryTopRow}>
          <View style={styles.summaryTitleCol}>
            <Text style={styles.heading}>
              {metrics?.formTitle ?? 'Evaluation Metrics'}
            </Text>
            {hasForm && metrics ? (
              <View style={styles.badgesRow}>
                <View
                  style={[
                    styles.statusBadge,
                    metrics.isActive
                      ? styles.statusBadgeActive
                      : styles.statusBadgePaused,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusBadgeText,
                      metrics.isActive
                        ? styles.statusBadgeTextActive
                        : styles.statusBadgeTextPaused,
                    ]}
                  >
                    {metrics.isActive ? 'Active' : 'Paused'}
                  </Text>
                </View>
                <Text
                  style={styles.totalResponsesText}
                  testID="event-metrics-total-responses"
                >
                  {`${metrics.totalResponses} ${
                    metrics.totalResponses === 1 ? 'response' : 'responses'
                  }`}
                </Text>
              </View>
            ) : null}
          </View>

          {onRefresh ? (
            <Pressable
              style={({ pressed }) => [
                styles.refreshButton,
                pressed && !loading && styles.pressed,
                loading && styles.disabledControl,
              ]}
              disabled={loading}
              onPress={() => void onRefresh()}
              accessibilityRole="button"
              accessibilityLabel="Refresh evaluation metrics"
              accessibilityState={{ disabled: loading }}
              testID="event-metrics-refresh"
            >
              <RefreshIcon size={16} color={CCS_CREST_COLORS.crestNavy} />
              <Text style={styles.refreshButtonText}>Refresh</Text>
            </Pressable>
          ) : null}
        </View>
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

      {loading && !metrics ? (
        <View style={styles.stateCard}>
          <ActivityIndicator size="small" color={CCS_CREST_COLORS.crestNavy} />
          <Text style={styles.stateText}>Loading evaluation metrics...</Text>
        </View>
      ) : !metrics || !metrics.formId ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>No Evaluation Form</Text>
          <Text style={styles.stateText}>
            Create a post-event evaluation form to collect and view attendee
            feedback.
          </Text>
        </View>
      ) : metrics.totalResponses === 0 ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>No Responses Yet</Text>
          <Text style={styles.stateText}>
            Evaluation metrics will appear once attendees submit feedback.
          </Text>
        </View>
      ) : (
        <View style={styles.fieldsStack}>
          {metrics.fields.map((field) => (
            <View
              key={field.fieldId}
              style={styles.fieldCard}
              testID={`event-metric-field-${field.fieldId}`}
            >
              <Text style={styles.fieldLabel}>{field.label}</Text>
              {renderFieldMetricBody(field)}
            </View>
          ))}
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
  summaryCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderRadius: CCS_CREST_RADII.lg,
    padding: CCS_CREST_SPACING.lg,
    ...CCS_CREST_SHADOWS.card,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  summaryTitleCol: {
    flex: 1,
    gap: CCS_CREST_SPACING.sm,
  },
  heading: {
    ...CCS_CREST_TYPOGRAPHY.headline,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  statusBadgeActive: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderColor: CCS_CREST_COLORS.presentEmeraldBorder,
  },
  statusBadgePaused: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderColor: CCS_CREST_COLORS.laurelGoldBorder,
  },
  statusBadgeText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '700',
  },
  statusBadgeTextActive: {
    color: CCS_CREST_COLORS.presentEmerald,
  },
  statusBadgeTextPaused: {
    color: CCS_CREST_COLORS.laurelGoldInk,
  },
  totalResponsesText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.crestNavy,
    fontVariant: ['tabular-nums'],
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
  fieldsStack: {
    gap: CCS_CREST_SPACING.md,
  },
  fieldCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderRadius: CCS_CREST_RADII.lg,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  metricBody: {
    gap: CCS_CREST_SPACING.sm,
  },
  ratingSummaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  averageRatingValue: {
    ...CCS_CREST_TYPOGRAPHY.display,
    color: CCS_CREST_COLORS.crestNavy,
    fontVariant: ['tabular-nums'],
  },
  answeredCountText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  barsList: {
    gap: CCS_CREST_SPACING.sm,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  ratingBarLabel: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkPrimary,
    minWidth: 36,
    fontVariant: ['tabular-nums'],
  },
  optionMetricRow: {
    gap: CCS_CREST_SPACING.xs,
  },
  optionMetricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  optionName: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkPrimary,
    flexShrink: 1,
  },
  barTrack: {
    width: '100%',
    height: 10,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.slateWell,
    overflow: 'hidden',
  },
  barTrackInline: {
    flex: 1,
    width: undefined,
  },
  barFill: {
    height: '100%',
    borderRadius: CCS_CREST_RADII.pill,
  },
  barFillGold: {
    backgroundColor: CCS_CREST_COLORS.laurelGold,
  },
  barFillBlue: {
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
  },
  barCountText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.inkSecondary,
    fontVariant: ['tabular-nums'],
  },
  truncationNote: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.laurelGoldInk,
  },
  noResponsesText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkMuted,
  },
  textResponsesList: {
    gap: CCS_CREST_SPACING.sm,
  },
  textResponseItem: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  textResponseBody: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  disabledControl: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
});
