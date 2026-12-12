import {
  createOfflineAttendanceStore,
  type SqliteBindValue,
  type SqliteDatabaseDriver,
} from '../../src/services/offlineAttendanceDb';
import {
  createNameCipher,
  type KeyStorage,
} from '../../src/services/offlineNameCipher';

jest.mock('expo-crypto', () => ({
  getRandomValues: (a: Uint8Array) => a,
}));

interface Stmt {
  run(...p: SqliteBindValue[]): { changes: number | bigint };
  get(...p: SqliteBindValue[]): unknown;
  all(...p: SqliteBindValue[]): unknown[];
}
interface Db {
  exec(sql: string): void;
  prepare(sql: string): Stmt;
  close(): void;
}
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => Db;
};

function driverFor(db: Db): SqliteDatabaseDriver {
  return {
    execAsync: async (sql) => db.exec(sql),
    runAsync: async (sql, params = []) => ({
      changes: Number(db.prepare(sql).run(...params).changes),
    }),
    getFirstAsync: async <T,>(sql: string, params: readonly SqliteBindValue[] = []) =>
      (db.prepare(sql).get(...params) as T | undefined) ?? null,
    getAllAsync: async <T,>(sql: string, params: readonly SqliteBindValue[] = []) =>
      db.prepare(sql).all(...params) as T[],
    withTransactionAsync: async (fn) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const EVENT = '33333333-3333-4333-8333-333333333333';
const P1 = '44444444-4444-4444-8444-444444444441';
const P2 = '44444444-4444-4444-8444-444444444442';
const S1 = '55555555-5555-4555-8555-555555555551';
const S2 = '55555555-5555-4555-8555-555555555552';

describe('legacy plaintext name migration', () => {
  it('encrypts legacy names once, preserves ciphertext and NULLs, and stays readable', async () => {
    const db = new DatabaseSync(':memory:');
    const driver = driverFor(db);

    await createOfflineAttendanceStore(driver).init();
    db.exec(`
      INSERT INTO local_event_roster VALUES ('${EVENT}','${P1}','Juan Dela Cruz','d1',1);
      INSERT INTO local_attendance_scans (client_scan_id,event_id,student_profile_id,qr_token,adjusted_scanned_at,clock_offset_ms,scan_kind,verified_offline,display_name,created_at)
        VALUES ('${S1}','${EVENT}','${P1}','t','2026-01-01T00:00:00.000Z',0,'check_in',1,'Juan Dela Cruz','2026-01-01T00:00:00.000Z'),
               ('${S2}','${EVENT}','${P2}','t2','2026-01-01T00:00:01.000Z',0,'check_in',0,NULL,'2026-01-01T00:00:01.000Z');
    `);

    const data = new Map<string, string>();
    const storage: KeyStorage = {
      getItemAsync: async (k) => data.get(k) ?? null,
      setItemAsync: async (k, v) => void data.set(k, v),
    };
    const cipher = createNameCipher(storage);
    const store = createOfflineAttendanceStore(driver, cipher);
    await store.init();

    const raw = db
      .prepare('SELECT display_name FROM local_event_roster')
      .all() as { display_name: string }[];
    expect(raw[0].display_name.startsWith('enc:v1:')).toBe(true);
    expect(raw[0].display_name).not.toContain('Juan');
    const rawScans = db
      .prepare('SELECT client_scan_id, display_name FROM local_attendance_scans ORDER BY client_scan_id')
      .all() as { client_scan_id: string; display_name: string | null }[];
    expect(rawScans[0].display_name?.startsWith('enc:v1:')).toBe(true);
    expect(rawScans[1].display_name).toBeNull();

    const before = rawScans[0].display_name;
    const again = createOfflineAttendanceStore(driver, createNameCipher(storage));
    await again.init();
    const after = (
      db
        .prepare('SELECT display_name FROM local_attendance_scans WHERE client_scan_id = ?')
        .get(S1) as { display_name: string }
    ).display_name;
    expect(after).toBe(before);

    const roster = await again.getEventRosterMap(EVENT);
    expect(roster.get(P1)?.displayName).toBe('Juan Dela Cruz');
    const scans = await again.listScansForEvent(EVENT);
    expect(scans.find((s) => s.clientScanId === S1)?.displayName).toBe('Juan Dela Cruz');
    db.close();
  });
});
