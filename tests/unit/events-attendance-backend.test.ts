import {
  MAX_CLOCK_OFFSET_ABS_MS,
  MAX_ONLINE_MEETING_URL_LENGTH,
} from '../../supabase/functions/_shared/attendance-engine';
import {
  ALLOWED_ONLINE_MEETING_HOSTS,
  MAX_CLOCK_SKEW_MS,
  MAX_SYNC_BODY_BYTES,
  MAX_SYNC_DELAY_MS,
  MAX_SYNC_SCANS_PER_BATCH,
  OPAQUE_QR_TOKEN_PATTERN,
  applyAutoCheckout,
  classifyCheckInStatus,
  computeAdjustedScannedAt,
  computeClockOffsetMs,
  computeEventQrTokenDigest,
  constantTimeEqualStrings,
  evaluateLocalScan,
  isSuspiciousClockSkew,
  parseAllowedOnlineMeetingUrl,
  parseOpaqueQrToken,
  reconcileStudentScans,
  sha256Hex,
  type EventAttendanceRules,
} from '../../shared/attendance-engine';
import type { RbacActor } from '../../shared/core-schema';
import type { MobileHubRoute } from '../../shared/dept-org';
import {
  AttendanceRecordSchema,
  EventBootstrapResponseSchema,
  EventCreateInputSchema,
  EventRegistrationSchema,
  EventRosterEntrySchema,
  EventSchema,
  EventUpdateInputSchema,
  MAX_EVENT_DESCRIPTION_LENGTH,
  OnlineMeetingUrlSchema,
  SyncAttendanceScansRequestSchema,
  SyncAttendanceScansResponseSchema,
  VisibleEventSchema,
  canManageEvent,
  canScanEventAttendance,
  type Event,
} from '../../shared/events';
import * as sharedBarrel from '../../shared/index';
import {
  createHmacKey,
  signHmacHex,
} from '../../supabase/functions/_shared/gmetrix-crypto';
import {
  VAULT_SECRET_CACHE_TTL_MS,
  createQrSecretResolver,
  createSyncRpcDatabaseAdapter,
  handleSyncAttendanceScansRequest,
  type CommitAttendanceScanBatchInput,
  type EventSyncAuthContext,
  type SyncAttendanceScansDeps,
} from '../../supabase/functions/sync-attendance-scans/core';

declare const require: (id: string) => unknown;
declare const __dirname: string;

const nodeCrypto = require('node:crypto') as {
  createHash(alg: string): {
    update(data: string, encoding: 'utf8'): { digest(enc: 'hex'): string };
  };
  createHmac(alg: string, key: string): {
    update(data: string, encoding: 'utf8'): { digest(enc: 'hex'): string };
  };
};
const nodeFs = require('node:fs') as {
  readFileSync(filePath: string, encoding: 'utf8'): string;
};
const nodePath = require('node:path') as {
  resolve(...segments: string[]): string;
  join(...segments: string[]): string;
};
const { ReadableStream: NativeReadableStream } = require('node:stream/web') as {
  ReadableStream: typeof ReadableStream;
};

const REPO_ROOT = nodePath.resolve(__dirname, '..', '..');
const SUPABASE_URL = 'https://myccs-project.supabase.co';
const ALLOWED_ORIGIN = 'https://myccs-admin.pages.dev';
const NOW_SECONDS = 1_765_350_000;
const NOW_MS = NOW_SECONDS * 1000;

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ONSITE_ID = '33333333-3333-4333-8333-333333333333';
const EVENT_ONLINE_ID = '44444444-4444-4444-8444-444444444444';
const STUDENT_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STUDENT_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const UNCACHED_STUDENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OFFICER_A_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OFFICER_B_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ADMIN_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const SCAN_1_ID = '90000000-0000-4000-8000-000000000001';
const SCAN_2_ID = '90000000-0000-4000-8000-000000000002';
const SCAN_3_ID = '90000000-0000-4000-8000-000000000003';
const SCAN_4_ID = '90000000-0000-4000-8000-000000000004';
const RECORD_1_ID = '91000000-0000-4000-8000-000000000001';

const TEST_QR_SECRET = 'test-qr-hmac-secret-at-least-32-bytes-001';
const EVENT_START_ISO = '2026-12-10T09:00:00.000Z';
const EVENT_END_ISO = '2026-12-10T12:00:00.000Z';

function makeSignedQrToken(profileId: string, secret: string = TEST_QR_SECRET): string {
  const sig = nodeCrypto
    .createHmac('sha256', secret)
    .update(`v1:${profileId}`, 'utf8')
    .digest('hex')
    .slice(0, 24);
  return `v1.${profileId}.${sig}`;
}

function toBase64Url(input: string): string {
  return btoa(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function makeTestJwt(claims: Record<string, unknown>): string {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = toBase64Url(JSON.stringify(claims));
  return `${header}.${payload}.synthetic_sig`;
}

function makeValidToken(
  sub: string = OFFICER_A_ID,
  overrides: Record<string, unknown> = {}
): string {
  return makeTestJwt({
    aud: 'authenticated',
    iss: `${SUPABASE_URL}/auth/v1`,
    sub,
    exp: NOW_SECONDS + 3600,
    ...overrides,
  });
}

function makeSyncRequest(
  body: unknown,
  options: {
    method?: string;
    origin?: string | null;
    authorization?: string | null;
    contentType?: string | null;
    contentLength?: string | null;
    rawBody?: string;
  } = {}
): Request {
  const headers = new Headers();
  if (options.origin !== null) {
    headers.set('Origin', options.origin ?? ALLOWED_ORIGIN);
  }
  if (options.authorization !== null) {
    headers.set(
      'Authorization',
      options.authorization ?? `Bearer ${makeValidToken(OFFICER_A_ID)}`
    );
  }
  if (options.contentType !== null) {
    headers.set('Content-Type', options.contentType ?? 'application/json');
  }
  if (options.contentLength !== undefined && options.contentLength !== null) {
    headers.set('Content-Length', options.contentLength);
  }

  const method = options.method ?? 'POST';
  const serialized = options.rawBody ?? JSON.stringify(body);
  return new Request(`${SUPABASE_URL}/functions/v1/sync-attendance-scans`, {
    method,
    headers,
    body:
      method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
        ? undefined
        : serialized,
  });
}

function makeSyncDeps(
  overrides: Partial<SyncAttendanceScansDeps> = {}
): SyncAttendanceScansDeps {
  return {
    supabaseUrl: SUPABASE_URL,
    allowedOrigins: [ALLOWED_ORIGIN],
    verifyUser: jest.fn().mockResolvedValue({
      id: OFFICER_A_ID,
      email: 'officer@lpunetwork.edu.ph',
    }),
    loadAuthorizationContext: jest.fn().mockResolvedValue({
      callerRole: 'officer',
      callerActive: true,
      eventExists: true,
      eventActive: true,
      eventModality: 'onsite',
      eventStatus: 'published',
      isHostOrgOfficer: true,
    } satisfies EventSyncAuthContext),
    loadQrSecret: jest.fn().mockResolvedValue(TEST_QR_SECRET),
    commitScanBatch: jest.fn().mockImplementation(
      async (input: CommitAttendanceScanBatchInput) => ({
        acceptedCount: input.scans.length,
        duplicateCount: 0,
        skewFlaggedCount: input.scans.filter((scan) => scan.skew_flagged).length,
        rejectedScans: [],
        reconciledRecords: input.scans.map((scan, index) => ({
          id: `91000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
          event_id: input.eventId,
          student_profile_id: scan.student_profile_id,
          checked_in_at: scan.adjusted_scanned_at,
          checked_out_at: null,
          checkout_source: null,
          status: 'present' as const,
        })),
      })
    ),
    nowSeconds: () => NOW_SECONDS,
    nowMs: () => NOW_MS,
    ...overrides,
  };
}

const SAMPLE_RULES: EventAttendanceRules = {
  eventId: EVENT_ONSITE_ID,
  startsAt: EVENT_START_ISO,
  endsAt: EVENT_END_ISO,
  onTimeGraceMins: 15,
  lateWindowMins: 30,
  cooldownSecs: 300,
  autoCheckoutMins: 120,
};

const SAMPLE_ONSITE_EVENT: Event = {
  id: EVENT_ONSITE_ID,
  organization_id: ORG_A_ID,
  title: 'Campus Offline QR Seminar',
  description: 'Bring your student QR code.',
  flyer_url: null,
  modality: 'onsite',
  meeting_url: null,
  capacity: 100,
  starts_at: EVENT_START_ISO,
  ends_at: EVENT_END_ISO,
  on_time_grace_mins: 15,
  late_window_mins: 30,
  cooldown_secs: 300,
  auto_checkout_mins: 120,
  status: 'published',
  created_at: '2026-12-01T08:00:00.000Z',
  updated_at: '2026-12-01T08:00:00.000Z',
  deleted_at: null,
};

const SAMPLE_ONLINE_EVENT: Event = {
  ...SAMPLE_ONSITE_EVENT,
  id: EVENT_ONLINE_ID,
  title: 'Remote Architecture Sync',
  modality: 'online',
  meeting_url: 'https://us02web.zoom.us/j/9988776655?pwd=dev',
};

describe('shared/events Zod contracts, online URL guard, and RBAC helpers', () => {
  it('validates and normalizes allowlisted Zoom, Meet, and Teams HTTPS URLs while blocking spoofed hosts', () => {
    expect(ALLOWED_ONLINE_MEETING_HOSTS).toEqual([
      'zoom.us',
      'meet.google.com',
      'teams.microsoft.com',
      'teams.live.com',
    ]);

    expect(OnlineMeetingUrlSchema.parse('https://ZOOM.US/j/123456789')).toBe(
      'https://zoom.us/j/123456789'
    );
    expect(
      OnlineMeetingUrlSchema.parse('https://us02web.zoom.us/j/998877?pwd=abc')
    ).toBe('https://us02web.zoom.us/j/998877?pwd=abc');
    expect(
      OnlineMeetingUrlSchema.parse('https://meet.google.com/abc-defg-hij')
    ).toBe('https://meet.google.com/abc-defg-hij');
    expect(
      OnlineMeetingUrlSchema.parse(
        'https://teams.microsoft.com/l/meetup-join/19%3ameeting'
      )
    ).toBe('https://teams.microsoft.com/l/meetup-join/19%3ameeting');
    expect(OnlineMeetingUrlSchema.parse('https://teams.live.com/meet/9384723')).toBe(
      'https://teams.live.com/meet/9384723'
    );

    const rejectedUrls = [
      '',
      'http://zoom.us/j/123',
      'javascript:alert(1)',
      'https://evilzoom.us/j/123',
      'https://zoom.us.evil.com/j/123',
      'https://meet.google.com.attacker.tld/abc',
      'https://teams.microsoft.com.evil.com/l/123',
      'https://user:pass@zoom.us/j/123',
      'https://@meet.google.com/abc-defg-hij',
      'https://zoom.us:8443/j/123',
      'https://zoom.us/',
      'https://zoom.us/?pwd=123',
      'https://zoom.us/j/123 extra',
    ];
    for (const badUrl of rejectedUrls) {
      expect(parseAllowedOnlineMeetingUrl(badUrl).ok).toBe(false);
      expect(OnlineMeetingUrlSchema.safeParse(badUrl).success).toBe(false);
    }

    expect(MAX_ONLINE_MEETING_URL_LENGTH).toBe(2048);
    const maxExactUrl = `https://zoom.us/j/${'a'.repeat(
      MAX_ONLINE_MEETING_URL_LENGTH - 'https://zoom.us/j/'.length
    )}`;
    expect(maxExactUrl.length).toBe(MAX_ONLINE_MEETING_URL_LENGTH);
    expect(OnlineMeetingUrlSchema.parse(maxExactUrl)).toBe(maxExactUrl);

    // Raw URL <= 2048 chars whose URL-serialized percent encoding exceeds 2048 chars must fail on first parse
    const expandableUrl = `https://zoom.us/j/${'a'.repeat(1800)}${'é'.repeat(100)}`;
    expect(expandableUrl.length).toBeLessThanOrEqual(MAX_ONLINE_MEETING_URL_LENGTH);
    expect(new URL(expandableUrl).toString().length).toBeGreaterThan(
      MAX_ONLINE_MEETING_URL_LENGTH
    );
    expect(parseAllowedOnlineMeetingUrl(expandableUrl).ok).toBe(false);
    expect(OnlineMeetingUrlSchema.safeParse(expandableUrl).success).toBe(false);
  });

  it('enforces EventSchema, EventCreateInputSchema, EventUpdateInputSchema, and attendance DTO invariants', () => {
    expect(EventSchema.parse(SAMPLE_ONSITE_EVENT).id).toBe(EVENT_ONSITE_ID);
    expect(EventSchema.parse(SAMPLE_ONLINE_EVENT).meeting_url).toBe(
      'https://us02web.zoom.us/j/9988776655?pwd=dev'
    );

    // Timing invariant
    expect(
      EventCreateInputSchema.safeParse({
        organization_id: ORG_A_ID,
        title: 'Bad Time',
        modality: 'onsite',
        starts_at: EVENT_END_ISO,
        ends_at: EVENT_START_ISO,
      }).success
    ).toBe(false);

    // Modality/meeting_url invariants
    expect(
      EventCreateInputSchema.safeParse({
        organization_id: ORG_A_ID,
        title: 'Online Missing URL',
        modality: 'online',
        meeting_url: null,
        starts_at: EVENT_START_ISO,
        ends_at: EVENT_END_ISO,
      }).success
    ).toBe(false);
    expect(
      EventCreateInputSchema.safeParse({
        organization_id: ORG_A_ID,
        title: 'Onsite With URL',
        modality: 'onsite',
        meeting_url: 'https://meet.google.com/abc-defg-hij',
        starts_at: EVENT_START_ISO,
        ends_at: EVENT_END_ISO,
      }).success
    ).toBe(false);

    // Description bounds
    expect(
      EventCreateInputSchema.safeParse({
        organization_id: ORG_A_ID,
        title: 'Max Description',
        description: 'a'.repeat(MAX_EVENT_DESCRIPTION_LENGTH),
        modality: 'onsite',
        starts_at: EVENT_START_ISO,
        ends_at: EVENT_END_ISO,
      }).success
    ).toBe(true);
    expect(
      EventCreateInputSchema.safeParse({
        organization_id: ORG_A_ID,
        title: 'Too Long Description',
        description: 'a'.repeat(MAX_EVENT_DESCRIPTION_LENGTH + 1),
        modality: 'onsite',
        starts_at: EVENT_START_ISO,
        ends_at: EVENT_END_ISO,
      }).success
    ).toBe(false);
    expect(
      EventUpdateInputSchema.safeParse({
        description: 'b'.repeat(MAX_EVENT_DESCRIPTION_LENGTH + 1),
      }).success
    ).toBe(false);

    // Positive bounds
    expect(
      EventCreateInputSchema.safeParse({
        organization_id: ORG_A_ID,
        title: 'Bad Bounds',
        modality: 'onsite',
        starts_at: EVENT_START_ISO,
        ends_at: EVENT_END_ISO,
        cooldown_secs: 0,
      }).success
    ).toBe(false);
    expect(
      EventCreateInputSchema.safeParse({
        organization_id: ORG_A_ID,
        title: 'Zero Capacity',
        modality: 'onsite',
        starts_at: EVENT_START_ISO,
        ends_at: EVENT_END_ISO,
        capacity: 0,
      }).success
    ).toBe(false);

    // Update schema checks
    expect(EventUpdateInputSchema.safeParse({}).success).toBe(false);
    expect(
      EventUpdateInputSchema.safeParse({
        modality: 'online',
      }).success
    ).toBe(false);
    expect(
      EventUpdateInputSchema.safeParse({
        modality: 'onsite',
      }).success
    ).toBe(false);
    expect(
      EventUpdateInputSchema.safeParse({
        modality: 'onsite',
        meeting_url: 'https://zoom.us/j/123',
      }).success
    ).toBe(false);
    expect(
      EventUpdateInputSchema.parse({
        modality: 'onsite',
        meeting_url: null,
      }).meeting_url
    ).toBeNull();
    expect(
      EventUpdateInputSchema.safeParse({
        starts_at: EVENT_END_ISO,
        ends_at: EVENT_START_ISO,
      }).success
    ).toBe(false);
    expect(
      EventUpdateInputSchema.parse({
        modality: 'online',
        meeting_url: 'https://meet.google.com/abc-defg-hij',
      }).meeting_url
    ).toBe('https://meet.google.com/abc-defg-hij');

    // VisibleEventSchema allows null meeting_url for unregistered online viewers
    expect(
      VisibleEventSchema.parse({
        ...SAMPLE_ONLINE_EVENT,
        meeting_url: null,
        registration_count: 12,
        is_registered: false,
      }).is_registered
    ).toBe(false);

    // Registration, record, bootstrap, and sync response schemas
    expect(
      EventRegistrationSchema.parse({
        id: RECORD_1_ID,
        event_id: EVENT_ONSITE_ID,
        profile_id: STUDENT_A_ID,
        registered_at: '2026-12-02T01:00:00Z',
      }).profile_id
    ).toBe(STUDENT_A_ID);

    expect(
      AttendanceRecordSchema.safeParse({
        id: RECORD_1_ID,
        event_id: EVENT_ONSITE_ID,
        student_profile_id: STUDENT_A_ID,
        checked_in_at: '2026-12-10T09:05:00Z',
        checked_out_at: '2026-12-10T09:00:00Z',
        checkout_source: 'scan',
        status: 'present',
      }).success
    ).toBe(false);
    expect(
      AttendanceRecordSchema.safeParse({
        id: RECORD_1_ID,
        event_id: EVENT_ONSITE_ID,
        student_profile_id: STUDENT_A_ID,
        checked_in_at: '2026-12-10T09:05:00Z',
        checked_out_at: '2026-12-10T10:05:00Z',
        checkout_source: null,
        status: 'present',
      }).success
    ).toBe(false);

    // Bootstrap roster strictly rejects leaked PII or raw QR tokens
    expect(
      EventRosterEntrySchema.safeParse({
        profileId: STUDENT_A_ID,
        displayName: 'Juan Dela Cruz',
        qrTokenDigest: computeEventQrTokenDigest(
          EVENT_ONSITE_ID,
          makeSignedQrToken(STUDENT_A_ID)
        ),
        isRegistered: true,
        student_id: '2026-0001',
      }).success
    ).toBe(false);

    expect(
      EventBootstrapResponseSchema.safeParse({
        serverNow: '2026-12-10T08:50:00Z',
        event: SAMPLE_ONLINE_EVENT,
        roster: [],
      }).success
    ).toBe(false);

    expect(
      SyncAttendanceScansRequestSchema.safeParse({
        eventId: EVENT_ONSITE_ID,
        scans: [],
      }).success
    ).toBe(false);

    expect(MAX_CLOCK_OFFSET_ABS_MS).toBe(2_147_483_647);
    const validTokenForOffset = makeSignedQrToken(STUDENT_A_ID);
    expect(
      SyncAttendanceScansRequestSchema.safeParse({
        eventId: EVENT_ONSITE_ID,
        scans: [
          {
            clientScanId: SCAN_1_ID,
            qrToken: validTokenForOffset,
            adjustedScannedAt: '2026-12-10T09:05:00.000Z',
            clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS,
          },
          {
            clientScanId: SCAN_2_ID,
            qrToken: validTokenForOffset,
            adjustedScannedAt: '2026-12-10T09:05:00.000Z',
            clockOffsetMs: -MAX_CLOCK_OFFSET_ABS_MS,
          },
        ],
      }).success
    ).toBe(true);
    expect(
      SyncAttendanceScansRequestSchema.safeParse({
        eventId: EVENT_ONSITE_ID,
        scans: [
          {
            clientScanId: SCAN_1_ID,
            qrToken: validTokenForOffset,
            adjustedScannedAt: '2026-12-10T09:05:00.000Z',
            clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS + 1,
          },
        ],
      }).success
    ).toBe(false);
    expect(
      SyncAttendanceScansRequestSchema.safeParse({
        eventId: EVENT_ONSITE_ID,
        scans: [
          {
            clientScanId: SCAN_1_ID,
            qrToken: validTokenForOffset,
            adjustedScannedAt: '2026-12-10T09:05:00.000Z',
            clockOffsetMs: -MAX_CLOCK_OFFSET_ABS_MS - 1,
          },
        ],
      }).success
    ).toBe(false);

    expect(
      SyncAttendanceScansResponseSchema.safeParse({
        eventId: EVENT_ONSITE_ID,
        acceptedCount: 1,
        duplicateCount: 0,
        rejectedCount: 1,
        skewFlaggedCount: 0,
        rejectedScans: [],
        reconciledRecords: [],
      }).success
    ).toBe(false);

    expect(
      SyncAttendanceScansResponseSchema.parse({
        eventId: EVENT_ONSITE_ID,
        acceptedCount: 0,
        duplicateCount: 0,
        rejectedCount: 1,
        skewFlaggedCount: 0,
        rejectedScans: [
          {
            clientScanId: SCAN_1_ID,
            reason: 'client_scan_id_conflict',
            message: 'client_scan_id already belongs to a different event.',
          },
        ],
        reconciledRecords: [],
      }).rejectedScans[0].reason
    ).toBe('client_scan_id_conflict');
  });

  it('enforces RBAC helpers and exports spec-06 symbols via shared barrel and MobileHubRoute', () => {
    const student: RbacActor = {
      profileId: STUDENT_A_ID,
      role: 'student',
      memberships: [{ organization_id: ORG_A_ID, role: 'member', status: 'approved' }],
    };
    const hostOfficer: RbacActor = {
      profileId: OFFICER_A_ID,
      role: 'officer',
      memberships: [{ organization_id: ORG_A_ID, role: 'officer', status: 'approved' }],
    };
    const otherOfficer: RbacActor = {
      profileId: OFFICER_B_ID,
      role: 'officer',
      memberships: [{ organization_id: ORG_B_ID, role: 'officer', status: 'approved' }],
    };
    const admin: RbacActor = {
      profileId: ADMIN_ID,
      role: 'admin',
      memberships: [],
    };
    const inactiveOfficer: RbacActor = { ...hostOfficer, isActive: false };

    const draftEvent: Event = { ...SAMPLE_ONSITE_EVENT, status: 'draft' };
    const completedEvent: Event = { ...SAMPLE_ONSITE_EVENT, status: 'completed' };
    const deletedEvent: Event = {
      ...SAMPLE_ONSITE_EVENT,
      deleted_at: '2026-12-01T10:00:00Z',
    };

    expect(canManageEvent(student, SAMPLE_ONSITE_EVENT, 'create')).toBe(false);
    expect(canManageEvent(otherOfficer, SAMPLE_ONSITE_EVENT, 'update')).toBe(false);
    expect(canManageEvent(hostOfficer, SAMPLE_ONSITE_EVENT, 'update')).toBe(true);
    expect(canManageEvent(hostOfficer, deletedEvent, 'update')).toBe(false);
    expect(canManageEvent(admin, deletedEvent, 'update')).toBe(true);
    expect(canManageEvent(inactiveOfficer, SAMPLE_ONSITE_EVENT, 'update')).toBe(false);

    expect(canScanEventAttendance(student, SAMPLE_ONSITE_EVENT)).toBe(false);
    expect(canScanEventAttendance(otherOfficer, SAMPLE_ONSITE_EVENT)).toBe(false);
    expect(canScanEventAttendance(hostOfficer, SAMPLE_ONSITE_EVENT)).toBe(true);
    expect(canScanEventAttendance(hostOfficer, SAMPLE_ONLINE_EVENT)).toBe(false);
    expect(canScanEventAttendance(hostOfficer, draftEvent)).toBe(false);
    expect(canScanEventAttendance(hostOfficer, completedEvent)).toBe(false);
    expect(canScanEventAttendance(admin, SAMPLE_ONSITE_EVENT)).toBe(true);

    const routes: MobileHubRoute[] = [
      { tab: 'events', view: { kind: 'list' } },
      { tab: 'events', view: { kind: 'detail', eventId: EVENT_ONSITE_ID } },
      { tab: 'events', view: { kind: 'create' } },
      { tab: 'events', view: { kind: 'edit', eventId: EVENT_ONSITE_ID } },
      { tab: 'events', view: { kind: 'scanner', eventId: EVENT_ONSITE_ID } },
    ];
    expect(routes).toHaveLength(5);
    expect(typeof sharedBarrel.reconcileStudentScans).toBe('function');
    expect(sharedBarrel.EventSchema).toBe(EventSchema);
  });
});

describe('shared/attendance-engine pure SHA-256, clock skew, local scanner FSM & reconciliation', () => {
  it('computes FIPS 180-4 SHA-256 and event-scoped QR digests matching Node crypto', () => {
    const vectors = [
      '',
      'abc',
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      'José Dela Cruz 🚀 @lpunetwork.edu.ph',
    ];
    for (const input of vectors) {
      const expected = nodeCrypto
        .createHash('sha256')
        .update(input, 'utf8')
        .digest('hex');
      expect(sha256Hex(input)).toBe(expected);
    }

    const token = makeSignedQrToken(STUDENT_A_ID);
    const expectedDigest = nodeCrypto
      .createHash('sha256')
      .update(`${EVENT_ONSITE_ID}:${token}`, 'utf8')
      .digest('hex');
    expect(computeEventQrTokenDigest(EVENT_ONSITE_ID.toUpperCase(), token)).toBe(
      expectedDigest
    );
    expect(constantTimeEqualStrings(expectedDigest, expectedDigest)).toBe(true);
    expect(
      constantTimeEqualStrings(expectedDigest, `${expectedDigest.slice(0, 63)}0`)
    ).toBe(false);
  });

  it('calculates clock_offset_ms, adjusted_scanned_at, skew flags, and exact window boundaries', () => {
    expect(computeClockOffsetMs(1_000_000, 1_000_000)).toBe(0);
    expect(computeClockOffsetMs(1_000_500.4, 1_000_000)).toBe(500);
    expect(computeClockOffsetMs(999_000, 1_000_000)).toBe(-1000);
    expect(() => computeClockOffsetMs(Number.NaN, 1000)).toThrow(RangeError);

    expect(
      computeAdjustedScannedAt(Date.parse('2026-12-10T09:00:00.000Z'), 120_000)
    ).toBe('2026-12-10T09:02:00.000Z');

    const baseMs = Date.parse('2026-12-10T09:00:00.000Z');
    expect(isSuspiciousClockSkew(MAX_CLOCK_SKEW_MS, baseMs, baseMs + MAX_SYNC_DELAY_MS)).toBe(
      false
    );
    expect(isSuspiciousClockSkew(-MAX_CLOCK_SKEW_MS, baseMs, baseMs)).toBe(false);
    expect(isSuspiciousClockSkew(MAX_CLOCK_SKEW_MS + 1, baseMs, baseMs)).toBe(true);
    expect(isSuspiciousClockSkew(0, baseMs, baseMs + MAX_SYNC_DELAY_MS + 1)).toBe(true);
    expect(isSuspiciousClockSkew(0, baseMs + MAX_CLOCK_SKEW_MS, baseMs)).toBe(false);
    expect(isSuspiciousClockSkew(0, baseMs + MAX_CLOCK_SKEW_MS + 1, baseMs)).toBe(true);
    expect(isSuspiciousClockSkew(Number.NaN, baseMs, baseMs)).toBe(true);

    // Starts 09:00, grace 15m (09:15:00), late 30m (09:45:00)
    expect(classifyCheckInStatus(SAMPLE_RULES, '2026-12-10T08:50:00.000Z')).toBe('present');
    expect(classifyCheckInStatus(SAMPLE_RULES, '2026-12-10T09:15:00.000Z')).toBe('present');
    expect(classifyCheckInStatus(SAMPLE_RULES, '2026-12-10T09:15:00.001Z')).toBe('late');
    expect(classifyCheckInStatus(SAMPLE_RULES, '2026-12-10T09:45:00.000Z')).toBe('late');
    expect(classifyCheckInStatus(SAMPLE_RULES, '2026-12-10T09:45:00.001Z')).toBe('absent');
  });

  it('drives evaluateLocalScan through format, tampered, cached/uncached check-in, cooldown, and check-out', () => {
    const validTokenA = makeSignedQrToken(STUDENT_A_ID);
    const tamperedTokenA = `v1.${STUDENT_A_ID}.${'f'.repeat(24)}`;
    const uncachedToken = makeSignedQrToken(UNCACHED_STUDENT_ID);
    const digestA = computeEventQrTokenDigest(EVENT_ONSITE_ID, validTokenA);

    expect(OPAQUE_QR_TOKEN_PATTERN.test(validTokenA)).toBe(true);
    expect(parseOpaqueQrToken('g1.guest.abcdef')).toEqual({
      valid: false,
      reason: 'QR token does not match permanent v1.<uuid>.<24hex> format.',
    });
    expect(parseOpaqueQrToken(`  ${validTokenA.toUpperCase()}  `)).toEqual({
      valid: true,
      profileId: STUDENT_A_ID,
      hmacHex: validTokenA.split('.')[2],
      normalizedToken: validTokenA,
    });

    const rosterMap = new Map([
      [STUDENT_A_ID, { displayName: 'Student Alpha', qrTokenDigest: digestA }],
    ]);

    expect(
      evaluateLocalScan({
        rules: SAMPLE_RULES,
        rawQrToken: '2026-0001|Juan',
        deviceNowMs: Date.parse('2026-12-10T09:05:00.000Z'),
        clockOffsetMs: 0,
        rosterByProfileId: rosterMap,
      })
    ).toMatchObject({ outcome: 'rejected_format' });

    expect(
      evaluateLocalScan({
        rules: SAMPLE_RULES,
        rawQrToken: tamperedTokenA,
        deviceNowMs: Date.parse('2026-12-10T09:05:00.000Z'),
        clockOffsetMs: 0,
        rosterByProfileId: rosterMap,
      })
    ).toEqual({
      outcome: 'rejected_tampered',
      profileId: STUDENT_A_ID,
      reason: 'QR token digest disagrees with cached roster digest.',
    });

    const checkInDecision = evaluateLocalScan({
      rules: SAMPLE_RULES,
      rawQrToken: ` ${validTokenA.toUpperCase()} `,
      deviceNowMs: Date.parse('2026-12-10T09:04:00.000Z'),
      clockOffsetMs: 60_000,
      rosterByProfileId: rosterMap,
    });
    expect(checkInDecision).toEqual({
      outcome: 'accepted_check_in',
      profileId: STUDENT_A_ID,
      displayName: 'Student Alpha',
      status: 'present',
      verifiedOffline: true,
      adjustedScannedAt: '2026-12-10T09:05:00.000Z',
    });

    const cooldownDecision = evaluateLocalScan({
      rules: SAMPLE_RULES,
      rawQrToken: validTokenA,
      deviceNowMs: Date.parse('2026-12-10T09:06:30.000Z'),
      clockOffsetMs: 60_000,
      rosterByProfileId: rosterMap,
      lastAcceptedAt: '2026-12-10T09:05:00.000Z',
    });
    expect(cooldownDecision).toEqual({
      outcome: 'cooldown_suppressed',
      profileId: STUDENT_A_ID,
      displayName: 'Student Alpha',
      retryAfterSecs: 150,
      lastAcceptedAt: '2026-12-10T09:05:00.000Z',
    });

    // Equal timestamps (elapsedMs === 0) return full cooldownSecs; negative elapsedMs adds full delay before lastAcceptedAt + cooldownMs
    expect(
      evaluateLocalScan({
        rules: SAMPLE_RULES,
        rawQrToken: validTokenA,
        deviceNowMs: Date.parse('2026-12-10T09:05:00.000Z'),
        clockOffsetMs: 0,
        rosterByProfileId: rosterMap,
        lastAcceptedAt: '2026-12-10T09:05:00.000Z',
      })
    ).toEqual({
      outcome: 'cooldown_suppressed',
      profileId: STUDENT_A_ID,
      displayName: 'Student Alpha',
      retryAfterSecs: SAMPLE_RULES.cooldownSecs,
      lastAcceptedAt: '2026-12-10T09:05:00.000Z',
    });

    expect(
      evaluateLocalScan({
        rules: SAMPLE_RULES,
        rawQrToken: validTokenA,
        deviceNowMs: Date.parse('2026-12-10T09:04:49.500Z'),
        clockOffsetMs: 0,
        rosterByProfileId: rosterMap,
        lastAcceptedAt: '2026-12-10T09:05:00.000Z',
      })
    ).toEqual({
      outcome: 'cooldown_suppressed',
      profileId: STUDENT_A_ID,
      displayName: 'Student Alpha',
      retryAfterSecs: 311,
      lastAcceptedAt: '2026-12-10T09:05:00.000Z',
    });

    const checkOutDecision = evaluateLocalScan({
      rules: SAMPLE_RULES,
      rawQrToken: validTokenA,
      deviceNowMs: Date.parse('2026-12-10T09:09:00.000Z'),
      clockOffsetMs: 60_000,
      rosterByProfileId: {
        [STUDENT_A_ID]: { displayName: 'Student Alpha', qrTokenDigest: digestA },
      },
      lastAcceptedAt: '2026-12-10T09:05:00.000Z',
    });
    expect(checkOutDecision).toEqual({
      outcome: 'accepted_check_out',
      profileId: STUDENT_A_ID,
      displayName: 'Student Alpha',
      verifiedOffline: true,
      adjustedScannedAt: '2026-12-10T09:10:00.000Z',
    });

    // Uncached student queues as verifiedOffline: false with null displayName
    expect(
      evaluateLocalScan({
        rules: SAMPLE_RULES,
        rawQrToken: uncachedToken,
        deviceNowMs: Date.parse('2026-12-10T09:20:00.000Z'),
        clockOffsetMs: 0,
        rosterByProfileId: rosterMap,
      })
    ).toEqual({
      outcome: 'accepted_check_in',
      profileId: UNCACHED_STUDENT_ID,
      displayName: null,
      status: 'late',
      verifiedOffline: false,
      adjustedScannedAt: '2026-12-10T09:20:00.000Z',
    });
  });

  it('reconciles multi-officer out-of-order scans idempotently and resolves auto-checkout vs delayed scan', () => {
    expect(reconcileStudentScans(SAMPLE_RULES, [])).toBeNull();

    // Out-of-order scans + duplicate clientScanId + cooldown drop + latest check-out wins
    const reconciled = reconcileStudentScans(SAMPLE_RULES, [
      {
        clientScanId: SCAN_3_ID,
        studentProfileId: STUDENT_A_ID,
        adjustedScannedAt: '2026-12-10T09:25:00.000Z',
      },
      {
        clientScanId: SCAN_2_ID,
        studentProfileId: STUDENT_A_ID,
        adjustedScannedAt: '2026-12-10T09:07:00.000Z', // within 300s of 09:05 -> dropped
      },
      {
        clientScanId: SCAN_1_ID,
        studentProfileId: STUDENT_A_ID,
        adjustedScannedAt: '2026-12-10T09:05:00.000Z',
      },
      {
        clientScanId: SCAN_1_ID, // duplicate retry
        studentProfileId: STUDENT_A_ID,
        adjustedScannedAt: '2026-12-10T09:05:00.000Z',
      },
      {
        clientScanId: SCAN_4_ID,
        studentProfileId: STUDENT_A_ID,
        adjustedScannedAt: '2026-12-10T10:15:00.000Z',
      },
    ]);

    expect(reconciled).toEqual({
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      checkedInAt: '2026-12-10T09:05:00.000Z',
      checkedOutAt: '2026-12-10T10:15:00.000Z',
      checkoutSource: 'scan',
      status: 'present',
    });

    // Auto-checkout before threshold vs at threshold vs overridden by delayed officer scan
    const openCheckIn = reconcileStudentScans(
      SAMPLE_RULES,
      [
        {
          clientScanId: SCAN_1_ID,
          studentProfileId: STUDENT_B_ID,
          adjustedScannedAt: '2026-12-10T09:20:00.000Z',
        },
      ],
      '2026-12-10T11:19:59.000Z'
    );
    expect(openCheckIn).toEqual({
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_B_ID,
      checkedInAt: '2026-12-10T09:20:00.000Z',
      checkedOutAt: null,
      checkoutSource: null,
      status: 'late',
    });

    const autoCheckedOut = applyAutoCheckout(
      SAMPLE_RULES,
      openCheckIn!,
      '2026-12-10T11:20:00.000Z'
    );
    expect(autoCheckedOut).toEqual({
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_B_ID,
      checkedInAt: '2026-12-10T09:20:00.000Z',
      checkedOutAt: '2026-12-10T11:20:00.000Z',
      checkoutSource: 'auto',
      status: 'late',
    });

    // applyAutoCheckout must never overwrite an existing 'scan' check-out
    expect(
      applyAutoCheckout(SAMPLE_RULES, reconciled!, '2026-12-10T18:00:00.000Z')
    ).toEqual(reconciled);

    // Delayed officer scan overrides prior auto-checkout when scans are replayed
    const convergedWithDelayedScan = reconcileStudentScans(
      SAMPLE_RULES,
      [
        {
          clientScanId: SCAN_1_ID,
          studentProfileId: STUDENT_B_ID,
          adjustedScannedAt: '2026-12-10T09:20:00.000Z',
        },
        {
          clientScanId: SCAN_2_ID,
          studentProfileId: STUDENT_B_ID,
          adjustedScannedAt: '2026-12-10T11:35:00.000Z',
        },
      ],
      '2026-12-10T12:00:00.000Z'
    );
    expect(convergedWithDelayedScan).toEqual({
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_B_ID,
      checkedInAt: '2026-12-10T09:20:00.000Z',
      checkedOutAt: '2026-12-10T11:35:00.000Z',
      checkoutSource: 'scan',
      status: 'late',
    });
  });
});

describe('supabase/functions/sync-attendance-scans Edge Function core', () => {
  it('enforces CORS, HTTP method, JWT claims/verifyUser, RBAC, event existence, and payload limits', async () => {
    const validTokenA = makeSignedQrToken(STUDENT_A_ID);
    const baseBody = {
      eventId: EVENT_ONSITE_ID,
      scans: [
        {
          clientScanId: SCAN_1_ID,
          qrToken: validTokenA,
          adjustedScannedAt: '2026-12-10T09:05:00.000Z',
          clockOffsetMs: 0,
        },
      ],
    };

    const deps = makeSyncDeps();

    // CORS preflight
    const okPreflight = await handleSyncAttendanceScansRequest(
      makeSyncRequest({}, { method: 'OPTIONS', authorization: null }),
      deps
    );
    expect(okPreflight.status).toBe(204);
    expect(okPreflight.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);

    const badPreflight = await handleSyncAttendanceScansRequest(
      makeSyncRequest({}, { method: 'OPTIONS', origin: 'https://evil.com', authorization: null }),
      deps
    );
    expect(badPreflight.status).toBe(403);

    // Wrong HTTP method
    const getRes = await handleSyncAttendanceScansRequest(
      makeSyncRequest({}, { method: 'GET' }),
      deps
    );
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get('Allow')).toBe('POST, OPTIONS');

    // Missing / malformed / expired JWT -> 401
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest(baseBody, { authorization: null }),
          deps
        )
      ).status
    ).toBe(401);
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest(baseBody, { authorization: 'Bearer not.a.jwt' }),
          deps
        )
      ).status
    ).toBe(401);
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest(baseBody, {
            authorization: `Bearer ${makeValidToken(OFFICER_A_ID, { exp: NOW_SECONDS - 10 })}`,
          }),
          deps
        )
      ).status
    ).toBe(401);

    // Subject mismatch -> 401
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest(baseBody, {
            authorization: `Bearer ${makeValidToken(STUDENT_A_ID)}`,
          }),
          deps
        )
      ).status
    ).toBe(401);

    // Content-Type & malformed JSON & oversized payload
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest(baseBody, { contentType: 'text/plain' }),
          deps
        )
      ).status
    ).toBe(400);
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest({}, { rawBody: '{invalid-json' }),
          deps
        )
      ).status
    ).toBe(400);
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest(baseBody, {
            contentLength: String(MAX_SYNC_BODY_BYTES + 1),
          }),
          deps
        )
      ).status
    ).toBe(413);

    const oversizedStream = new NativeReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_SYNC_BODY_BYTES + 16));
        controller.close();
      },
    });
    const streamReq = new Request(
      `${SUPABASE_URL}/functions/v1/sync-attendance-scans`,
      {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          Authorization: `Bearer ${makeValidToken(OFFICER_A_ID)}`,
          'Content-Type': 'application/json',
        },
        body: oversizedStream as unknown as BodyInit,
        duplex: 'half',
      } as RequestInit & { duplex: 'half' }
    );
    expect((await handleSyncAttendanceScansRequest(streamReq, deps)).status).toBe(413);

    // Over batch limit -> 400
    const tooManyScans = Array.from({ length: MAX_SYNC_SCANS_PER_BATCH + 1 }, (_, i) => ({
      clientScanId: `90000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      qrToken: validTokenA,
      adjustedScannedAt: '2026-12-10T09:05:00.000Z',
      clockOffsetMs: 0,
    }));
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest({ eventId: EVENT_ONSITE_ID, scans: tooManyScans }),
          deps
        )
      ).status
    ).toBe(400);

    // Student & non-host officer -> 403
    const studentDeps = makeSyncDeps({
      verifyUser: jest.fn().mockResolvedValue({ id: STUDENT_A_ID }),
      loadAuthorizationContext: jest.fn().mockResolvedValue({
        callerRole: 'student',
        callerActive: true,
        eventExists: true,
        eventActive: true,
        eventModality: 'onsite',
        eventStatus: 'published',
        isHostOrgOfficer: false,
      }),
    });
    const studentRes = await handleSyncAttendanceScansRequest(
      makeSyncRequest(baseBody, {
        authorization: `Bearer ${makeValidToken(STUDENT_A_ID)}`,
      }),
      studentDeps
    );
    expect(studentRes.status).toBe(403);
    expect(studentDeps.commitScanBatch).not.toHaveBeenCalled();

    // Missing/deleted event for admin -> 404
    const missingEventAdminDeps = makeSyncDeps({
      verifyUser: jest.fn().mockResolvedValue({ id: ADMIN_ID }),
      loadAuthorizationContext: jest.fn().mockResolvedValue({
        callerRole: 'admin',
        callerActive: true,
        eventExists: false,
        eventActive: false,
        eventModality: null,
        eventStatus: null,
        isHostOrgOfficer: false,
      }),
    });
    expect(
      (
        await handleSyncAttendanceScansRequest(
          makeSyncRequest(baseBody, {
            authorization: `Bearer ${makeValidToken(ADMIN_ID)}`,
          }),
          missingEventAdminDeps
        )
      ).status
    ).toBe(404);

    // Online event -> 400
    const onlineEventDeps = makeSyncDeps({
      loadAuthorizationContext: jest.fn().mockResolvedValue({
        callerRole: 'officer',
        callerActive: true,
        eventExists: true,
        eventActive: true,
        eventModality: 'online',
        eventStatus: 'published',
        isHostOrgOfficer: true,
      }),
    });
    expect(
      (await handleSyncAttendanceScansRequest(makeSyncRequest(baseBody), onlineEventDeps)).status
    ).toBe(400);

    // Draft and archived events reject attendance sync with 400 before loading secrets/committing, while completed events allow delayed sync (200)
    for (const blockedStatus of ['draft', 'archived'] as const) {
      const blockedStatusDeps = makeSyncDeps({
        loadAuthorizationContext: jest.fn().mockResolvedValue({
          callerRole: 'officer',
          callerActive: true,
          eventExists: true,
          eventActive: true,
          eventModality: 'onsite',
          eventStatus: blockedStatus,
          isHostOrgOfficer: true,
        }),
      });
      const blockedStatusRes = await handleSyncAttendanceScansRequest(
        makeSyncRequest(baseBody),
        blockedStatusDeps
      );
      expect(blockedStatusRes.status).toBe(400);
      expect(blockedStatusDeps.loadQrSecret).not.toHaveBeenCalled();
      expect(blockedStatusDeps.commitScanBatch).not.toHaveBeenCalled();
    }

    const completedEventDeps = makeSyncDeps({
      loadAuthorizationContext: jest.fn().mockResolvedValue({
        callerRole: 'officer',
        callerActive: true,
        eventExists: true,
        eventActive: true,
        eventModality: 'onsite',
        eventStatus: 'completed',
        isHostOrgOfficer: true,
      }),
    });
    const completedRes = await handleSyncAttendanceScansRequest(
      makeSyncRequest(baseBody),
      completedEventDeps
    );
    expect(completedRes.status).toBe(200);
    expect(completedEventDeps.commitScanBatch).toHaveBeenCalledTimes(1);

    // Unavailable QR secret -> 500
    const noSecretDeps = makeSyncDeps({
      loadQrSecret: jest.fn().mockResolvedValue(null),
    });
    expect(
      (await handleSyncAttendanceScansRequest(makeSyncRequest(baseBody), noSecretDeps)).status
    ).toBe(500);
  });

  it('verifies permanent QR HMACs, rejects tampered/invalid tokens partially, flags clock skew, deduplicates intra-batch retries, and merges DB rejections', async () => {
    const hmacKey = await createHmacKey(TEST_QR_SECRET, 'QR secret');
    const expectedSigA = (await signHmacHex(`v1:${STUDENT_A_ID}`, hmacKey)).slice(0, 24);
    const tokenA = `v1.${STUDENT_A_ID}.${expectedSigA}`;
    const tokenB = makeSignedQrToken(STUDENT_B_ID);
    const tokenDeleted = makeSignedQrToken(UNCACHED_STUDENT_ID);
    const forgedToken = `v1.${STUDENT_A_ID}.${'0'.repeat(24)}`;

    const capturedBatches: CommitAttendanceScanBatchInput[] = [];
    const deps = makeSyncDeps({
      commitScanBatch: jest.fn().mockImplementation(
        async (input: CommitAttendanceScanBatchInput) => {
          capturedBatches.push(input);
          const dbRejectedId = SCAN_4_ID;
          const validRows = input.scans.filter(
            (s) => s.client_scan_id !== dbRejectedId
          );
          return {
            acceptedCount: validRows.length,
            duplicateCount: 0,
            skewFlaggedCount: validRows.filter((s) => s.skew_flagged).length,
            rejectedScans: [
              {
                clientScanId: dbRejectedId,
                reason: 'inactive_or_missing_profile',
                message: 'Student profile is missing or soft-deleted.',
              },
            ],
            reconciledRecords: validRows.map((scan, idx) => ({
              id: `91000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
              event_id: input.eventId,
              student_profile_id: scan.student_profile_id,
              checked_in_at: scan.adjusted_scanned_at,
              checked_out_at: null,
              checkout_source: null,
              status: 'present' as const,
            })),
          };
        }
      ),
    });

    const req = makeSyncRequest({
      eventId: EVENT_ONSITE_ID,
      scans: [
        {
          clientScanId: SCAN_1_ID,
          qrToken: tokenA,
          adjustedScannedAt: new Date(NOW_MS - 60_000).toISOString(),
          clockOffsetMs: 0,
        },
        {
          clientScanId: SCAN_1_ID, // intra-batch duplicate
          qrToken: tokenA,
          adjustedScannedAt: new Date(NOW_MS - 60_000).toISOString(),
          clockOffsetMs: 0,
        },
        {
          clientScanId: SCAN_2_ID, // large clock offset -> skewFlagged: true
          qrToken: tokenB,
          adjustedScannedAt: new Date(NOW_MS - 120_000).toISOString(),
          clockOffsetMs: MAX_CLOCK_SKEW_MS + 5_000,
        },
        {
          clientScanId: SCAN_3_ID, // forged HMAC -> rejected before DB
          qrToken: forgedToken,
          adjustedScannedAt: new Date(NOW_MS - 30_000).toISOString(),
          clockOffsetMs: 0,
        },
        {
          clientScanId: '90000000-0000-4000-8000-000000000009', // invalid format -> rejected before DB
          qrToken: 'g1.not-permanent.1234',
          adjustedScannedAt: new Date(NOW_MS - 30_000).toISOString(),
          clockOffsetMs: 0,
        },
        {
          clientScanId: SCAN_4_ID, // valid HMAC but soft-deleted in DB + skew offset
          qrToken: tokenDeleted,
          adjustedScannedAt: new Date(NOW_MS - 30_000).toISOString(),
          clockOffsetMs: MAX_CLOCK_SKEW_MS + 1_000,
        },
      ],
    });

    const res = await handleSyncAttendanceScansRequest(req, deps);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const body = SyncAttendanceScansResponseSchema.parse(await res.json());
    expect(body.eventId).toBe(EVENT_ONSITE_ID);
    expect(body.acceptedCount).toBe(2);
    expect(body.duplicateCount).toBe(1);
    expect(body.rejectedCount).toBe(3);
    // SCAN_4_ID was rejected by DB, so only SCAN_2_ID counts toward skewFlaggedCount
    expect(body.skewFlaggedCount).toBe(1);
    expect(body.rejectedScans).toEqual([
      {
        clientScanId: SCAN_3_ID,
        reason: 'invalid_qr_signature',
        message: 'QR token cryptographic signature verification failed.',
      },
      {
        clientScanId: '90000000-0000-4000-8000-000000000009',
        reason: 'invalid_qr_format',
        message: 'QR token does not match permanent v1.<uuid>.<24hex> format.',
      },
      {
        clientScanId: SCAN_4_ID,
        reason: 'inactive_or_missing_profile',
        message: 'Student profile is missing or soft-deleted.',
      },
    ]);

    expect(capturedBatches).toHaveLength(1);
    expect(capturedBatches[0].scans).toHaveLength(3);
    expect(capturedBatches[0].scans.map((s) => s.skew_flagged)).toEqual([
      false,
      true,
      true,
    ]);

    // All-invalid batch must skip DB commit RPC cleanly
    const allBadDeps = makeSyncDeps();
    const allBadRes = await handleSyncAttendanceScansRequest(
      makeSyncRequest({
        eventId: EVENT_ONSITE_ID,
        scans: [
          {
            clientScanId: SCAN_3_ID,
            qrToken: forgedToken,
            adjustedScannedAt: new Date(NOW_MS).toISOString(),
            clockOffsetMs: 0,
          },
        ],
      }),
      allBadDeps
    );
    expect(allBadRes.status).toBe(200);
    expect(allBadDeps.commitScanBatch).not.toHaveBeenCalled();
    const allBadJson = SyncAttendanceScansResponseSchema.parse(await allBadRes.json());
    expect(allBadJson.acceptedCount).toBe(0);
    expect(allBadJson.rejectedCount).toBe(1);
    expect(allBadJson.skewFlaggedCount).toBe(0);
  });

  it('deduplicates intra-batch invalid scans, propagates client_scan_id_conflict, and trusts RPC skewFlaggedCount on retries', async () => {
    const tokenA = makeSignedQrToken(STUDENT_A_ID);
    const tokenB = makeSignedQrToken(STUDENT_B_ID);
    const forgedToken = `v1.${STUDENT_A_ID}.${'0'.repeat(24)}`;

    // Intra-batch duplicates of invalid-format or forged-HMAC scans must emit one rejection each.
    const dupInvalidDeps = makeSyncDeps();
    const dupInvalidRes = await handleSyncAttendanceScansRequest(
      makeSyncRequest({
        eventId: EVENT_ONSITE_ID,
        scans: [
          {
            clientScanId: SCAN_3_ID,
            qrToken: forgedToken,
            adjustedScannedAt: new Date(NOW_MS - 30_000).toISOString(),
            clockOffsetMs: 0,
          },
          {
            clientScanId: SCAN_3_ID,
            qrToken: forgedToken,
            adjustedScannedAt: new Date(NOW_MS - 30_000).toISOString(),
            clockOffsetMs: 0,
          },
          {
            clientScanId: SCAN_4_ID,
            qrToken: 'g1.not-permanent.1234',
            adjustedScannedAt: new Date(NOW_MS - 20_000).toISOString(),
            clockOffsetMs: 0,
          },
          {
            clientScanId: SCAN_4_ID,
            qrToken: 'g1.not-permanent.1234',
            adjustedScannedAt: new Date(NOW_MS - 20_000).toISOString(),
            clockOffsetMs: 0,
          },
        ],
      }),
      dupInvalidDeps
    );
    expect(dupInvalidRes.status).toBe(200);
    expect(dupInvalidDeps.commitScanBatch).not.toHaveBeenCalled();
    const dupInvalidBody = SyncAttendanceScansResponseSchema.parse(
      await dupInvalidRes.json()
    );
    expect(dupInvalidBody.acceptedCount).toBe(0);
    expect(dupInvalidBody.duplicateCount).toBe(2);
    expect(dupInvalidBody.rejectedCount).toBe(2);
    expect(dupInvalidBody.skewFlaggedCount).toBe(0);
    expect(dupInvalidBody.rejectedScans.map((item) => item.clientScanId)).toEqual([
      SCAN_3_ID,
      SCAN_4_ID,
    ]);

    // Retried skew-flagged scan must keep skewFlaggedCount = 0 from RPC and propagate client_scan_id_conflict.
    const retryAndConflictDeps = makeSyncDeps({
      commitScanBatch: jest.fn().mockResolvedValue({
        acceptedCount: 1,
        duplicateCount: 1,
        skewFlaggedCount: 0,
        rejectedScans: [
          {
            clientScanId: SCAN_1_ID,
            reason: 'client_scan_id_conflict',
            message: 'client_scan_id already belongs to a different event.',
          },
        ],
        reconciledRecords: [
          {
            id: RECORD_1_ID,
            event_id: EVENT_ONSITE_ID,
            student_profile_id: STUDENT_B_ID,
            checked_in_at: new Date(NOW_MS - 10_000).toISOString(),
            checked_out_at: null,
            checkout_source: null,
            status: 'present',
          },
        ],
      }),
    });

    const retryAndConflictRes = await handleSyncAttendanceScansRequest(
      makeSyncRequest({
        eventId: EVENT_ONSITE_ID,
        scans: [
          {
            clientScanId: SCAN_1_ID, // conflicts on another event
            qrToken: tokenA,
            adjustedScannedAt: new Date(NOW_MS - 60_000).toISOString(),
            clockOffsetMs: MAX_CLOCK_SKEW_MS + 10_000,
          },
          {
            clientScanId: SCAN_2_ID, // skew-flagged duplicate retry
            qrToken: tokenB,
            adjustedScannedAt: new Date(NOW_MS - 40_000).toISOString(),
            clockOffsetMs: MAX_CLOCK_SKEW_MS + 10_000,
          },
          {
            clientScanId: SCAN_3_ID, // fresh valid non-skew scan
            qrToken: tokenB,
            adjustedScannedAt: new Date(NOW_MS - 10_000).toISOString(),
            clockOffsetMs: 0,
          },
        ],
      }),
      retryAndConflictDeps
    );
    expect(retryAndConflictRes.status).toBe(200);
    const retryAndConflictBody = SyncAttendanceScansResponseSchema.parse(
      await retryAndConflictRes.json()
    );
    expect(retryAndConflictBody.acceptedCount).toBe(1);
    expect(retryAndConflictBody.duplicateCount).toBe(1);
    expect(retryAndConflictBody.skewFlaggedCount).toBe(0);
    expect(retryAndConflictBody.rejectedCount).toBe(1);
    expect(retryAndConflictBody.rejectedScans).toEqual([
      {
        clientScanId: SCAN_1_ID,
        reason: 'client_scan_id_conflict',
        message: 'client_scan_id already belongs to a different event.',
      },
    ]);
  });

  it('caches QR HMAC secret for 60s and adapts RPC database responses', async () => {
    let now = 10_000;
    const fetchQrSecret = jest
      .fn()
      .mockResolvedValue({ qrHmacSecret: TEST_QR_SECRET });
    const resolver = createQrSecretResolver({
      readEnv: () => undefined,
      fetchQrSecret,
      cacheTtlMs: VAULT_SECRET_CACHE_TTL_MS,
      nowMs: () => now,
    });

    await expect(resolver()).resolves.toBe(TEST_QR_SECRET);
    now += 30_000;
    await expect(resolver()).resolves.toBe(TEST_QR_SECRET);
    expect(fetchQrSecret).toHaveBeenCalledTimes(1);

    now += VAULT_SECRET_CACHE_TTL_MS;
    await expect(resolver()).resolves.toBe(TEST_QR_SECRET);
    expect(fetchQrSecret).toHaveBeenCalledTimes(2);

    const envResolver = createQrSecretResolver({
      readEnv: (k) => (k === 'QR_HMAC_SECRET' ? 'short' : undefined),
      fetchQrSecret,
    });
    await expect(envResolver()).resolves.toBeNull();

    const rpcSpy = jest
      .fn()
      .mockResolvedValueOnce({ data: { qrHmacSecret: TEST_QR_SECRET }, error: null })
      .mockResolvedValueOnce({
        data: {
          acceptedCount: 1,
          duplicateCount: 0,
          skewFlaggedCount: 1,
          rejectedScans: [],
          reconciledRecords: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
      .mockResolvedValueOnce({
        data: {
          acceptedCount: 1,
          duplicateCount: 0,
          rejectedScans: [],
          reconciledRecords: [],
        },
        error: null,
      });
    const adapter = createSyncRpcDatabaseAdapter({ rpc: rpcSpy });

    await expect(adapter.fetchQrSecret()).resolves.toEqual({
      qrHmacSecret: TEST_QR_SECRET,
    });
    await expect(
      adapter.commitScanBatch({
        eventId: EVENT_ONSITE_ID,
        officerId: OFFICER_A_ID,
        scans: [],
        nowIso: new Date(NOW_MS).toISOString(),
      })
    ).resolves.toEqual({
      acceptedCount: 1,
      duplicateCount: 0,
      skewFlaggedCount: 1,
      rejectedScans: [],
      reconciledRecords: [],
    });
    await expect(
      adapter.commitScanBatch({
        eventId: EVENT_ONSITE_ID,
        officerId: OFFICER_A_ID,
        scans: [],
        nowIso: new Date(NOW_MS).toISOString(),
      })
    ).rejects.toThrow('boom');
    await expect(
      adapter.commitScanBatch({
        eventId: EVENT_ONSITE_ID,
        officerId: OFFICER_A_ID,
        scans: [],
        nowIso: new Date(NOW_MS).toISOString(),
      })
    ).rejects.toThrow('Unexpected sync_attendance_scans_batch RPC payload.');
  });

  it('normalizes offset timestamps to canonical UTC, rejects invalid timezone offsets, and aligns clockOffsetMs with signed int4 bounds', async () => {
    const tokenA = makeSignedQrToken(STUDENT_A_ID);
    const capturedBatches: CommitAttendanceScanBatchInput[] = [];
    const deps = makeSyncDeps({
      commitScanBatch: jest.fn().mockImplementation(
        async (input: CommitAttendanceScanBatchInput) => {
          capturedBatches.push(input);
          return {
            acceptedCount: input.scans.length,
            duplicateCount: 0,
            skewFlaggedCount: input.scans.filter((s) => s.skew_flagged).length,
            rejectedScans: [],
            reconciledRecords: [],
          };
        }
      ),
    });

    const offsetRes = await handleSyncAttendanceScansRequest(
      makeSyncRequest({
        eventId: EVENT_ONSITE_ID,
        scans: [
          {
            clientScanId: SCAN_1_ID,
            qrToken: tokenA,
            adjustedScannedAt: '2026-12-10T17:05:00+08:00',
            clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS,
          },
        ],
      }),
      deps
    );
    expect(offsetRes.status).toBe(200);
    expect(capturedBatches).toHaveLength(1);
    expect(capturedBatches[0].scans[0].adjusted_scanned_at).toBe(
      '2026-12-10T09:05:00.000Z'
    );
    expect(capturedBatches[0].scans[0].clock_offset_ms).toBe(MAX_CLOCK_OFFSET_ABS_MS);

    for (const invalidTimestamp of [
      '2026-12-10T09:05:00+16:00',
      '2026-12-10T09:05:00-16:00',
      '2026-12-10T09:05:00+08:60',
    ]) {
      const badTsRes = await handleSyncAttendanceScansRequest(
        makeSyncRequest({
          eventId: EVENT_ONSITE_ID,
          scans: [
            {
              clientScanId: SCAN_2_ID,
              qrToken: tokenA,
              adjustedScannedAt: invalidTimestamp,
              clockOffsetMs: 0,
            },
          ],
        }),
        deps
      );
      expect(badTsRes.status).toBe(400);
    }

    for (const badOffset of [MAX_CLOCK_OFFSET_ABS_MS + 1, -MAX_CLOCK_OFFSET_ABS_MS - 1]) {
      const badOffsetRes = await handleSyncAttendanceScansRequest(
        makeSyncRequest({
          eventId: EVENT_ONSITE_ID,
          scans: [
            {
              clientScanId: SCAN_3_ID,
              qrToken: tokenA,
              adjustedScannedAt: '2026-12-10T09:05:00.000Z',
              clockOffsetMs: badOffset,
            },
          ],
        }),
        deps
      );
      expect(badOffsetRes.status).toBe(400);
    }

    expect(capturedBatches).toHaveLength(1);
  });
});

describe('spec-06 static SQL, config, Edge Function boundary, seed, and Postman contracts', () => {
  const migrationSql = nodeFs.readFileSync(
    nodePath.join(
      REPO_ROOT,
      'supabase',
      'migrations',
      '20261202000001_spec06_events_and_offline_qr.sql'
    ),
    'utf8'
  );
  const configToml = nodeFs.readFileSync(
    nodePath.join(REPO_ROOT, 'supabase', 'config.toml'),
    'utf8'
  );
  const seedSql = nodeFs.readFileSync(
    nodePath.join(
      REPO_ROOT,
      'supabase',
      'development',
      '01_web_admin_placeholder_data.sql'
    ),
    'utf8'
  );
  const packageJsonRaw = nodeFs.readFileSync(
    nodePath.join(REPO_ROOT, 'package.json'),
    'utf8'
  );
  const rlsTestSql = nodeFs.readFileSync(
    nodePath.join(REPO_ROOT, 'tests', 'api', 'events-offline-qr-rls.sql'),
    'utf8'
  );
  const postmanRaw = nodeFs.readFileSync(
    nodePath.join(REPO_ROOT, 'tests', 'api', 'attendance-sync.postman_collection.json'),
    'utf8'
  );

  it('verifies SQL migration enforces RLS + FORCE RLS, column-level meeting_url protection, guards, RPCs, and pg_cron', () => {
    for (const table of [
      'events',
      'event_registrations',
      'attendance_scans',
      'attendance_records',
    ]) {
      expect(migrationSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
      expect(migrationSql).toContain(`ALTER TABLE public.${table} FORCE ROW LEVEL SECURITY;`);
      expect(migrationSql).toContain(
        `REVOKE ALL ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`
      );
    }

    expect(migrationSql).toMatch(/GRANT SELECT \(\s*id,\s*organization_id,/s);
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.guard_events_mutation()');
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.is_trusted_storage_origin(p_origin text)'
    );
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.guard_events_flyer_url()');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.list_visible_events(');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.get_event_meeting_url(');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.register_for_event(');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.cancel_event_registration(');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.soft_delete_event(');
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.soft_delete_event(uuid) FROM PUBLIC, anon;'
    );
    expect(migrationSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.soft_delete_event(uuid) TO authenticated;'
    );
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.is_trusted_storage_origin(text) FROM PUBLIC, anon;'
    );
    expect(migrationSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.is_trusted_storage_origin(text) TO authenticated, service_role;'
    );
    expect(migrationSql).toContain("name = 'myccs_supabase_public_url'");
    expect(migrationSql).toContain("name = 'myccs_allow_loopback_storage_origin'");
    expect(migrationSql).not.toContain("current_setting('app.supabase_public_url'");
    expect(migrationSql).not.toContain("current_setting('app.allow_loopback_storage_origin'");
    expect(migrationSql).not.toContain('\\.supabase\\.co$');
    expect(migrationSql).toContain("v_event.status IN ('draft', 'archived')");
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.get_event_attendance_bootstrap('
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.get_attendance_qr_secret()'
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.reconcile_event_attendance_records('
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.sync_attendance_scans_batch('
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.run_attendance_auto_checkout('
    );
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.finalize_event_auto_checkout('
    );
    expect(migrationSql).toContain("extname = 'pg_cron'");
    expect(migrationSql).toContain('ON CONFLICT (client_scan_id) DO NOTHING');
    expect(migrationSql).toContain('WITH version_keys AS MATERIALIZED');
    expect(migrationSql).toContain('jsonb_agg(');
    expect(migrationSql).toContain("'client_scan_id_conflict'");
    expect(migrationSql).toContain("'skewFlaggedCount'");
    expect(migrationSql).toContain('DISTINCT ON (r.client_scan_id)');
    expect(migrationSql).not.toContain('get_pii_encryption_key_for_version(p.key_version)');
    expect(migrationSql).not.toContain('v_rejected_scans || jsonb_build_array');
    expect(migrationSql).not.toContain('v_reconciled || jsonb_build_array');

    const hardeningSql = nodeFs.readFileSync(
      nodePath.join(
        REPO_ROOT,
        'supabase',
        'migrations',
        '20261220000001_harden_security_audit_findings.sql'
      ),
      'utf8'
    );
    expect(hardeningSql).toContain('chk_events_description_length');
    expect(hardeningSql).toContain('public.ensure_active_session_claimed(');
    expect(hardeningSql).toContain('public.commit_organization_media_url(');
    expect(hardeningSql).toContain('jsonb_array_length(v_raw_val) > 20');
    expect(hardeningSql).toContain('FOR SHARE OF om');
  });

  it('verifies supabase/config.toml, ESZip boundary, dev seed events, and package.json db:test', () => {
    expect(configToml).toMatch(/\[functions\.sync-attendance-scans\]\r?\nverify_jwt = false/);

    for (const filePath of [
      nodePath.join(REPO_ROOT, 'supabase', 'functions', '_shared', 'attendance-engine.ts'),
      nodePath.join(REPO_ROOT, 'supabase', 'functions', 'sync-attendance-scans', 'core.ts'),
      nodePath.join(REPO_ROOT, 'supabase', 'functions', 'sync-attendance-scans', 'index.ts'),
    ]) {
      const content = nodeFs.readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/from\s+['"]\.\.\/\.\.\/\.\.\/shared/);
    }

    const denoJson = JSON.parse(
      nodeFs.readFileSync(
        nodePath.join(REPO_ROOT, 'supabase', 'functions', 'sync-attendance-scans', 'deno.json'),
        'utf8'
      )
    ) as { imports: Record<string, string> };
    expect(denoJson.imports['@supabase/supabase-js']).toBe('npm:@supabase/supabase-js@2.119.2');
    expect(denoJson.imports['../_shared/attendance-engine']).toBe(
      '../_shared/attendance-engine.ts'
    );

    const rootSeedSql = nodeFs.readFileSync(
      nodePath.join(REPO_ROOT, 'supabase', 'seed.sql'),
      'utf8'
    );
    expect(rootSeedSql).toContain("'myccs_supabase_public_url'");
    expect(rootSeedSql).toContain("'http://127.0.0.1:54321'");
    expect(seedSql).toContain("'myccs_supabase_public_url'");
    expect(seedSql).toContain("'http://127.0.0.1:54321'");
    expect(seedSql).toContain('INSERT INTO public.events');
    expect(seedSql).toContain('https://meet.google.com/myccs-dev-guild-sync');
    const pkg = JSON.parse(packageJsonRaw) as { scripts: { 'db:test': string } };
    expect(pkg.scripts['db:test']).toContain('tests/api/events-offline-qr-rls.sql');
  });

  it('validates rolled-back SQL test and Postman v2.1 collection integrity', () => {
    expect(rlsTestSql).toMatch(/BEGIN;/);
    expect(rlsTestSql).toMatch(/ROLLBACK;\s*$/);
    for (const marker of [
      'has_column_privilege',
      'guard_events_mutation',
      'is_trusted_storage_origin',
      'guard_events_flyer_url',
      'myccs_supabase_public_url',
      'myccs_allow_loopback_storage_origin',
      'https://media.myccs.edu.ph',
      'register_for_event',
      'soft_delete_event',
      'get_event_attendance_bootstrap',
      'sync_attendance_scans_batch',
      'run_attendance_auto_checkout',
      'finalize_event_auto_checkout',
      'token_mismatch',
      'inactive_or_missing_profile',
      'client_scan_id_conflict',
      'skewFlaggedCount',
      'https://evil.example/storage/v1/object/public/org-media/',
      'https://other-project.supabase.co/storage/v1/object/public/org-media/',
      'https://myccs-prod.supabase.co',
      'http://127.0.0.1:54321/storage/v1/object/public/org-media/',
      'SET LOCAL ROLE service_role',
      'SET LOCAL ROLE authenticated',
      'SET LOCAL ROLE anon',
    ]) {
      expect(rlsTestSql).toContain(marker);
    }

    type PostmanItem = {
      name: string;
      request?: { body?: { mode?: string; raw?: string } };
      event?: Array<{ listen: string; script: { exec: string[] } }>;
    };
    const collection = JSON.parse(postmanRaw) as {
      info: { schema: string };
      variable: Array<{ key: string; value: string }>;
      item: Array<{ name: string; item: PostmanItem[] }>;
    };

    expect(collection.info.schema).toBe(
      'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
    );
    for (const variable of collection.variable) {
      expect(variable.value).toBe('');
    }
    expect(postmanRaw).not.toMatch(/sb_secret_|eyJhbGciOi/);

    expect(postmanRaw).toContain('Date.now() - 30 * 60000');
    expect(postmanRaw).not.toContain("'2026-12-10T09:00:00.000Z'");

    const requests = collection.item.flatMap((folder) => folder.item);
    const parsedBodiesByName = new Map<
      string,
      {
        eventId: string;
        scans: Array<{
          clientScanId: string;
          qrToken: string;
          adjustedScannedAt: string;
          clockOffsetMs: number;
        }>;
      }
    >();
    for (const req of requests) {
      if (req.request?.body?.mode === 'raw' && typeof req.request.body.raw === 'string') {
        const substituted = req.request.body.raw
          .replace(/\{\{ONSITE_EVENT_ID\}\}/g, EVENT_ONSITE_ID)
          .replace(/\{\{STUDENT_A_ID\}\}/g, STUDENT_A_ID)
          .replace(/\{\{STUDENT_A_QR_TOKEN\}\}/g, makeSignedQrToken(STUDENT_A_ID))
          .replace(/\{\{STUDENT_B_QR_TOKEN\}\}/g, makeSignedQrToken(STUDENT_B_ID))
          .replace(/\{\{RUN_SCAN_A_IN\}\}/g, SCAN_1_ID)
          .replace(/\{\{RUN_SCAN_A_FORGED\}\}/g, SCAN_2_ID)
          .replace(/\{\{RUN_SCAN_A_COOLDOWN\}\}/g, SCAN_3_ID)
          .replace(/\{\{RUN_SCAN_A_OUT\}\}/g, SCAN_4_ID)
          .replace(/\{\{RUN_SCAN_B_SKEW\}\}/g, RECORD_1_ID)
          .replace(/\{\{RUN_TS_IN\}\}/g, '2026-12-10T09:05:00.000Z')
          .replace(/\{\{RUN_TS_COOLDOWN\}\}/g, '2026-12-10T09:07:00.000Z')
          .replace(/\{\{RUN_TS_OUT\}\}/g, '2026-12-10T09:20:00.000Z')
          .replace(/\{\{RUN_TS_SKEW\}\}/g, '2026-12-10T09:20:00.000Z');
        expect(substituted).not.toMatch(/\{\{[^}]+\}\}/);
        const parsed = SyncAttendanceScansRequestSchema.parse(JSON.parse(substituted));
        parsedBodiesByName.set(req.name, parsed);
      }
    }

    const officer1Body = parsedBodiesByName.get(
      '[officer-1] POST sync valid check-in + tampered QR partial commit -> 200'
    );
    expect(
      officer1Body?.scans.map((scan) => ({
        clientScanId: scan.clientScanId,
        adjustedScannedAt: scan.adjustedScannedAt,
        clockOffsetMs: scan.clockOffsetMs,
      }))
    ).toEqual([
      {
        clientScanId: SCAN_1_ID,
        adjustedScannedAt: '2026-12-10T09:05:00.000Z',
        clockOffsetMs: 120,
      },
      {
        clientScanId: SCAN_2_ID,
        adjustedScannedAt: '2026-12-10T09:05:00.000Z',
        clockOffsetMs: 0,
      },
    ]);

    const officer2Body = parsedBodiesByName.get(
      '[officer-2] POST multi-officer batch + duplicate retry + skew flagging -> 200'
    );
    expect(
      officer2Body?.scans.map((scan) => ({
        clientScanId: scan.clientScanId,
        adjustedScannedAt: scan.adjustedScannedAt,
        clockOffsetMs: scan.clockOffsetMs,
      }))
    ).toEqual([
      {
        clientScanId: SCAN_4_ID,
        adjustedScannedAt: '2026-12-10T09:20:00.000Z',
        clockOffsetMs: 0,
      },
      {
        clientScanId: SCAN_3_ID,
        adjustedScannedAt: '2026-12-10T09:07:00.000Z',
        clockOffsetMs: 0,
      },
      {
        clientScanId: SCAN_1_ID,
        adjustedScannedAt: '2026-12-10T09:05:00.000Z',
        clockOffsetMs: 120,
      },
      {
        clientScanId: RECORD_1_ID,
        adjustedScannedAt: '2026-12-10T09:20:00.000Z',
        clockOffsetMs: 420000,
      },
    ]);

    const testScripts = requests
      .map((r) => r.event?.find((e) => e.listen === 'test')?.script.exec.join('\n') ?? '')
      .join('\n');
    for (const expectedStatus of ['403', '401', '200']) {
      expect(testScripts).toContain(`have.status(${expectedStatus})`);
    }
    expect(testScripts).toContain('invalid_qr_signature');
    expect(testScripts).toContain('skewFlaggedCount');
    expect(testScripts).toContain('no-store');
  });
});
