// shortcut: QR barcode scanning uses an injectable cameraScanSlot / manual QR token input without installing the native expo-camera plugin yet; wire expo-camera config plugin and permissions in spec-08-qa-security-release.
import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { VisibleEvent } from '../../shared/events';
import type {
  CachedEventAttendanceConfig,
  LocalAttendanceScanRow,
} from '../services/offlineAttendanceDb';
import type {
  FlushPendingScansResult,
  OfflineScanDecision,
  ScanStudentQrOfflineResult,
} from '../services/offlineAttendanceSync';
import {
  CCS_CREST_COLORS,
  CCS_CREST_RADII,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
} from '../theme/ccsCrest';

export interface OfficerQrScannerViewProps {
  event: VisibleEvent | null;
  eventId: string;
  cache: CachedEventAttendanceConfig | null;
  rosterCount: number;
  pendingCount: number;
  scans: readonly LocalAttendanceScanRow[];
  rejectedScans?: readonly LocalAttendanceScanRow[];
  lastScanResult: ScanStudentQrOfflineResult | null;
  lastSyncSummary: FlushPendingScansResult | null;
  busy: boolean;
  errorMessage: string | null;
  syncOnly?: boolean;
  onBack: () => void;
  onBootstrap: () => Promise<void> | void;
  onScan: (rawQrToken: string) => Promise<boolean | void> | boolean | void;
  onSyncPending: () => Promise<void> | void;
  renderCameraSlot?: (onScanned: (token: string) => void) => ReactNode;
}

interface FeedbackAppearance {
  cardStyle: object;
  badgeStyle: object;
  badgeTextStyle: object;
  badgeLabel: string;
  headline: string;
  subline: string | null;
}

function describeDecision(decision: OfflineScanDecision): FeedbackAppearance {
  switch (decision.outcome) {
    case 'accepted_check_in': {
      const isLateOrAbsent = decision.status !== 'present';
      return {
        cardStyle: isLateOrAbsent ? styles.feedbackGold : styles.feedbackEmerald,
        badgeStyle: isLateOrAbsent ? styles.goldBadge : styles.emeraldBadge,
        badgeTextStyle: isLateOrAbsent
          ? styles.goldBadgeText
          : styles.emeraldBadgeText,
        badgeLabel: `CHECK-IN · ${decision.status.toUpperCase()}`,
        headline:
          decision.verifiedOffline && decision.displayName
            ? decision.displayName
            : (decision.displayName ??
              'Unverified offline — will verify on sync'),
        subline: decision.verifiedOffline
          ? `Adjusted time: ${decision.adjustedScannedAt}`
          : `Unverified offline — will verify on sync (${decision.adjustedScannedAt})`,
      };
    }
    case 'accepted_check_out':
      return {
        cardStyle: styles.feedbackBlue,
        badgeStyle: styles.blueBadge,
        badgeTextStyle: styles.blueBadgeText,
        badgeLabel: 'CHECK-OUT',
        headline:
          decision.verifiedOffline && decision.displayName
            ? decision.displayName
            : (decision.displayName ??
              'Unverified offline — will verify on sync'),
        subline: decision.verifiedOffline
          ? `Adjusted time: ${decision.adjustedScannedAt}`
          : `Unverified offline — will verify on sync (${decision.adjustedScannedAt})`,
      };
    case 'cooldown_suppressed':
      return {
        cardStyle: styles.feedbackGold,
        badgeStyle: styles.goldBadge,
        badgeTextStyle: styles.goldBadgeText,
        badgeLabel: `COOLDOWN ACTIVE — wait ${decision.retryAfterSecs}s`,
        headline: decision.displayName ?? decision.profileId,
        subline: `Last accepted: ${decision.lastAcceptedAt}`,
      };
    case 'rejected_tampered':
    case 'rejected_format':
    case 'cache_missing':
    case 'clock_offset_invalid':
      return {
        cardStyle: styles.feedbackCrimson,
        badgeStyle: styles.crimsonBadge,
        badgeTextStyle: styles.crimsonBadgeText,
        badgeLabel:
          decision.outcome === 'cache_missing'
            ? 'CACHE MISSING'
            : decision.outcome === 'clock_offset_invalid'
              ? 'CLOCK OFFSET INVALID'
              : decision.outcome === 'rejected_tampered'
                ? 'REJECTED · TAMPERED QR'
                : 'REJECTED · INVALID QR',
        headline: decision.reason,
        subline: null,
      };
  }
}

export function OfficerQrScannerView({
  event,
  eventId,
  cache,
  rosterCount,
  pendingCount,
  scans,
  rejectedScans,
  lastScanResult,
  lastSyncSummary,
  busy,
  errorMessage,
  syncOnly = false,
  onBack,
  onBootstrap,
  onScan,
  onSyncPending,
  renderCameraSlot,
}: OfficerQrScannerViewProps) {
  const [qrInput, setQrInput] = useState('');
  const isSyncOnly = syncOnly || event?.status === 'completed';

  const submitToken = async (token: string) => {
    if (busy || isSyncOnly) {
      return;
    }
    const trimmed = token.trim();
    if (trimmed.length === 0) {
      return;
    }
    const handled = await onScan(trimmed);
    if (handled !== false) {
      setQrInput((current) => (current.trim() === trimmed ? '' : current));
    }
  };

  const title = event?.title ?? cache?.title ?? `Event ${eventId.slice(0, 8)}`;
  const feedback = lastScanResult
    ? describeDecision(lastScanResult.decision)
    : null;
  const rejectedLocalScans =
    rejectedScans ?? scans.filter((scan) => scan.syncState === 'rejected');
  const recentScans = [...scans]
    .sort((a, b) => {
      const timeDiff =
        Date.parse(b.adjustedScannedAt) - Date.parse(a.adjustedScannedAt);
      if (Number.isFinite(timeDiff) && timeDiff !== 0) {
        return timeDiff;
      }
      return b.clientScanId.localeCompare(a.clientScanId);
    })
    .slice(0, 10);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      testID="officer-qr-scanner-view"
    >
      <View style={styles.headerRow}>
        <Pressable
          style={styles.secondaryButton}
          onPress={onBack}
          testID="scanner-back-button"
        >
          <Text style={styles.secondaryButtonText}>Back</Text>
        </Pressable>
        <View style={styles.headerTextCol}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.headerSubtitle}>Offline QR Scanner</Text>
        </View>
      </View>

      {errorMessage ? (
        <View style={styles.errorBanner} testID="scanner-error-banner">
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      <View style={styles.card} testID="scanner-cache-card">
        <View style={styles.cacheHeaderRow}>
          <Text style={styles.sectionHeading}>Pre-Event Offline Cache</Text>
          <View
            style={[
              styles.statusPill,
              cache ? styles.emeraldBadge : styles.goldBadge,
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                cache ? styles.emeraldBadgeText : styles.goldBadgeText,
              ]}
            >
              {cache ? 'Synced' : 'Not synced'}
            </Text>
          </View>
        </View>

        <View style={styles.cacheMetricsRow}>
          <Text style={styles.metricText} testID="scanner-clock-offset">
            {cache
              ? `Clock offset: ${cache.clockOffsetMs} ms`
              : 'Clock offset: —'}
          </Text>
          <Text style={styles.metricText} testID="scanner-roster-count">
            {`Roster cached: ${rosterCount}`}
          </Text>
        </View>

        {!isSyncOnly ? (
          <Pressable
            style={[styles.primaryButton, busy && styles.buttonDisabled]}
            onPress={() => void onBootstrap()}
            disabled={busy}
            testID="scanner-bootstrap-button"
          >
            <Text style={styles.primaryButtonText}>
              {busy ? 'Working...' : 'Sync Pre-Event Cache'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {feedback ? (
        <View
          style={[styles.feedbackCard, feedback.cardStyle]}
          testID="scanner-feedback-card"
        >
          <View style={[styles.statusPill, feedback.badgeStyle]}>
            <Text style={[styles.statusPillText, feedback.badgeTextStyle]}>
              {feedback.badgeLabel}
            </Text>
          </View>
          <Text style={styles.feedbackHeadline}>{feedback.headline}</Text>
          {feedback.subline ? (
            <Text style={styles.feedbackSubline}>{feedback.subline}</Text>
          ) : null}
        </View>
      ) : !isSyncOnly ? (
        <View style={styles.card} testID="scanner-feedback-card">
          <Text style={styles.mutedText}>
            Ready to scan permanent student QR tokens (v1.&lt;profile_id&gt;.&lt;hmac&gt;).
          </Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionHeading}>
          {isSyncOnly ? 'QR Scanning Closed' : 'Scan Student QR'}
        </Text>
        {isSyncOnly ? (
          <Text style={styles.mutedText} testID="scanner-sync-only-note">
            Event completed — new QR scanning is disabled. Sync pending offline scans below.
          </Text>
        ) : (
          <>
            {renderCameraSlot
              ? renderCameraSlot((token) => void submitToken(token))
              : null}

            <View style={styles.scanRow}>
              <TextInput
                style={styles.scanInput}
                value={qrInput}
                onChangeText={setQrInput}
                placeholder="v1.<profile_id>.<hmac>"
                placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                autoCapitalize="none"
                autoCorrect={false}
                testID="scanner-qr-input"
              />
              <Pressable
                style={[styles.primaryButton, busy && styles.buttonDisabled]}
                onPress={() => void submitToken(qrInput)}
                disabled={busy}
                testID="scanner-submit-button"
              >
                <Text style={styles.primaryButtonText}>Scan QR</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.cacheHeaderRow}>
          <Text style={styles.sectionHeading}>Offline Queue & Sync</Text>
          <View style={styles.pendingPill}>
            <Text style={styles.pendingPillText} testID="scanner-pending-count">
              {`Pending: ${pendingCount}`}
            </Text>
          </View>
        </View>

        <Pressable
          style={[
            styles.secondaryButton,
            (busy || pendingCount === 0) && styles.buttonDisabled,
          ]}
          onPress={() => void onSyncPending()}
          disabled={busy || pendingCount === 0}
          testID="scanner-sync-button"
        >
          <Text style={styles.secondaryButtonText}>Sync Pending Scans</Text>
        </Pressable>

        {lastSyncSummary ? (
          <View style={styles.summaryBox} testID="scanner-sync-summary">
            <Text style={styles.metricText}>
              {`Accepted: ${lastSyncSummary.acceptedCount} | Duplicate: ${lastSyncSummary.duplicateCount} | Rejected: ${lastSyncSummary.rejectedCount} | Skew flagged: ${lastSyncSummary.skewFlaggedCount}`}
            </Text>
            {lastSyncSummary.invalidOffsetScans.length > 0 ? (
              <Text
                style={styles.warningText}
                testID="scanner-invalid-offset-warning"
              >
                {`Skipped (invalid clock offset): ${lastSyncSummary.invalidOffsetScans.length} — re-syncing again will not repair stored invalid-offset scans.`}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.listSection} testID="scanner-rejected-list">
          {rejectedLocalScans.length > 0 ? (
            <>
              <Text style={styles.rejectedHeading}>Rejected Scans</Text>
              {rejectedLocalScans.map((scan) => (
                <View
                  key={scan.clientScanId}
                  style={styles.rejectedRow}
                  testID={`scanner-rejected-row-${scan.clientScanId}`}
                >
                  <Text style={styles.rejectedTitle}>
                    {`${scan.displayName ?? scan.studentProfileId} (${scan.rejectionReason ?? 'rejected'})`}
                  </Text>
                  {scan.rejectionMessage ? (
                    <Text style={styles.rejectedMessage}>
                      {scan.rejectionMessage}
                    </Text>
                  ) : null}
                </View>
              ))}
            </>
          ) : lastSyncSummary && lastSyncSummary.rejectedScans.length > 0 ? (
            <>
              <Text style={styles.rejectedHeading}>Rejected Scans</Text>
              {lastSyncSummary.rejectedScans.map((item) => (
                <View key={item.clientScanId} style={styles.rejectedRow}>
                  <Text style={styles.rejectedTitle}>{item.reason}</Text>
                  <Text style={styles.rejectedMessage}>{item.message}</Text>
                </View>
              ))}
            </>
          ) : null}

          {recentScans.length > 0 ? (
            <View style={styles.recentScansBox}>
              <Text style={styles.subHeading}>Recent Local Scans</Text>
              {recentScans.map((scan) => (
                <View
                  key={scan.clientScanId}
                  style={styles.scanRowItem}
                  testID={`scanner-scan-row-${scan.clientScanId}`}
                >
                  <Text style={styles.scanRowTitle}>
                    {`${scan.displayName ?? scan.studentProfileId} · ${scan.scanKind.toUpperCase()}`}
                  </Text>
                  <Text style={styles.scanRowMeta}>
                    {`${scan.syncState.toUpperCase()} · ${scan.adjustedScannedAt}`}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.mutedText}>No local scans recorded yet.</Text>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: CCS_CREST_SPACING.xl,
    paddingBottom: CCS_CREST_SPACING.xxl,
    gap: CCS_CREST_SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  headerTextCol: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
  },
  cacheHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  cacheMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  subHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkSecondary,
  },
  metricText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.sm,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: CCS_CREST_SPACING.xs,
    alignSelf: 'flex-start',
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emeraldBadge: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderColor: CCS_CREST_COLORS.presentEmerald,
  },
  emeraldBadgeText: {
    color: CCS_CREST_COLORS.presentEmerald,
  },
  blueBadge: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.circuitBorder,
  },
  blueBadgeText: {
    color: CCS_CREST_COLORS.circuitBlue,
  },
  goldBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderColor: CCS_CREST_COLORS.laurelGoldBorder,
  },
  goldBadgeText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
  },
  crimsonBadge: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimson,
  },
  crimsonBadgeText: {
    color: CCS_CREST_COLORS.absentCrimson,
  },
  feedbackCard: {
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 2,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
  },
  feedbackEmerald: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderColor: CCS_CREST_COLORS.presentEmerald,
  },
  feedbackBlue: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.circuitBlue,
  },
  feedbackGold: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderColor: CCS_CREST_COLORS.laurelGold,
  },
  feedbackCrimson: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimson,
  },
  feedbackHeadline: {
    fontSize: 22,
    fontWeight: '800',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  feedbackSubline: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
    fontVariant: ['tabular-nums'],
  },
  scanRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
    alignItems: 'center',
  },
  scanInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
    fontSize: 14,
    color: CCS_CREST_COLORS.inkPrimary,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
  },
  pendingPill: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  pendingPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
    fontVariant: ['tabular-nums'],
  },
  summaryBox: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.sm,
    gap: CCS_CREST_SPACING.xs,
  },
  warningText: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.absentCrimson,
  },
  listSection: {
    gap: CCS_CREST_SPACING.sm,
  },
  rejectedHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.absentCrimson,
  },
  rejectedRow: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimson,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.sm,
    gap: 2,
  },
  rejectedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.absentCrimson,
  },
  rejectedMessage: {
    fontSize: 12,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  recentScansBox: {
    gap: CCS_CREST_SPACING.xs,
  },
  scanRowItem: {
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
    paddingTop: CCS_CREST_SPACING.xs,
  },
  scanRowTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  scanRowMeta: {
    fontSize: 12,
    color: CCS_CREST_COLORS.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimson,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  errorBannerText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
  },
  mutedText: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkMuted,
    lineHeight: 19,
  },
});
