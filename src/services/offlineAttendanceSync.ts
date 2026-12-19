import { z } from 'zod';
import {
  MAX_CLOCK_OFFSET_ABS_MS,
  MAX_SYNC_SCANS_PER_BATCH,
  computeClockOffsetMs,
  evaluateLocalScan,
  parseOpaqueQrToken,
  type EventAttendanceRules,
  type LocalScanDecision,
} from '../../shared/attendance-engine';
import {
  SyncAttendanceScansResponseSchema,
  type AttendanceRecord,
  type RejectedAttendanceScan,
  type SyncAttendanceScanInput,
  type SyncAttendanceScansRequest,
  type SyncAttendanceScansResponse,
} from '../../shared/events';
import {
  fetchEventAttendanceBootstrap,
  type EventsSupabaseClient,
} from './events';
import type {
  CachedEventAttendanceConfig,
  LocalAttendanceScanRow,
  OfflineAttendanceStore,
} from './offlineAttendanceDb';

const UuidSchema = z.string().uuid();

export interface SyncEventBootstrapParams {
  client: EventsSupabaseClient;
  store: OfflineAttendanceStore;
  eventId: string;
  nowMs?: () => number;
}

export interface SyncEventBootstrapResult {
  cache: CachedEventAttendanceConfig;
  rosterCount: number;
  clockOffsetMs: number;
}

export interface ScanStudentQrOfflineParams {
  store: OfflineAttendanceStore;
  eventId: string;
  rawQrToken: string;
  nowMs?: () => number;
  generateScanId?: () => string;
}

export type OfflineScanDecision =
  | LocalScanDecision
  | { outcome: 'cache_missing'; reason: string }
  | { outcome: 'clock_offset_invalid'; reason: string };

export type ScanStudentQrOfflineResult =
  | {
      decision: Extract<
        OfflineScanDecision,
        { outcome: 'accepted_check_in' | 'accepted_check_out' }
      >;
      queuedScan: LocalAttendanceScanRow;
      pendingCount: number;
    }
  | {
      decision: Exclude<
        OfflineScanDecision,
        { outcome: 'accepted_check_in' | 'accepted_check_out' }
      >;
      queuedScan: null;
      pendingCount: number;
    };

export type UploadAttendanceScanBatchFn = (
  request: SyncAttendanceScansRequest
) => Promise<SyncAttendanceScansResponse>;

export interface FlushPendingScansParams {
  store: OfflineAttendanceStore;
  eventId: string;
  uploadBatch: UploadAttendanceScanBatchFn;
  nowMs?: () => number;
  batchSize?: number;
  maxBatches?: number;
}

export interface InvalidOffsetScanSummary {
  clientScanId: string;
  clockOffsetMs: number;
  message: string;
}

export interface FlushPendingScansResult {
  batchesUploaded: number;
  acceptedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  skewFlaggedCount: number;
  remainingPendingCount: number;
  rejectedScans: RejectedAttendanceScan[];
  invalidOffsetScans: InvalidOffsetScanSummary[];
  reconciledRecords: AttendanceRecord[];
}

interface CryptoLike {
  randomUUID?: () => string;
  getRandomValues?: (array: Uint8Array) => Uint8Array;
}

function generateUuidV4(): string {
  const cryptoApi = (globalThis as { crypto?: CryptoLike }).crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID().toLowerCase();
  }

  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  throw new Error(
    'Cryptographically secure random generator is required to create client_scan_id UUIDs.'
  );
}

function isValidClockOffsetMs(clockOffsetMs: number): boolean {
  return (
    Number.isSafeInteger(clockOffsetMs) &&
    Math.abs(clockOffsetMs) <= MAX_CLOCK_OFFSET_ABS_MS
  );
}

function toEventAttendanceRules(
  cache: CachedEventAttendanceConfig
): EventAttendanceRules {
  return {
    eventId: cache.eventId,
    startsAt: cache.startsAt,
    endsAt: cache.endsAt,
    onTimeGraceMins: cache.onTimeGraceMins,
    lateWindowMins: cache.lateWindowMins,
    cooldownSecs: cache.cooldownSecs,
    autoCheckoutMins: cache.autoCheckoutMins,
  };
}

export async function syncEventBootstrapToOfflineCache(
  params: SyncEventBootstrapParams
): Promise<SyncEventBootstrapResult> {
  const readNowMs = params.nowMs ?? Date.now;
  const parsedEventId = UuidSchema.parse(params.eventId).toLowerCase();
  const writeGeneration = params.store.getWriteGeneration();

  const t0 = readNowMs();
  const bootstrap = await fetchEventAttendanceBootstrap(
    params.client,
    parsedEventId
  );
  const t1 = readNowMs();

  const deviceMidMs = Math.round((t0 + t1) / 2);
  const serverNowMs = Date.parse(bootstrap.serverNow);
  const clockOffsetMs = computeClockOffsetMs(serverNowMs, deviceMidMs);
  if (!isValidClockOffsetMs(clockOffsetMs)) {
    await params.store.markEventCalibrationInvalid(
      parsedEventId,
      writeGeneration
    );
    throw new Error(
      'Device clock offset exceeds allowed bounds. Correct your device date and time before syncing offline attendance.'
    );
  }
  const syncedAt = new Date(t1).toISOString();

  const cache: CachedEventAttendanceConfig = {
    eventId: bootstrap.event.id.toLowerCase(),
    organizationId: bootstrap.event.organization_id.toLowerCase(),
    title: bootstrap.event.title,
    startsAt: bootstrap.event.starts_at,
    endsAt: bootstrap.event.ends_at,
    onTimeGraceMins: bootstrap.event.on_time_grace_mins,
    lateWindowMins: bootstrap.event.late_window_mins,
    cooldownSecs: bootstrap.event.cooldown_secs,
    autoCheckoutMins: bootstrap.event.auto_checkout_mins,
    clockOffsetMs,
    serverNowAtSync: bootstrap.serverNow,
    syncedAt,
    calibrationValid: true,
  };

  await params.store.saveEventBootstrapCache(
    cache,
    bootstrap.roster,
    writeGeneration
  );

  return {
    cache,
    rosterCount: bootstrap.roster.length,
    clockOffsetMs,
  };
}

export async function scanStudentQrOffline(
  params: ScanStudentQrOfflineParams
): Promise<ScanStudentQrOfflineResult> {
  const normalizedEventId = UuidSchema.parse(params.eventId).toLowerCase();
  const parsedToken = parseOpaqueQrToken(params.rawQrToken);

  return params.store.withSerializedTransaction(async (tx) => {
    const cache = await tx.getEventCache(normalizedEventId);

    if (cache === null) {
      const pendingCount = await tx.countPendingScans(normalizedEventId);
      return {
        decision: {
          outcome: 'cache_missing',
          reason:
            'Event attendance cache is not synced yet. Connect online to download the event roster and clock offset.',
        },
        queuedScan: null,
        pendingCount,
      };
    }

    if (!cache.calibrationValid || !isValidClockOffsetMs(cache.clockOffsetMs)) {
      const pendingCount = await tx.countPendingScans(cache.eventId);
      return {
        decision: {
          outcome: 'clock_offset_invalid',
          reason:
            'Cached device clock offset is invalid or needs recalibration. Correct your device clock and re-sync the pre-event cache.',
        },
        queuedScan: null,
        pendingCount,
      };
    }

    const deviceNowMs = (params.nowMs ?? Date.now)();
    const rules = toEventAttendanceRules(cache);

    if (!parsedToken.valid) {
      const decision = evaluateLocalScan({
        rules,
        rawQrToken: params.rawQrToken,
        deviceNowMs,
        clockOffsetMs: cache.clockOffsetMs,
        rosterByProfileId: new Map(),
        lastAcceptedAt: null,
      }) as Exclude<
        OfflineScanDecision,
        { outcome: 'accepted_check_in' | 'accepted_check_out' }
      >;
      const pendingCount = await tx.countPendingScans(cache.eventId);
      return {
        decision,
        queuedScan: null,
        pendingCount,
      };
    }

    const rosterEntry = await tx.getRosterEntry(
      cache.eventId,
      parsedToken.profileId
    );
    const lastAcceptedAt = await tx.getLastAcceptedScanAt(
      cache.eventId,
      parsedToken.profileId
    );

    const rosterByProfileId = rosterEntry
      ? new Map([[parsedToken.profileId, rosterEntry]])
      : new Map();

    const decision = evaluateLocalScan({
      rules,
      rawQrToken: params.rawQrToken,
      deviceNowMs,
      clockOffsetMs: cache.clockOffsetMs,
      rosterByProfileId,
      lastAcceptedAt,
    });

    if (
      decision.outcome !== 'accepted_check_in' &&
      decision.outcome !== 'accepted_check_out'
    ) {
      const pendingCount = await tx.countPendingScans(cache.eventId);
      return {
        decision,
        queuedScan: null,
        pendingCount,
      };
    }

    const clientScanId = UuidSchema.parse(
      (params.generateScanId ?? generateUuidV4)()
    ).toLowerCase();

    const queuedScan = await tx.enqueueScan({
      clientScanId,
      eventId: cache.eventId,
      studentProfileId: decision.profileId,
      qrToken: parsedToken.normalizedToken,
      adjustedScannedAt: decision.adjustedScannedAt,
      clockOffsetMs: cache.clockOffsetMs,
      scanKind:
        decision.outcome === 'accepted_check_in' ? 'check_in' : 'check_out',
      provisionalStatus:
        decision.outcome === 'accepted_check_in' ? decision.status : null,
      verifiedOffline: decision.verifiedOffline,
      displayName: decision.displayName,
      createdAt: new Date(deviceNowMs).toISOString(),
    });

    const pendingCount = await tx.countPendingScans(cache.eventId);

    return {
      decision,
      queuedScan,
      pendingCount,
    };
  });
}

export async function flushPendingScansForEvent(
  params: FlushPendingScansParams
): Promise<FlushPendingScansResult> {
  const normalizedEventId = UuidSchema.parse(params.eventId).toLowerCase();
  const readNowMs = params.nowMs ?? Date.now;
  const writeGeneration = params.store.getWriteGeneration();

  const effectiveBatchSize =
    params.batchSize !== undefined &&
    Number.isInteger(params.batchSize) &&
    params.batchSize > 0
      ? Math.min(params.batchSize, MAX_SYNC_SCANS_PER_BATCH)
      : MAX_SYNC_SCANS_PER_BATCH;

  const initialPendingCount =
    await params.store.countPendingScans(normalizedEventId);
  const maxUploadBatches =
    params.maxBatches !== undefined &&
    Number.isInteger(params.maxBatches) &&
    params.maxBatches > 0
      ? params.maxBatches
      : Number.POSITIVE_INFINITY;
  const maxLoopIterations = Math.max(
    20,
    Math.ceil(initialPendingCount / effectiveBatchSize) + 5
  ) + (Number.isFinite(maxUploadBatches) ? maxUploadBatches : 0);

  let batchesUploaded = 0;
  let acceptedCount = 0;
  let duplicateCount = 0;
  let rejectedCount = 0;
  let skewFlaggedCount = 0;
  let pendingOffset = 0;
  const seenInvalidIds = new Set<string>();
  const rejectedScans: RejectedAttendanceScan[] = [];
  const invalidOffsetScans: InvalidOffsetScanSummary[] = [];
  const reconciledByStudentId = new Map<string, AttendanceRecord>();

  let hitLoopGuard = true;
  for (
    let iteration = 0;
    iteration < maxLoopIterations && batchesUploaded < maxUploadBatches;
    iteration += 1
  ) {
    const pendingChunk = await params.store.listPendingScans(
      normalizedEventId,
      effectiveBatchSize,
      pendingOffset
    );
    if (pendingChunk.length === 0) {
      hitLoopGuard = false;
      break;
    }

    const uploadableChunk: LocalAttendanceScanRow[] = [];
    const unrecoverableRejections: RejectedAttendanceScan[] = [];
    for (const row of pendingChunk) {
      const scanIdKey = row.clientScanId.toLowerCase();
      if (row.qrToken === '') {
        // Encrypted token is unrecoverable (device key lost): reject locally
        // instead of uploading garbage or wedging the whole flush.
        unrecoverableRejections.push({
          clientScanId: row.clientScanId,
          reason: 'invalid_qr_format',
          message:
            'Stored QR token could not be recovered on this device; please rescan.',
        });
        continue;
      }
      if (seenInvalidIds.has(scanIdKey)) {
        pendingOffset += 1;
        continue;
      }
      if (!isValidClockOffsetMs(row.clockOffsetMs)) {
        seenInvalidIds.add(scanIdKey);
        invalidOffsetScans.push({
          clientScanId: row.clientScanId,
          clockOffsetMs: row.clockOffsetMs,
          message: `Queued scan ${row.clientScanId} has out-of-range clockOffsetMs (${row.clockOffsetMs}).`,
        });
        pendingOffset += 1;
        continue;
      }
      uploadableChunk.push(row);
    }

    if (unrecoverableRejections.length > 0) {
      const localOutcome = await params.store.applySyncBatchOutcome(
        normalizedEventId,
        {
          acknowledgedClientScanIds: [],
          rejections: unrecoverableRejections,
          syncedAtIso: new Date(readNowMs()).toISOString(),
        },
        writeGeneration
      );
      rejectedCount += localOutcome.rejectedCount;
      rejectedScans.push(...unrecoverableRejections);
    }

    if (uploadableChunk.length === 0) {
      continue;
    }

    const scans: SyncAttendanceScanInput[] = uploadableChunk.map((row) => ({
      clientScanId: row.clientScanId,
      qrToken: row.qrToken,
      adjustedScannedAt: row.adjustedScannedAt,
      clockOffsetMs: row.clockOffsetMs,
    }));

    const rawResponse = await params.uploadBatch({
      eventId: normalizedEventId,
      scans,
    });
    const response = SyncAttendanceScansResponseSchema.parse(rawResponse);
    if (response.eventId.toLowerCase() !== normalizedEventId) {
      throw new Error(
        'Attendance sync response eventId disagreed with requested eventId.'
      );
    }

    const submittedIds = new Set(
      uploadableChunk.map((row) => row.clientScanId.toLowerCase())
    );
    const chunkRejections = response.rejectedScans.filter((item) =>
      submittedIds.has(item.clientScanId.toLowerCase())
    );
    const rejectedIdSet = new Set(
      chunkRejections.map((item) => item.clientScanId.toLowerCase())
    );
    if (
      chunkRejections.length !== response.rejectedScans.length ||
      rejectedIdSet.size !== response.rejectedScans.length
    ) {
      throw new Error(
        'Attendance sync response contained duplicate or unrecognized rejected scan IDs.'
      );
    }
    if (
      response.acceptedCount +
        response.duplicateCount +
        response.rejectedCount !==
      uploadableChunk.length
    ) {
      throw new Error(
        'Attendance sync response counts did not account for every scan in the uploaded batch.'
      );
    }

    const acknowledgedClientScanIds = uploadableChunk
      .map((row) => row.clientScanId.toLowerCase())
      .filter((id) => !rejectedIdSet.has(id));

    const syncedAtIso = new Date(readNowMs()).toISOString();
    const outcome = await params.store.applySyncBatchOutcome(
      normalizedEventId,
      {
        acknowledgedClientScanIds,
        rejections: chunkRejections,
        syncedAtIso,
      },
      writeGeneration
    );

    if (outcome.syncedCount + outcome.rejectedCount === 0) {
      throw new Error(
        'SQLite pending scan state failed to advance after batch upload.'
      );
    }

    batchesUploaded += 1;
    acceptedCount += response.acceptedCount;
    duplicateCount += response.duplicateCount;
    rejectedCount += response.rejectedCount;
    skewFlaggedCount += response.skewFlaggedCount;
    rejectedScans.push(...response.rejectedScans);

    for (const record of response.reconciledRecords) {
      if (record.student_profile_id) {
        reconciledByStudentId.set(
          record.student_profile_id.toLowerCase(),
          record
        );
      }
    }
  }

  const remainingPendingCount =
    await params.store.countPendingScans(normalizedEventId);
  if (hitLoopGuard && remainingPendingCount > seenInvalidIds.size) {
    throw new Error(
      'Attendance sync aborted after exceeding maximum batch iteration guard.'
    );
  }

  return {
    batchesUploaded,
    acceptedCount,
    duplicateCount,
    rejectedCount,
    skewFlaggedCount,
    remainingPendingCount,
    rejectedScans,
    invalidOffsetScans,
    reconciledRecords: Array.from(reconciledByStudentId.values()),
  };
}
