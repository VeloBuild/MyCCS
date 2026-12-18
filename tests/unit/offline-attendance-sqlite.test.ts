import type { SupabaseClient } from '@supabase/supabase-js';
import { SaveFormat, type ImageManipulatorContext } from 'expo-image-manipulator';
import {
  computeEventQrTokenDigest,
  type AttendanceStatus,
} from '../../shared/attendance-engine';
import { MAX_CLOCK_OFFSET_ABS_MS } from '../../supabase/functions/_shared/attendance-engine';
import type {
  AttendanceRecord,
  EventBootstrapResponse,
  SyncAttendanceScansRequest,
  SyncAttendanceScansResponse,
  VisibleEvent,
} from '../../shared/events';
import {
  MEDIA_STORAGE_BUCKET,
  OUTPUT_IMAGE_MIME_TYPE,
  type CompressImageResponse,
} from '../../shared/media-upload';
import {
  adaptEventsSupabaseClient,
  cancelEventRegistration,
  createEvent,
  fetchEventAttendanceBootstrap,
  fetchEventAttendanceRecords,
  fetchEventMeetingUrl,
  fetchMyAttendanceRecords,
  fetchVisibleEvents,
  finalizeEventAutoCheckout,
  registerForEvent,
  syncAttendanceScansBatch,
  updateEvent,
  uploadCompressedEventFlyer,
  type EventsSupabaseClient,
} from '../../src/services/events';
import {
  OfflineAttendanceStore,
  clearOfflineAttendanceOnSignOut,
  createOfflineAttendanceStore,
  openDefaultOfflineAttendanceDriver,
  registerOfflineStoreCleaner,
  type SqliteBindValue,
  type SqliteDatabaseDriver,
} from '../../src/services/offlineAttendanceDb';
import {
  NAME_UNAVAILABLE_PLACEHOLDER,
  createNameCipher,
  type KeyStorage,
} from '../../src/services/offlineNameCipher';
import {
  flushPendingScansForEvent,
  scanStudentQrOffline,
  syncEventBootstrapToOfflineCache,
} from '../../src/services/offlineAttendanceSync';

declare const require: (id: string) => unknown;

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: {
    JPEG: 'jpeg',
    PNG: 'png',
    WEBP: 'webp',
  },
  ImageManipulator: {
    manipulate: jest.fn(),
  },
}));

interface NodeSqliteStatement {
  run(...params: SqliteBindValue[]): { changes: number | bigint };
  get(...params: SqliteBindValue[]): unknown;
  all(...params: SqliteBindValue[]): unknown[];
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => NodeSqliteDatabase;
};

function createNodeSqliteDriver(db: NodeSqliteDatabase): SqliteDatabaseDriver {
  return {
    async execAsync(sql: string): Promise<void> {
      db.exec(sql);
    },
    async runAsync(
      sql: string,
      params: readonly SqliteBindValue[] = []
    ): Promise<{ changes: number }> {
      const result = db.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async getFirstAsync<T>(
      sql: string,
      params: readonly SqliteBindValue[] = []
    ): Promise<T | null> {
      const row = db.prepare(sql).get(...params);
      return (row as T | undefined) ?? null;
    },
    async getAllAsync<T>(
      sql: string,
      params: readonly SqliteBindValue[] = []
    ): Promise<T[]> {
      return db.prepare(sql).all(...params) as T[];
    },
    async withTransactionAsync(fn: () => Promise<void>): Promise<void> {
      db.exec('BEGIN IMMEDIATE');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (error) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore secondary rollback error.
        }
        throw error;
      }
    },
  };
}

const SUPABASE_URL = 'https://myccs-project.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_test_key_001';
const ACCESS_TOKEN = 'header.payload.signature';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ONSITE_ID = '33333333-3333-4333-8333-333333333333';
const EVENT_ONLINE_ID = '44444444-4444-4444-8444-444444444444';
const STUDENT_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STUDENT_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const STUDENT_C_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const UNCACHED_STUDENT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const REG_1_ID = '77777777-7777-4777-8777-777777777771';
const RECORD_1_ID = '88888888-8888-4888-8888-888888888881';
const RECORD_2_ID = '88888888-8888-4888-8888-888888888882';
const FLYER_ID = '99999999-9999-4999-8999-999999999991';

const EVENT_START_ISO = '2026-12-10T09:00:00.000Z';
const EVENT_END_ISO = '2026-12-10T12:00:00.000Z';
const EVENT_START_MS = Date.parse(EVENT_START_ISO);

const TOKEN_A = `v1.${STUDENT_A_ID}.111111111111111111111111`;
const TOKEN_A_TAMPERED = `v1.${STUDENT_A_ID}.999999999999999999999999`;
const TOKEN_B = `v1.${STUDENT_B_ID}.222222222222222222222222`;
const TOKEN_C = `v1.${STUDENT_C_ID}.333333333333333333333333`;
const TOKEN_UNCACHED = `v1.${UNCACHED_STUDENT_ID}.444444444444444444444444`;

function makeUuid(index: number): string {
  const suffix = String(index).padStart(12, '0');
  return `90000000-0000-4000-8000-${suffix}`;
}

function makeBootstrapResponse(
  overrides: Partial<EventBootstrapResponse> = {}
): EventBootstrapResponse {
  return {
    serverNow: '2026-12-10T08:45:00.000Z',
    event: {
      id: EVENT_ONSITE_ID,
      organization_id: ORG_ID,
      title: 'CCS Tech Summit',
      description: 'Annual college symposium',
      flyer_url: null,
      modality: 'onsite',
      meeting_url: null,
      capacity: 300,
      starts_at: EVENT_START_ISO,
      ends_at: EVENT_END_ISO,
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'ongoing',
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
    },
    roster: [
      {
        profileId: STUDENT_A_ID,
        displayName: 'Juan Dela Cruz',
        qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, TOKEN_A),
        isRegistered: true,
      },
      {
        profileId: STUDENT_B_ID,
        displayName: 'Maria Santos',
        qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, TOKEN_B),
        isRegistered: false,
      },
    ],
    ...overrides,
  };
}

function createBootstrapClient(
  bootstrap: EventBootstrapResponse
): EventsSupabaseClient {
  return {
    from() {
      throw new Error('Unexpected table query during bootstrap test');
    },
    async rpc(fn: string, params?: Record<string, unknown>) {
      if (fn !== 'get_event_attendance_bootstrap') {
        return { data: null, error: { message: `Unexpected RPC: ${fn}` } };
      }
      expect(params).toEqual({ p_event_id: EVENT_ONSITE_ID });
      return { data: bootstrap, error: null };
    },
  };
}

describe('Offline SQLite attendance store & sync orchestrator (real node:sqlite)', () => {
  let db: NodeSqliteDatabase;
  let driver: SqliteDatabaseDriver;
  let store: OfflineAttendanceStore;

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    driver = createNodeSqliteDriver(db);
    store = createOfflineAttendanceStore(driver);
  });

  afterEach(() => {
    db.close();
  });

  it('creates real SQLite tables, indexes, and privacy-minimized roster columns and enforces CHECK constraints', async () => {
    await Promise.all([store.init(), store.init()]);

    const objects = db
      .prepare(
        "SELECT name, type FROM sqlite_master WHERE type IN ('table', 'index') ORDER BY name ASC"
      )
      .all() as Array<{ name: string; type: string }>;

    expect(objects).toEqual(
      expect.arrayContaining([
        { name: 'local_event_cache', type: 'table' },
        { name: 'local_event_roster', type: 'table' },
        { name: 'local_attendance_scans', type: 'table' },
        { name: 'idx_local_scans_event_sync_state', type: 'index' },
        { name: 'idx_local_scans_event_student', type: 'index' },
      ])
    );

    const rosterCols = (
      db.prepare('PRAGMA table_info(local_event_roster)').all() as Array<{
        name: string;
      }>
    ).map((col) => col.name);
    expect(rosterCols).toEqual([
      'event_id',
      'profile_id',
      'display_name',
      'qr_token_digest',
      'is_registered',
    ]);
    expect(rosterCols).not.toContain('student_id');
    expect(rosterCols).not.toContain('email');
    expect(rosterCols).not.toContain('qr_token');

    expect(() =>
      db
        .prepare(
          'INSERT INTO local_event_roster (event_id, profile_id, display_name, qr_token_digest, is_registered) VALUES (?, ?, ?, ?, ?)'
        )
        .run(
          EVENT_ONSITE_ID,
          STUDENT_A_ID,
          'Test',
          '0'.repeat(64),
          2
        )
    ).toThrow(/CHECK/i);

    expect(() =>
      db
        .prepare(
          `INSERT INTO local_attendance_scans (
            client_scan_id, event_id, student_profile_id, qr_token,
            adjusted_scanned_at, clock_offset_ms, scan_kind, provisional_status,
            verified_offline, display_name, sync_state, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          makeUuid(999),
          EVENT_ONSITE_ID,
          STUDENT_A_ID,
          TOKEN_A,
          EVENT_START_ISO,
          0,
          'invalid_kind',
          null,
          1,
          'Juan',
          'pending',
          EVENT_START_ISO
        )
    ).toThrow(/CHECK/i);
  });

  it('allows init retry if initial schema execution fails', async () => {
    let failFirst = true;
    const flakyDriver: SqliteDatabaseDriver = {
      ...driver,
      async execAsync(sql: string) {
        if (failFirst) {
          failFirst = false;
          throw new Error('disk busy');
        }
        return driver.execAsync(sql);
      },
    };
    const flakyStore = new OfflineAttendanceStore(flakyDriver);

    await expect(flakyStore.init()).rejects.toThrow('disk busy');
    await expect(flakyStore.init()).resolves.toBeUndefined();
    expect(await flakyStore.countPendingScans()).toBe(0);
  });

  it('hydrates RTT-compensated clock_offset_ms and refreshes roster without wiping pending scans', async () => {
    const bootstrap = makeBootstrapResponse();
    const serverMs = Date.parse(bootstrap.serverNow);
    const t0 = serverMs - 60_200;
    const t1 = serverMs - 59_800; // midpoint = serverMs - 60_000 -> offset = +60_000 ms
    const timestamps = [t0, t1];

    const syncResult = await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => timestamps.shift() ?? t1,
    });

    expect(syncResult.clockOffsetMs).toBe(60_000);
    expect(syncResult.rosterCount).toBe(2);

    const cached = await store.getEventCache(EVENT_ONSITE_ID);
    expect(cached).toMatchObject({
      eventId: EVENT_ONSITE_ID,
      organizationId: ORG_ID,
      title: 'CCS Tech Summit',
      clockOffsetMs: 60_000,
      serverNowAtSync: bootstrap.serverNow,
    });

    const rosterMap = await store.getEventRosterMap(EVENT_ONSITE_ID);
    expect(rosterMap.size).toBe(2);
    expect(rosterMap.get(STUDENT_A_ID)).toEqual({
      displayName: 'Juan Dela Cruz',
      qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, TOKEN_A),
      isRegistered: true,
    });

    const scanRes = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS - 60_000, // + 60_000 offset = EVENT_START_MS
      generateScanId: () => makeUuid(1),
    });
    expect(scanRes.decision.outcome).toBe('accepted_check_in');
    expect(scanRes.pendingCount).toBe(1);

    // Refresh bootstrap: Student B removed, Student C added, offset changes to +15_000 ms.
    const refreshedBootstrap = makeBootstrapResponse({
      serverNow: '2026-12-10T08:50:00.000Z',
      roster: [
        {
          profileId: STUDENT_A_ID,
          displayName: 'Juan Dela Cruz',
          qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, TOKEN_A),
          isRegistered: true,
        },
        {
          profileId: STUDENT_C_ID,
          displayName: 'Elena Reyes',
          qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, TOKEN_C),
          isRegistered: true,
        },
      ],
    });
    const rServerMs = Date.parse(refreshedBootstrap.serverNow);
    const refreshTimes = [rServerMs - 15_100, rServerMs - 14_900];

    const refreshResult = await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(refreshedBootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => refreshTimes.shift() ?? rServerMs - 14_900,
    });

    expect(refreshResult.clockOffsetMs).toBe(15_000);
    const refreshedRoster = await store.getEventRosterMap(EVENT_ONSITE_ID);
    expect(refreshedRoster.has(STUDENT_B_ID)).toBe(false);
    expect(refreshedRoster.get(STUDENT_C_ID)?.displayName).toBe('Elena Reyes');

    // Pending scan from before refresh MUST still be preserved in SQLite.
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);
    const pending = await store.listPendingScans(EVENT_ONSITE_ID);
    expect(pending).toHaveLength(1);
    expect(pending[0].clientScanId).toBe(makeUuid(1));
  });

  it('rolls back bootstrap SQLite transaction on roster write failure without corrupting prior cache', async () => {
    const initialBootstrap = makeBootstrapResponse();
    await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(initialBootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => Date.parse(initialBootstrap.serverNow),
    });

    const failingStore = new OfflineAttendanceStore({
      ...driver,
      async runAsync(sql, params) {
        if (sql.includes('INSERT INTO local_event_roster') && params?.[1] === STUDENT_C_ID) {
          throw new Error('simulated sqlite write error');
        }
        return driver.runAsync(sql, params);
      },
    });

    const updatedBootstrap = makeBootstrapResponse({
      serverNow: '2026-12-10T08:55:00.000Z',
      roster: [
        {
          profileId: STUDENT_C_ID,
          displayName: 'Elena Reyes',
          qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, TOKEN_C),
          isRegistered: true,
        },
      ],
    });

    await expect(
      syncEventBootstrapToOfflineCache({
        client: createBootstrapClient(updatedBootstrap),
        store: failingStore,
        eventId: EVENT_ONSITE_ID,
        nowMs: () => Date.parse(updatedBootstrap.serverNow) - 9_000,
      })
    ).rejects.toThrow('simulated sqlite write error');

    const retainedCache = await store.getEventCache(EVENT_ONSITE_ID);
    expect(retainedCache?.clockOffsetMs).toBe(0);
    const retainedRoster = await store.getEventRosterMap(EVENT_ONSITE_ID);
    expect(retainedRoster.has(STUDENT_A_ID)).toBe(true);
    expect(retainedRoster.has(STUDENT_B_ID)).toBe(true);
    expect(retainedRoster.has(STUDENT_C_ID)).toBe(false);
  });

  it('evaluates offline QR scans (present/late/absent, cooldown, check-out, tampered, malformed, uncached, missing cache)', async () => {
    const missingCacheRes = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
    });
    expect(missingCacheRes.decision.outcome).toBe('cache_missing');
    expect(missingCacheRes.queuedScan).toBeNull();
    expect(missingCacheRes.pendingCount).toBe(0);

    const bootstrap = makeBootstrapResponse();
    const serverMs = Date.parse(bootstrap.serverNow);
    await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => serverMs - 30_000, // +30s clock offset
    });

    // 1. Malformed QR -> rejected locally, nothing inserted.
    const badFormat = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: 'not-a-valid-token',
      nowMs: () => EVENT_START_MS,
    });
    expect(badFormat.decision.outcome).toBe('rejected_format');
    expect(badFormat.queuedScan).toBeNull();
    expect(badFormat.pendingCount).toBe(0);

    // 2. Tampered QR digest -> rejected locally, nothing inserted.
    const tampered = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A_TAMPERED,
      nowMs: () => EVENT_START_MS,
    });
    expect(tampered.decision.outcome).toBe('rejected_tampered');
    expect(tampered.queuedScan).toBeNull();
    expect(tampered.pendingCount).toBe(0);

    // 3. Valid Student A scan within grace window -> present, instant displayName, queued.
    const checkInA = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS + 5 * 60_000 - 30_000, // adjusted = start + 5m (<= 15m grace)
      generateScanId: () => makeUuid(1),
    });
    expect(checkInA.decision).toEqual({
      outcome: 'accepted_check_in',
      profileId: STUDENT_A_ID,
      displayName: 'Juan Dela Cruz',
      status: 'present',
      verifiedOffline: true,
      adjustedScannedAt: new Date(EVENT_START_MS + 5 * 60_000).toISOString(),
    });
    expect(checkInA.queuedScan?.scanKind).toBe('check_in');
    expect(checkInA.queuedScan?.provisionalStatus).toBe('present');
    expect(checkInA.queuedScan?.verifiedOffline).toBe(true);
    expect(checkInA.pendingCount).toBe(1);

    // 4. In-cooldown rescan of Student A (100s later < 300s cooldown) -> suppressed, NOT written.
    const cooldownA = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS + 5 * 60_000 + 100_000 - 30_000,
      generateScanId: () => makeUuid(2),
    });
    expect(cooldownA.decision.outcome).toBe('cooldown_suppressed');
    if (cooldownA.decision.outcome === 'cooldown_suppressed') {
      expect(cooldownA.decision.displayName).toBe('Juan Dela Cruz');
      expect(cooldownA.decision.retryAfterSecs).toBe(200);
    }
    expect(cooldownA.queuedScan).toBeNull();
    expect(cooldownA.pendingCount).toBe(1);

    // 5. Post-cooldown officer rescan of Student A (301s later) -> check-out queued.
    const checkOutA = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS + 5 * 60_000 + 301_000 - 30_000,
      generateScanId: () => makeUuid(3),
    });
    expect(checkOutA.decision.outcome).toBe('accepted_check_out');
    expect(checkOutA.queuedScan?.scanKind).toBe('check_out');
    expect(checkOutA.queuedScan?.provisionalStatus).toBeNull();
    expect(checkOutA.pendingCount).toBe(2);

    // 6. Student B scanned during late window (start + 20m) -> provisional 'late'.
    const checkInB = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_B,
      nowMs: () => EVENT_START_MS + 20 * 60_000 - 30_000,
      generateScanId: () => makeUuid(4),
    });
    expect(checkInB.decision.outcome).toBe('accepted_check_in');
    if (checkInB.decision.outcome === 'accepted_check_in') {
      expect(checkInB.decision.status).toBe('late');
      expect(checkInB.decision.displayName).toBe('Maria Santos');
    }
    expect(checkInB.pendingCount).toBe(3);

    // 7. Uncached valid v1. QR scanned after late window (start + 60m) -> 'absent' & verifiedOffline: false.
    const checkInUncached = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_UNCACHED,
      nowMs: () => EVENT_START_MS + 60 * 60_000 - 30_000,
      generateScanId: () => makeUuid(5),
    });
    expect(checkInUncached.decision.outcome).toBe('accepted_check_in');
    if (checkInUncached.decision.outcome === 'accepted_check_in') {
      expect(checkInUncached.decision.status).toBe('absent');
      expect(checkInUncached.decision.verifiedOffline).toBe(false);
      expect(checkInUncached.decision.displayName).toBeNull();
    }
    expect(checkInUncached.pendingCount).toBe(4);
  });

  it('enqueues scans idempotently by client_scan_id and rejects cross-event scan ID collisions', async () => {
    const scanId = makeUuid(50);
    const first = await store.enqueueScan({
      clientScanId: scanId,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: EVENT_START_ISO,
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
      createdAt: EVENT_START_ISO,
    });
    const second = await store.enqueueScan({
      clientScanId: scanId,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: EVENT_START_ISO,
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
      createdAt: EVENT_START_ISO,
    });
    expect(second).toEqual(first);
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);

    const runCalls: string[] = [];
    const trackedDriver: SqliteDatabaseDriver = {
      ...driver,
      async runAsync(sql, params) {
        runCalls.push(sql);
        return driver.runAsync(sql, params);
      },
    };
    const trackedStore = createOfflineAttendanceStore(trackedDriver);
    await trackedStore.init();

    await expect(
      trackedStore.enqueueScan({
        clientScanId: scanId,
        eventId: EVENT_ONLINE_ID,
        studentProfileId: STUDENT_A_ID,
        qrToken: TOKEN_A,
        adjustedScannedAt: EVENT_START_ISO,
        clockOffsetMs: 0,
        scanKind: 'check_in',
        provisionalStatus: 'present',
        verifiedOffline: true,
        displayName: 'Juan Dela Cruz',
      })
    ).rejects.toThrow(/different event/);
    expect(
      runCalls.some((sql) => sql.includes('INSERT OR IGNORE INTO local_attendance_scans'))
    ).toBe(false);
  });

  it('serializes concurrent scanStudentQrOffline calls for the same student inside one SQLite transaction', async () => {
    const bootstrap = makeBootstrapResponse();
    await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => Date.parse(bootstrap.serverNow),
    });

    const scanTimes = [EVENT_START_MS + 10_000, EVENT_START_MS + 10_050];
    const [firstRes, secondRes] = await Promise.all([
      scanStudentQrOffline({
        store,
        eventId: EVENT_ONSITE_ID,
        rawQrToken: TOKEN_A,
        nowMs: () => scanTimes.shift() ?? EVENT_START_MS + 10_050,
        generateScanId: () => makeUuid(61),
      }),
      scanStudentQrOffline({
        store,
        eventId: EVENT_ONSITE_ID,
        rawQrToken: TOKEN_A,
        nowMs: () => scanTimes.shift() ?? EVENT_START_MS + 10_050,
        generateScanId: () => makeUuid(62),
      }),
    ]);

    const outcomes = [firstRes.decision.outcome, secondRes.decision.outcome].sort();
    expect(outcomes).toEqual(['accepted_check_in', 'cooldown_suppressed']);
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);
    const saved = await store.listScansForEvent(EVENT_ONSITE_ID);
    expect(saved).toHaveLength(1);
  });

  it('batches multi-chunk roster upserts (>100 rows) and queries getLastAcceptedScanAt with LIMIT 1 via getFirstAsync', async () => {
    const largeRoster = Array.from({ length: 250 }, (_, idx) => {
      const profileId = makeUuid(1000 + idx);
      const token = `v1.${profileId}.${String(idx).padStart(24, '0')}`;
      return {
        profileId,
        displayName: `Student ${idx}`,
        qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, token),
        isRegistered: idx % 2 === 0,
      };
    });

    const rosterSqlStatements: string[] = [];
    const lastScanQueries: Array<{ method: string; sql: string }> = [];
    const spyDriver: SqliteDatabaseDriver = {
      ...driver,
      async runAsync(sql, params) {
        if (sql.includes('INSERT INTO local_event_roster')) {
          rosterSqlStatements.push(sql);
        }
        return driver.runAsync(sql, params);
      },
      async getFirstAsync<T>(sql: string, params?: readonly SqliteBindValue[]) {
        if (sql.includes('SELECT adjusted_scanned_at')) {
          lastScanQueries.push({ method: 'getFirstAsync', sql });
        }
        return driver.getFirstAsync<T>(sql, params);
      },
    };
    const spyStore = createOfflineAttendanceStore(spyDriver);

    const bootstrap = makeBootstrapResponse({ roster: largeRoster });
    const syncRes = await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store: spyStore,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => Date.parse(bootstrap.serverNow),
    });

    expect(syncRes.rosterCount).toBe(250);
    // 250 rows in chunks of 100 = 3 multi-row INSERT statements (each <= 500 bind params).
    expect(rosterSqlStatements).toHaveLength(3);
    const cachedRoster = await spyStore.getEventRosterMap(EVENT_ONSITE_ID);
    expect(cachedRoster.size).toBe(250);
    expect(cachedRoster.get(makeUuid(1249))?.displayName).toBe('Student 249');

    await spyStore.enqueueScan({
      clientScanId: makeUuid(701),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: new Date(EVENT_START_MS + 60_000).toISOString(),
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
    });
    await spyStore.enqueueScan({
      clientScanId: makeUuid(702),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: new Date(EVENT_START_MS + 400_000).toISOString(),
      clockOffsetMs: 0,
      scanKind: 'check_out',
      provisionalStatus: null,
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
    });

    const latest = await spyStore.getLastAcceptedScanAt(
      EVENT_ONSITE_ID,
      STUDENT_A_ID
    );
    expect(latest).toBe(new Date(EVENT_START_MS + 400_000).toISOString());
    expect(lastScanQueries).toHaveLength(1);
    expect(lastScanQueries[0].sql).toMatch(/LIMIT 1\b/i);
  });

  it('flushes multi-chunk pending batches, handles duplicates/partial rejections, scrubs qr_token, excludes rejected scans from cooldown, and recovers cleanly after network failures', async () => {
    const bootstrap = makeBootstrapResponse();
    await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => Date.parse(bootstrap.serverNow),
    });

    // Queue 5 scans with timestamps ordered across chunks.
    const scanIds = [makeUuid(10), makeUuid(11), makeUuid(12), makeUuid(13), makeUuid(14)];
    const payloads: Array<{
      id: string;
      studentId: string;
      token: string;
      offsetMs: number;
      status: AttendanceStatus;
      displayName: string | null;
    }> = [
      {
        id: scanIds[0],
        studentId: STUDENT_A_ID,
        token: TOKEN_A,
        offsetMs: 60_000,
        status: 'present',
        displayName: 'Juan Dela Cruz',
      },
      {
        id: scanIds[1],
        studentId: STUDENT_B_ID,
        token: TOKEN_B,
        offsetMs: 120_000,
        status: 'present',
        displayName: 'Maria Santos',
      },
      {
        id: scanIds[2],
        studentId: STUDENT_C_ID,
        token: TOKEN_C,
        offsetMs: 180_000,
        status: 'present',
        displayName: 'Elena Reyes',
      },
      {
        id: scanIds[3],
        studentId: UNCACHED_STUDENT_ID,
        token: TOKEN_UNCACHED,
        offsetMs: 240_000,
        status: 'present',
        displayName: null,
      },
      {
        id: scanIds[4],
        studentId: STUDENT_A_ID,
        token: TOKEN_A,
        offsetMs: 420_000,
        status: 'present',
        displayName: 'Juan Dela Cruz',
      },
    ];

    for (const item of payloads) {
      await store.enqueueScan({
        clientScanId: item.id,
        eventId: EVENT_ONSITE_ID,
        studentProfileId: item.studentId,
        qrToken: item.token,
        adjustedScannedAt: new Date(EVENT_START_MS + item.offsetMs).toISOString(),
        clockOffsetMs: 0,
        scanKind: item.id === scanIds[4] ? 'check_out' : 'check_in',
        provisionalStatus: item.id === scanIds[4] ? null : item.status,
        verifiedOffline: item.displayName !== null,
        displayName: item.displayName,
        createdAt: EVENT_START_ISO,
      });
    }

    expect(await store.countPendingScans()).toBe(5);

    const submittedBatches: SyncAttendanceScansRequest[] = [];
    let attempt = 0;

    // First flush attempt: batch 1 (2 scans) succeeds; batch 2 throws transient 503 network error.
    await expect(
      flushPendingScansForEvent({
        store,
        eventId: EVENT_ONSITE_ID,
        batchSize: 2,
        nowMs: () => EVENT_START_MS + 600_000,
        uploadBatch: async (req) => {
          attempt += 1;
          submittedBatches.push(req);
          if (attempt === 2) {
            throw new Error('503 Service Unavailable');
          }
          const recA: AttendanceRecord = {
            id: RECORD_1_ID,
            event_id: EVENT_ONSITE_ID,
            student_profile_id: STUDENT_A_ID,
            checked_in_at: new Date(EVENT_START_MS + 60_000).toISOString(),
            checked_out_at: null,
            checkout_source: null,
            status: 'present',
          };
          return {
            eventId: EVENT_ONSITE_ID,
            acceptedCount: 1,
            duplicateCount: 1, // scanIds[1] already synced by peer officer
            rejectedCount: 0,
            skewFlaggedCount: 0,
            rejectedScans: [],
            reconciledRecords: [recA],
          };
        },
      })
    ).rejects.toThrow('503 Service Unavailable');

    // Batch 1 scans must be marked 'synced' with scrubbed qr_token; remaining 3 MUST stay 'pending' with qr_token intact!
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(3);
    const afterPartial = await store.listScansForEvent(EVENT_ONSITE_ID);
    expect(afterPartial[0].syncState).toBe('synced');
    expect(afterPartial[0].qrToken).toBe('');
    expect(afterPartial[1].syncState).toBe('synced');
    expect(afterPartial[1].qrToken).toBe('');
    expect(afterPartial[2].syncState).toBe('pending');
    expect(afterPartial[2].qrToken).toBe(TOKEN_C);
    expect(afterPartial[3].syncState).toBe('pending');
    expect(afterPartial[3].qrToken).toBe(TOKEN_UNCACHED);
    expect(afterPartial[4].syncState).toBe('pending');
    expect(afterPartial[4].qrToken).toBe(TOKEN_A);

    // Retry flush: picks up the 3 remaining pending scans across 2 chunks (2 + 1).
    // Chunk 1 rejects scanIds[3] (token_mismatch); Chunk 2 accepts scanIds[4] and returns updated recA checkout.
    const retryResult = await flushPendingScansForEvent({
      store,
      eventId: EVENT_ONSITE_ID,
      batchSize: 2,
      nowMs: () => EVENT_START_MS + 660_000,
      uploadBatch: async (req): Promise<SyncAttendanceScansResponse> => {
        submittedBatches.push(req);
        if (req.scans.length === 2) {
          return {
            eventId: EVENT_ONSITE_ID,
            acceptedCount: 1,
            duplicateCount: 0,
            rejectedCount: 1,
            skewFlaggedCount: 1,
            rejectedScans: [
              {
                clientScanId: scanIds[3],
                reason: 'token_mismatch',
                message: 'QR token does not match student profile record.',
              },
            ],
            reconciledRecords: [
              {
                id: RECORD_2_ID,
                event_id: EVENT_ONSITE_ID,
                student_profile_id: STUDENT_C_ID,
                checked_in_at: new Date(EVENT_START_MS + 180_000).toISOString(),
                checked_out_at: null,
                checkout_source: null,
                status: 'present',
              },
            ],
          };
        }

        return {
          eventId: EVENT_ONSITE_ID,
          acceptedCount: 1,
          duplicateCount: 0,
          rejectedCount: 0,
          skewFlaggedCount: 0,
          rejectedScans: [],
          reconciledRecords: [
            {
              id: RECORD_1_ID,
              event_id: EVENT_ONSITE_ID,
              student_profile_id: STUDENT_A_ID,
              checked_in_at: new Date(EVENT_START_MS + 60_000).toISOString(),
              checked_out_at: new Date(EVENT_START_MS + 420_000).toISOString(),
              checkout_source: 'scan',
              status: 'present',
            },
          ],
        };
      },
    });

    expect(retryResult).toMatchObject({
      batchesUploaded: 2,
      acceptedCount: 2,
      duplicateCount: 0,
      rejectedCount: 1,
      skewFlaggedCount: 1,
      remainingPendingCount: 0,
    });
    expect(retryResult.rejectedScans).toEqual([
      {
        clientScanId: scanIds[3],
        reason: 'token_mismatch',
        message: 'QR token does not match student profile record.',
      },
    ]);
    expect(retryResult.reconciledRecords).toHaveLength(2);

    const finalRows = await store.listScansForEvent(EVENT_ONSITE_ID);
    expect(finalRows.every((row) => row.qrToken === '')).toBe(true);
    expect(finalRows[3]).toMatchObject({
      clientScanId: scanIds[3],
      syncState: 'rejected',
      rejectionReason: 'token_mismatch',
      rejectionMessage: 'QR token does not match student profile record.',
    });

    // Rejected scan MUST NOT poison cooldown for future valid scans of that student!
    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, UNCACHED_STUDENT_ID)
    ).toBeNull();
    // Synced scan for Student A IS still recognized for cooldown / check-out!
    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, STUDENT_A_ID)
    ).toBe(new Date(EVENT_START_MS + 420_000).toISOString());

    const rescanUncached = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_UNCACHED,
      nowMs: () => EVENT_START_MS + 250_000, // Only 10s after rejected scan (< 300s)
      generateScanId: () => makeUuid(99),
    });
    expect(rescanUncached.decision.outcome).toBe('accepted_check_in');
    expect(rescanUncached.pendingCount).toBe(1);

    // Flushing when another event has 0 pending returns zero-op summary without calling uploadBatch.
    const emptyFlush = await flushPendingScansForEvent({
      store,
      eventId: EVENT_ONLINE_ID,
      uploadBatch: async () => {
        throw new Error('Should not be called');
      },
    });
    expect(emptyFlush).toEqual({
      batchesUploaded: 0,
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: 0,
      skewFlaggedCount: 0,
      remainingPendingCount: 0,
      rejectedScans: [],
      invalidOffsetScans: [],
      reconciledRecords: [],
    });
  });

  it('aborts flush via loop guard when pending rows exceed maxBatches or server response mismatches eventId', async () => {
    await store.enqueueScan({
      clientScanId: makeUuid(201),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: EVENT_START_ISO,
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
    });
    await store.enqueueScan({
      clientScanId: makeUuid(202),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_B_ID,
      qrToken: TOKEN_B,
      adjustedScannedAt: new Date(EVENT_START_MS + 60_000).toISOString(),
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Maria Santos',
    });

    await expect(
      flushPendingScansForEvent({
        store,
        eventId: EVENT_ONSITE_ID,
        batchSize: 1,
        uploadBatch: async () => ({
          eventId: EVENT_ONLINE_ID, // wrong event
          acceptedCount: 1,
          duplicateCount: 0,
          rejectedCount: 0,
          skewFlaggedCount: 0,
          rejectedScans: [],
          reconciledRecords: [],
        }),
      })
    ).rejects.toThrow(/eventId disagreed/);

    await expect(
      flushPendingScansForEvent({
        store,
        eventId: EVENT_ONSITE_ID,
        batchSize: 1,
        maxBatches: 1,
        uploadBatch: async () => ({
          eventId: EVENT_ONSITE_ID,
          acceptedCount: 1,
          duplicateCount: 0,
          rejectedCount: 0,
          skewFlaggedCount: 0,
          rejectedScans: [],
          reconciledRecords: [],
        }),
      })
    ).rejects.toThrow(/maximum batch iteration guard/);
  });

  it('fails closed when no SQLite driver is configured, supports custom drivers, applies client_scan_id_conflict outcomes, and requires secure crypto UUIDs', async () => {
    await expect(openDefaultOfflineAttendanceDriver()).rejects.toThrow(
      'Offline SQLite driver is not configured. Inject a SqliteDatabaseDriver or wire expo-sqlite in spec-08-qa-security-release.'
    );

    const resolvedCustom = await openDefaultOfflineAttendanceDriver({
      dbName: 'custom.db',
      openExpoSqliteDatabase: async (name) => {
        expect(name).toBe('custom.db');
        return driver;
      },
    });
    expect(resolvedCustom).toBe(driver);

    const bootstrap = makeBootstrapResponse();
    await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => Date.parse(bootstrap.serverNow),
    });

    const conflictScanId = makeUuid(302);
    await store.enqueueScan({
      clientScanId: conflictScanId,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: EVENT_START_ISO,
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
    });

    expect(
      await store.applySyncBatchOutcome(EVENT_ONSITE_ID, {
        acknowledgedClientScanIds: [],
        rejections: [],
        syncedAtIso: EVENT_START_ISO,
      })
    ).toEqual({ syncedCount: 0, rejectedCount: 0 });

    const outcome = await store.applySyncBatchOutcome(EVENT_ONSITE_ID, {
      acknowledgedClientScanIds: [],
      rejections: [
        {
          clientScanId: conflictScanId,
          reason: 'client_scan_id_conflict',
          message: 'client_scan_id already belongs to another event.',
        },
      ],
      syncedAtIso: EVENT_START_ISO,
    });
    expect(outcome).toEqual({ syncedCount: 0, rejectedCount: 1 });
    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, STUDENT_A_ID)
    ).toBeNull();
    const rowsAfterConflict = await store.listScansForEvent(EVENT_ONSITE_ID);
    expect(rowsAfterConflict[0]).toMatchObject({
      clientScanId: conflictScanId,
      syncState: 'rejected',
      rejectionReason: 'client_scan_id_conflict',
      qrToken: '',
    });

    const autoIdScan = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS,
    });
    expect(autoIdScan.decision.outcome).toBe('accepted_check_in');
    expect(autoIdScan.queuedScan?.clientScanId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );

    const originalCrypto = (globalThis as { crypto?: unknown }).crypto;
    try {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: {
          getRandomValues: (arr: Uint8Array) => {
            arr.fill(0xab);
            return arr;
          },
        },
      });
      const fallbackUuidScan = await scanStudentQrOffline({
        store,
        eventId: EVENT_ONSITE_ID,
        rawQrToken: TOKEN_B,
        nowMs: () => EVENT_START_MS,
      });
      expect(fallbackUuidScan.queuedScan?.clientScanId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      );

      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: undefined,
      });
      await expect(
        scanStudentQrOffline({
          store,
          eventId: EVENT_ONSITE_ID,
          rawQrToken: TOKEN_C,
          nowMs: () => EVENT_START_MS,
        })
      ).rejects.toThrow(
        'Cryptographically secure random generator is required to create client_scan_id UUIDs.'
      );
      expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(2);
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: originalCrypto,
      });
    }
  });

  it('rejects enqueueScan collisions with mismatched immutable fields while staying idempotent after qr_token scrub', async () => {
    const scanId = makeUuid(501);
    const baseScan = {
      clientScanId: scanId,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: EVENT_START_ISO,
      clockOffsetMs: 1500,
      scanKind: 'check_in' as const,
      provisionalStatus: 'present' as const,
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
      createdAt: EVENT_START_ISO,
    };

    await store.enqueueScan(baseScan);

    const exactPendingReplay = await store.enqueueScan({
      ...baseScan,
      qrToken: `  ${TOKEN_A}  `,
    });
    expect(exactPendingReplay.syncState).toBe('pending');
    expect(exactPendingReplay.qrToken).toBe(TOKEN_A);

    await expect(
      store.enqueueScan({ ...baseScan, qrToken: TOKEN_B })
    ).rejects.toThrow(/qrToken/);

    await expect(
      store.enqueueScan({ ...baseScan, studentProfileId: STUDENT_B_ID })
    ).rejects.toThrow(/studentProfileId/);
    await expect(
      store.enqueueScan({
        ...baseScan,
        adjustedScannedAt: new Date(EVENT_START_MS + 60_000).toISOString(),
      })
    ).rejects.toThrow(/adjustedScannedAt/);
    await expect(
      store.enqueueScan({ ...baseScan, clockOffsetMs: 0 })
    ).rejects.toThrow(/clockOffsetMs/);
    await expect(
      store.enqueueScan({ ...baseScan, scanKind: 'check_out' })
    ).rejects.toThrow(/scanKind/);
    await expect(
      store.enqueueScan({ ...baseScan, provisionalStatus: 'late' })
    ).rejects.toThrow(/provisionalStatus/);
    await expect(
      store.enqueueScan({ ...baseScan, verifiedOffline: false })
    ).rejects.toThrow(/verifiedOffline/);

    // Scrub qr_token via sync outcome, then replay the exact scan with original qrToken.
    await store.applySyncBatchOutcome(EVENT_ONSITE_ID, {
      acknowledgedClientScanIds: [scanId],
      rejections: [],
      syncedAtIso: EVENT_START_ISO,
    });

    const replayed = await store.enqueueScan({
      ...baseScan,
      adjustedScannedAt: '2026-12-10T17:00:00+08:00',
    });
    expect(replayed.syncState).toBe('synced');
    expect(replayed.qrToken).toBe('');
  });

  it('queries bounded recent scans (limit 10) and paginated rejected scans independently of countPendingScans', async () => {
    const scanIds: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      const scanId = makeUuid(600 + i);
      scanIds.push(scanId);
      await store.enqueueScan({
        clientScanId: scanId,
        eventId: EVENT_ONSITE_ID,
        studentProfileId: STUDENT_A_ID,
        qrToken: TOKEN_A,
        adjustedScannedAt: new Date(EVENT_START_MS + i * 60_000).toISOString(),
        clockOffsetMs: 0,
        scanKind: 'check_in',
        provisionalStatus: 'present',
        verifiedOffline: true,
        displayName: 'Juan Dela Cruz',
      });
    }

    await store.applySyncBatchOutcome(EVENT_ONSITE_ID, {
      acknowledgedClientScanIds: scanIds.slice(2, 11),
      rejections: [
        {
          clientScanId: scanIds[0],
          reason: 'token_mismatch',
          message: 'Oldest rejected scan.',
        },
        {
          clientScanId: scanIds[1],
          reason: 'invalid_qr_signature',
          message: 'Second rejected scan.',
        },
      ],
      syncedAtIso: EVENT_START_ISO,
    });

    const recent = await store.listRecentScansForEvent(EVENT_ONSITE_ID);
    expect(recent).toHaveLength(10);
    expect(recent[0].clientScanId).toBe(scanIds[11]);
    expect(recent[9].clientScanId).toBe(scanIds[2]);
    expect(recent.some((row) => row.syncState === 'rejected')).toBe(false);

    const rejectedPage1 = await store.listRejectedScansForEvent(
      EVENT_ONSITE_ID,
      1,
      0
    );
    const rejectedPage2 = await store.listRejectedScansForEvent(
      EVENT_ONSITE_ID,
      1,
      1
    );
    expect(rejectedPage1.map((row) => row.clientScanId)).toEqual([scanIds[1]]);
    expect(rejectedPage2.map((row) => row.clientScanId)).toEqual([scanIds[0]]);
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);
  });

  it('rejects out-of-range clock offsets during bootstrap, offline scan, and flush isolation, and aborts on batch count mismatches', async () => {
    const bootstrap = makeBootstrapResponse();
    await expect(
      syncEventBootstrapToOfflineCache({
        client: createBootstrapClient(bootstrap),
        store,
        eventId: EVENT_ONSITE_ID,
        nowMs: () =>
          Date.parse(bootstrap.serverNow) - (MAX_CLOCK_OFFSET_ABS_MS + 1000),
      })
    ).rejects.toThrow(
      'Device clock offset exceeds allowed bounds. Correct your device date and time before syncing offline attendance.'
    );
    expect(await store.getEventCache(EVENT_ONSITE_ID)).toBeNull();

    await store.saveEventBootstrapCache(
      {
        eventId: EVENT_ONSITE_ID,
        organizationId: ORG_ID,
        title: bootstrap.event.title,
        startsAt: bootstrap.event.starts_at,
        endsAt: bootstrap.event.ends_at,
        onTimeGraceMins: bootstrap.event.on_time_grace_mins,
        lateWindowMins: bootstrap.event.late_window_mins,
        cooldownSecs: bootstrap.event.cooldown_secs,
        autoCheckoutMins: bootstrap.event.auto_checkout_mins,
        clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS + 1,
        serverNowAtSync: bootstrap.serverNow,
        syncedAt: bootstrap.serverNow,
      },
      bootstrap.roster
    );

    const invalidOffsetScan = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS,
      generateScanId: () => makeUuid(710),
    });
    expect(invalidOffsetScan).toEqual({
      decision: {
        outcome: 'clock_offset_invalid',
        reason:
          'Cached device clock offset is invalid or needs recalibration. Correct your device clock and re-sync the pre-event cache.',
      },
      queuedScan: null,
      pendingCount: 0,
    });

    const invalidQueuedId = makeUuid(711);
    const validQueuedId1 = makeUuid(712);
    const validQueuedId2 = makeUuid(713);
    await store.enqueueScan({
      clientScanId: invalidQueuedId,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: EVENT_START_ISO,
      clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS + 5,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
    });
    await store.enqueueScan({
      clientScanId: validQueuedId1,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_B_ID,
      qrToken: TOKEN_B,
      adjustedScannedAt: new Date(EVENT_START_MS + 60_000).toISOString(),
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Maria Santos',
    });
    await store.enqueueScan({
      clientScanId: validQueuedId2,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_C_ID,
      qrToken: TOKEN_C,
      adjustedScannedAt: new Date(EVENT_START_MS + 120_000).toISOString(),
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Elena Reyes',
    });

    const uploadedIds: string[] = [];
    const isolatedResult = await flushPendingScansForEvent({
      store,
      eventId: EVENT_ONSITE_ID,
      batchSize: 1,
      uploadBatch: async (req) => {
        uploadedIds.push(...req.scans.map((scan) => scan.clientScanId));
        return {
          eventId: EVENT_ONSITE_ID,
          acceptedCount: req.scans.length,
          duplicateCount: 0,
          rejectedCount: 0,
          skewFlaggedCount: 0,
          rejectedScans: [],
          reconciledRecords: [],
        };
      },
    });

    expect(uploadedIds).toEqual([validQueuedId1, validQueuedId2]);
    expect(isolatedResult.batchesUploaded).toBe(2);
    expect(isolatedResult.acceptedCount).toBe(2);
    expect(isolatedResult.remainingPendingCount).toBe(1);
    expect(isolatedResult.invalidOffsetScans).toEqual([
      {
        clientScanId: invalidQueuedId,
        clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS + 5,
        message: `Queued scan ${invalidQueuedId} has out-of-range clockOffsetMs (${MAX_CLOCK_OFFSET_ABS_MS + 5}).`,
      },
    ]);

    const preservedPending = await store.listPendingScans(EVENT_ONSITE_ID);
    expect(preservedPending).toHaveLength(1);
    expect(preservedPending[0].clientScanId).toBe(invalidQueuedId);
    expect(preservedPending[0].qrToken).toBe(TOKEN_A);

    // Unaccounted batch counts or unrecognized rejected IDs must abort and keep rows pending.
    const countMismatchScanId = makeUuid(714);
    await store.enqueueScan({
      clientScanId: countMismatchScanId,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_C_ID,
      qrToken: TOKEN_C,
      adjustedScannedAt: new Date(EVENT_START_MS + 180_000).toISOString(),
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Elena Reyes',
    });

    await expect(
      flushPendingScansForEvent({
        store,
        eventId: EVENT_ONSITE_ID,
        uploadBatch: async () => ({
          eventId: EVENT_ONSITE_ID,
          acceptedCount: 0,
          duplicateCount: 0,
          rejectedCount: 0,
          skewFlaggedCount: 0,
          rejectedScans: [],
          reconciledRecords: [],
        }),
      })
    ).rejects.toThrow(/did not account for every scan/);

    await expect(
      flushPendingScansForEvent({
        store,
        eventId: EVENT_ONSITE_ID,
        uploadBatch: async () => ({
          eventId: EVENT_ONSITE_ID,
          acceptedCount: 0,
          duplicateCount: 0,
          rejectedCount: 1,
          skewFlaggedCount: 0,
          rejectedScans: [
            {
              clientScanId: makeUuid(999),
              reason: 'token_mismatch',
              message: 'Foreign scan ID',
            },
          ],
          reconciledRecords: [],
        }),
      })
    ).rejects.toThrow(/duplicate or unrecognized rejected scan IDs/);

    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(2);
  });

  it('ignores pending scans with invalid clockOffsetMs for cooldown while counting valid pending and synced scans', async () => {
    const bootstrap = makeBootstrapResponse();
    await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => Date.parse(bootstrap.serverNow),
    });

    const invalidPosScanAt = new Date(EVENT_START_MS + 60_000).toISOString();
    await store.enqueueScan({
      clientScanId: makeUuid(801),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: TOKEN_A,
      adjustedScannedAt: invalidPosScanAt,
      clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS + 1,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
    });

    await store.enqueueScan({
      clientScanId: makeUuid(802),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_B_ID,
      qrToken: TOKEN_B,
      adjustedScannedAt: new Date(EVENT_START_MS + 90_000).toISOString(),
      clockOffsetMs: -(MAX_CLOCK_OFFSET_ABS_MS + 1),
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Maria Santos',
    });

    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, STUDENT_A_ID)
    ).toBeNull();
    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, STUDENT_B_ID)
    ).toBeNull();

    // Valid scan within cooldown window of the invalid-offset pending row still succeeds.
    const validPendingScan = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS + 120_000,
      generateScanId: () => makeUuid(803),
    });
    expect(validPendingScan.decision.outcome).toBe('accepted_check_in');
    expect(validPendingScan.pendingCount).toBe(3);

    const validPendingAt = new Date(EVENT_START_MS + 120_000).toISOString();
    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, STUDENT_A_ID)
    ).toBe(validPendingAt);

    // Rescan within cooldown of the valid pending scan is suppressed.
    const suppressedByPending = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS + 150_000,
      generateScanId: () => makeUuid(804),
    });
    expect(suppressedByPending.decision.outcome).toBe('cooldown_suppressed');

    // Syncing the valid scan keeps it counted toward cooldown.
    await store.applySyncBatchOutcome(EVENT_ONSITE_ID, {
      acknowledgedClientScanIds: [makeUuid(803)],
      rejections: [],
      syncedAtIso: EVENT_START_ISO,
    });
    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, STUDENT_A_ID)
    ).toBe(validPendingAt);
    const suppressedBySynced = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS + 180_000,
      generateScanId: () => makeUuid(805),
    });
    expect(suppressedBySynced.decision.outcome).toBe('cooldown_suppressed');

    // Exact MAX_CLOCK_OFFSET_ABS_MS boundary on pending scan is valid and counted.
    const boundaryAt = new Date(EVENT_START_MS + 200_000).toISOString();
    await store.enqueueScan({
      clientScanId: makeUuid(806),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_B_ID,
      qrToken: TOKEN_B,
      adjustedScannedAt: boundaryAt,
      clockOffsetMs: -MAX_CLOCK_OFFSET_ABS_MS,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Maria Santos',
    });
    expect(
      await store.getLastAcceptedScanAt(EVENT_ONSITE_ID, STUDENT_B_ID)
    ).toBe(boundaryAt);
  });

  it('invalidates prior calibration on out-of-range bootstrap offset, preserves scans/offset, ignores network failures, and re-enables on valid bootstrap', async () => {
    const bootstrap = makeBootstrapResponse();
    const serverMs = Date.parse(bootstrap.serverNow);
    await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => serverMs - 12_000,
    });

    const initialCache = await store.getEventCache(EVENT_ONSITE_ID);
    expect(initialCache?.calibrationValid).toBe(true);
    expect(initialCache?.clockOffsetMs).toBe(12_000);

    const scan1 = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_A,
      nowMs: () => EVENT_START_MS,
      generateScanId: () => makeUuid(901),
    });
    expect(scan1.decision.outcome).toBe('accepted_check_in');

    // Network/RPC failure must NOT invalidate previously valid calibration.
    const networkFailClient: EventsSupabaseClient = {
      from() {
        throw new Error('Unexpected from()');
      },
      async rpc() {
        return { data: null, error: { message: 'Network request failed' } };
      },
    };
    await expect(
      syncEventBootstrapToOfflineCache({
        client: networkFailClient,
        store,
        eventId: EVENT_ONSITE_ID,
        nowMs: () => serverMs - (MAX_CLOCK_OFFSET_ABS_MS + 5_000),
      })
    ).rejects.toThrow('Network request failed');
    expect((await store.getEventCache(EVENT_ONSITE_ID))?.calibrationValid).toBe(
      true
    );

    const scan2 = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_B,
      nowMs: () => EVENT_START_MS,
      generateScanId: () => makeUuid(902),
    });
    expect(scan2.decision.outcome).toBe('accepted_check_in');
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(2);

    // Out-of-range clock offset after RPC succeeds marks calibration invalid while preserving offset, roster, and queued scans.
    await expect(
      syncEventBootstrapToOfflineCache({
        client: createBootstrapClient(bootstrap),
        store,
        eventId: EVENT_ONSITE_ID,
        nowMs: () => serverMs - (MAX_CLOCK_OFFSET_ABS_MS + 5_000),
      })
    ).rejects.toThrow(
      'Device clock offset exceeds allowed bounds. Correct your device date and time before syncing offline attendance.'
    );

    const invalidatedCache = await store.getEventCache(EVENT_ONSITE_ID);
    expect(invalidatedCache?.calibrationValid).toBe(false);
    expect(invalidatedCache?.clockOffsetMs).toBe(12_000);
    expect((await store.getEventRosterMap(EVENT_ONSITE_ID)).size).toBe(2);
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(2);

    const blockedScan = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_C,
      nowMs: () => EVENT_START_MS,
      generateScanId: () => makeUuid(903),
    });
    expect(blockedScan).toEqual({
      decision: {
        outcome: 'clock_offset_invalid',
        reason:
          'Cached device clock offset is invalid or needs recalibration. Correct your device clock and re-sync the pre-event cache.',
      },
      queuedScan: null,
      pendingCount: 2,
    });

    // Valid bootstrap re-enables scanning and preserves queued scans.
    const validResync = await syncEventBootstrapToOfflineCache({
      client: createBootstrapClient(bootstrap),
      store,
      eventId: EVENT_ONSITE_ID,
      nowMs: () => serverMs - 5_000,
    });
    expect(validResync.cache.calibrationValid).toBe(true);
    expect((await store.getEventCache(EVENT_ONSITE_ID))?.calibrationValid).toBe(
      true
    );
    expect((await store.getEventCache(EVENT_ONSITE_ID))?.clockOffsetMs).toBe(
      5_000
    );

    const scan3 = await scanStudentQrOffline({
      store,
      eventId: EVENT_ONSITE_ID,
      rawQrToken: TOKEN_C,
      nowMs: () => EVENT_START_MS,
      generateScanId: () => makeUuid(904),
    });
    expect(scan3.decision.outcome).toBe('accepted_check_in');
    expect(scan3.pendingCount).toBe(3);
  });

  it('idempotently migrates a pre-existing local_event_cache table missing calibration_valid', async () => {
    const legacyDb = new DatabaseSync(':memory:');
    try {
      legacyDb.exec(`
        CREATE TABLE local_event_cache (
          event_id TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL,
          title TEXT NOT NULL,
          starts_at TEXT NOT NULL,
          ends_at TEXT NOT NULL,
          on_time_grace_mins INTEGER NOT NULL,
          late_window_mins INTEGER NOT NULL,
          cooldown_secs INTEGER NOT NULL,
          auto_checkout_mins INTEGER NOT NULL,
          clock_offset_ms INTEGER NOT NULL,
          server_now_at_sync TEXT NOT NULL,
          synced_at TEXT NOT NULL
        );
      `);
      legacyDb
        .prepare(
          `INSERT INTO local_event_cache (
            event_id, organization_id, title, starts_at, ends_at,
            on_time_grace_mins, late_window_mins, cooldown_secs,
            auto_checkout_mins, clock_offset_ms, server_now_at_sync, synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          EVENT_ONSITE_ID,
          ORG_ID,
          'Legacy Cached Event',
          EVENT_START_ISO,
          EVENT_END_ISO,
          15,
          30,
          300,
          120,
          0,
          EVENT_START_ISO,
          EVENT_START_ISO
        );

      const legacyStore = createOfflineAttendanceStore(
        createNodeSqliteDriver(legacyDb)
      );
      await legacyStore.init();
      await legacyStore.init();

      const cols = (
        legacyDb.prepare('PRAGMA table_info(local_event_cache)').all() as Array<{
          name: string;
        }>
      ).map((c) => c.name);
      expect(cols).toContain('calibration_valid');

      const migratedCache = await legacyStore.getEventCache(EVENT_ONSITE_ID);
      expect(migratedCache?.calibrationValid).toBe(true);

      await legacyStore.markEventCalibrationInvalid(EVENT_ONSITE_ID);
      expect(
        (await legacyStore.getEventCache(EVENT_ONSITE_ID))?.calibrationValid
      ).toBe(false);

      // Saving a cache explicitly marked calibrationValid: false must persist false on both insert and upsert.
      await legacyStore.saveEventBootstrapCache(
        {
          eventId: EVENT_ONLINE_ID,
          organizationId: ORG_ID,
          title: 'Invalid Calibration Insert',
          startsAt: EVENT_START_ISO,
          endsAt: EVENT_END_ISO,
          onTimeGraceMins: 15,
          lateWindowMins: 30,
          cooldownSecs: 300,
          autoCheckoutMins: 120,
          clockOffsetMs: 0,
          serverNowAtSync: EVENT_START_ISO,
          syncedAt: EVENT_START_ISO,
          calibrationValid: false,
        },
        []
      );
      expect(
        (await legacyStore.getEventCache(EVENT_ONLINE_ID))?.calibrationValid
      ).toBe(false);

      await legacyStore.saveEventBootstrapCache(
        {
          ...migratedCache!,
          calibrationValid: false,
        },
        []
      );
      expect(
        (await legacyStore.getEventCache(EVENT_ONSITE_ID))?.calibrationValid
      ).toBe(false);
    } finally {
      legacyDb.close();
    }
  });

  describe('encrypted qr_token, key-loss recovery, and erasure', () => {
    let keySeed = 0;
    const seededRandom = (n: number): Uint8Array => {
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i += 1) {
        out[i] = (keySeed * 37 + i * 11 + 3) % 256;
      }
      keySeed += 1;
      return out;
    };
    const memoryKeyStorage = (): KeyStorage & { data: Map<string, string> } => {
      const data = new Map<string, string>();
      return {
        data,
        getItemAsync: async (k) => data.get(k) ?? null,
        setItemAsync: async (k, v) => {
          data.set(k, v);
        },
      };
    };
    const scanInput = (n: number, token = TOKEN_A) => ({
      clientScanId: makeUuid(n),
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_A_ID,
      qrToken: token,
      adjustedScannedAt: EVENT_START_ISO,
      clockOffsetMs: 0,
      scanKind: 'check_in' as const,
      provisionalStatus: 'present' as const,
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
      createdAt: EVENT_START_ISO,
    });

    it('encrypts pending qr_token at rest, decrypts for upload, and reads legacy plaintext rows', async () => {
      const cipher = createNameCipher(memoryKeyStorage(), seededRandom);
      const encStore = createOfflineAttendanceStore(driver, cipher);
      const queued = await encStore.enqueueScan(scanInput(1001));
      expect(queued.qrToken).toBe(TOKEN_A);

      const raw = db
        .prepare('SELECT qr_token FROM local_attendance_scans WHERE client_scan_id = ?')
        .get(makeUuid(1001)) as { qr_token: string };
      expect(raw.qr_token.startsWith('enc:v1:')).toBe(true);
      expect(raw.qr_token).not.toContain(STUDENT_A_ID);

      // Legacy unprefixed row written before at-rest token encryption.
      db.prepare(
        `INSERT INTO local_attendance_scans (
          client_scan_id, event_id, student_profile_id, qr_token,
          adjusted_scanned_at, clock_offset_ms, scan_kind, provisional_status,
          verified_offline, display_name, sync_state, created_at
        ) VALUES (?, ?, ?, ?, ?, 0, 'check_in', 'present', 1, NULL, 'pending', ?)`
      ).run(
        makeUuid(1002),
        EVENT_ONSITE_ID,
        STUDENT_B_ID,
        TOKEN_B,
        EVENT_START_ISO,
        EVENT_START_ISO
      );

      const pending = await encStore.listPendingScans(EVENT_ONSITE_ID);
      expect(pending.map((p) => p.qrToken).sort()).toEqual(
        [TOKEN_A, TOKEN_B].sort()
      );

      // Idempotent re-enqueue still matches the decrypted token.
      await expect(encStore.enqueueScan(scanInput(1001))).resolves.toMatchObject({
        qrToken: TOKEN_A,
      });
    });

    it('recovers fail-soft when the keystore key is lost: names degrade, undecryptable scans are rejected locally, and flush does not throw', async () => {
      const firstCipher = createNameCipher(memoryKeyStorage(), seededRandom);
      const firstStore = createOfflineAttendanceStore(driver, firstCipher);
      await firstStore.saveEventBootstrapCache(
        {
          eventId: EVENT_ONSITE_ID,
          organizationId: ORG_ID,
          title: 'Key Loss Event',
          startsAt: EVENT_START_ISO,
          endsAt: EVENT_END_ISO,
          onTimeGraceMins: 15,
          lateWindowMins: 30,
          cooldownSecs: 300,
          autoCheckoutMins: 120,
          clockOffsetMs: 0,
          serverNowAtSync: EVENT_START_ISO,
          syncedAt: EVENT_START_ISO,
        },
        [
          {
            profileId: STUDENT_A_ID,
            displayName: 'Juan Dela Cruz',
            qrTokenDigest: 'a'.repeat(64),
            isRegistered: true,
          },
        ]
      );
      await firstStore.enqueueScan(scanInput(1101));

      // Keystore wiped: a brand-new key is generated against the same database.
      const lostKeyStore = createOfflineAttendanceStore(
        driver,
        createNameCipher(memoryKeyStorage(), seededRandom)
      );
      const pending = await lostKeyStore.listPendingScans(EVENT_ONSITE_ID);
      expect(pending).toHaveLength(1);
      expect(pending[0].displayName).toBe(NAME_UNAVAILABLE_PLACEHOLDER);
      expect(pending[0].qrToken).toBe('');
      const roster = await lostKeyStore.getEventRosterMap(EVENT_ONSITE_ID);
      expect(roster.get(STUDENT_A_ID)?.displayName).toBe(
        NAME_UNAVAILABLE_PLACEHOLDER
      );

      const uploadBatch = jest.fn();
      const summary = await flushPendingScansForEvent({
        store: lostKeyStore,
        eventId: EVENT_ONSITE_ID,
        uploadBatch,
        nowMs: () => EVENT_START_MS,
      });
      expect(uploadBatch).not.toHaveBeenCalled();
      expect(summary.rejectedCount).toBe(1);
      expect(summary.rejectedScans[0]).toMatchObject({
        clientScanId: makeUuid(1101),
        reason: 'invalid_qr_format',
      });
      expect(summary.remainingPendingCount).toBe(0);
    });

    it('clearAllData erases scans, roster, and event cache, and the registered cleaner never throws', async () => {
      const encStore = createOfflineAttendanceStore(
        driver,
        createNameCipher(memoryKeyStorage(), seededRandom)
      );
      await encStore.saveEventBootstrapCache(
        {
          eventId: EVENT_ONSITE_ID,
          organizationId: ORG_ID,
          title: 'Erase Me',
          startsAt: EVENT_START_ISO,
          endsAt: EVENT_END_ISO,
          onTimeGraceMins: 15,
          lateWindowMins: 30,
          cooldownSecs: 300,
          autoCheckoutMins: 120,
          clockOffsetMs: 0,
          serverNowAtSync: EVENT_START_ISO,
          syncedAt: EVENT_START_ISO,
        },
        [
          {
            profileId: STUDENT_A_ID,
            displayName: 'Juan Dela Cruz',
            qrTokenDigest: 'b'.repeat(64),
            isRegistered: true,
          },
        ]
      );
      await encStore.enqueueScan(scanInput(1201));

      registerOfflineStoreCleaner(() => encStore.clearAllData());
      try {
        await clearOfflineAttendanceOnSignOut();
      } finally {
        registerOfflineStoreCleaner(null);
      }

      for (const table of [
        'local_attendance_scans',
        'local_event_roster',
        'local_event_cache',
      ]) {
        const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as {
          c: number;
        };
        expect(Number(row.c)).toBe(0);
      }

      registerOfflineStoreCleaner(async () => {
        throw new Error('SQLite never opened');
      });
      try {
        await expect(clearOfflineAttendanceOnSignOut()).resolves.toBeUndefined();
      } finally {
        registerOfflineStoreCleaner(null);
      }
    });

    it('clearAllData erases encrypted tables without requiring cipher key preparation', async () => {
      const seededStore = createOfflineAttendanceStore(
        driver,
        createNameCipher(memoryKeyStorage(), seededRandom)
      );
      await seededStore.saveEventBootstrapCache(
        {
          eventId: EVENT_ONSITE_ID,
          organizationId: ORG_ID,
          title: 'Keystore Failure Test',
          startsAt: EVENT_START_ISO,
          endsAt: EVENT_END_ISO,
          onTimeGraceMins: 15,
          lateWindowMins: 30,
          cooldownSecs: 300,
          autoCheckoutMins: 120,
          clockOffsetMs: 0,
          serverNowAtSync: EVENT_START_ISO,
          syncedAt: EVENT_START_ISO,
        },
        [
          {
            profileId: STUDENT_A_ID,
            displayName: 'Juan Dela Cruz',
            qrTokenDigest: computeEventQrTokenDigest(EVENT_ONSITE_ID, TOKEN_A),
            isRegistered: true,
          },
        ]
      );
      await seededStore.enqueueScan(scanInput(1202));

      // Fresh uninitialized store instance (e.g. after app restart) whose keystore fails.
      const brokenKeyStorage: KeyStorage = {
        getItemAsync: async () => {
          throw new Error('Keystore unavailable after restart');
        },
        setItemAsync: async () => {
          throw new Error('Keystore unavailable after restart');
        },
      };
      const coldStore = createOfflineAttendanceStore(
        driver,
        createNameCipher(brokenKeyStorage)
      );

      await expect(coldStore.clearAllData()).resolves.toBeUndefined();

      for (const table of [
        'local_attendance_scans',
        'local_event_roster',
        'local_event_cache',
      ]) {
        const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as {
          c: number;
        };
        expect(Number(row.c)).toBe(0);
      }
    });

    it('rejects an in-flight bootstrap write that resolves after clearAllData, while allowing subsequent writes', async () => {
      const bootstrap = makeBootstrapResponse();
      let releaseFetch!: () => void;
      let fetchStartedResolve!: () => void;
      const fetchStarted = new Promise<void>((resolve) => {
        fetchStartedResolve = resolve;
      });

      const delayedClient: EventsSupabaseClient = {
        auth: {
          async getSession() {
            return { data: { session: null }, error: null };
          },
        },
        from() {
          throw new Error('Unexpected from()');
        },
        async rpc() {
          fetchStartedResolve();
          await new Promise<void>((resolve) => {
            releaseFetch = resolve;
          });
          return { data: bootstrap, error: null };
        },
      };

      const staleBootstrap = syncEventBootstrapToOfflineCache({
        client: delayedClient,
        store,
        eventId: EVENT_ONSITE_ID,
        nowMs: () => Date.parse(bootstrap.serverNow),
      });

      await fetchStarted;
      await store.clearAllData();
      releaseFetch();

      await expect(staleBootstrap).rejects.toThrow(/account session changed/i);

      for (const table of ['local_event_roster', 'local_event_cache']) {
        const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as {
          c: number;
        };
        expect(Number(row.c)).toBe(0);
      }

      // A fresh bootstrap for the next signed-in account succeeds normally.
      const freshResult = await syncEventBootstrapToOfflineCache({
        client: createBootstrapClient(bootstrap),
        store,
        eventId: EVENT_ONSITE_ID,
        nowMs: () => Date.parse(bootstrap.serverNow),
      });
      expect(freshResult.rosterCount).toBe(bootstrap.roster.length);
    });
  });
});

describe('Events service (src/services/events.ts)', () => {
  it('adapts SupabaseClient and queries visible events and meeting URLs strictly', async () => {
    const sampleVisible: VisibleEvent = {
      id: EVENT_ONLINE_ID,
      organization_id: ORG_ID,
      title: 'Online Webinar',
      description: 'Zoom session',
      flyer_url: null,
      modality: 'online',
      meeting_url: 'https://zoom.us/j/123456789',
      capacity: 100,
      starts_at: EVENT_START_ISO,
      ends_at: EVENT_END_ISO,
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'published',
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
      registration_count: 12,
      is_registered: true,
    };

    const rpcCalls: Array<{ fn: string; params?: Record<string, unknown> }> = [];
    const client: EventsSupabaseClient = {
      from() {
        throw new Error('Unexpected from()');
      },
      async rpc(fn, params) {
        rpcCalls.push({ fn, params });
        if (fn === 'list_visible_events') {
          return { data: [sampleVisible], error: null };
        }
        if (fn === 'get_event_meeting_url') {
          return { data: 'https://meet.google.com/abc-defg-hij', error: null };
        }
        if (fn === 'finalize_event_auto_checkout') {
          return { data: { autoCheckedOutCount: 7 }, error: null };
        }
        return { data: null, error: { message: 'unknown rpc' } };
      },
    };

    const adapted = adaptEventsSupabaseClient(client as unknown as SupabaseClient);
    expect(adapted).toBe(client as unknown as EventsSupabaseClient);

    const events = await fetchVisibleEvents(client, ORG_ID);
    expect(events).toEqual([sampleVisible]);
    expect(rpcCalls[0]).toEqual({
      fn: 'list_visible_events',
      params: { p_organization_id: ORG_ID },
    });

    await fetchVisibleEvents(client);
    expect(rpcCalls[1]).toEqual({
      fn: 'list_visible_events',
      params: { p_organization_id: null },
    });

    const meetingUrl = await fetchEventMeetingUrl(client, EVENT_ONLINE_ID);
    expect(meetingUrl).toBe('https://meet.google.com/abc-defg-hij');

    const finalized = await finalizeEventAutoCheckout(client, EVENT_ONSITE_ID);
    expect(finalized).toEqual({ autoCheckedOutCount: 7 });
  });

  it('creates and updates events using explicit safe columns without selecting meeting_url', async () => {
    const selectedColumns: string[] = [];
    const safeRowBase = {
      id: EVENT_ONLINE_ID,
      organization_id: ORG_ID,
      title: 'Online Bootcamp',
      description: '',
      flyer_url: null,
      modality: 'online' as const,
      capacity: 150,
      starts_at: EVENT_START_ISO,
      ends_at: EVENT_END_ISO,
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'published' as const,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
    };

    const client: EventsSupabaseClient = {
      from(relation) {
        expect(relation).toBe('events');
        return {
          select() {
            throw new Error('Unexpected direct select');
          },
          insert(values) {
            expect(values.meeting_url).toBe('https://zoom.us/j/987654321');
            return {
              select(columns = '') {
                selectedColumns.push(columns);
                return {
                  async single() {
                    return { data: safeRowBase, error: null };
                  },
                };
              },
            };
          },
          update(values) {
            expect(values).toEqual({ title: 'Online Bootcamp v2' });
            return {
              eq(col, val) {
                expect(col).toBe('id');
                expect(val).toBe(EVENT_ONLINE_ID);
                return {
                  select(columns = '') {
                    selectedColumns.push(columns);
                    return {
                      async single() {
                        return {
                          data: { ...safeRowBase, title: 'Online Bootcamp v2' },
                          error: null,
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
      async rpc() {
        throw new Error('Unexpected rpc');
      },
    };

    const created = await createEvent(client, {
      organization_id: ORG_ID,
      title: 'Online Bootcamp',
      modality: 'online',
      meeting_url: 'https://zoom.us/j/987654321',
      capacity: 150,
      starts_at: EVENT_START_ISO,
      ends_at: EVENT_END_ISO,
      status: 'published',
    });

    expect(created.meeting_url).toBe('https://zoom.us/j/987654321');
    expect(selectedColumns[0]).not.toContain('*');
    expect(selectedColumns[0]).not.toContain('meeting_url');

    const updated = await updateEvent(client, EVENT_ONLINE_ID, {
      title: 'Online Bootcamp v2',
    });
    expect(updated.title).toBe('Online Bootcamp v2');
    expect(updated.meeting_url).toBeUndefined();
    expect(selectedColumns[1]).not.toContain('*');
    expect(selectedColumns[1]).not.toContain('meeting_url');

    await expect(updateEvent(client, EVENT_ONLINE_ID, {})).rejects.toThrow(
      /At least one event field/
    );
  });

  it('uploads compressed event flyers with kind=flyer via compress-image', async () => {
    const expectedUpload: CompressImageResponse = {
      bucket: MEDIA_STORAGE_BUCKET,
      path: `orgs/${ORG_ID}/flyer/${FLYER_ID}.webp`,
      publicUrl: `${SUPABASE_URL}/storage/v1/object/public/org-media/orgs/${ORG_ID}/flyer/${FLYER_ID}.webp`,
      mimeType: OUTPUT_IMAGE_MIME_TYPE,
      sizeBytes: 32_768,
      width: 1200,
      height: 1600,
      exifStripped: true,
    };

    const mockManipulator = {
      manipulate: jest.fn(() => {
        const ref = {
          saveAsync: jest.fn().mockResolvedValue({
            uri: 'file:///tmp/flyer.webp',
            width: 1200,
            height: 1600,
          }),
          release: jest.fn(),
        };
        return {
          renderAsync: jest.fn().mockResolvedValue(ref),
          release: jest.fn(),
        } as unknown as ImageManipulatorContext;
      }),
    };

    const fetchMock = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(`${SUPABASE_URL}/functions/v1/compress-image`);
      const body = init?.body as FormData;
      expect(body.get('kind')).toBe('flyer');
      expect(body.get('organization_id')).toBe(ORG_ID);
      return new Response(JSON.stringify(expectedUpload), { status: 200 });
    });

    const uploaded = await uploadCompressedEventFlyer({
      localUri: 'file:///tmp/source-flyer.png',
      organizationId: ORG_ID,
      accessToken: ACCESS_TOKEN,
      supabaseUrl: SUPABASE_URL,
      publishableKey: PUBLISHABLE_KEY,
      fileSizeBytes: 32_768,
      manipulator: mockManipulator,
      fetchFn: fetchMock as unknown as typeof fetch,
      readPreparedBlob: async () => null,
    });

    expect(uploaded).toEqual(expectedUpload);
    expect(mockManipulator.manipulate).toHaveBeenCalledWith(
      'file:///tmp/source-flyer.png',
      { maxWidth: 1600, maxHeight: 1600 }
    );
    expect(SaveFormat.WEBP).toBe('webp');
  });

  it('handles event registration, capacity errors, cancellation, bootstrap fetch, and attendance record queries', async () => {
    const sampleRecord: AttendanceRecord = {
      id: RECORD_1_ID,
      event_id: EVENT_ONSITE_ID,
      student_profile_id: STUDENT_A_ID,
      checked_in_at: EVENT_START_ISO,
      checked_out_at: null,
      checkout_source: null,
      status: 'present',
    };
    const bootstrap = makeBootstrapResponse();
    let capacityFull = false;
    const queries: Array<{
      columns: string;
      filters: Array<{ col: string; val: unknown }>;
      orderedBeforeLimit?: boolean;
      limit?: number;
    }> = [];

    const client: EventsSupabaseClient = {
      auth: {
        async getSession() {
          return {
            data: { session: { access_token: ACCESS_TOKEN, user: { id: STUDENT_A_ID } } },
            error: null,
          };
        },
      },
      from(relation) {
        expect(relation).toBe('attendance_records');
        return {
          select(columns = '') {
            const tracker: {
              columns: string;
              filters: Array<{ col: string; val: unknown }>;
              orderedBeforeLimit?: boolean;
              limit?: number;
            } = { columns, filters: [] };
            queries.push(tracker);
            const terminal = {
              eq(col: string, val: unknown) {
                expect(tracker.orderedBeforeLimit).toBeUndefined();
                tracker.filters.push({ col, val });
                return terminal;
              },
              order() {
                tracker.orderedBeforeLimit = true;
                return terminal;
              },
              async limit(count: number) {
                tracker.limit = count;
                return { data: [sampleRecord], error: null };
              },
              then<TResult1 = unknown, TResult2 = never>(
                onfulfilled?:
                  | ((value: { data: unknown[] | null; error: null }) => TResult1 | PromiseLike<TResult1>)
                  | null
              ): Promise<TResult1 | TResult2> {
                return Promise.resolve({ data: [sampleRecord], error: null }).then(
                  onfulfilled as ((value: { data: unknown[] | null; error: null }) => TResult1) | undefined
                );
              },
            };
            return {
              eq(col, val) {
                tracker.filters.push({ col, val });
                return terminal;
              },
              order() {
                tracker.orderedBeforeLimit = true;
                return terminal;
              },
            };
          },
          insert() {
            throw new Error('Unexpected insert');
          },
          update() {
            throw new Error('Unexpected update');
          },
        };
      },
      async rpc(fn) {
        if (fn === 'register_for_event') {
          if (capacityFull) {
            return {
              data: null,
              error: { message: 'Event registration capacity reached' },
            };
          }
          return {
            data: {
              id: REG_1_ID,
              event_id: EVENT_ONSITE_ID,
              profile_id: STUDENT_A_ID,
              registered_at: '2026-12-02T00:00:00.000Z',
            },
            error: null,
          };
        }
        if (fn === 'cancel_event_registration') {
          return { data: { cancelled: true }, error: null };
        }
        if (fn === 'get_event_attendance_bootstrap') {
          return { data: bootstrap, error: null };
        }
        return { data: null, error: { message: 'Unexpected rpc' } };
      },
    };

    const reg = await registerForEvent(client, EVENT_ONSITE_ID);
    expect(reg.id).toBe(REG_1_ID);

    capacityFull = true;
    await expect(registerForEvent(client, EVENT_ONSITE_ID)).rejects.toThrow(
      'Event registration capacity reached'
    );

    expect(await cancelEventRegistration(client, EVENT_ONSITE_ID)).toEqual({
      cancelled: true,
    });
    expect(await fetchEventAttendanceBootstrap(client, EVENT_ONSITE_ID)).toEqual(
      bootstrap
    );

    const eventRecords = await fetchEventAttendanceRecords(client, EVENT_ONSITE_ID);
    expect(eventRecords).toEqual([sampleRecord]);
    expect(queries[0].columns).not.toContain('*');
    expect(queries[0].filters).toEqual([{ col: 'event_id', val: EVENT_ONSITE_ID }]);
    expect(queries[0].limit).toBe(1000);

    const myRecords = await fetchMyAttendanceRecords(client);
    expect(myRecords).toEqual([sampleRecord]);
    expect(queries[1].filters).toEqual([
      { col: 'student_profile_id', val: STUDENT_A_ID },
    ]);
    expect(queries[1].limit).toBe(1000);

    const myEventRecords = await fetchMyAttendanceRecords(
      client,
      STUDENT_A_ID,
      25,
      EVENT_ONSITE_ID
    );
    expect(myEventRecords).toEqual([sampleRecord]);
    expect(queries[2].filters).toEqual([
      { col: 'student_profile_id', val: STUDENT_A_ID },
      { col: 'event_id', val: EVENT_ONSITE_ID },
    ]);
    expect(queries[2].orderedBeforeLimit).toBe(true);
    expect(queries[2].limit).toBe(25);
  });

  it('validates HTTP/Zod boundaries in syncAttendanceScansBatch', async () => {
    const validRequest: SyncAttendanceScansRequest = {
      eventId: EVENT_ONSITE_ID,
      scans: [
        {
          clientScanId: makeUuid(401),
          qrToken: TOKEN_A,
          adjustedScannedAt: EVENT_START_ISO,
          clockOffsetMs: 0,
        },
      ],
    };

    // Rejects secret key in client sync call before invoking fetch.
    const secretKeyFetchMock = jest.fn();
    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: SUPABASE_URL,
        publishableKey: 'sb_secret_forbidden',
        accessToken: ACCESS_TOKEN,
        request: validRequest,
        fetchFn: secretKeyFetchMock as unknown as typeof fetch,
      })
    ).rejects.toThrow(/sb_secret_/i);
    expect(secretKeyFetchMock).not.toHaveBeenCalled();

    // Propagates JSON server error cleanly.
    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: SUPABASE_URL,
        publishableKey: PUBLISHABLE_KEY,
        accessToken: ACCESS_TOKEN,
        request: validRequest,
        fetchFn: (async () =>
          new Response(
            JSON.stringify({ error: 'Only host officers may sync attendance.' }),
            { status: 403 }
          )) as unknown as typeof fetch,
      })
    ).rejects.toThrow('Only host officers may sync attendance.');

    // Rejects malformed Zod payload even on 200 OK.
    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: SUPABASE_URL,
        publishableKey: PUBLISHABLE_KEY,
        accessToken: ACCESS_TOKEN,
        request: validRequest,
        fetchFn: (async () =>
          new Response(
            JSON.stringify({
              eventId: EVENT_ONSITE_ID,
              acceptedCount: 1,
              duplicateCount: 0,
              rejectedCount: 1, // disagrees with rejectedScans.length === 0
              skewFlaggedCount: 0,
              rejectedScans: [],
              reconciledRecords: [],
            }),
            { status: 200 }
          )) as unknown as typeof fetch,
      })
    ).rejects.toThrow();

    const validResponse: SyncAttendanceScansResponse = {
      eventId: EVENT_ONSITE_ID,
      acceptedCount: 1,
      duplicateCount: 0,
      rejectedCount: 0,
      skewFlaggedCount: 0,
      rejectedScans: [],
      reconciledRecords: [],
    };
    const okRes = await syncAttendanceScansBatch({
      supabaseUrl: `${SUPABASE_URL}/`,
      publishableKey: PUBLISHABLE_KEY,
      accessToken: ACCESS_TOKEN,
      request: validRequest,
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe(
          `${SUPABASE_URL}/functions/v1/sync-attendance-scans`
        );
        expect(init?.method).toBe('POST');
        return new Response(JSON.stringify(validResponse), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(okRes).toEqual(validResponse);

    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: SUPABASE_URL,
        publishableKey: PUBLISHABLE_KEY,
        accessToken: '   ',
        request: validRequest,
      })
    ).rejects.toThrow(/access token/);

    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: 'ftp://invalid.supabase.co',
        publishableKey: PUBLISHABLE_KEY,
        accessToken: ACCESS_TOKEN,
        request: validRequest,
      })
    ).rejects.toThrow(/http or https/);

    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: SUPABASE_URL,
        publishableKey: ' ',
        accessToken: ACCESS_TOKEN,
        request: validRequest,
      })
    ).rejects.toThrow(/publishable key/);

    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: SUPABASE_URL,
        publishableKey: PUBLISHABLE_KEY,
        accessToken: ACCESS_TOKEN,
        request: validRequest,
        fetchFn: (async () =>
          new Response('upstream gateway timeout', {
            status: 504,
          })) as unknown as typeof fetch,
      })
    ).rejects.toThrow('Failed to sync attendance scans (504).');

    await expect(
      syncAttendanceScansBatch({
        supabaseUrl: SUPABASE_URL,
        publishableKey: PUBLISHABLE_KEY,
        accessToken: ACCESS_TOKEN,
        request: validRequest,
        fetchFn: (async () =>
          new Response(
            JSON.stringify({ ...validResponse, eventId: EVENT_ONLINE_ID }),
            { status: 200 }
          )) as unknown as typeof fetch,
      })
    ).rejects.toThrow(/eventId disagreed/);
  });

  it('propagates RPC/table error responses and handles onsite create/update plus explicit profile attendance queries', async () => {
    const failingRpcClient: EventsSupabaseClient = {
      from() {
        return {
          select() {
            const terminal = {
              eq() {
                return terminal;
              },
              order() {
                return terminal;
              },
              async limit() {
                return { data: null, error: { message: 'query denied' } };
              },
              then<TResult1 = unknown, TResult2 = never>(
                onfulfilled?:
                  | ((value: { data: null; error: { message: string } }) => TResult1 | PromiseLike<TResult1>)
                  | null
              ): Promise<TResult1 | TResult2> {
                return Promise.resolve({
                  data: null,
                  error: { message: 'query denied' },
                }).then(
                  onfulfilled as ((value: { data: null; error: { message: string } }) => TResult1) | undefined
                );
              },
            };
            return {
              eq() {
                return terminal;
              },
              order() {
                return terminal;
              },
            };
          },
          insert() {
            return {
              select() {
                return {
                  async single() {
                    return { data: null, error: { message: 'insert failed' } };
                  },
                };
              },
            };
          },
          update() {
            return {
              eq() {
                return {
                  select() {
                    return {
                      async single() {
                        return { data: null, error: { message: 'update failed' } };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
      async rpc() {
        return { data: null, error: { message: 'rpc failed' } };
      },
    };

    await expect(fetchVisibleEvents(failingRpcClient)).rejects.toThrow('rpc failed');
    await expect(
      fetchEventMeetingUrl(failingRpcClient, EVENT_ONLINE_ID)
    ).rejects.toThrow('rpc failed');
    await expect(
      cancelEventRegistration(failingRpcClient, EVENT_ONSITE_ID)
    ).rejects.toThrow('rpc failed');
    await expect(
      fetchEventAttendanceBootstrap(failingRpcClient, EVENT_ONSITE_ID)
    ).rejects.toThrow('rpc failed');
    await expect(
      finalizeEventAutoCheckout(failingRpcClient, EVENT_ONSITE_ID)
    ).rejects.toThrow('rpc failed');
    await expect(
      fetchEventAttendanceRecords(failingRpcClient, EVENT_ONSITE_ID, 0)
    ).rejects.toThrow('query denied');
    await expect(
      fetchMyAttendanceRecords(failingRpcClient)
    ).rejects.toThrow('query denied');
    await expect(
      createEvent(failingRpcClient, {
        organization_id: ORG_ID,
        title: 'Onsite Assembly',
        modality: 'onsite',
        starts_at: EVENT_START_ISO,
        ends_at: EVENT_END_ISO,
      })
    ).rejects.toThrow('insert failed');
    await expect(
      updateEvent(failingRpcClient, EVENT_ONSITE_ID, { title: 'Updated' })
    ).rejects.toThrow('update failed');

    // Onsite createEvent + updateEvent (both onsite null meeting_url and online explicit meeting_url) + explicit profile query.
    const onsiteRow = {
      id: EVENT_ONSITE_ID,
      organization_id: ORG_ID,
      title: 'Onsite Assembly',
      description: '',
      flyer_url: `${SUPABASE_URL}/storage/v1/object/public/org-media/orgs/${ORG_ID}/flyer/${FLYER_ID}.webp`,
      modality: 'onsite' as const,
      capacity: null,
      starts_at: EVENT_START_ISO,
      ends_at: EVENT_END_ISO,
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'draft' as const,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
    };

    const onsiteClient: EventsSupabaseClient = {
      auth: {
        async getSession() {
          return {
            data: { session: null },
            error: { message: 'session read error' },
          };
        },
      },
      from(relation) {
        if (relation === 'attendance_records') {
          return {
            select() {
              const terminal = {
                eq() {
                  return terminal;
                },
                order() {
                  return terminal;
                },
                async limit() {
                  return { data: [], error: null };
                },
                then<TResult1 = unknown, TResult2 = never>(
                  onfulfilled?:
                    | ((value: { data: unknown[] | null; error: null }) => TResult1 | PromiseLike<TResult1>)
                    | null
                ): Promise<TResult1 | TResult2> {
                  return Promise.resolve({ data: [], error: null }).then(
                    onfulfilled as ((value: { data: unknown[] | null; error: null }) => TResult1) | undefined
                  );
                },
              };
              return {
                eq() {
                  return terminal;
                },
                order() {
                  return terminal;
                },
              };
            },
            insert() {
              throw new Error('Unexpected insert');
            },
            update() {
              throw new Error('Unexpected update');
            },
          };
        }

        return {
          select() {
            throw new Error('Unexpected select');
          },
          insert() {
            return {
              select() {
                return {
                  async single() {
                    return { data: onsiteRow, error: null };
                  },
                };
              },
            };
          },
          update(values) {
            return {
              eq() {
                return {
                  select() {
                    return {
                      async single() {
                        const modality =
                          values.modality === 'online' ? 'online' : 'onsite';
                        return {
                          data: { ...onsiteRow, modality },
                          error: null,
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
      async rpc() {
        throw new Error('Unexpected rpc');
      },
    };

    const createdOnsite = await createEvent(onsiteClient, {
      organization_id: ORG_ID,
      title: 'Onsite Assembly',
      flyer_url: onsiteRow.flyer_url,
      modality: 'onsite',
      starts_at: EVENT_START_ISO,
      ends_at: EVENT_END_ISO,
    });
    expect(createdOnsite.meeting_url).toBeNull();

    const updatedOnsite = await updateEvent(onsiteClient, EVENT_ONSITE_ID, {
      title: 'Onsite Assembly Updated',
    });
    expect(updatedOnsite.meeting_url).toBeNull();

    const switchedOnline = await updateEvent(onsiteClient, EVENT_ONSITE_ID, {
      modality: 'online',
      meeting_url: 'https://teams.microsoft.com/l/meetup-join/19%3ameeting',
    });
    expect(switchedOnline.meeting_url).toBe(
      'https://teams.microsoft.com/l/meetup-join/19%3ameeting'
    );

    await expect(
      fetchMyAttendanceRecords(onsiteClient, STUDENT_B_ID)
    ).resolves.toEqual([]);
    await expect(fetchMyAttendanceRecords(onsiteClient)).rejects.toThrow(
      'session read error'
    );
  });
});
