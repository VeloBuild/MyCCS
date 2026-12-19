export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
export const MAX_SYNC_DELAY_MS = 24 * 60 * 60 * 1000;
export const MAX_SYNC_SCANS_PER_BATCH = 500;
export const MAX_SYNC_BODY_BYTES = 262_144;
export const MAX_CLOCK_OFFSET_ABS_MS = 2_147_483_647;
export const MAX_ONLINE_MEETING_URL_LENGTH = 2048;

export const OPAQUE_QR_TOKEN_PATTERN =
  /^v1\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{24})$/;

export const ALLOWED_ONLINE_MEETING_HOSTS = [
  'zoom.us',
  'meet.google.com',
  'teams.microsoft.com',
  'teams.live.com',
] as const;

export type EventModality = 'onsite' | 'online';
export type EventStatus = 'draft' | 'published' | 'ongoing' | 'completed' | 'archived';
export type AttendanceStatus = 'present' | 'late' | 'absent';
export type CheckoutSource = 'scan' | 'auto';

export interface EventAttendanceRules {
  eventId: string;
  startsAt: string;
  endsAt?: string;
  onTimeGraceMins: number;
  lateWindowMins: number;
  cooldownSecs: number;
  autoCheckoutMins: number;
}

export interface CachedRosterDigestEntry {
  displayName: string;
  qrTokenDigest: string;
}

export type RosterDigestLookup =
  | ReadonlyMap<string, CachedRosterDigestEntry>
  | Readonly<Record<string, CachedRosterDigestEntry>>;

export interface EvaluateLocalScanInput {
  rules: EventAttendanceRules;
  rawQrToken: string;
  deviceNowMs: number;
  clockOffsetMs: number;
  rosterByProfileId: RosterDigestLookup;
  lastAcceptedAt?: string | null;
}

export type LocalScanDecision =
  | { outcome: 'rejected_format'; reason: string }
  | { outcome: 'rejected_tampered'; profileId: string; reason: string }
  | {
      outcome: 'cooldown_suppressed';
      profileId: string;
      displayName: string | null;
      retryAfterSecs: number;
      lastAcceptedAt: string;
    }
  | {
      outcome: 'accepted_check_in';
      profileId: string;
      displayName: string | null;
      status: AttendanceStatus;
      verifiedOffline: boolean;
      adjustedScannedAt: string;
    }
  | {
      outcome: 'accepted_check_out';
      profileId: string;
      displayName: string | null;
      verifiedOffline: boolean;
      adjustedScannedAt: string;
    };

export interface ReconcilableScan {
  clientScanId: string;
  studentProfileId: string;
  adjustedScannedAt: string;
}

export interface ReconciledAttendanceRecord {
  eventId: string;
  studentProfileId: string;
  checkedInAt: string;
  checkedOutAt: string | null;
  checkoutSource: CheckoutSource | null;
  status: AttendanceStatus;
}

export type ParsedOnlineMeetingUrlResult =
  | { ok: true; normalizedUrl: string }
  | { ok: false; message: string };

export type ParsedOpaqueQrTokenResult =
  | {
      valid: true;
      profileId: string;
      hmacHex: string;
      normalizedToken: string;
    }
  | { valid: false; reason: string };

const ZOOM_SUBDOMAIN_REGEX = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.zoom\.us$/;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function encodeUtf8Bytes(input: string): Uint8Array {
  return new TextEncoder().encode(input);
}

/**
 * Pure synchronous FIPS 180-4 SHA-256 hex digest (zero runtime dependencies).
 */
export function sha256Hex(input: string): string {
  const msg = encodeUtf8Bytes(input);
  const bitLen = msg.length * 8;
  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg, 0);
  padded[msg.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x1_0000_0000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const hash = new Uint32Array(SHA256_INIT);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = hash[0];
    let b = hash[1];
    let c = hash[2];
    let d = hash[3];
    let e = hash[4];
    let f = hash[5];
    let g = hash[6];
    let h = hash[7];

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  let out = '';
  for (let i = 0; i < hash.length; i += 1) {
    out += hash[i].toString(16).padStart(8, '0');
  }
  return out;
}

export function computeEventQrTokenDigest(eventId: string, qrToken: string): string {
  return sha256Hex(`${eventId.trim().toLowerCase()}:${qrToken}`);
}

export function constantTimeEqualStrings(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

function isAllowedOnlineMeetingHostname(hostname: string): boolean {
  if (hostname === 'zoom.us') {
    return true;
  }
  if (hostname === 'meet.google.com') {
    return true;
  }
  if (hostname === 'teams.microsoft.com' || hostname === 'teams.live.com') {
    return true;
  }
  return ZOOM_SUBDOMAIN_REGEX.test(hostname);
}

export function parseAllowedOnlineMeetingUrl(
  rawUrl: string
): ParsedOnlineMeetingUrlResult {
  if (typeof rawUrl !== 'string') {
    return { ok: false, message: 'Online meeting URL must be a string.' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Online meeting URL is required.' };
  }
  if (trimmed.length > MAX_ONLINE_MEETING_URL_LENGTH) {
    return {
      ok: false,
      message: `Online meeting URL must be at most ${MAX_ONLINE_MEETING_URL_LENGTH} characters.`,
    };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, message: 'Online meeting URL must not contain whitespace.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, message: 'Online meeting URL is malformed.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'Online meeting URL must use https://.' };
  }

  const authority = trimmed.slice('https://'.length).split(/[/?#]/, 1)[0] ?? '';
  if (parsed.username !== '' || parsed.password !== '' || authority.includes('@')) {
    return {
      ok: false,
      message: 'Online meeting URL must not include embedded credentials.',
    };
  }

  if (parsed.port !== '') {
    return {
      ok: false,
      message: 'Online meeting URL must not specify a custom port.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!isAllowedOnlineMeetingHostname(hostname)) {
    return {
      ok: false,
      message:
        'Online meeting URL host must be Zoom (*.zoom.us), Google Meet (meet.google.com), or Microsoft Teams (teams.microsoft.com / teams.live.com).',
    };
  }

  const trimmedPath = parsed.pathname.replace(/^\/+/, '');
  if (trimmedPath.length === 0) {
    return {
      ok: false,
      message: 'Online meeting URL must include a valid meeting path.',
    };
  }

  const normalizedUrl = parsed.toString();
  if (normalizedUrl.length > MAX_ONLINE_MEETING_URL_LENGTH) {
    return {
      ok: false,
      message: `Online meeting URL must be at most ${MAX_ONLINE_MEETING_URL_LENGTH} characters.`,
    };
  }

  return { ok: true, normalizedUrl };
}

export function computeClockOffsetMs(
  serverNowMs: number,
  deviceNowMs: number
): number {
  if (!Number.isFinite(serverNowMs) || !Number.isFinite(deviceNowMs)) {
    throw new RangeError('Clock timestamps must be finite epoch millisecond numbers.');
  }
  const offset = Math.round(serverNowMs - deviceNowMs);
  return offset === 0 ? 0 : offset;
}

export function computeAdjustedScannedAt(
  deviceNowMs: number,
  clockOffsetMs: number
): string {
  if (!Number.isFinite(deviceNowMs) || !Number.isFinite(clockOffsetMs)) {
    throw new RangeError('deviceNowMs and clockOffsetMs must be finite numbers.');
  }
  return new Date(Math.round(deviceNowMs + clockOffsetMs)).toISOString();
}

export function isSuspiciousClockSkew(
  clockOffsetMs: number,
  adjustedScannedAtMs: number,
  syncedAtMs: number
): boolean {
  if (
    !Number.isFinite(clockOffsetMs) ||
    !Number.isFinite(adjustedScannedAtMs) ||
    !Number.isFinite(syncedAtMs)
  ) {
    return true;
  }
  return (
    Math.abs(clockOffsetMs) > MAX_CLOCK_SKEW_MS ||
    syncedAtMs - adjustedScannedAtMs > MAX_SYNC_DELAY_MS ||
    adjustedScannedAtMs - syncedAtMs > MAX_CLOCK_SKEW_MS
  );
}

export function classifyCheckInStatus(
  rules: Pick<EventAttendanceRules, 'startsAt' | 'onTimeGraceMins' | 'lateWindowMins'>,
  adjustedScannedAtIso: string
): AttendanceStatus {
  const startsAtMs = Date.parse(rules.startsAt);
  const adjustedMs = Date.parse(adjustedScannedAtIso);
  if (!Number.isFinite(startsAtMs) || !Number.isFinite(adjustedMs)) {
    throw new RangeError('Event startsAt and adjustedScannedAt must be valid ISO timestamps.');
  }

  const onTimeCutoffMs = startsAtMs + rules.onTimeGraceMins * 60_000;
  if (adjustedMs <= onTimeCutoffMs) {
    return 'present';
  }

  const lateCutoffMs =
    startsAtMs + (rules.onTimeGraceMins + rules.lateWindowMins) * 60_000;
  if (adjustedMs <= lateCutoffMs) {
    return 'late';
  }

  return 'absent';
}

export function parseOpaqueQrToken(rawToken: string): ParsedOpaqueQrTokenResult {
  if (typeof rawToken !== 'string') {
    return { valid: false, reason: 'QR token must be a string.' };
  }
  const normalizedToken = rawToken.trim().toLowerCase();
  const match = OPAQUE_QR_TOKEN_PATTERN.exec(normalizedToken);
  if (!match) {
    return {
      valid: false,
      reason: 'QR token does not match permanent v1.<uuid>.<24hex> format.',
    };
  }
  return {
    valid: true,
    profileId: match[1],
    hmacHex: match[2],
    normalizedToken,
  };
}

function lookupRosterEntry(
  roster: RosterDigestLookup,
  profileId: string
): CachedRosterDigestEntry | undefined {
  if (typeof (roster as ReadonlyMap<string, CachedRosterDigestEntry>).get === 'function') {
    return (roster as ReadonlyMap<string, CachedRosterDigestEntry>).get(profileId);
  }
  const record = roster as Readonly<Record<string, CachedRosterDigestEntry>>;
  return Object.prototype.hasOwnProperty.call(record, profileId)
    ? record[profileId]
    : undefined;
}

export function evaluateLocalScan(input: EvaluateLocalScanInput): LocalScanDecision {
  const parsed = parseOpaqueQrToken(input.rawQrToken);
  if (!parsed.valid) {
    return { outcome: 'rejected_format', reason: parsed.reason };
  }

  const cachedEntry = lookupRosterEntry(input.rosterByProfileId, parsed.profileId);
  let verifiedOffline = false;
  let displayName: string | null = null;

  if (cachedEntry !== undefined) {
    const computedDigest = computeEventQrTokenDigest(
      input.rules.eventId,
      parsed.normalizedToken
    );
    const cachedDigest = cachedEntry.qrTokenDigest.trim().toLowerCase();
    if (!constantTimeEqualStrings(computedDigest, cachedDigest)) {
      return {
        outcome: 'rejected_tampered',
        profileId: parsed.profileId,
        reason: 'QR token digest disagrees with cached roster digest.',
      };
    }
    verifiedOffline = true;
    displayName = cachedEntry.displayName;
  }

  const adjustedScannedAt = computeAdjustedScannedAt(
    input.deviceNowMs,
    input.clockOffsetMs
  );
  const adjustedMs = Date.parse(adjustedScannedAt);

  if (input.lastAcceptedAt) {
    const lastAcceptedMs = Date.parse(input.lastAcceptedAt);
    const cooldownMs = input.rules.cooldownSecs * 1000;
    const elapsedMs = adjustedMs - lastAcceptedMs;
    if (Number.isFinite(lastAcceptedMs) && elapsedMs < cooldownMs) {
      const remainingMs = cooldownMs - elapsedMs;
      const retryAfterSecs = Math.max(1, Math.ceil(remainingMs / 1000));
      return {
        outcome: 'cooldown_suppressed',
        profileId: parsed.profileId,
        displayName,
        retryAfterSecs,
        lastAcceptedAt: input.lastAcceptedAt,
      };
    }

    return {
      outcome: 'accepted_check_out',
      profileId: parsed.profileId,
      displayName,
      verifiedOffline,
      adjustedScannedAt,
    };
  }

  const status = classifyCheckInStatus(input.rules, adjustedScannedAt);
  return {
    outcome: 'accepted_check_in',
    profileId: parsed.profileId,
    displayName,
    status,
    verifiedOffline,
    adjustedScannedAt,
  };
}

export function applyAutoCheckout(
  rules: Pick<EventAttendanceRules, 'autoCheckoutMins'>,
  record: ReconciledAttendanceRecord,
  nowIso: string
): ReconciledAttendanceRecord {
  if (record.checkedOutAt !== null) {
    return record;
  }

  const nowMs = Date.parse(nowIso);
  const checkedInMs = Date.parse(record.checkedInAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(checkedInMs)) {
    throw new RangeError('applyAutoCheckout requires valid ISO timestamps.');
  }

  const autoCheckoutMs = checkedInMs + rules.autoCheckoutMins * 60_000;
  if (nowMs >= autoCheckoutMs) {
    return {
      ...record,
      checkedOutAt: new Date(autoCheckoutMs).toISOString(),
      checkoutSource: 'auto',
    };
  }

  return record;
}

export function reconcileStudentScans(
  rules: EventAttendanceRules,
  scans: readonly ReconcilableScan[],
  nowIso?: string
): ReconciledAttendanceRecord | null {
  if (scans.length === 0) {
    return null;
  }

  const dedupedByClientScanId = new Map<
    string,
    { clientScanId: string; studentProfileId: string; adjustedScannedAt: string; adjustedMs: number }
  >();

  let expectedStudentId: string | null = null;
  for (const scan of scans) {
    const normalizedStudentId = scan.studentProfileId.trim().toLowerCase();
    if (expectedStudentId === null) {
      expectedStudentId = normalizedStudentId;
    } else if (expectedStudentId !== normalizedStudentId) {
      throw new Error('reconcileStudentScans requires all scans to belong to one student.');
    }

    const adjustedMs = Date.parse(scan.adjustedScannedAt);
    if (!Number.isFinite(adjustedMs)) {
      throw new RangeError(`Invalid adjustedScannedAt timestamp: ${scan.adjustedScannedAt}`);
    }

    const normalizedScanId = scan.clientScanId.trim().toLowerCase();
    if (!dedupedByClientScanId.has(normalizedScanId)) {
      dedupedByClientScanId.set(normalizedScanId, {
        clientScanId: normalizedScanId,
        studentProfileId: scan.studentProfileId,
        adjustedScannedAt: scan.adjustedScannedAt,
        adjustedMs,
      });
    }
  }

  const sorted = Array.from(dedupedByClientScanId.values()).sort((a, b) => {
    if (a.adjustedMs !== b.adjustedMs) {
      return a.adjustedMs - b.adjustedMs;
    }
    return a.clientScanId < b.clientScanId ? -1 : a.clientScanId > b.clientScanId ? 1 : 0;
  });

  const first = sorted[0];
  if (!first) {
    return null;
  }

  const status = classifyCheckInStatus(rules, first.adjustedScannedAt);
  let lastAcceptedMs = first.adjustedMs;
  let checkedOutAt: string | null = null;
  let checkoutSource: CheckoutSource | null = null;
  const cooldownMs = rules.cooldownSecs * 1000;

  for (let i = 1; i < sorted.length; i += 1) {
    const scan = sorted[i];
    if (scan.adjustedMs - lastAcceptedMs < cooldownMs) {
      continue;
    }
    checkedOutAt = scan.adjustedScannedAt;
    checkoutSource = 'scan';
    lastAcceptedMs = scan.adjustedMs;
  }

  const baseRecord: ReconciledAttendanceRecord = {
    eventId: rules.eventId,
    studentProfileId: first.studentProfileId,
    checkedInAt: first.adjustedScannedAt,
    checkedOutAt,
    checkoutSource,
    status,
  };

  if (baseRecord.checkedOutAt === null && nowIso !== undefined) {
    return applyAutoCheckout(rules, baseRecord, nowIso);
  }

  return baseRecord;
}
