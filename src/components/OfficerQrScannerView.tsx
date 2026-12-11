// shortcut: QR barcode scanning uses an injectable cameraScanSlot / manual QR token input without installing the native expo-camera plugin yet; wire expo-camera config plugin and permissions in spec-08-qa-security-release.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BackIcon, RefreshIcon, ScanIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import { buildRefreshControl } from './UiPrimitives';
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
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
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
  refreshing?: boolean;
  onRefresh?: () => void;
  errorMessage: string | null;
  syncOnly?: boolean;
  onBack: () => void;
  onBootstrap: () => Promise<void> | void;
  onScan: (rawQrToken: string) => Promise<boolean | void> | boolean | void;
  onSyncPending: () => Promise<void> | void;
  renderCameraSlot?: (
    onScanned: (token: string) => void,
    busy: boolean
  ) => ReactNode;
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
  refreshing = false,
  onRefresh,
  errorMessage,
  syncOnly = false,
  onBack,
  onBootstrap,
  onScan,
  onSyncPending,
  renderCameraSlot,
}: OfficerQrScannerViewProps) {
  const [qrInput, setQrInput] = useState('');
  const beamAnim = useRef(new Animated.Value(0.45)).current;
  const isSyncOnly = syncOnly || event?.status === 'completed';

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(beamAnim, {
          toValue: 1,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(beamAnim, {
          toValue: 0.4,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [beamAnim]);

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
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={buildRefreshControl(refreshing, onRefresh, true)}
      testID="officer-qr-scanner-view"
    >
      <View style={styles.innerColumn}>
        <View style={styles.headerRow}>
          <AnimatedPressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.secondaryButtonPressed,
            ]}
            onPress={onBack}
            accessibilityRole="button"
            testID="scanner-back-button"
          >
            <View style={styles.buttonInlineRow}>
              <BackIcon size={15} color={CCS_CREST_COLORS.darkInk} />
              <Text style={styles.secondaryButtonText}>Back</Text>
            </View>
          </AnimatedPressable>
          <View style={styles.headerTextCol}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.headerSubtitle}>Offline QR Scanner</Text>
          </View>
        </View>

        {errorMessage ? (
          <View
            style={styles.errorBanner}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="scanner-error-banner"
          >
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
            <Text style={styles.monoMetricText} testID="scanner-clock-offset">
              {cache
                ? `Clock offset: ${cache.clockOffsetMs} ms`
                : 'Clock offset: —'}
            </Text>
            <Text style={styles.metricText} testID="scanner-roster-count">
              {`Roster cached: ${rosterCount}`}
            </Text>
          </View>

          {!isSyncOnly ? (
            <AnimatedPressable
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
                busy && styles.buttonDisabled,
              ]}
              onPress={() => void onBootstrap()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              testID="scanner-bootstrap-button"
            >
              <View style={styles.buttonInlineRow}>
                <RefreshIcon size={15} color={CCS_CREST_COLORS.paperWhite} />
                <Text style={styles.primaryButtonText}>
                  {busy ? 'Working...' : 'Sync Pre-Event Cache'}
                </Text>
              </View>
            </AnimatedPressable>
          ) : null}
        </View>

        {feedback ? (
          <View
            style={[styles.feedbackCard, feedback.cardStyle]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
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
          <View style={styles.readyCard} testID="scanner-feedback-card">
            <Animated.View
              style={[styles.scanBeamBar, { opacity: beamAnim }]}
              accessibilityElementsHidden
            />
            <Text style={styles.mutedText}>
              Ready to scan permanent student QR tokens (v1.&lt;profile_id&gt;.&lt;hmac&gt;).
            </Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionHeading}>
            {isSyncOnly ? 'QR Scanning Closed' : 'Scan Student QR'}
          </Text>
          {!isSyncOnly ? (
            <Text style={styles.mutedText} testID="scanner-camera-disclosure">
              Camera disclosure: Live camera access is used strictly on demand to
              read student QR attendance passes. No photos or videos are recorded
              or saved.
            </Text>
          ) : null}
          {isSyncOnly ? (
            <Text style={styles.mutedText} testID="scanner-sync-only-note">
              Event completed — new QR scanning is disabled. Sync pending offline scans below.
            </Text>
          ) : (
            <>
              {renderCameraSlot
                ? renderCameraSlot((token) => void submitToken(token), busy)
                : null}

              <Text style={styles.fieldLabel}>Student QR Token</Text>
              <View style={styles.scanRow}>
                <TextInput
                  style={styles.scanInput}
                  value={qrInput}
                  onChangeText={setQrInput}
                  placeholder="v1.<profile_id>.<hmac>"
                  placeholderTextColor={CCS_CREST_COLORS.darkInkMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  testID="scanner-qr-input"
                />
                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.primaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={() => void submitToken(qrInput)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="scanner-submit-button"
                >
                  <View style={styles.buttonInlineRow}>
                    <ScanIcon size={15} color={CCS_CREST_COLORS.paperWhite} />
                    <Text style={styles.primaryButtonText}>Scan QR</Text>
                  </View>
                </AnimatedPressable>
              </View>
            </>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.cacheHeaderRow}>
            <Text style={styles.sectionHeading}>Offline Queue & Sync</Text>
            <View style={styles.pendingPill}>
              <View style={styles.offlineDot} accessibilityElementsHidden />
              <Text style={styles.pendingPillText} testID="scanner-pending-count">
                {`Pending: ${pendingCount}`}
              </Text>
            </View>
          </View>

          <AnimatedPressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.secondaryButtonPressed,
              (busy || pendingCount === 0) && styles.buttonDisabled,
            ]}
            onPress={() => void onSyncPending()}
            disabled={busy || pendingCount === 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy || pendingCount === 0 }}
            testID="scanner-sync-button"
          >
            <View style={styles.buttonInlineRow}>
              <RefreshIcon size={15} color={CCS_CREST_COLORS.darkInk} />
              <Text style={styles.secondaryButtonText}>Sync Pending Scans</Text>
            </View>
          </AnimatedPressable>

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
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
  },
  content: {
    padding: CCS_CREST_SPACING.xl,
    paddingBottom: CCS_CREST_SIZES.floatingNavClearance,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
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
    ...CCS_CREST_TYPOGRAPHY.headline,
    color: CCS_CREST_COLORS.darkInk,
  },
  headerSubtitle: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.scannerBeam,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.auditoriumElevated,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.auditoriumBorder,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
  },
  readyCard: {
    backgroundColor: CCS_CREST_COLORS.auditoriumElevated,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1.5,
    borderColor: CCS_CREST_COLORS.scannerBeam,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
  },
  scanBeamBar: {
    height: 3,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.scannerBeam,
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
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.darkInk,
  },
  subHeading: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.darkInkMuted,
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.darkInkMuted,
  },
  metricText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.darkInkMuted,
    fontVariant: ['tabular-nums'],
  },
  monoMetricText: {
    ...CCS_CREST_TYPOGRAPHY.dataMono,
    color: CCS_CREST_COLORS.darkInk,
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  emeraldBadge: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderColor: CCS_CREST_COLORS.presentEmeraldBorder,
  },
  emeraldBadgeText: {
    color: CCS_CREST_COLORS.presentEmerald,
  },
  blueBadge: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.circuitBorder,
  },
  blueBadgeText: {
    color: CCS_CREST_COLORS.heroBlue,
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
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
  },
  crimsonBadgeText: {
    color: CCS_CREST_COLORS.absentCrimson,
  },
  feedbackCard: {
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 2,
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.sm,
  },
  feedbackEmerald: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderColor: CCS_CREST_COLORS.presentEmerald,
  },
  feedbackBlue: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.heroBlue,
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
    ...CCS_CREST_TYPOGRAPHY.dataMono,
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
    borderColor: CCS_CREST_COLORS.auditoriumBorder,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
    ...CCS_CREST_TYPOGRAPHY.dataMono,
    color: CCS_CREST_COLORS.darkInk,
    minHeight: CCS_CREST_SIZES.inputHeight,
  },
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: CCS_CREST_COLORS.scannerGoldBg,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.scannerGoldBorder,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  offlineDot: {
    width: 7,
    height: 7,
    borderRadius: 99,
    backgroundColor: CCS_CREST_COLORS.scannerGoldText,
  },
  buttonInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pendingPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: CCS_CREST_COLORS.scannerGoldText,
    fontVariant: ['tabular-nums'],
  },
  summaryBox: {
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.auditoriumBorder,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.xs,
  },
  warningText: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.scannerGoldText,
  },
  listSection: {
    gap: CCS_CREST_SPACING.sm,
  },
  rejectedHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.absentCrimsonSoft,
  },
  rejectedRow: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 0,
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
    borderTopColor: CCS_CREST_COLORS.auditoriumBorder,
    paddingTop: CCS_CREST_SPACING.sm,
  },
  scanRowTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.darkInk,
  },
  scanRowMeta: {
    fontSize: 12,
    color: CCS_CREST_COLORS.darkInkMuted,
    fontVariant: ['tabular-nums'],
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  primaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    borderColor: CCS_CREST_COLORS.auditoriumBorder,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  secondaryButtonText: {
    color: CCS_CREST_COLORS.darkInk,
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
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
    color: CCS_CREST_COLORS.darkInkMuted,
    lineHeight: 19,
  },
});
