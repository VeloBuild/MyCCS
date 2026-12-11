import { computeEventQrTokenDigest } from '../../shared/attendance-engine';
import {
  computeEmailBlindIndex,
  decryptPii,
  encryptPii,
  generateOpaqueQrToken,
  rotateEncryptedPii,
  verifyOpaqueQrToken,
} from '../../shared/identity-crypto';
import type { SyncAttendanceScansRequest, SyncAttendanceScansResponse } from '../../shared/events';
import {
  createOfflineAttendanceStore,
  type SqliteBindValue,
  type SqliteDatabaseDriver,
} from '../../src/services/offlineAttendanceDb';
import {
  flushPendingScansForEvent,
  scanStudentQrOffline,
} from '../../src/services/offlineAttendanceSync';
import { resolveDeepLinkToHubRoute } from '../../src/services/pushNotifications';
import {
  encryptKeyCode,
  parseKeyRingEnv,
} from '../../supabase/functions/_shared/gmetrix-crypto';
import {
  handleImportGMetrixKeysRequest,
  type CommitGMetrixKeyEntry,
  type ExpoPushMessage,
} from '../../supabase/functions/import-gmetrix-keys/core';
import { handleMyCertificationKeysRequest } from '../../supabase/functions/my-certification-keys/core';
import {
  handleSyncAttendanceScansRequest,
  type SyncDbScanEntry,
} from '../../supabase/functions/sync-attendance-scans/core';

declare const require: (id: string) => unknown;
declare const process: { cwd: () => string; execPath: string };

const fs = require('node:fs') as {
  readFileSync(filePath: string, encoding: 'utf8'): string;
  writeFileSync(filePath: string, content: string, encoding?: 'utf8'): void;
  mkdirSync(dirPath: string, options?: { recursive?: boolean }): void;
  mkdtempSync(prefix: string): string;
  rmSync(targetPath: string, options?: { recursive?: boolean; force?: boolean }): void;
  existsSync(filePath: string): boolean;
  readdirSync(dirPath: string): string[];
};
const os = require('node:os') as {
  tmpdir(): string;
};
const path = require('node:path') as {
  join(...parts: string[]): string;
  resolve(...parts: string[]): string;
};
const { execFileSync } = require('node:child_process') as {
  execFileSync(
    file: string,
    args: string[],
    options: { cwd: string; encoding: 'utf8' }
  ): string;
};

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
  DatabaseSync: new (dbPath: string) => NodeSqliteDatabase;
};

const REPO_ROOT = process.cwd();
const SUPABASE_URL = 'https://myccs-qa.supabase.co';
const ALLOWED_ORIGIN = 'https://myccs-web-admin.pages.dev';
const QR_HMAC_SECRET = 'spec08-qr-hmac-secret-32-bytes!!';
const BLIND_PEPPER = 'spec08-blind-index-pepper-32byte';
const KEY_V1 = 'spec08-aes256-key-v1-32-bytes!!!';
const KEY_V2 = 'spec08-aes256-key-v2-32-bytes!!!';
const WRONG_KEY = 'spec08-wrong-aes256-key-32-bytes';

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
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback error when transaction already aborted
        }
        throw err;
      }
    },
  };
}

function createSignedTestJwt(sub: string, nowSec: number): string {
  const b64 = (obj: Record<string, unknown>): string =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const payload = b64({
    iss: `${SUPABASE_URL}/auth/v1`,
    aud: 'authenticated',
    role: 'authenticated',
    sub,
    iat: nowSec - 60,
    exp: nowSec + 3600,
  });
  return `${header}.${payload}.test-signature`;
}

describe('spec-08 QA, security key rotation, and release readiness', () => {
  describe('RA 10173 PII & GMetrix key rotation (dry-run & multi-version ring)', () => {
    it('rotates encrypted PII from key_version 1 to 2 while keeping blind index and QR token invariant', async () => {
      const profileId = '11111111-1111-4111-8111-111111111111';
      const email = 'juan.delacruz@lpunetwork.edu.ph';
      const studentId = '2026-000842';
      const fullName = 'Juan Dela Cruz';

      const blindIndexBefore = await computeEmailBlindIndex(email, BLIND_PEPPER);
      const qrTokenBefore = await generateOpaqueQrToken(profileId, QR_HMAC_SECRET);

      const encStudentV1 = await encryptPii(studentId, KEY_V1, 1);
      const encNameV1 = await encryptPii(fullName, KEY_V1, 1);
      const encEmailV1 = await encryptPii(email, KEY_V1, 1);

      const mixedRing = { 1: KEY_V1, 2: KEY_V2 };

      // Dry-run verification: decrypt v1, verify re-encryption under v2, keep v1 ciphertext intact.
      const rotatedStudentV2 = await rotateEncryptedPii(encStudentV1.byteaHex, mixedRing, 2);
      const rotatedNameV2 = await rotateEncryptedPii(encNameV1.byteaHex, mixedRing, 2);
      const rotatedEmailV2 = await rotateEncryptedPii(encEmailV1.byteaHex, mixedRing, 2);

      expect(rotatedStudentV2.keyVersion).toBe(2);
      expect(rotatedNameV2.keyVersion).toBe(2);
      expect(rotatedEmailV2.keyVersion).toBe(2);
      expect(rotatedStudentV2.byteaHex).not.toBe(encStudentV1.byteaHex);

      // Mixed ring decrypts both legacy v1 and rotated v2 ciphertexts.
      await expect(decryptPii(encStudentV1.byteaHex, mixedRing)).resolves.toEqual({
        plaintext: studentId,
        keyVersion: 1,
      });
      await expect(decryptPii(rotatedStudentV2.byteaHex, mixedRing)).resolves.toEqual({
        plaintext: studentId,
        keyVersion: 2,
      });
      await expect(decryptPii(rotatedNameV2.byteaHex, mixedRing)).resolves.toEqual({
        plaintext: fullName,
        keyVersion: 2,
      });
      await expect(decryptPii(rotatedEmailV2.byteaHex, mixedRing)).resolves.toEqual({
        plaintext: email,
        keyVersion: 2,
      });

      // Blind index and opaque QR token stay unchanged across encryption key rotation.
      const blindIndexAfter = await computeEmailBlindIndex(email, BLIND_PEPPER);
      const qrCheckAfter = await verifyOpaqueQrToken(qrTokenBefore, QR_HMAC_SECRET);
      expect(blindIndexAfter).toBe(blindIndexBefore);
      expect(qrCheckAfter).toEqual({ valid: true, profileId });
    });

    it('fails closed on missing target rotation key, wrong decryption key, or tampered ciphertext', async () => {
      const encV1 = await encryptPii('2026-000999', KEY_V1, 1);

      await expect(rotateEncryptedPii(encV1.byteaHex, { 1: KEY_V1 }, 2)).rejects.toThrow(
        /Missing target encryption key/i
      );
      await expect(decryptPii(encV1.byteaHex, { 1: WRONG_KEY })).rejects.toThrow();

      const tampered = new Uint8Array(encV1.ciphertext);
      tampered[tampered.length - 1] ^= 0xff;
      await expect(decryptPii(tampered, { 1: KEY_V1 })).rejects.toThrow();
    });

    it('parses multi-version CERT_KEY_RING_JSON and decrypts mixed v1/v2 keys', async () => {
      const envMap: Record<string, string> = {
        CERT_KEY_RING_JSON: JSON.stringify({ '1': KEY_V1, '2': KEY_V2 }),
        CERT_KEY_ACTIVE_VERSION: '2',
      };
      const parsed = parseKeyRingEnv((key) => envMap[key]);

      expect(parsed).not.toBeNull();
      expect(parsed!.activeVersion).toBe(2);
      const legacyV1 = await encryptKeyCode('GMX-LEGACY-V1-0001', KEY_V1, 1);
      const freshV2 = await encryptKeyCode('GMX-FRESH-V2-0002', KEY_V2, 2);

      await expect(decryptPii(legacyV1.byteaHex, parsed!.keyRing)).resolves.toEqual({
        plaintext: 'GMX-LEGACY-V1-0001',
        keyVersion: 1,
      });
      await expect(decryptPii(freshV2.byteaHex, parsed!.keyRing)).resolves.toEqual({
        plaintext: 'GMX-FRESH-V2-0002',
        keyVersion: 2,
      });
    });
  });

  describe('integration smoke: zero-connectivity QR scan -> SQLite queue -> sync-attendance-scans', () => {
    it('queues an offline check-in, suppresses cooldown duplicates, and reconciles via sync-attendance-scans on reconnect', async () => {
      const db = new DatabaseSync(':memory:');
      const store = createOfflineAttendanceStore(createNodeSqliteDriver(db));
      const eventId = 'aaaaaaaa-1111-4111-8111-111111111111';
      const orgId = 'bbbbbbbb-2222-4222-8222-222222222222';
      const officerId = 'cccccccc-3333-4333-8333-333333333333';
      const studentId = 'dddddddd-4444-4444-8444-444444444444';
      const baseMs = Date.parse('2026-12-04T09:05:00.000Z');
      const nowSec = Math.floor(baseMs / 1000);

      try {
        const studentQrToken = await generateOpaqueQrToken(studentId, QR_HMAC_SECRET);
        const qrDigest = await computeEventQrTokenDigest(eventId, studentQrToken);

        await store.saveEventBootstrapCache(
          {
            eventId,
            organizationId: orgId,
            title: 'CCS Hackathon Orientation',
            startsAt: '2026-12-04T09:00:00.000Z',
            endsAt: '2026-12-04T12:00:00.000Z',
            onTimeGraceMins: 15,
            lateWindowMins: 45,
            cooldownSecs: 30,
            autoCheckoutMins: 180,
            clockOffsetMs: 1200,
            serverNowAtSync: '2026-12-04T08:55:00.000Z',
            syncedAt: '2026-12-04T08:55:00.000Z',
            calibrationValid: true,
          },
          [
            {
              profileId: studentId,
              displayName: 'Maria Santos',
              qrTokenDigest: qrDigest,
              isRegistered: true,
            },
          ]
        );

        // 1. Offline check-in scan while disconnected.
        const firstScan = await scanStudentQrOffline({
          store,
          eventId,
          rawQrToken: studentQrToken,
          nowMs: () => baseMs,
          generateScanId: () => '11111111-aaaa-4aaa-8aaa-111111111111',
        });
        expect(firstScan.decision.outcome).toBe('accepted_check_in');
        expect(firstScan.queuedScan?.verifiedOffline).toBe(true);
        expect(firstScan.queuedScan?.displayName).toBe('Maria Santos');
        expect(firstScan.pendingCount).toBe(1);

        // 2. Duplicate scan within 30s cooldown is suppressed locally.
        const cooldownScan = await scanStudentQrOffline({
          store,
          eventId,
          rawQrToken: studentQrToken,
          nowMs: () => baseMs + 10_000,
          generateScanId: () => '22222222-bbbb-4bbb-8bbb-222222222222',
        });
        expect(cooldownScan.decision.outcome).toBe('cooldown_suppressed');
        expect(cooldownScan.pendingCount).toBe(1);

        // 3. Reconnect flush invokes real sync-attendance-scans Edge Function handler.
        const committedScans: SyncDbScanEntry[] = [];
        const officerJwt = createSignedTestJwt(officerId, nowSec);

        const flushResult = await flushPendingScansForEvent({
          store,
          eventId,
          nowMs: () => baseMs + 60_000,
          uploadBatch: async (
            payload: SyncAttendanceScansRequest
          ): Promise<SyncAttendanceScansResponse> => {
            const req = new Request(`${SUPABASE_URL}/functions/v1/sync-attendance-scans`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${officerJwt}`,
                Origin: ALLOWED_ORIGIN,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
            });

            const res = await handleSyncAttendanceScansRequest(req, {
              supabaseUrl: SUPABASE_URL,
              allowedOrigins: [ALLOWED_ORIGIN],
              verifyUser: async () => ({ id: officerId }),
              loadAuthorizationContext: async () => ({
                callerRole: 'officer',
                callerActive: true,
                eventExists: true,
                eventActive: true,
                eventModality: 'onsite',
                eventStatus: 'ongoing',
                isHostOrgOfficer: true,
              }),
              loadQrSecret: async () => QR_HMAC_SECRET,
              commitScanBatch: async ({ scans }) => {
                committedScans.push(...scans);
                return {
                  acceptedCount: scans.length,
                  duplicateCount: 0,
                  skewFlaggedCount: 0,
                  rejectedScans: [],
                  reconciledRecords: scans.map((s) => ({
                    id: 'eeeeeeee-5555-4555-8555-555555555555',
                    event_id: eventId,
                    student_profile_id: s.student_profile_id,
                    checked_in_at: s.adjusted_scanned_at,
                    checked_out_at: null,
                    checkout_source: null,
                    status: 'present',
                  })),
                };
              },
              nowSeconds: () => nowSec + 60,
              nowMs: () => baseMs + 60_000,
            });

            expect(res.status).toBe(200);
            return (await res.json()) as SyncAttendanceScansResponse;
          },
        });

        expect(flushResult.acceptedCount).toBe(1);
        expect(flushResult.rejectedCount).toBe(0);
        expect(flushResult.remainingPendingCount).toBe(0);
        expect(committedScans).toHaveLength(1);
        expect(committedScans[0].student_profile_id).toBe(studentId);
        expect(committedScans[0].skew_flagged).toBe(false);
      } finally {
        db.close();
      }
    });
  });

  describe('integration smoke: GMetrix CSV import -> content-free push -> deep link -> My Keys', () => {
    it('partially commits encrypted v2 keys, sanitizes formula CSV, strips keys from push, resolves deep link, and decrypts for student', async () => {
      const adminId = '33333333-3333-4333-8333-333333333333';
      const studentId = '44444444-4444-4444-8444-444444444444';
      const certId = '55555555-5555-4555-8555-555555555555';
      const batchId = '66666666-6666-4666-8666-666666666666';
      const studentEmail = 'maria.santos@lpunetwork.edu.ph';
      const rawGmetrixKey = 'GMX-SPEC08-SECRET-9988';
      const nowSec = Math.floor(Date.parse('2026-12-04T10:00:00.000Z') / 1000);

      const studentBlindIndex = await computeEmailBlindIndex(studentEmail, BLIND_PEPPER);
      const committedEntries: CommitGMetrixKeyEntry[] = [];
      const pushedMessages: ExpoPushMessage[] = [];

      const csvPayload = [
        'email,key_code',
        `${studentEmail},${rawGmetrixKey}`,
        '=CMD|\' /C calc\'!A0@lpunetwork.edu.ph,GMX-REJECTED-0001',
      ].join('\n');

      const adminJwt = createSignedTestJwt(adminId, nowSec);
      const importReq = new Request(`${SUPABASE_URL}/functions/v1/import-gmetrix-keys`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminJwt}`,
          Origin: ALLOWED_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          certification_id: certId,
          csv: csvPayload,
        }),
      });

      const importRes = await handleImportGMetrixKeysRequest(importReq, {
        supabaseUrl: SUPABASE_URL,
        allowedOrigins: [ALLOWED_ORIGIN],
        verifyUser: async () => ({ id: adminId }),
        loadCallerProfile: async () => ({ role: 'admin', active: true }),
        loadCertification: async () => ({ id: certId, isActive: true }),
        loadCryptoSecrets: async () => ({
          emailBlindPepper: BLIND_PEPPER,
          activeVersion: 2,
          keyRing: { 1: KEY_V1, 2: KEY_V2 },
        }),
        lookupProfilesByBlindIndexes: async (indexes) =>
          indexes.includes(studentBlindIndex)
            ? [{ id: studentId, emailBlindIndex: studentBlindIndex }]
            : [],
        commitBatch: async (input) => {
          committedEntries.push(...input.entries);
          return {
            batchId,
            assignedCount: input.entries.length,
            rejectedCount: input.totalRows - input.entries.length,
            committedHashes: input.entries.map((e) => e.key_code_hash),
            notifiedProfileIds: input.entries.map((e) => e.student_profile_id),
          };
        },
        loadPushTokens: async () => ['ExponentPushToken[Spec08SmokeDevice1234]'],
        sendExpoPushBatch: async (messages) => {
          pushedMessages.push(...messages);
          return messages.map(() => ({ status: 'ok', id: 'ticket-1' }));
        },
        deletePushTokens: async () => {},
        nowSeconds: () => nowSec,
      });

      expect(importRes.status).toBe(201);
      const importJson = (await importRes.json()) as {
        assignedCount: number;
        rejectedCount: number;
        rejectedRowsCsv: string;
      };

      expect(importJson.assignedCount).toBe(1);
      expect(importJson.rejectedCount).toBe(1);
      // Formula injection prefix sanitized and raw assigned key never echoed in JSON.
      expect(importJson.rejectedRowsCsv).toContain("'=CMD|");
      expect(JSON.stringify(importJson)).not.toContain(rawGmetrixKey);

      // Content-free Expo Push payload + deep link resolution.
      expect(pushedMessages).toHaveLength(1);
      expect(JSON.stringify(pushedMessages[0])).not.toContain(rawGmetrixKey);
      expect(pushedMessages[0].data.deepLink).toBe('myccs://certifications/my-keys');
      expect(resolveDeepLinkToHubRoute(pushedMessages[0].data.deepLink)).toEqual({
        tab: 'keys',
        section: 'my_keys',
      });

      // Authenticated student retrieves decrypted key via my-certification-keys under v2 ring.
      expect(committedEntries).toHaveLength(1);
      expect(committedEntries[0].key_version).toBe(2);

      const studentJwt = createSignedTestJwt(studentId, nowSec);
      const myKeysReq = new Request(`${SUPABASE_URL}/functions/v1/my-certification-keys`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${studentJwt}`,
          Origin: ALLOWED_ORIGIN,
        },
      });

      const myKeysRes = await handleMyCertificationKeysRequest(myKeysReq, {
        supabaseUrl: SUPABASE_URL,
        allowedOrigins: [ALLOWED_ORIGIN],
        verifyUser: async () => ({ id: studentId }),
        loadCallerProfile: async () => ({ active: true }),
        loadKeyRing: async () => ({ 1: KEY_V1, 2: KEY_V2 }),
        loadOwnEncryptedKeys: async () => [
          {
            id: '77777777-7777-4777-8777-777777777777',
            batchId,
            certificationId: certId,
            certificationTitle: 'CompTIA Security+',
            certificationProvider: 'CompTIA',
            keyCodeEnc: committedEntries[0].key_code_enc_hex,
            keyVersion: committedEntries[0].key_version,
            assignedAt: '2026-12-04T10:00:00.000Z',
            viewedAt: null,
          },
        ],
        nowSeconds: () => nowSec,
      });

      expect(myKeysRes.status).toBe(200);
      const myKeysJson = (await myKeysRes.json()) as {
        keys: Array<{ keyCode: string; keyVersion: number }>;
      };
      expect(myKeysJson.keys).toHaveLength(1);
      expect(myKeysJson.keys[0].keyCode).toBe(rawGmetrixKey);
      expect(myKeysJson.keys[0].keyVersion).toBe(2);
    });
  });

  describe('security audit script, CI/CD, EAS, Newman, and release checklist invariants', () => {
    it('passes all automated checks in scripts/verify/security-release-audit.mjs', () => {
      const stdout = execFileSync(
        process.execPath,
        [path.join(REPO_ROOT, 'scripts', 'verify', 'security-release-audit.mjs'), '--json'],
        { cwd: REPO_ROOT, encoding: 'utf8' }
      );
      const report = JSON.parse(stdout) as {
        passed: boolean;
        failedCount: number;
        checks: Array<{ id: string; passed: boolean }>;
      };

      expect(report.passed).toBe(true);
      expect(report.failedCount).toBe(0);
      expect(report.checks.length).toBeGreaterThanOrEqual(20);
      expect(report.checks.every((check) => check.passed)).toBe(true);
    });

    it('validates all 5 Postman collections in tests/api/ for Postman v2.1 schema and zero hardcoded secrets', () => {
      const apiDir = path.join(REPO_ROOT, 'tests', 'api');
      const collections = fs
        .readdirSync(apiDir)
        .filter((f) => f.endsWith('.postman_collection.json'))
        .sort();

      expect(collections).toEqual([
        'attendance-sync.postman_collection.json',
        'compress-image.postman_collection.json',
        'core-schema-rls.postman_collection.json',
        'forms-metrics.postman_collection.json',
        'import-gmetrix-keys.postman_collection.json',
      ]);

      for (const file of collections) {
        const raw = fs.readFileSync(path.join(apiDir, file), 'utf8');
        expect(raw).not.toMatch(/sb_secret_/i);
        expect(raw).not.toMatch(/eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/);
        const parsed = JSON.parse(raw) as { info?: { schema?: string }; item?: unknown[] };
        expect(parsed.info?.schema).toContain(
          'schema.getpostman.com/json/collection/v2.1.0/collection.json'
        );
        expect(Array.isArray(parsed.item) && parsed.item.length > 0).toBe(true);
      }
    });

    it('wires spec-08 SQL contract test, Newman/audit scripts, EAS profiles, and v1.0.0 release runbook', () => {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')
      ) as { scripts: Record<string, string> };
      expect(pkg.scripts['db:test']).toContain('tests/api/security-key-rotation-rls.sql');
      expect(pkg.scripts['qa:newman']).toBe('node scripts/run-newman-suite.mjs');
      expect(pkg.scripts['qa:security-audit']).toBe(
        'node scripts/verify/security-release-audit.mjs'
      );

      const eas = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, 'eas.json'), 'utf8')
      ) as {
        build: {
          development?: { developmentClient?: boolean };
          preview?: { distribution?: string; android?: { buildType?: string } };
          production?: { autoIncrement?: boolean; android?: { buildType?: string } };
        };
      };
      expect(eas.build.development?.developmentClient).toBe(true);
      expect(eas.build.preview?.distribution).toBe('internal');
      expect(eas.build.preview?.android?.buildType).toBe('apk');
      expect(eas.build.production?.autoIncrement).toBe(true);
      expect(eas.build.production?.android?.buildType).toBe('app-bundle');

      const migrationSql = fs.readFileSync(
        path.join(
          REPO_ROOT,
          'supabase',
          'migrations',
          '20261204000001_spec08_qa_security_key_rotation.sql'
        ),
        'utf8'
      );
      expect(migrationSql).toContain('public.rotate_profiles_pii_key_version');
      expect(migrationSql).toContain('public.get_active_pii_key_version');
      expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.rotate_profiles_pii_key_version');

      const runbookPath = path.join(
        REPO_ROOT,
        'docs',
        'release',
        'v1.0.0-qa-release-checklist.md'
      );
      expect(fs.existsSync(runbookPath)).toBe(true);
      const runbook = fs.readFileSync(runbookPath, 'utf8');
      expect(runbook).toContain('rotate_profiles_pii_key_version');
      expect(runbook).toContain('WEB_ADMIN_ALLOWED_ORIGINS');
      expect(runbook).toContain('gh-release.sh v1.0.0');
    });

    it('rejects RLS regressions, ALL TABLES anon grants, and later rotation RPC grants in security-release-audit.mjs', () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'myccs-audit-neg-'));
      try {
        fs.mkdirSync(path.join(tmpRoot, 'supabase', 'migrations'), { recursive: true });
        fs.writeFileSync(
          path.join(tmpRoot, 'supabase', 'migrations', '001_base.sql'),
          [
            'CREATE TABLE public.profiles (id uuid primary key);',
            'ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;',
            'ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;',
            'GRANT SELECT ON TABLE public.profiles TO authenticated;',
            'CREATE OR REPLACE FUNCTION public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean) RETURNS jsonb AS $$ BEGIN RETURN NULL; END; $$ LANGUAGE plpgsql;',
            'REVOKE ALL ON FUNCTION public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean) FROM PUBLIC, anon, authenticated;',
            'GRANT EXECUTE ON FUNCTION public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean) TO service_role;',
          ].join('\n'),
          'utf8'
        );
        fs.writeFileSync(
          path.join(tmpRoot, 'supabase', 'migrations', '002_regressions.sql'),
          [
            'ALTER TABLE public.profiles DISABLE ROW LEVEL SECURITY;',
            'GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;',
            'GRANT EXECUTE ON FUNCTION public.rotate_profiles_pii_key_version(integer, boolean, integer, timestamptz, uuid, boolean) TO authenticated;',
          ].join('\n'),
          'utf8'
        );

        const auditScript = path.join(REPO_ROOT, 'scripts', 'verify', 'security-release-audit.mjs');
        const auditScriptUrl = `file:///${auditScript.replace(/\\/g, '/')}`;
        const stdout = execFileSync(
          process.execPath,
          [
            '-e',
            'import(process.argv[1]).then(async (m) => { const r = await m.runSecurityReleaseAudit(process.argv[2]); console.log(JSON.stringify(r)); });',
            auditScriptUrl,
            tmpRoot,
          ],
          { cwd: REPO_ROOT, encoding: 'utf8' }
        );
        const report = JSON.parse(stdout) as {
          passed: boolean;
          checks: Array<{ id: string; passed: boolean }>;
        };
        const byId = new Map(report.checks.map((c) => [c.id, c.passed]));
        expect(report.passed).toBe(false);
        expect(byId.get('rls-enable-all-tables')).toBe(false);
        expect(byId.get('rls-zero-anon-public-table-grants')).toBe(false);
        expect(byId.get('rls-rotation-rpc-service-role-only')).toBe(false);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });

    it('rejects hardcoded secrets inside Postman test scripts and request.auth in run-newman-suite.mjs', () => {
      const tmpApi = fs.mkdtempSync(path.join(os.tmpdir(), 'myccs-newman-neg-'));
      try {
        const makeCollection = (extra: Record<string, unknown>) => ({
          info: {
            name: 'Synthetic Test Collection',
            schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
          },
          item: [
            {
              name: 'Test Request',
              request: {
                method: 'GET',
                url: 'https://example.supabase.co/rest/v1/department_info',
                ...extra,
              },
              event: [
                {
                  listen: 'test',
                  script: { type: 'text/javascript', exec: ['pm.test("ok", () => {});'] },
                },
              ],
            },
          ],
        });

        for (let i = 1; i <= 4; i += 1) {
          fs.writeFileSync(
            path.join(tmpApi, `0${i}_clean.postman_collection.json`),
            JSON.stringify(makeCollection({})),
            'utf8'
          );
        }
        const leakedCollection = makeCollection({
          auth: { type: 'bearer', bearer: [{ key: 'token', value: 'sb_secret_leaked_token' }] },
        });
        fs.writeFileSync(
          path.join(tmpApi, '05_leaked.postman_collection.json'),
          JSON.stringify(leakedCollection),
          'utf8'
        );

        const newmanScript = path.join(REPO_ROOT, 'scripts', 'run-newman-suite.mjs');
        const newmanScriptUrl = `file:///${newmanScript.replace(/\\/g, '/')}`;
        let errorMessage = '';
        try {
          execFileSync(
            process.execPath,
            [
              '-e',
              'import(process.argv[1]).then((m) => m.validatePostmanCollections(process.argv[2]));',
              newmanScriptUrl,
              tmpApi,
            ],
            { cwd: REPO_ROOT, encoding: 'utf8' }
          );
        } catch (err) {
          errorMessage = String(err);
        }
        expect(errorMessage).toContain('Secret hygiene violation');
      } finally {
        fs.rmSync(tmpApi, { recursive: true, force: true });
      }
    });

    it('validates expo-secure-store plugin registration (string, tuple, and missing) in release-app-json-config', () => {
      const auditScript = path.join(REPO_ROOT, 'scripts', 'verify', 'security-release-audit.mjs');
      const auditScriptUrl = `file:///${auditScript.replace(/\\/g, '/')}`;

      const runCase = (plugins: unknown[]) => {
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'myccs-appjson-audit-'));
        try {
          fs.writeFileSync(
            path.join(tmpRoot, 'app.json'),
            JSON.stringify({
              expo: {
                scheme: 'myccs',
                android: { package: 'com.alexisrellon.MyCCS' },
                extra: { eas: { projectId: '00000000-0000-0000-0000-000000000001' } },
                plugins,
              },
            }),
            'utf8'
          );
          const stdout = execFileSync(
            process.execPath,
            [
              '-e',
              'import(process.argv[1]).then(async (m) => { const r = await m.runSecurityReleaseAudit(process.argv[2]); console.log(JSON.stringify(r)); });',
              auditScriptUrl,
              tmpRoot,
            ],
            { cwd: REPO_ROOT, encoding: 'utf8' }
          );
          const report = JSON.parse(stdout) as {
            checks: Array<{ id: string; passed: boolean; detail: string }>;
          };
          return report.checks.find((c) => c.id === 'release-app-json-config');
        } finally {
          fs.rmSync(tmpRoot, { recursive: true, force: true });
        }
      };

      const stringResult = runCase(['expo-status-bar', 'expo-secure-store']);
      expect(stringResult?.passed).toBe(true);

      const tupleResult = runCase([
        'expo-status-bar',
        ['expo-secure-store', { configureAndroidBackup: false }],
      ]);
      expect(tupleResult?.passed).toBe(true);

      const missingResult = runCase(['expo-status-bar']);
      expect(missingResult?.passed).toBe(false);
      expect(missingResult?.detail).toContain('expo-secure-store');
    });
  });
});
