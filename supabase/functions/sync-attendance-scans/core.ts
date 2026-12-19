import {
  isSuspiciousClockSkew,
  MAX_CLOCK_OFFSET_ABS_MS,
  MAX_SYNC_BODY_BYTES,
  MAX_SYNC_SCANS_PER_BATCH,
  parseOpaqueQrToken,
  type EventModality,
  type EventStatus,
} from '../_shared/attendance-engine';
import {
  authenticateEdgeRequest,
  readStreamWithLimit,
  resolveExpectedJwtIssuer,
  resolveSupabaseRuntimeEnv,
  validateJwtClaims,
  type EdgeSessionVerifier,
  type JwtClaimValidationResult,
  type SupabaseEdgeRuntimeEnv,
} from '../_shared/edge-auth';
import {
  constantTimeEqual,
  createHmacKey,
  signHmacHex,
} from '../_shared/gmetrix-crypto';

export {
  MAX_SYNC_BODY_BYTES,
  MAX_SYNC_SCANS_PER_BATCH,
  resolveExpectedJwtIssuer,
  resolveSupabaseRuntimeEnv,
  validateJwtClaims,
  type JwtClaimValidationResult,
  type SupabaseEdgeRuntimeEnv,
};

export const VAULT_SECRET_CACHE_TTL_MS = 60_000;

const MIN_SECRET_BYTES = 16;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_OFFSET_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface EventSyncAuthContext {
  callerRole: 'student' | 'officer' | 'admin' | null;
  callerActive: boolean;
  eventExists: boolean;
  eventActive: boolean;
  eventModality: EventModality | null;
  eventStatus?: EventStatus | null;
  isHostOrgOfficer: boolean;
}

export interface SyncDbScanEntry {
  client_scan_id: string;
  student_profile_id: string;
  qr_token: string;
  adjusted_scanned_at: string;
  clock_offset_ms: number;
  skew_flagged: boolean;
}

export interface CommitAttendanceScanBatchInput {
  eventId: string;
  officerId: string;
  scans: SyncDbScanEntry[];
  nowIso: string;
}

export type RejectedScanReason =
  | 'invalid_qr_format'
  | 'invalid_qr_signature'
  | 'inactive_or_missing_profile'
  | 'token_mismatch'
  | 'client_scan_id_conflict'
  | 'clock_skew_rejected'
  | 'outside_event_window';

export interface RejectedAttendanceScanItem {
  clientScanId: string;
  reason: RejectedScanReason;
  message: string;
}

export interface ReconciledAttendanceRecordRow {
  id: string;
  event_id: string;
  student_profile_id: string;
  checked_in_at: string;
  checked_out_at: string | null;
  checkout_source: 'scan' | 'auto' | null;
  status: 'present' | 'late' | 'absent';
}

export interface CommitAttendanceScanBatchResult {
  acceptedCount: number;
  duplicateCount: number;
  skewFlaggedCount: number;
  rejectedScans: RejectedAttendanceScanItem[];
  reconciledRecords: ReconciledAttendanceRecordRow[];
}

export interface SyncAttendanceScansDeps {
  supabaseUrl: string;
  expectedJwtIssuer?: string;
  allowedOrigins: readonly string[];
  verifyUser: (accessToken: string) => Promise<{ id: string; email?: string } | null>;
  verifyActiveSession?: EdgeSessionVerifier;
  loadAuthorizationContext: (
    userId: string,
    eventId: string
  ) => Promise<EventSyncAuthContext>;
  loadQrSecret: () => Promise<string | null>;
  commitScanBatch: (
    input: CommitAttendanceScanBatchInput
  ) => Promise<CommitAttendanceScanBatchResult>;
  nowSeconds?: () => number;
  nowMs?: () => number;
}

export interface RpcResponseLike {
  data: unknown;
  error: { message?: string } | null;
}

export interface RpcCallerLike {
  rpc(fn: string, params?: Record<string, unknown>): PromiseLike<RpcResponseLike>;
}

export interface QrSecretResolverOptions {
  readEnv: (key: string) => string | undefined;
  fetchQrSecret: () => Promise<{ qrHmacSecret?: string | null } | null>;
  cacheTtlMs?: number;
  nowMs?: () => number;
}

interface ValidatedSyncScanInput {
  clientScanId: string;
  qrToken: string;
  adjustedScannedAt: string;
  clockOffsetMs: number;
}

type ParsedSyncRequestBody =
  | { ok: true; eventId: string; scans: ValidatedSyncScanInput[] }
  | { ok: false; status: 400 | 413; message: string };

function isValidSecret(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    textEncoder.encode(value.trim()).byteLength >= MIN_SECRET_BYTES
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const match = ISO_OFFSET_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);
  const second = match[6] ? Number.parseInt(match[6], 10) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  const offset = match[7];
  if (offset !== 'Z') {
    const offsetHours = Number.parseInt(offset.slice(1, 3), 10);
    const offsetMinutes = Number.parseInt(offset.slice(4, 6), 10);
    if (offsetHours > 15 || offsetMinutes > 59) {
      return false;
    }
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

function hasOnlyKeys(obj: Record<string, unknown>, allowed: readonly string[]): boolean {
  const allowedSet = new Set(allowed);
  return Object.keys(obj).every((key) => allowedSet.has(key));
}

export function createQrSecretResolver(
  options: QrSecretResolverOptions
): () => Promise<string | null> {
  const ttlMs = options.cacheTtlMs ?? VAULT_SECRET_CACHE_TTL_MS;
  const nowMs = options.nowMs ?? Date.now;
  let cached: { value: string; expiresAt: number } | null = null;

  return async (): Promise<string | null> => {
    const envSecret = options.readEnv('QR_HMAC_SECRET')?.trim();
    if (envSecret !== undefined && envSecret.length > 0) {
      return isValidSecret(envSecret) ? envSecret : null;
    }

    const now = nowMs();
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const vaultRes = await options.fetchQrSecret();
    const fetched = vaultRes?.qrHmacSecret?.trim() ?? '';
    if (!isValidSecret(fetched)) {
      return null;
    }

    cached = { value: fetched, expiresAt: now + ttlMs };
    return fetched;
  };
}

export function createSyncRpcDatabaseAdapter(rpcClient: RpcCallerLike) {
  return {
    fetchQrSecret: async (): Promise<{ qrHmacSecret?: string | null } | null> => {
      const { data, error } = await rpcClient.rpc('get_attendance_qr_secret');
      if (error || !isPlainObject(data)) {
        return null;
      }
      return data as { qrHmacSecret?: string | null };
    },

    commitScanBatch: async (
      input: CommitAttendanceScanBatchInput
    ): Promise<CommitAttendanceScanBatchResult> => {
      const { data, error } = await rpcClient.rpc('sync_attendance_scans_batch', {
        p_event_id: input.eventId,
        p_officer_id: input.officerId,
        p_scans: input.scans,
        p_now: input.nowIso,
      });

      if (error || !isPlainObject(data)) {
        throw new Error(error?.message ?? 'Failed to sync attendance scan batch.');
      }

      if (
        typeof data.acceptedCount !== 'number' ||
        typeof data.duplicateCount !== 'number' ||
        typeof data.skewFlaggedCount !== 'number' ||
        !Array.isArray(data.rejectedScans) ||
        !Array.isArray(data.reconciledRecords)
      ) {
        throw new Error('Unexpected sync_attendance_scans_batch RPC payload.');
      }

      return {
        acceptedCount: data.acceptedCount,
        duplicateCount: data.duplicateCount,
        skewFlaggedCount: data.skewFlaggedCount,
        rejectedScans: data.rejectedScans as RejectedAttendanceScanItem[],
        reconciledRecords: data.reconciledRecords as ReconciledAttendanceRecordRow[],
      };
    },
  };
}

async function parseSyncRequestBody(req: Request): Promise<ParsedSyncRequestBody> {
  let rawText: string;
  if (req.body !== null && typeof req.body.getReader === 'function') {
    const bodyResult = await readStreamWithLimit(
      req.body,
      MAX_SYNC_BODY_BYTES,
      'Attendance sync payload exceeds the 256 KiB limit.',
      'Malformed JSON request body.'
    );
    if (!bodyResult.ok) {
      return bodyResult;
    }
    rawText = textDecoder.decode(bodyResult.bytes);
  } else {
    try {
      rawText = await req.text();
    } catch {
      return { ok: false, status: 400, message: 'Malformed JSON request body.' };
    }
    if (textEncoder.encode(rawText).byteLength > MAX_SYNC_BODY_BYTES) {
      return {
        ok: false,
        status: 413,
        message: 'Attendance sync payload exceeds the 256 KiB limit.',
      };
    }
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return { ok: false, status: 400, message: 'Malformed JSON request body.' };
  }

  if (!isPlainObject(parsedJson) || !hasOnlyKeys(parsedJson, ['eventId', 'scans'])) {
    return {
      ok: false,
      status: 400,
      message: 'Request body must be an object with eventId and scans.',
    };
  }

  if (typeof parsedJson.eventId !== 'string' || !UUID_REGEX.test(parsedJson.eventId.trim())) {
    return { ok: false, status: 400, message: 'eventId must be a valid UUID.' };
  }
  const eventId = parsedJson.eventId.trim().toLowerCase();

  if (!Array.isArray(parsedJson.scans) || parsedJson.scans.length === 0) {
    return { ok: false, status: 400, message: 'scans must be a non-empty array.' };
  }
  if (parsedJson.scans.length > MAX_SYNC_SCANS_PER_BATCH) {
    return {
      ok: false,
      status: 400,
      message: `scans batch cannot exceed ${MAX_SYNC_SCANS_PER_BATCH} items.`,
    };
  }

  const scans: ValidatedSyncScanInput[] = [];
  for (let i = 0; i < parsedJson.scans.length; i += 1) {
    const item = parsedJson.scans[i];
    if (
      !isPlainObject(item) ||
      !hasOnlyKeys(item, ['clientScanId', 'qrToken', 'adjustedScannedAt', 'clockOffsetMs'])
    ) {
      return { ok: false, status: 400, message: `Invalid scan entry at index ${i}.` };
    }

    if (typeof item.clientScanId !== 'string' || !UUID_REGEX.test(item.clientScanId.trim())) {
      return {
        ok: false,
        status: 400,
        message: `scans[${i}].clientScanId must be a valid UUID.`,
      };
    }

    if (
      typeof item.qrToken !== 'string' ||
      item.qrToken.trim().length === 0 ||
      item.qrToken.trim().length > 256
    ) {
      return {
        ok: false,
        status: 400,
        message: `scans[${i}].qrToken must be a non-empty string.`,
      };
    }

    if (!isValidIsoTimestamp(item.adjustedScannedAt)) {
      return {
        ok: false,
        status: 400,
        message: `scans[${i}].adjustedScannedAt must be a valid ISO-8601 timestamp with offset.`,
      };
    }

    if (
      typeof item.clockOffsetMs !== 'number' ||
      !Number.isSafeInteger(item.clockOffsetMs) ||
      Math.abs(item.clockOffsetMs) > MAX_CLOCK_OFFSET_ABS_MS
    ) {
      return {
        ok: false,
        status: 400,
        message: `scans[${i}].clockOffsetMs must be a bounded integer.`,
      };
    }

    scans.push({
      clientScanId: item.clientScanId.trim().toLowerCase(),
      qrToken: item.qrToken,
      adjustedScannedAt: item.adjustedScannedAt,
      clockOffsetMs: item.clockOffsetMs,
    });
  }

  return { ok: true, eventId, scans };
}

export async function handleSyncAttendanceScansRequest(
  req: Request,
  deps: SyncAttendanceScansDeps
): Promise<Response> {
  const auth = await authenticateEdgeRequest(req, {
    allowedMethod: 'POST',
    allowedOrigins: deps.allowedOrigins,
    supabaseUrl: deps.supabaseUrl,
    expectedJwtIssuer: deps.expectedJwtIssuer,
    verifyUser: deps.verifyUser,
    verifyActiveSession: deps.verifyActiveSession,
    nowSeconds: deps.nowSeconds,
    defaultResponseHeaders: { 'Cache-Control': 'no-store' },
  });
  if (!auth.ok) {
    return auth.response;
  }
  const { userId, json } = auth;

  const rawContentType = req.headers.get('content-type') ?? '';
  const mediaType = rawContentType.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    return json({ error: 'Content-Type must be application/json.' }, 400);
  }

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const parsedLength = Number.parseInt(contentLengthHeader.trim(), 10);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_SYNC_BODY_BYTES) {
      return json(
        { error: 'Attendance sync payload exceeds the 256 KiB limit.' },
        413
      );
    }
  }

  const payload = await parseSyncRequestBody(req);
  if (!payload.ok) {
    return json({ error: payload.message }, payload.status);
  }

  let authCtx: EventSyncAuthContext;
  try {
    authCtx = await deps.loadAuthorizationContext(userId, payload.eventId);
  } catch {
    return json({ error: 'Unable to verify attendance sync authorization.' }, 500);
  }

  if (!authCtx.callerActive || authCtx.callerRole === null) {
    return json({ error: 'Active user profile required to sync attendance.' }, 403);
  }

  const isPrivileged = authCtx.callerRole === 'admin' || authCtx.isHostOrgOfficer;
  if (!isPrivileged) {
    return json(
      {
        error:
          'Only Department Admins or approved host organization officers may sync attendance scans.',
      },
      403
    );
  }

  if (!authCtx.eventExists || !authCtx.eventActive) {
    return json({ error: 'Event not found or inactive.' }, 404);
  }

  if (authCtx.eventModality !== 'onsite') {
    return json(
      { error: 'Offline QR attendance sync is only supported for onsite events.' },
      400
    );
  }

  if (authCtx.eventStatus === 'draft' || authCtx.eventStatus === 'archived') {
    return json(
      { error: 'Attendance sync is not allowed for draft or archived events.' },
      400
    );
  }

  let qrSecret: string | null;
  try {
    qrSecret = await deps.loadQrSecret();
  } catch {
    return json({ error: 'Unable to load QR verification secret.' }, 500);
  }

  if (!isValidSecret(qrSecret)) {
    return json({ error: 'QR verification secret is unavailable or invalid.' }, 500);
  }

  const hmacKey = await createHmacKey(qrSecret.trim(), 'QR HMAC secret');
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const preRejected: RejectedAttendanceScanItem[] = [];
  const validDbScans: SyncDbScanEntry[] = [];
  const seenClientScanIds = new Set<string>();
  let intraBatchDuplicates = 0;

  for (const scan of payload.scans) {
    if (seenClientScanIds.has(scan.clientScanId)) {
      intraBatchDuplicates += 1;
      continue;
    }
    seenClientScanIds.add(scan.clientScanId);

    const parsedToken = parseOpaqueQrToken(scan.qrToken);
    if (!parsedToken.valid) {
      preRejected.push({
        clientScanId: scan.clientScanId,
        reason: 'invalid_qr_format',
        message: parsedToken.reason,
      });
      continue;
    }

    const expectedHex = (
      await signHmacHex(`v1:${parsedToken.profileId}`, hmacKey)
    ).slice(0, 24);
    const sigMatches = constantTimeEqual(
      textEncoder.encode(parsedToken.hmacHex),
      textEncoder.encode(expectedHex)
    );
    if (!sigMatches) {
      preRejected.push({
        clientScanId: scan.clientScanId,
        reason: 'invalid_qr_signature',
        message: 'QR token cryptographic signature verification failed.',
      });
      continue;
    }

    const adjustedMs = Date.parse(scan.adjustedScannedAt);
    const skewFlagged = isSuspiciousClockSkew(scan.clockOffsetMs, adjustedMs, nowMs);

    validDbScans.push({
      client_scan_id: scan.clientScanId,
      student_profile_id: parsedToken.profileId,
      qr_token: parsedToken.normalizedToken,
      adjusted_scanned_at: new Date(adjustedMs).toISOString(),
      clock_offset_ms: scan.clockOffsetMs,
      skew_flagged: skewFlagged,
    });
  }

  let dbResult: CommitAttendanceScanBatchResult = {
    acceptedCount: 0,
    duplicateCount: 0,
    skewFlaggedCount: 0,
    rejectedScans: [],
    reconciledRecords: [],
  };

  if (validDbScans.length > 0) {
    try {
      dbResult = await deps.commitScanBatch({
        eventId: payload.eventId,
        officerId: userId,
        scans: validDbScans,
        nowIso,
      });
    } catch {
      return json({ error: 'Failed to persist attendance scans.' }, 500);
    }
  }

  const supportsExtendedRejectionReasons =
    req.headers.get('x-myccs-sync-protocol')?.trim() === '2';
  const rawRejectedScans = [...preRejected, ...dbResult.rejectedScans];
  const rejectedScans: RejectedAttendanceScanItem[] = supportsExtendedRejectionReasons
    ? rawRejectedScans
    : rawRejectedScans.map((item) =>
        item.reason === 'clock_skew_rejected' || item.reason === 'outside_event_window'
          ? { ...item, reason: 'token_mismatch' }
          : item
      );

  return json(
    {
      eventId: payload.eventId,
      acceptedCount: dbResult.acceptedCount,
      duplicateCount: intraBatchDuplicates + dbResult.duplicateCount,
      rejectedCount: rejectedScans.length,
      skewFlaggedCount: dbResult.skewFlaggedCount,
      rejectedScans,
      reconciledRecords: dbResult.reconciledRecords,
    },
    200
  );
}
