// shortcut: Offline SQLite persistence uses an injectable SqliteDatabaseDriver and fails closed when unconfigured without installing the native expo-sqlite plugin yet; statically import and wire expo-sqlite in spec-08-qa-security-release.
import { z } from 'zod';
import {
  MAX_CLOCK_OFFSET_ABS_MS,
  MAX_SYNC_SCANS_PER_BATCH,
  type AttendanceStatus,
} from '../../shared/attendance-engine';
import { IsoTimestampSchema } from '../../shared/core-schema';
import {
  NAME_UNAVAILABLE_PLACEHOLDER,
  type NameCipher,
} from './offlineNameCipher';
import { encryptLegacyNames } from './offlineNameMigration';
import {
  AttendanceStatusSchema,
  EventRosterEntrySchema,
  RejectedAttendanceScanReasonSchema,
  RejectedAttendanceScanSchema,
  type EventRosterEntry,
  type RejectedAttendanceScan,
  type RejectedAttendanceScanReason,
} from '../../shared/events';

const UuidSchema = z.string().uuid();
const NonNegativeIntSchema = z.number().int().min(0);
const PositiveIntSchema = z.number().int().min(1);

export const DEFAULT_OFFLINE_ATTENDANCE_DB_NAME = 'myccs-offline-attendance.db';
const SQLITE_IN_CLAUSE_CHUNK_SIZE = 200;
const ROSTER_UPSERT_CHUNK_SIZE = 100;
const ENCRYPTED_FIELD_PREFIX = 'enc:v1:';

export type SqliteBindValue = string | number | null;

export interface SqliteRunResult {
  changes: number;
}

export interface SqliteDatabaseDriver {
  execAsync(sql: string): Promise<void>;
  runAsync(
    sql: string,
    params?: readonly SqliteBindValue[]
  ): Promise<SqliteRunResult>;
  getFirstAsync<T>(
    sql: string,
    params?: readonly SqliteBindValue[]
  ): Promise<T | null>;
  getAllAsync<T>(
    sql: string,
    params?: readonly SqliteBindValue[]
  ): Promise<T[]>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

export type LocalScanKind = 'check_in' | 'check_out';
export type LocalScanSyncState = 'pending' | 'synced' | 'rejected';

export interface CachedEventAttendanceConfig {
  eventId: string;
  organizationId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  onTimeGraceMins: number;
  lateWindowMins: number;
  cooldownSecs: number;
  autoCheckoutMins: number;
  clockOffsetMs: number;
  serverNowAtSync: string;
  syncedAt: string;
  calibrationValid: boolean;
}

export type CachedEventAttendanceConfigInput = Omit<
  CachedEventAttendanceConfig,
  'calibrationValid'
> & {
  calibrationValid?: boolean;
};

export interface LocalEventRosterEntry {
  displayName: string;
  qrTokenDigest: string;
  isRegistered: boolean;
}

export interface LocalAttendanceScanInsert {
  clientScanId: string;
  eventId: string;
  studentProfileId: string;
  qrToken: string;
  adjustedScannedAt: string;
  clockOffsetMs: number;
  scanKind: LocalScanKind;
  provisionalStatus: AttendanceStatus | null;
  verifiedOffline: boolean;
  displayName: string | null;
  createdAt?: string;
}

export interface LocalAttendanceScanRow {
  clientScanId: string;
  eventId: string;
  studentProfileId: string;
  qrToken: string;
  adjustedScannedAt: string;
  clockOffsetMs: number;
  scanKind: LocalScanKind;
  provisionalStatus: AttendanceStatus | null;
  verifiedOffline: boolean;
  displayName: string | null;
  syncState: LocalScanSyncState;
  rejectionReason: RejectedAttendanceScanReason | null;
  rejectionMessage: string | null;
  createdAt: string;
  syncedAt: string | null;
}

export interface ApplySyncBatchOutcomeParams {
  acknowledgedClientScanIds: readonly string[];
  rejections: readonly RejectedAttendanceScan[];
  syncedAtIso: string;
}

export interface ApplySyncBatchOutcomeResult {
  syncedCount: number;
  rejectedCount: number;
}

export interface OfflineAttendanceTransaction {
  getEventCache(eventId: string): Promise<CachedEventAttendanceConfig | null>;
  getRosterEntry(
    eventId: string,
    profileId: string
  ): Promise<LocalEventRosterEntry | null>;
  getLastAcceptedScanAt(
    eventId: string,
    studentProfileId: string
  ): Promise<string | null>;
  enqueueScan(
    scan: LocalAttendanceScanInsert
  ): Promise<LocalAttendanceScanRow>;
  countPendingScans(eventId?: string): Promise<number>;
}

export const OFFLINE_ATTENDANCE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS local_event_cache (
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
  synced_at TEXT NOT NULL,
  calibration_valid INTEGER NOT NULL DEFAULT 1 CHECK (calibration_valid IN (0, 1))
);

CREATE TABLE IF NOT EXISTS local_event_roster (
  event_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  qr_token_digest TEXT NOT NULL,
  is_registered INTEGER NOT NULL CHECK (is_registered IN (0, 1)),
  PRIMARY KEY (event_id, profile_id)
);

CREATE TABLE IF NOT EXISTS local_attendance_scans (
  client_scan_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  student_profile_id TEXT NOT NULL,
  qr_token TEXT NOT NULL,
  adjusted_scanned_at TEXT NOT NULL,
  clock_offset_ms INTEGER NOT NULL,
  scan_kind TEXT NOT NULL CHECK (scan_kind IN ('check_in', 'check_out')),
  provisional_status TEXT NULL CHECK (
    provisional_status IS NULL OR provisional_status IN ('present', 'late', 'absent')
  ),
  verified_offline INTEGER NOT NULL CHECK (verified_offline IN (0, 1)),
  display_name TEXT NULL,
  sync_state TEXT NOT NULL DEFAULT 'pending' CHECK (
    sync_state IN ('pending', 'synced', 'rejected')
  ),
  rejection_reason TEXT NULL,
  rejection_message TEXT NULL,
  created_at TEXT NOT NULL,
  synced_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_local_scans_event_sync_state
  ON local_attendance_scans (
    event_id,
    sync_state,
    adjusted_scanned_at ASC,
    client_scan_id ASC
  );

CREATE INDEX IF NOT EXISTS idx_local_scans_event_student
  ON local_attendance_scans (
    event_id,
    student_profile_id,
    adjusted_scanned_at DESC
  );
`.trim();

const LocalScanKindSchema = z.enum(['check_in', 'check_out']);
const LocalScanSyncStateSchema = z.enum(['pending', 'synced', 'rejected']);

const CachedEventAttendanceConfigSchema = z
  .object({
    eventId: UuidSchema,
    organizationId: UuidSchema,
    title: z.string().trim().min(1),
    startsAt: IsoTimestampSchema,
    endsAt: IsoTimestampSchema,
    onTimeGraceMins: NonNegativeIntSchema,
    lateWindowMins: NonNegativeIntSchema,
    cooldownSecs: PositiveIntSchema,
    autoCheckoutMins: PositiveIntSchema,
    clockOffsetMs: z.number().int(),
    serverNowAtSync: IsoTimestampSchema,
    syncedAt: IsoTimestampSchema,
    calibrationValid: z.boolean().default(true),
  })
  .strict();

const LocalAttendanceScanInsertSchema = z
  .object({
    clientScanId: UuidSchema,
    eventId: UuidSchema,
    studentProfileId: UuidSchema,
    qrToken: z.string().trim().min(1),
    adjustedScannedAt: IsoTimestampSchema,
    clockOffsetMs: z.number().int(),
    scanKind: LocalScanKindSchema,
    provisionalStatus: AttendanceStatusSchema.nullable(),
    verifiedOffline: z.boolean(),
    displayName: z.string().nullable(),
    createdAt: IsoTimestampSchema.optional(),
  })
  .strict();

interface RawEventCacheRow {
  event_id: string;
  organization_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  on_time_grace_mins: number;
  late_window_mins: number;
  cooldown_secs: number;
  auto_checkout_mins: number;
  clock_offset_ms: number;
  server_now_at_sync: string;
  synced_at: string;
  calibration_valid: number;
}

interface RawEventRosterRow {
  event_id?: string;
  profile_id: string;
  display_name: string;
  qr_token_digest: string;
  is_registered: number;
}

interface RawAttendanceScanRow {
  client_scan_id: string;
  event_id: string;
  student_profile_id: string;
  qr_token: string;
  adjusted_scanned_at: string;
  clock_offset_ms: number;
  scan_kind: string;
  provisional_status: string | null;
  verified_offline: number;
  display_name: string | null;
  sync_state: string;
  rejection_reason: string | null;
  rejection_message: string | null;
  created_at: string;
  synced_at: string | null;
}

const SELECT_EVENT_CACHE_SQL = `
  SELECT
    event_id,
    organization_id,
    title,
    starts_at,
    ends_at,
    on_time_grace_mins,
    late_window_mins,
    cooldown_secs,
    auto_checkout_mins,
    clock_offset_ms,
    server_now_at_sync,
    synced_at,
    calibration_valid
  FROM local_event_cache
  WHERE event_id = ?
`.trim();

const UPSERT_EVENT_CACHE_SQL = `
  INSERT INTO local_event_cache (
    event_id,
    organization_id,
    title,
    starts_at,
    ends_at,
    on_time_grace_mins,
    late_window_mins,
    cooldown_secs,
    auto_checkout_mins,
    clock_offset_ms,
    server_now_at_sync,
    synced_at,
    calibration_valid
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(event_id) DO UPDATE SET
    organization_id = excluded.organization_id,
    title = excluded.title,
    starts_at = excluded.starts_at,
    ends_at = excluded.ends_at,
    on_time_grace_mins = excluded.on_time_grace_mins,
    late_window_mins = excluded.late_window_mins,
    cooldown_secs = excluded.cooldown_secs,
    auto_checkout_mins = excluded.auto_checkout_mins,
    clock_offset_ms = excluded.clock_offset_ms,
    server_now_at_sync = excluded.server_now_at_sync,
    synced_at = excluded.synced_at,
    calibration_valid = excluded.calibration_valid
`.trim();

const MARK_EVENT_CALIBRATION_INVALID_SQL =
  'UPDATE local_event_cache SET calibration_valid = 0 WHERE event_id = ?';

const DELETE_EVENT_ROSTER_SQL =
  'DELETE FROM local_event_roster WHERE event_id = ?';

function buildUpsertEventRosterSql(rowCount: number): string {
  const placeholders = Array.from(
    { length: rowCount },
    () => '(?, ?, ?, ?, ?)'
  ).join(', ');
  return `
    INSERT INTO local_event_roster (
      event_id,
      profile_id,
      display_name,
      qr_token_digest,
      is_registered
    ) VALUES ${placeholders}
    ON CONFLICT(event_id, profile_id) DO UPDATE SET
      display_name = excluded.display_name,
      qr_token_digest = excluded.qr_token_digest,
      is_registered = excluded.is_registered
  `.trim();
}

const SELECT_EVENT_ROSTER_SQL = `
  SELECT profile_id, display_name, qr_token_digest, is_registered
  FROM local_event_roster
  WHERE event_id = ?
`.trim();

const SELECT_EVENT_ROSTER_ENTRY_SQL = `
  SELECT profile_id, display_name, qr_token_digest, is_registered
  FROM local_event_roster
  WHERE event_id = ? AND profile_id = ?
`.trim();

const SELECT_LAST_ACCEPTED_SCAN_SQL = `
  SELECT adjusted_scanned_at
  FROM local_attendance_scans
  WHERE event_id = ?
    AND student_profile_id = ?
    AND (sync_state = 'synced' OR (sync_state = 'pending' AND clock_offset_ms BETWEEN ? AND ?))
  ORDER BY adjusted_scanned_at DESC
  LIMIT 1
`.trim();

const INSERT_SCAN_SQL = `
  INSERT OR IGNORE INTO local_attendance_scans (
    client_scan_id,
    event_id,
    student_profile_id,
    qr_token,
    adjusted_scanned_at,
    clock_offset_ms,
    scan_kind,
    provisional_status,
    verified_offline,
    display_name,
    sync_state,
    rejection_reason,
    rejection_message,
    created_at,
    synced_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?, NULL)
`.trim();

const SCAN_COLUMNS_SQL = `
  client_scan_id,
  event_id,
  student_profile_id,
  qr_token,
  adjusted_scanned_at,
  clock_offset_ms,
  scan_kind,
  provisional_status,
  verified_offline,
  display_name,
  sync_state,
  rejection_reason,
  rejection_message,
  created_at,
  synced_at
`.trim();

const SELECT_SCAN_BY_ID_SQL = `
  SELECT ${SCAN_COLUMNS_SQL}
  FROM local_attendance_scans
  WHERE client_scan_id = ?
`.trim();

const SELECT_PENDING_SCANS_SQL = `
  SELECT ${SCAN_COLUMNS_SQL}
  FROM local_attendance_scans
  WHERE event_id = ?
    AND sync_state = 'pending'
  ORDER BY adjusted_scanned_at ASC, client_scan_id ASC
  LIMIT ? OFFSET ?
`.trim();

const SELECT_EVENT_SCANS_SQL = `
  SELECT ${SCAN_COLUMNS_SQL}
  FROM local_attendance_scans
  WHERE event_id = ?
  ORDER BY adjusted_scanned_at ASC, client_scan_id ASC
`.trim();

const SELECT_RECENT_EVENT_SCANS_SQL = `
  SELECT ${SCAN_COLUMNS_SQL}
  FROM local_attendance_scans
  WHERE event_id = ?
  ORDER BY adjusted_scanned_at DESC, client_scan_id DESC
  LIMIT ?
`.trim();

const SELECT_REJECTED_EVENT_SCANS_SQL = `
  SELECT ${SCAN_COLUMNS_SQL}
  FROM local_attendance_scans
  WHERE event_id = ?
    AND sync_state = 'rejected'
  ORDER BY adjusted_scanned_at DESC, client_scan_id DESC
  LIMIT ? OFFSET ?
`.trim();

const COUNT_PENDING_BY_EVENT_SQL = `
  SELECT COUNT(*) AS count
  FROM local_attendance_scans
  WHERE event_id = ?
    AND sync_state = 'pending'
`.trim();

const COUNT_ALL_PENDING_SQL = `
  SELECT COUNT(*) AS count
  FROM local_attendance_scans
  WHERE sync_state = 'pending'
`.trim();

const MARK_SCAN_REJECTED_SQL = `
  UPDATE local_attendance_scans
  SET sync_state = 'rejected',
      qr_token = '',
      rejection_reason = ?,
      rejection_message = ?,
      synced_at = ?
  WHERE event_id = ?
    AND client_scan_id = ?
    AND sync_state = 'pending'
`.trim();

function normalizeUuid(value: string): string {
  return UuidSchema.parse(value).toLowerCase();
}

function normalizeUtcIso(iso: string): string {
  const parsed = IsoTimestampSchema.parse(iso);
  return new Date(Date.parse(parsed)).toISOString();
}

function mapEventCacheRow(row: RawEventCacheRow): CachedEventAttendanceConfig {
  return {
    eventId: String(row.event_id),
    organizationId: String(row.organization_id),
    title: String(row.title),
    startsAt: String(row.starts_at),
    endsAt: String(row.ends_at),
    onTimeGraceMins: Number(row.on_time_grace_mins),
    lateWindowMins: Number(row.late_window_mins),
    cooldownSecs: Number(row.cooldown_secs),
    autoCheckoutMins: Number(row.auto_checkout_mins),
    clockOffsetMs: Number(row.clock_offset_ms),
    serverNowAtSync: String(row.server_now_at_sync),
    syncedAt: String(row.synced_at),
    calibrationValid: Number(row.calibration_valid) === 1,
  };
}

function mapAttendanceScanRow(
  row: RawAttendanceScanRow,
  decName: (value: string) => string = (v) => v,
  decToken: (value: string) => string = (v) => v
): LocalAttendanceScanRow {
  return {
    clientScanId: String(row.client_scan_id),
    eventId: String(row.event_id),
    studentProfileId: String(row.student_profile_id),
    qrToken: decToken(String(row.qr_token)),
    adjustedScannedAt: String(row.adjusted_scanned_at),
    clockOffsetMs: Number(row.clock_offset_ms),
    scanKind: LocalScanKindSchema.parse(row.scan_kind),
    provisionalStatus: AttendanceStatusSchema.nullable().parse(
      row.provisional_status ?? null
    ),
    verifiedOffline: Number(row.verified_offline) === 1,
    displayName:
      row.display_name === null ? null : decName(String(row.display_name)),
    syncState: LocalScanSyncStateSchema.parse(row.sync_state),
    rejectionReason: RejectedAttendanceScanReasonSchema.nullable().parse(
      row.rejection_reason ?? null
    ),
    rejectionMessage:
      row.rejection_message === null ? null : String(row.rejection_message),
    createdAt: String(row.created_at),
    syncedAt: row.synced_at === null ? null : String(row.synced_at),
  };
}

export class OfflineAttendanceStore {
  private initPromise: Promise<void> | null = null;
  private txQueue: Promise<unknown> = Promise.resolve();
  private writeGeneration = 0;

  constructor(
    private readonly driver: SqliteDatabaseDriver,
    private readonly nameCipher: NameCipher | null = null
  ) {}

  getWriteGeneration(): number {
    return this.writeGeneration;
  }

  invalidatePendingWrites(): number {
    this.writeGeneration += 1;
    return this.writeGeneration;
  }

  private assertWriteGeneration(expectedGeneration?: number): void {
    if (
      expectedGeneration !== undefined &&
      expectedGeneration !== this.writeGeneration
    ) {
      throw new Error(
        'Offline attendance write cancelled: account session changed.'
      );
    }
  }

  private encName(value: string): string {
    return this.nameCipher ? this.nameCipher.encrypt(value) : value;
  }

  /** Fail-soft: an undecryptable name (key loss) degrades to a placeholder. */
  private decName(value: string): string {
    if (!this.nameCipher) {
      return value;
    }
    if (this.nameCipher.tryDecrypt) {
      return this.nameCipher.tryDecrypt(value) ?? NAME_UNAVAILABLE_PLACEHOLDER;
    }
    try {
      return this.nameCipher.decrypt(value);
    } catch {
      return NAME_UNAVAILABLE_PLACEHOLDER;
    }
  }

  private encToken(value: string): string {
    return this.nameCipher && value.length > 0
      ? this.nameCipher.encrypt(value)
      : value;
  }

  /**
   * Legacy unprefixed rows pass through unchanged. Returns '' when the token
   * is encrypted but unrecoverable; the sync layer then rejects that scan
   * locally instead of uploading garbage or throwing.
   */
  private decToken(value: string): string {
    if (!this.nameCipher || !value.startsWith(ENCRYPTED_FIELD_PREFIX)) {
      return value;
    }
    if (this.nameCipher.tryDecrypt) {
      return this.nameCipher.tryDecrypt(value) ?? '';
    }
    try {
      return this.nameCipher.decrypt(value);
    } catch {
      return '';
    }
  }

  /**
   * Erases all offline attendance data (sign-out / account deletion).
   * Invalidates in-flight writers synchronously and avoids cipher preparation
   * so unreadable/locked keystores after restart never prevent erasure.
   */
  async clearAllData(): Promise<void> {
    this.writeGeneration += 1;
    await this.runInTransaction(async () => {
      await this.driver.execAsync(OFFLINE_ATTENDANCE_SCHEMA_SQL);
      await this.driver.runAsync('DELETE FROM local_attendance_scans');
      await this.driver.runAsync('DELETE FROM local_event_roster');
      await this.driver.runAsync('DELETE FROM local_event_cache');
    });
  }

  /** Waits for schema init and any queued write transactions (no torn reads). */
  private async readyForRead(): Promise<void> {
    await this.init();
    await this.txQueue;
  }

  private async initializeSchema(): Promise<void> {
    await this.nameCipher?.prepare();
    await this.driver.execAsync(OFFLINE_ATTENDANCE_SCHEMA_SQL);
    const columns = await this.driver.getAllAsync<{ name: string }>(
      'PRAGMA table_info(local_event_cache)'
    );
    const hasCalibrationValid = columns.some(
      (col) => String(col.name) === 'calibration_valid'
    );
    if (!hasCalibrationValid) {
      await this.driver.execAsync(
        'ALTER TABLE local_event_cache ADD COLUMN calibration_valid INTEGER NOT NULL DEFAULT 1 CHECK (calibration_valid IN (0, 1))'
      );
    }
    if (this.nameCipher) {
      await encryptLegacyNames(this.driver, this.nameCipher);
    }
  }

  init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initializeSchema().catch((error) => {
        this.initPromise = null;
        throw error;
      });
    }
    return this.initPromise;
  }

  private runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.txQueue.then(
      () =>
        new Promise<T>((resolve, reject) => {
          let settled = false;
          let value!: T;
          this.driver
            .withTransactionAsync(async () => {
              value = await fn();
              settled = true;
            })
            .then(() => {
              if (!settled) {
                reject(new Error('SQLite transaction completed without callback result.'));
                return;
              }
              resolve(value);
            }, reject);
        })
    );
    this.txQueue = result.catch(() => undefined);
    return result;
  }

  async withSerializedTransaction<T>(
    fn: (tx: OfflineAttendanceTransaction) => Promise<T>
  ): Promise<T> {
    await this.init();
    const tx: OfflineAttendanceTransaction = {
      getEventCache: (eventId) => this.readEventCache(normalizeUuid(eventId)),
      getRosterEntry: (eventId, profileId) =>
        this.readRosterEntry(normalizeUuid(eventId), normalizeUuid(profileId)),
      getLastAcceptedScanAt: (eventId, studentProfileId) =>
        this.readLastAcceptedScanAt(
          normalizeUuid(eventId),
          normalizeUuid(studentProfileId)
        ),
      enqueueScan: (scan) => this.enqueueScanInTx(scan),
      countPendingScans: (eventId) =>
        this.readPendingScansCount(
          eventId !== undefined ? normalizeUuid(eventId) : undefined
        ),
    };
    return this.runInTransaction(() => fn(tx));
  }

  async saveEventBootstrapCache(
    cache: CachedEventAttendanceConfigInput,
    roster: readonly EventRosterEntry[],
    expectedGeneration?: number
  ): Promise<void> {
    this.assertWriteGeneration(expectedGeneration);
    await this.init();
    this.assertWriteGeneration(expectedGeneration);

    const parsedCache = CachedEventAttendanceConfigSchema.parse(cache);
    const eventId = normalizeUuid(parsedCache.eventId);
    const organizationId = normalizeUuid(parsedCache.organizationId);
    const parsedRoster = roster.map((entry) => EventRosterEntrySchema.parse(entry));

    await this.runInTransaction(async () => {
      this.assertWriteGeneration(expectedGeneration);
      await this.driver.runAsync(UPSERT_EVENT_CACHE_SQL, [
        eventId,
        organizationId,
        parsedCache.title,
        normalizeUtcIso(parsedCache.startsAt),
        normalizeUtcIso(parsedCache.endsAt),
        parsedCache.onTimeGraceMins,
        parsedCache.lateWindowMins,
        parsedCache.cooldownSecs,
        parsedCache.autoCheckoutMins,
        parsedCache.clockOffsetMs,
        normalizeUtcIso(parsedCache.serverNowAtSync),
        normalizeUtcIso(parsedCache.syncedAt),
        parsedCache.calibrationValid ? 1 : 0,
      ]);

      await this.driver.runAsync(DELETE_EVENT_ROSTER_SQL, [eventId]);

      for (let i = 0; i < parsedRoster.length; i += ROSTER_UPSERT_CHUNK_SIZE) {
        const chunk = parsedRoster.slice(i, i + ROSTER_UPSERT_CHUNK_SIZE);
        const params: SqliteBindValue[] = [];
        for (const entry of chunk) {
          params.push(
            eventId,
            normalizeUuid(entry.profileId),
            this.encName(entry.displayName),
            entry.qrTokenDigest.trim().toLowerCase(),
            entry.isRegistered ? 1 : 0
          );
        }
        await this.driver.runAsync(
          buildUpsertEventRosterSql(chunk.length),
          params
        );
      }
    });
  }

  async markEventCalibrationInvalid(
    eventId: string,
    expectedGeneration?: number
  ): Promise<void> {
    this.assertWriteGeneration(expectedGeneration);
    await this.init();
    this.assertWriteGeneration(expectedGeneration);
    const normalizedEventId = normalizeUuid(eventId);
    await this.runInTransaction(async () => {
      this.assertWriteGeneration(expectedGeneration);
      await this.driver.runAsync(MARK_EVENT_CALIBRATION_INVALID_SQL, [
        normalizedEventId,
      ]);
    });
  }

  private async readEventCache(
    normalizedEventId: string
  ): Promise<CachedEventAttendanceConfig | null> {
    const row = await this.driver.getFirstAsync<RawEventCacheRow>(
      SELECT_EVENT_CACHE_SQL,
      [normalizedEventId]
    );
    return row ? mapEventCacheRow(row) : null;
  }

  async getEventCache(
    eventId: string
  ): Promise<CachedEventAttendanceConfig | null> {
    await this.readyForRead();
    return this.readEventCache(normalizeUuid(eventId));
  }

  async getEventRosterMap(
    eventId: string
  ): Promise<Map<string, LocalEventRosterEntry>> {
    await this.readyForRead();
    const normalizedEventId = normalizeUuid(eventId);
    const rows = await this.driver.getAllAsync<RawEventRosterRow>(
      SELECT_EVENT_ROSTER_SQL,
      [normalizedEventId]
    );

    const map = new Map<string, LocalEventRosterEntry>();
    for (const row of rows) {
      map.set(String(row.profile_id).toLowerCase(), {
        displayName: this.decName(String(row.display_name)),
        qrTokenDigest: String(row.qr_token_digest),
        isRegistered: Number(row.is_registered) === 1,
      });
    }
    return map;
  }

  private async readRosterEntry(
    normalizedEventId: string,
    normalizedProfileId: string
  ): Promise<LocalEventRosterEntry | null> {
    const row = await this.driver.getFirstAsync<RawEventRosterRow>(
      SELECT_EVENT_ROSTER_ENTRY_SQL,
      [normalizedEventId, normalizedProfileId]
    );
    if (!row) {
      return null;
    }
    return {
      displayName: this.decName(String(row.display_name)),
      qrTokenDigest: String(row.qr_token_digest),
      isRegistered: Number(row.is_registered) === 1,
    };
  }

  async getRosterEntry(
    eventId: string,
    profileId: string
  ): Promise<LocalEventRosterEntry | null> {
    await this.readyForRead();
    return this.readRosterEntry(
      normalizeUuid(eventId),
      normalizeUuid(profileId)
    );
  }

  private async readLastAcceptedScanAt(
    normalizedEventId: string,
    normalizedStudentId: string
  ): Promise<string | null> {
    const row = await this.driver.getFirstAsync<{ adjusted_scanned_at: string }>(
      SELECT_LAST_ACCEPTED_SCAN_SQL,
      [
        normalizedEventId,
        normalizedStudentId,
        -MAX_CLOCK_OFFSET_ABS_MS,
        MAX_CLOCK_OFFSET_ABS_MS,
      ]
    );
    if (!row) {
      return null;
    }
    const candidate = String(row.adjusted_scanned_at);
    return Number.isFinite(Date.parse(candidate)) ? candidate : null;
  }

  async getLastAcceptedScanAt(
    eventId: string,
    studentProfileId: string
  ): Promise<string | null> {
    await this.readyForRead();
    return this.readLastAcceptedScanAt(
      normalizeUuid(eventId),
      normalizeUuid(studentProfileId)
    );
  }

  private async enqueueScanInTx(
    scan: LocalAttendanceScanInsert
  ): Promise<LocalAttendanceScanRow> {
    const parsed = LocalAttendanceScanInsertSchema.parse(scan);
    const clientScanId = normalizeUuid(parsed.clientScanId);
    const eventId = normalizeUuid(parsed.eventId);
    const studentProfileId = normalizeUuid(parsed.studentProfileId);
    const adjustedScannedAt = normalizeUtcIso(parsed.adjustedScannedAt);
    const createdAt = normalizeUtcIso(
      parsed.createdAt ?? new Date().toISOString()
    );

    const existing = await this.driver.getFirstAsync<RawAttendanceScanRow>(
      SELECT_SCAN_BY_ID_SQL,
      [clientScanId]
    );
    if (existing) {
      const mappedExisting = mapAttendanceScanRow(
        existing,
        (v) => this.decName(v),
        (v) => this.decToken(v)
      );
      if (mappedExisting.eventId.toLowerCase() !== eventId) {
        throw new Error(
          `Scan ${clientScanId} already exists for a different event (${mappedExisting.eventId}).`
        );
      }
      const mismatchedFields: string[] = [];
      if (mappedExisting.studentProfileId.toLowerCase() !== studentProfileId) {
        mismatchedFields.push('studentProfileId');
      }
      if (
        mappedExisting.syncState === 'pending' &&
        mappedExisting.qrToken !== '' &&
        mappedExisting.qrToken.trim() !== parsed.qrToken
      ) {
        mismatchedFields.push('qrToken');
      }
      if (normalizeUtcIso(mappedExisting.adjustedScannedAt) !== adjustedScannedAt) {
        mismatchedFields.push('adjustedScannedAt');
      }
      if (mappedExisting.clockOffsetMs !== parsed.clockOffsetMs) {
        mismatchedFields.push('clockOffsetMs');
      }
      if (mappedExisting.scanKind !== parsed.scanKind) {
        mismatchedFields.push('scanKind');
      }
      if (mappedExisting.provisionalStatus !== parsed.provisionalStatus) {
        mismatchedFields.push('provisionalStatus');
      }
      if (mappedExisting.verifiedOffline !== parsed.verifiedOffline) {
        mismatchedFields.push('verifiedOffline');
      }
      if (mismatchedFields.length > 0) {
        throw new Error(
          `Scan ${clientScanId} already exists with mismatched immutable fields: ${mismatchedFields.join(', ')}.`
        );
      }
      return mappedExisting;
    }

    await this.driver.runAsync(INSERT_SCAN_SQL, [
      clientScanId,
      eventId,
      studentProfileId,
      this.encToken(parsed.qrToken),
      adjustedScannedAt,
      parsed.clockOffsetMs,
      parsed.scanKind,
      parsed.provisionalStatus,
      parsed.verifiedOffline ? 1 : 0,
      parsed.displayName === null ? null : this.encName(parsed.displayName),
      createdAt,
    ]);

    const stored = await this.driver.getFirstAsync<RawAttendanceScanRow>(
      SELECT_SCAN_BY_ID_SQL,
      [clientScanId]
    );
    if (!stored) {
      throw new Error('Failed to persist attendance scan in local SQLite queue.');
    }

    return mapAttendanceScanRow(
      stored,
      (v) => this.decName(v),
      (v) => this.decToken(v)
    );
  }

  async enqueueScan(
    scan: LocalAttendanceScanInsert
  ): Promise<LocalAttendanceScanRow> {
    await this.init();
    return this.runInTransaction(() => this.enqueueScanInTx(scan));
  }

  async listPendingScans(
    eventId: string,
    limit = MAX_SYNC_SCANS_PER_BATCH,
    offset = 0
  ): Promise<LocalAttendanceScanRow[]> {
    await this.readyForRead();
    const normalizedEventId = normalizeUuid(eventId);
    const effectiveLimit =
      Number.isInteger(limit) && limit > 0
        ? Math.min(limit, MAX_SYNC_SCANS_PER_BATCH)
        : MAX_SYNC_SCANS_PER_BATCH;
    const effectiveOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;

    const rows = await this.driver.getAllAsync<RawAttendanceScanRow>(
      SELECT_PENDING_SCANS_SQL,
      [normalizedEventId, effectiveLimit, effectiveOffset]
    );
    return rows.map((r) =>
      mapAttendanceScanRow(
        r,
        (v) => this.decName(v),
        (v) => this.decToken(v)
      )
    );
  }

  async listScansForEvent(eventId: string): Promise<LocalAttendanceScanRow[]> {
    await this.readyForRead();
    const normalizedEventId = normalizeUuid(eventId);
    const rows = await this.driver.getAllAsync<RawAttendanceScanRow>(
      SELECT_EVENT_SCANS_SQL,
      [normalizedEventId]
    );
    return rows.map((r) =>
      mapAttendanceScanRow(
        r,
        (v) => this.decName(v),
        (v) => this.decToken(v)
      )
    );
  }

  async listRecentScansForEvent(
    eventId: string,
    limit = 10
  ): Promise<LocalAttendanceScanRow[]> {
    await this.readyForRead();
    const normalizedEventId = normalizeUuid(eventId);
    const effectiveLimit =
      Number.isInteger(limit) && limit > 0
        ? Math.min(limit, MAX_SYNC_SCANS_PER_BATCH)
        : 10;
    const rows = await this.driver.getAllAsync<RawAttendanceScanRow>(
      SELECT_RECENT_EVENT_SCANS_SQL,
      [normalizedEventId, effectiveLimit]
    );
    return rows.map((r) =>
      mapAttendanceScanRow(
        r,
        (v) => this.decName(v),
        (v) => this.decToken(v)
      )
    );
  }

  async listRejectedScansForEvent(
    eventId: string,
    limit = 50,
    offset = 0
  ): Promise<LocalAttendanceScanRow[]> {
    await this.readyForRead();
    const normalizedEventId = normalizeUuid(eventId);
    const effectiveLimit =
      Number.isInteger(limit) && limit > 0
        ? Math.min(limit, MAX_SYNC_SCANS_PER_BATCH)
        : 50;
    const effectiveOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
    const rows = await this.driver.getAllAsync<RawAttendanceScanRow>(
      SELECT_REJECTED_EVENT_SCANS_SQL,
      [normalizedEventId, effectiveLimit, effectiveOffset]
    );
    return rows.map((r) =>
      mapAttendanceScanRow(
        r,
        (v) => this.decName(v),
        (v) => this.decToken(v)
      )
    );
  }

  private async readPendingScansCount(
    normalizedEventId?: string
  ): Promise<number> {
    if (normalizedEventId !== undefined) {
      const row = await this.driver.getFirstAsync<{ count: number }>(
        COUNT_PENDING_BY_EVENT_SQL,
        [normalizedEventId]
      );
      return Number(row?.count ?? 0);
    }

    const row = await this.driver.getFirstAsync<{ count: number }>(
      COUNT_ALL_PENDING_SQL
    );
    return Number(row?.count ?? 0);
  }

  async countPendingScans(eventId?: string): Promise<number> {
    await this.readyForRead();
    return this.readPendingScansCount(
      eventId !== undefined ? normalizeUuid(eventId) : undefined
    );
  }

  private async markScansSyncedInTx(
    normalizedEventId: string,
    clientScanIds: readonly string[],
    normalizedSyncedAt: string
  ): Promise<number> {
    const dedupedIds = Array.from(new Set(clientScanIds.map(normalizeUuid)));
    if (dedupedIds.length === 0) {
      return 0;
    }

    let updated = 0;
    for (let i = 0; i < dedupedIds.length; i += SQLITE_IN_CLAUSE_CHUNK_SIZE) {
      const chunk = dedupedIds.slice(i, i + SQLITE_IN_CLAUSE_CHUNK_SIZE);
      const placeholders = chunk.map(() => '?').join(', ');
      const sql = `
        UPDATE local_attendance_scans
        SET sync_state = 'synced',
            qr_token = '',
            rejection_reason = NULL,
            rejection_message = NULL,
            synced_at = ?
        WHERE event_id = ?
          AND sync_state = 'pending'
          AND client_scan_id IN (${placeholders})
      `.trim();

      const res = await this.driver.runAsync(sql, [
        normalizedSyncedAt,
        normalizedEventId,
        ...chunk,
      ]);
      updated += res.changes;
    }

    return updated;
  }

  private async markScansRejectedInTx(
    normalizedEventId: string,
    rejections: readonly RejectedAttendanceScan[],
    normalizedSyncedAt: string
  ): Promise<number> {
    if (rejections.length === 0) {
      return 0;
    }

    let updated = 0;
    for (const item of rejections) {
      const parsed = RejectedAttendanceScanSchema.parse(item);
      const res = await this.driver.runAsync(MARK_SCAN_REJECTED_SQL, [
        parsed.reason,
        parsed.message,
        normalizedSyncedAt,
        normalizedEventId,
        normalizeUuid(parsed.clientScanId),
      ]);
      updated += res.changes;
    }
    return updated;
  }

  async applySyncBatchOutcome(
    eventId: string,
    params: ApplySyncBatchOutcomeParams,
    expectedGeneration?: number
  ): Promise<ApplySyncBatchOutcomeResult> {
    this.assertWriteGeneration(expectedGeneration);
    await this.init();
    this.assertWriteGeneration(expectedGeneration);
    const normalizedEventId = normalizeUuid(eventId);
    const normalizedSyncedAt = normalizeUtcIso(params.syncedAtIso);

    if (
      params.acknowledgedClientScanIds.length === 0 &&
      params.rejections.length === 0
    ) {
      return { syncedCount: 0, rejectedCount: 0 };
    }

    return this.runInTransaction(async () => {
      this.assertWriteGeneration(expectedGeneration);
      const rejectedCount = await this.markScansRejectedInTx(
        normalizedEventId,
        params.rejections,
        normalizedSyncedAt
      );
      const syncedCount = await this.markScansSyncedInTx(
        normalizedEventId,
        params.acknowledgedClientScanIds,
        normalizedSyncedAt
      );
      return { syncedCount, rejectedCount };
    });
  }
}

export interface OpenOfflineAttendanceDriverOptions {
  dbName?: string;
  openExpoSqliteDatabase?: (
    databaseName: string
  ) => Promise<SqliteDatabaseDriver>;
}

export async function openDefaultOfflineAttendanceDriver(
  options: OpenOfflineAttendanceDriverOptions = {}
): Promise<SqliteDatabaseDriver> {
  const dbName = options.dbName ?? DEFAULT_OFFLINE_ATTENDANCE_DB_NAME;
  if (options.openExpoSqliteDatabase) {
    return options.openExpoSqliteDatabase(dbName);
  }

  throw new Error(
    'Offline SQLite driver is not configured. Inject a SqliteDatabaseDriver or wire expo-sqlite in spec-08-qa-security-release.'
  );
}

export function createOfflineAttendanceStore(
  driver: SqliteDatabaseDriver,
  nameCipher: NameCipher | null = null
): OfflineAttendanceStore {
  return new OfflineAttendanceStore(driver, nameCipher);
}

type OfflineStoreCleaner = () => Promise<void>;

let registeredOfflineStoreCleaner: OfflineStoreCleaner | null = null;

/** Registers the function that erases the app's offline SQLite store. */
export function registerOfflineStoreCleaner(
  cleaner: OfflineStoreCleaner | null
): void {
  registeredOfflineStoreCleaner = cleaner;
}

/**
 * Erases offline scans/roster/event cache on sign-out or account deletion.
 * Never throws: sign-out must complete even if SQLite was never opened.
 */
export async function clearOfflineAttendanceOnSignOut(): Promise<void> {
  const cleaner = registeredOfflineStoreCleaner;
  if (!cleaner) {
    return;
  }
  try {
    await cleaner();
  } catch {
    // Best-effort; the persisted query cache wipe and sign-out still proceed.
  }
}
