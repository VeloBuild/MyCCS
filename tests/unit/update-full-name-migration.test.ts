declare const require: (id: string) => unknown;
declare const process: { cwd: () => string; execPath: string };

const fs = require('node:fs') as {
  readFileSync(filePath: string, encoding: 'utf8'): string;
  writeFileSync(filePath: string, content: string, encoding?: 'utf8'): void;
  mkdirSync(dirPath: string, options?: { recursive?: boolean }): void;
  mkdtempSync(prefix: string): string;
  rmSync(targetPath: string, options?: { recursive?: boolean; force?: boolean }): void;
};
const os = require('node:os') as {
  tmpdir(): string;
};
const path = require('node:path') as {
  join(...parts: string[]): string;
};
const { pathToFileURL } = require('node:url') as {
  pathToFileURL(filepath: string): { href: string };
};
const { execFileSync } = require('node:child_process') as {
  execFileSync(
    file: string,
    args: string[],
    options: { cwd: string; encoding: 'utf8' }
  ): string;
};

const REPO_ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');
const HARDENED_MIGRATION = path.join(
  MIGRATIONS_DIR,
  '20261207000001_harden_update_my_full_name.sql'
);
const ORIGINAL_MIGRATION = path.join(
  MIGRATIONS_DIR,
  '20261205000001_spec09_update_full_name.sql'
);
const AUDIT_SCRIPT = path.join(REPO_ROOT, 'scripts', 'verify', 'security-release-audit.mjs');

describe('update_my_full_name hardening migration contract', () => {
  const sql = fs.readFileSync(HARDENED_MIGRATION, 'utf8');

  it('preserves SECURITY DEFINER signature, search_path, and strict grants', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.update_my_full_name(p_full_name text)');
    expect(sql).toMatch(/RETURNS\s+jsonb/i);
    expect(sql).toMatch(/LANGUAGE\s+plpgsql/i);
    expect(sql).toMatch(/SECURITY\s+DEFINER/i);
    expect(sql).toMatch(/SET\s+search_path\s*=\s*public,\s*extensions/i);
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.update_my_full_name(text) FROM PUBLIC, anon;'
    );
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.update_my_full_name(text) TO authenticated;'
    );
  });

  it('enforces auth, MFA (aal2), and active-session guards with ERRCODE 42501 before updates', () => {
    const uidGuardIdx = sql.indexOf('IF v_uid IS NULL THEN');
    const mfaGuardIdx = sql.indexOf('IF NOT public.is_current_session_mfa_satisfied() THEN');
    const sessionGuardIdx = sql.indexOf('IF NOT public.is_current_session_active() THEN');
    const lengthGuardIdx = sql.indexOf('IF length(v_full_name) < 2 OR length(v_full_name) > 120 THEN');
    const updateIdx = sql.indexOf('UPDATE public.profiles');

    expect(uidGuardIdx).toBeGreaterThan(-1);
    expect(mfaGuardIdx).toBeGreaterThan(uidGuardIdx);
    expect(sessionGuardIdx).toBeGreaterThan(mfaGuardIdx);
    expect(lengthGuardIdx).toBeGreaterThan(sessionGuardIdx);
    expect(updateIdx).toBeGreaterThan(lengthGuardIdx);

    expect(sql).toContain(
      "RAISE EXCEPTION 'Two-factor authentication verification required.' USING ERRCODE = '42501';"
    );
    expect(sql).toContain(
      "RAISE EXCEPTION 'Session revoked: signed in on another device.' USING ERRCODE = '42501';"
    );
    expect(sql).toContain(
      "RAISE EXCEPTION 'Full name must be between 2 and 120 characters' USING ERRCODE = '22023';"
    );
  });

  it('locks profile row, resolves PII key by key_version, and avoids hardcoded v1 secret', () => {
    expect(sql).toMatch(
      /SELECT\s+key_version\s+INTO\s+v_key_version\s+FROM\s+public\.profiles\s+WHERE\s+id\s*=\s*v_uid\s+AND\s+deleted_at\s+IS\s+NULL\s+FOR\s+UPDATE/i
    );
    expect(sql).toContain("RAISE EXCEPTION 'Active profile required' USING ERRCODE = '42501';");
    expect(sql).toContain(
      'v_pii_key := public.get_pii_encryption_key_for_version(v_key_version);'
    );
    expect(sql).toMatch(
      /extensions\.pgp_sym_encrypt\(\s*v_full_name,\s*v_pii_key,\s*'cipher-algo=aes256'\s*\)/i
    );
    expect(sql).toContain('extensions.pgp_sym_decrypt(email_enc, v_pii_key)');
    expect(sql).not.toMatch(/get_identity_secret\s*\(\s*'myccs_pii_encryption_key'\s*\)/i);
  });

  it('audit script rejects unhardened update_my_full_name and passes when hardened migration is applied', () => {
    const runAuditOnDir = (rootDir: string) => {
      const stdout = execFileSync(
        process.execPath,
        [
          '-e',
          'import(process.argv[1]).then(async (m) => { const r = await m.runSecurityReleaseAudit(process.argv[2]); console.log(JSON.stringify(r)); });',
          pathToFileURL(AUDIT_SCRIPT).href,
          rootDir,
        ],
        { cwd: REPO_ROOT, encoding: 'utf8' }
      );
      const report = JSON.parse(stdout) as {
        checks: Array<{ id: string; passed: boolean }>;
      };
      return new Map(report.checks.map((c) => [c.id, c.passed]));
    };

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'myccs-update-name-audit-'));
    try {
      const tmpMigrations = path.join(tmpRoot, 'supabase', 'migrations');
      fs.mkdirSync(tmpMigrations, { recursive: true });
      fs.writeFileSync(
        path.join(tmpMigrations, '20261205000001_spec09_update_full_name.sql'),
        fs.readFileSync(ORIGINAL_MIGRATION, 'utf8'),
        'utf8'
      );

      const unhardened = runAuditOnDir(tmpRoot);
      expect(unhardened.get('pii-update-full-name-hardened')).toBe(false);

      fs.writeFileSync(
        path.join(tmpMigrations, '20261207000001_harden_update_my_full_name.sql'),
        sql,
        'utf8'
      );

      const hardened = runAuditOnDir(tmpRoot);
      expect(hardened.get('pii-update-full-name-hardened')).toBe(true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
