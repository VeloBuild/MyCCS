import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

function readTextIfExists(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return fs.readFileSync(filePath, 'utf8');
}

function stripJsonComments(text) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') {
        i += 1;
      }
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        i += 1;
      }
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let inSingleQuote = false;
  let dollarTag = null;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (dollarTag !== null) {
      if (sql.startsWith(dollarTag, i)) {
        current += dollarTag;
        i += dollarTag.length - 1;
        dollarTag = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (inSingleQuote) {
      current += ch;
      if (ch === "'") {
        if (next === "'") {
          current += next;
          i += 1;
        } else {
          inSingleQuote = false;
        }
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        i += 1;
      }
      current += '\n';
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) {
        i += 1;
      }
      i += 1;
      current += ' ';
      continue;
    }

    if (ch === "'") {
      inSingleQuote = true;
      current += ch;
      continue;
    }

    if (ch === '$') {
      const rest = sql.slice(i);
      const tagMatch = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest);
      if (tagMatch) {
        dollarTag = tagMatch[0];
        current += dollarTag;
        i += dollarTag.length - 1;
        continue;
      }
    }

    if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += ch;
  }

  const trailing = current.trim();
  if (trailing.length > 0) {
    statements.push(trailing);
  }
  return statements;
}

function normalizeSql(stmt) {
  return stmt.replace(/\s+/g, ' ').trim();
}

function auditSqlMigrations(repoRoot) {
  const checks = [];
  const migrationsDir = path.join(repoRoot, 'supabase', 'migrations');
  if (!fs.existsSync(migrationsDir)) {
    checks.push({
      id: 'rls-migrations-present',
      category: 'rls',
      passed: false,
      detail: 'supabase/migrations directory not found.',
    });
    return { checks, statements: [] };
  }

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const allStatements = [];
  for (const file of migrationFiles) {
    const content = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    allStatements.push(...splitSqlStatements(content));
  }

  const publicTables = new Set();
  const rlsEnabled = new Set();
  const rlsForced = new Set();
  const grantedAuthOrService = new Set();
  const grantedAnonOrPublic = new Map();

  const allTablesAnon = [];
  const rotationGrantedTo = new Set();

  for (const rawStmt of allStatements) {
    const stmt = normalizeSql(rawStmt);

    const createMatch =
      /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(/i.exec(
        stmt
      );
    if (createMatch) {
      // Unqualified CREATE TABLE resolves to public via search_path; the regex
      // only matches unqualified or public-qualified names, so both count here.
      publicTables.add(createMatch[1].toLowerCase());
      continue;
    }

    const enableRlsMatch =
      /^ALTER\s+TABLE\s+(?:ONLY\s+)?"?public"?\."?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+(ENABLE|DISABLE)\s+ROW\s+LEVEL\s+SECURITY$/i.exec(
        stmt
      );
    if (enableRlsMatch) {
      const tbl = enableRlsMatch[1].toLowerCase();
      if (enableRlsMatch[2].toUpperCase() === 'ENABLE') {
        rlsEnabled.add(tbl);
      } else {
        rlsEnabled.delete(tbl);
      }
      continue;
    }

    const forceRlsMatch =
      /^ALTER\s+TABLE\s+(?:ONLY\s+)?"?public"?\."?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+(NO\s+)?FORCE\s+ROW\s+LEVEL\s+SECURITY$/i.exec(
        stmt
      );
    if (forceRlsMatch) {
      const tbl = forceRlsMatch[1].toLowerCase();
      if (forceRlsMatch[2]) {
        rlsForced.delete(tbl);
      } else {
        rlsForced.add(tbl);
      }
      continue;
    }

    const rotGrantMatch =
      /^(GRANT|REVOKE)\s+(?:ALL(?:\s+PRIVILEGES)?|EXECUTE)\s+ON\s+FUNCTION\s+public\.rotate_profiles_pii_key_version\s*\([^)]*\)\s+(?:TO|FROM)\s+([\s\S]+)$/i.exec(
        stmt
      );
    if (rotGrantMatch) {
      const action = rotGrantMatch[1].toUpperCase();
      const roles = rotGrantMatch[2]
        .split(',')
        .map((r) => r.trim().replace(/^"|"$/g, '').toLowerCase())
        .filter(Boolean);
      for (const role of roles) {
        if (action === 'GRANT') {
          rotationGrantedTo.add(role);
        } else {
          rotationGrantedTo.delete(role);
        }
      }
      continue;
    }

    if (/^GRANT\s+/i.test(stmt)) {
      const allTablesMatch =
        /^GRANT\s+[\s\S]+?\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+"?public"?\s+TO\s+([\s\S]+?)(?:\s+WITH\s+GRANT\s+OPTION)?$/i.exec(
          stmt
        );
      if (allTablesMatch) {
        const roles = allTablesMatch[1]
          .split(',')
          .map((role) => role.trim().replace(/^"|"$/g, '').toLowerCase())
          .filter(Boolean);
        const forbidden = roles.filter((r) => r === 'anon' || r === 'public');
        if (forbidden.length > 0) {
          allTablesAnon.push(...forbidden);
        }
        continue;
      }

      if (
        /\s+ON\s+(?:SCHEMA|FUNCTION|PROCEDURE|ROUTINE|SEQUENCE|TYPE|DOMAIN|DATABASE|FOREIGN|LANGUAGE|LARGE|PARAMETER|TABLESPACE)\b/i.test(
          stmt
        )
      ) {
        continue;
      }

      const grantMatch =
        /^GRANT\s+[\s\S]+?\s+ON\s+(?:TABLE\s+)?([\s\S]+?)\s+TO\s+([\s\S]+?)(?:\s+WITH\s+GRANT\s+OPTION)?$/i.exec(
          stmt
        );
      if (grantMatch) {
        const targets = grantMatch[1]
          .split(',')
          .map((part) => part.trim())
          // Unqualified table names resolve to public; any other schema is rejected here.
          .map((part) => /^(?:"?public"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?$/i.exec(part)?.[1]?.toLowerCase())
          .filter(Boolean);

        const roles = grantMatch[2]
          .split(',')
          .map((role) => role.trim().replace(/^"|"$/g, '').toLowerCase())
          .filter(Boolean);

        for (const table of targets) {
          if (roles.includes('authenticated') || roles.includes('service_role')) {
            grantedAuthOrService.add(table);
          }
          const forbidden = roles.filter((r) => r === 'anon' || r === 'public');
          if (forbidden.length > 0) {
            const existing = grantedAnonOrPublic.get(table) ?? [];
            existing.push(...forbidden);
            grantedAnonOrPublic.set(table, existing);
          }
        }
      }
    }
  }

  const sortedTables = Array.from(publicTables).sort();
  checks.push({
    id: 'rls-tables-discovered',
    category: 'rls',
    passed: sortedTables.length > 0,
    detail:
      sortedTables.length > 0
        ? `Audited ${sortedTables.length} public tables across ${migrationFiles.length} migrations.`
        : 'No public tables discovered in supabase/migrations/*.sql.',
  });

  const missingEnable = sortedTables.filter((t) => !rlsEnabled.has(t));
  checks.push({
    id: 'rls-enable-all-tables',
    category: 'rls',
    passed: sortedTables.length > 0 && missingEnable.length === 0,
    detail:
      missingEnable.length === 0
        ? `All ${sortedTables.length} public tables enable RLS.`
        : `Missing ENABLE ROW LEVEL SECURITY on: ${missingEnable.join(', ')}`,
  });

  const missingForce = sortedTables.filter((t) => !rlsForced.has(t));
  checks.push({
    id: 'rls-force-all-tables',
    category: 'rls',
    passed: sortedTables.length > 0 && missingForce.length === 0,
    detail:
      missingForce.length === 0
        ? `All ${sortedTables.length} public tables force RLS.`
        : `Missing FORCE ROW LEVEL SECURITY on: ${missingForce.join(', ')}`,
  });

  const missingGrant = sortedTables.filter((t) => !grantedAuthOrService.has(t));
  checks.push({
    id: 'rls-explicit-grants',
    category: 'rls',
    passed: sortedTables.length > 0 && missingGrant.length === 0,
    detail:
      missingGrant.length === 0
        ? `All ${sortedTables.length} public tables have explicit authenticated/service_role GRANTs.`
        : `Missing explicit authenticated/service_role GRANT on: ${missingGrant.join(', ')}`,
  });

  const anonLeaks = sortedTables.filter((t) => grantedAnonOrPublic.has(t));
  checks.push({
    id: 'rls-zero-anon-public-table-grants',
    category: 'rls',
    passed: anonLeaks.length === 0 && allTablesAnon.length === 0,
    detail:
      anonLeaks.length === 0 && allTablesAnon.length === 0
        ? 'Zero public table GRANTs to anon or PUBLIC.'
        : `Forbidden anon/PUBLIC table GRANTs detected (tables=${anonLeaks.join(',') || 'none'}, allTables=${allTablesAnon.join(',') || 'none'}).`,
  });

  const hasRotationFn = allStatements.some((s) =>
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.rotate_profiles_pii_key_version\s*\(/i.test(s)
  );
  const hasRotationRevoke = allStatements.some((s) =>
    /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.rotate_profiles_pii_key_version\s*\([^)]*\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i.test(
      normalizeSql(s)
    )
  );
  const rotationStrictServiceRole =
    rotationGrantedTo.has('service_role') &&
    !rotationGrantedTo.has('public') &&
    !rotationGrantedTo.has('anon') &&
    !rotationGrantedTo.has('authenticated');
  checks.push({
    id: 'rls-rotation-rpc-service-role-only',
    category: 'rls',
    passed: hasRotationFn && hasRotationRevoke && rotationStrictServiceRole,
    detail:
      hasRotationFn && hasRotationRevoke && rotationStrictServiceRole
        ? 'rotate_profiles_pii_key_version is defined and restricted strictly to service_role.'
        : `rotate_profiles_pii_key_version privilege check failed (defined=${hasRotationFn}, revoked=${hasRotationRevoke}, effectiveGrants=[${Array.from(rotationGrantedTo).join(',')}]).`,
  });

  return { checks, statements: allStatements };
}

function auditRa10173Pii(repoRoot, sqlStatements) {
  const checks = [];

  const authTs = readTextIfExists(path.join(repoRoot, 'shared', 'auth.ts')) ?? '';
  const publicProfileBlockMatch =
    /export\s+const\s+PublicProfileDtoSchema\s*=\s*z\s*\.object\s*\(\s*\{([\s\S]*?)\}\s*\)\s*\.strict\s*\(\s*\)/m.exec(
      authTs
    );
  const schemaSafe =
    Boolean(publicProfileBlockMatch) &&
    !/\bstudent_?id\b/i.test(publicProfileBlockMatch[1]);

  const getMyProfileDefs = sqlStatements.filter((s) =>
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_my_profile\s*\(\s*\)/i.test(normalizeSql(s))
  );
  const latestGetMyProfile = getMyProfileDefs[getMyProfileDefs.length - 1] ?? '';
  const sqlGetMyProfileSafe =
    latestGetMyProfile.length > 0 &&
    !/'student_?id'/i.test(latestGetMyProfile) &&
    /get_pii_encryption_key_for_version\s*\(\s*v_row\.key_version\s*\)/i.test(latestGetMyProfile);

  checks.push({
    id: 'pii-public-profile-excludes-student-id',
    category: 'ra10173-pii',
    passed: schemaSafe && sqlGetMyProfileSafe,
    detail:
      schemaSafe && sqlGetMyProfileSafe
        ? 'PublicProfileDtoSchema (.strict()) and get_my_profile() exclude student_id and decrypt via key_version.'
        : `Profile DTO or get_my_profile() check failed (schemaSafe=${schemaSafe}, sqlSafe=${sqlGetMyProfileSafe}).`,
  });

  const updateFullNameDefs = sqlStatements.filter((s) =>
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.update_my_full_name\s*\(/i.test(normalizeSql(s))
  );
  const latestUpdateFullName = updateFullNameDefs[updateFullNameDefs.length - 1] ?? '';
  const updateFullNameHasMfa = /is_current_session_mfa_satisfied\s*\(\s*\)/i.test(
    latestUpdateFullName
  );
  const updateFullNameHasActiveSession = /is_current_session_active\s*\(\s*\)/i.test(
    latestUpdateFullName
  );
  const updateFullNameUsesKeyVersion = /get_pii_encryption_key_for_version\s*\(/i.test(
    latestUpdateFullName
  );
  const updateFullNameNoHardcodedV1 =
    !/get_identity_secret\s*\(\s*'myccs_pii_encryption_key'\s*\)/i.test(latestUpdateFullName);
  const updateFullNameHardened =
    latestUpdateFullName.length > 0 &&
    updateFullNameHasMfa &&
    updateFullNameHasActiveSession &&
    updateFullNameUsesKeyVersion &&
    updateFullNameNoHardcodedV1;

  checks.push({
    id: 'pii-update-full-name-hardened',
    category: 'ra10173-pii',
    passed: updateFullNameHardened,
    detail: updateFullNameHardened
      ? 'update_my_full_name() enforces MFA, active session, and versioned PII key resolution without hardcoded v1 secret.'
      : `update_my_full_name() hardening check failed (defined=${latestUpdateFullName.length > 0}, mfa=${updateFullNameHasMfa}, activeSession=${updateFullNameHasActiveSession}, keyVersion=${updateFullNameUsesKeyVersion}, noHardcodedV1=${updateFullNameNoHardcodedV1}).`,
  });

  const gmetrixCore =
    readTextIfExists(
      path.join(repoRoot, 'supabase', 'functions', 'import-gmetrix-keys', 'core.ts')
    ) ?? '';
  const gmetrixCsv =
    readTextIfExists(path.join(repoRoot, 'supabase', 'functions', '_shared', 'gmetrix-csv.ts')) ??
    '';

  const pushTitleMatch = /export\s+const\s+GMETRIX_PUSH_TITLE\s*=\s*(['"])([\s\S]*?)\1\s*;/.exec(
    gmetrixCsv
  );
  const pushBodyMatch = /export\s+const\s+GMETRIX_PUSH_BODY\s*=\s*(['"])([\s\S]*?)\1\s*;/.exec(
    gmetrixCsv
  );
  const staticPushStringsSafe =
    Boolean(pushTitleMatch && pushBodyMatch) &&
    !/\$\{|keyCode|trimmedKey/i.test(`${pushTitleMatch[2]} ${pushBodyMatch[2]}`);

  const commitUsesStaticPush =
    /notificationTitle\s*:\s*GMETRIX_PUSH_TITLE/.test(gmetrixCore) &&
    /notificationBody\s*:\s*GMETRIX_PUSH_BODY/.test(gmetrixCore);
  const expoPushUsesStatic =
    /title\s*:\s*GMETRIX_PUSH_TITLE/.test(gmetrixCore) &&
    /body\s*:\s*GMETRIX_PUSH_BODY/.test(gmetrixCore);
  const expoPushSectionMatch = /const\s+messages\s*:\s*ExpoPushMessage\[\]\s*=([\s\S]*?)\)\s*;/.exec(
    gmetrixCore
  );
  const noKeyCodeInPushBuilder =
    Boolean(expoPushSectionMatch) &&
    !/\b(keyCode|trimmedKey|key_code)\b/.test(expoPushSectionMatch[1]);

  checks.push({
    id: 'pii-gmetrix-push-no-raw-key',
    category: 'ra10173-pii',
    passed:
      staticPushStringsSafe && commitUsesStaticPush && expoPushUsesStatic && noKeyCodeInPushBuilder,
    detail:
      staticPushStringsSafe && commitUsesStaticPush && expoPushUsesStatic && noKeyCodeInPushBuilder
        ? 'GMetrix in-app and Expo push notifications use static copy and never interpolate raw key codes.'
        : 'GMetrix notification builder failed raw key isolation check.',
  });

  const authQrRegexOk = /OPAQUE_QR_TOKEN_REGEX\s*=\s*\/\^v1\\\./.test(authTs);
  const spec01Sql =
    readTextIfExists(
      path.join(repoRoot, 'supabase', 'migrations', '20261123000001_spec01_auth_identity.sql')
    ) ?? '';
  const sqlQrCheckOk = /qr_token\s*~\s*'\^v1\\\./.test(spec01Sql);

  checks.push({
    id: 'pii-qr-token-v1-format',
    category: 'ra10173-pii',
    passed: authQrRegexOk && sqlQrCheckOk,
    detail:
      authQrRegexOk && sqlQrCheckOk
        ? 'Opaque QR tokens enforce ^v1. format in both shared/auth.ts and public.profiles CHECK constraint.'
        : `QR token format guard incomplete (authTs=${authQrRegexOk}, sql=${sqlQrCheckOk}).`,
  });

  return checks;
}

function auditWebAdminIsolation(repoRoot) {
  const checks = [];

  const easignore = readTextIfExists(path.join(repoRoot, '.easignore')) ?? '';
  const easignoreOk = /^\s*\/?web-admin\/?\s*$/m.test(easignore);
  checks.push({
    id: 'isolation-easignore',
    category: 'web-admin-isolation',
    passed: easignoreOk,
    detail: easignoreOk
      ? '.easignore excludes /web-admin/ from mobile EAS archives.'
      : '.easignore is missing /web-admin/ ignore entry.',
  });

  const metroConfig = readTextIfExists(path.join(repoRoot, 'metro.config.js')) ?? '';
  const metroOk = /web-admin/.test(metroConfig) && /blockList/.test(metroConfig);
  checks.push({
    id: 'isolation-metro-config',
    category: 'web-admin-isolation',
    passed: metroOk,
    detail: metroOk
      ? 'metro.config.js blocks web-admin via resolver.blockList.'
      : 'metro.config.js missing web-admin blockList rule.',
  });

  const jestConfig = readTextIfExists(path.join(repoRoot, 'jest.config.js')) ?? '';
  const jestOk =
    /testPathIgnorePatterns/.test(jestConfig) && /["']\/web-admin\/["']/.test(jestConfig);
  checks.push({
    id: 'isolation-jest-config',
    category: 'web-admin-isolation',
    passed: jestOk,
    detail: jestOk
      ? 'jest.config.js excludes /web-admin/ in testPathIgnorePatterns.'
      : 'jest.config.js missing /web-admin/ in testPathIgnorePatterns.',
  });

  const wranglerRaw = readTextIfExists(path.join(repoRoot, 'web-admin', 'wrangler.jsonc'));
  let wranglerOk = false;
  if (wranglerRaw !== null) {
    try {
      const parsed = JSON.parse(stripJsonComments(wranglerRaw));
      wranglerOk = parsed.pages_build_output_dir === './dist';
    } catch {
      wranglerOk = false;
    }
  }
  checks.push({
    id: 'isolation-wrangler-dist',
    category: 'web-admin-isolation',
    passed: wranglerOk,
    detail: wranglerOk
      ? 'web-admin/wrangler.jsonc targets ./dist.'
      : 'web-admin/wrangler.jsonc missing or pages_build_output_dir !== "./dist".',
  });

  const headers = readTextIfExists(path.join(repoRoot, 'web-admin', 'public', '_headers')) ?? '';
  const missingHeaders = [];
  if (!/^\s*X-Frame-Options:\s*DENY\s*$/im.test(headers)) {
    missingHeaders.push('X-Frame-Options: DENY');
  }
  if (!/^\s*X-Content-Type-Options:\s*nosniff\s*$/im.test(headers)) {
    missingHeaders.push('X-Content-Type-Options: nosniff');
  }
  if (!/^\s*X-Robots-Tag:\s*[^\r\n]*\bnoindex\b/im.test(headers)) {
    missingHeaders.push('X-Robots-Tag: noindex');
  }
  if (!/^\s*Content-Security-Policy:\s*.+/im.test(headers)) {
    missingHeaders.push('Content-Security-Policy');
  }
  checks.push({
    id: 'isolation-web-admin-headers',
    category: 'web-admin-isolation',
    passed: missingHeaders.length === 0,
    detail:
      missingHeaders.length === 0
        ? 'web-admin/public/_headers enforces X-Frame-Options, nosniff, noindex, and CSP.'
        : `web-admin/public/_headers missing: ${missingHeaders.join(', ')}`,
  });

  return checks;
}

function parseCiJobs(ciYaml) {
  const jobs = new Map();
  const lines = ciYaml.split(/\r?\n/);
  let inJobs = false;
  let currentJob = null;

  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      currentJob = null;
      continue;
    }
    if (inJobs && /^[A-Za-z0-9_-]+:\s*/.test(line)) {
      inJobs = false;
      currentJob = null;
      continue;
    }
    if (!inJobs) {
      continue;
    }

    const jobMatch = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jobMatch) {
      currentJob = { id: jobMatch[1], name: null, ifExpr: null };
      jobs.set(jobMatch[1], currentJob);
      continue;
    }

    if (currentJob) {
      const nameMatch = /^    name:\s*(.+?)\s*$/.exec(line);
      if (nameMatch) {
        currentJob.name = nameMatch[1].replace(/^["']|["']$/g, '');
      }
      const ifMatch = /^    if:\s*(.+?)\s*$/.exec(line);
      if (ifMatch) {
        currentJob.ifExpr = ifMatch[1].trim();
      }
    }
  }

  return jobs;
}

function auditReleasePipeline(repoRoot) {
  const checks = [];

  const easRaw = readTextIfExists(path.join(repoRoot, 'eas.json'));
  let easOk = false;
  let easDetail = 'eas.json not found.';
  if (easRaw !== null) {
    try {
      const eas = JSON.parse(easRaw);
      const profiles = eas?.build ?? {};
      const missing = ['development', 'preview', 'production'].filter(
        (profile) => !profiles[profile] || typeof profiles[profile] !== 'object'
      );
      easOk = missing.length === 0;
      easDetail = easOk
        ? 'eas.json defines development, preview, and production profiles.'
        : `eas.json missing build profiles: ${missing.join(', ')}`;
    } catch {
      easDetail = 'eas.json is not valid JSON.';
    }
  }
  checks.push({
    id: 'release-eas-profiles',
    category: 'release-pipeline',
    passed: easOk,
    detail: easDetail,
  });

  const appRaw = readTextIfExists(path.join(repoRoot, 'app.json'));
  let appOk = false;
  let appDetail = 'app.json not found.';
  if (appRaw !== null) {
    try {
      const app = JSON.parse(appRaw);
      const projectId = app?.expo?.extra?.eas?.projectId;
      const androidPackage = app?.expo?.android?.package;
      const scheme = app?.expo?.scheme;
      const plugins = Array.isArray(app?.expo?.plugins) ? app.expo.plugins : [];
      const hasSecureStorePlugin = plugins.some(
        (entry) =>
          entry === 'expo-secure-store' ||
          (Array.isArray(entry) && entry[0] === 'expo-secure-store')
      );
      const missing = [];
      if (typeof projectId !== 'string' || projectId.trim().length === 0) {
        missing.push('expo.extra.eas.projectId');
      }
      if (typeof androidPackage !== 'string' || androidPackage.trim().length === 0) {
        missing.push('expo.android.package');
      }
      if (typeof scheme !== 'string' || scheme.trim().length === 0) {
        missing.push('expo.scheme');
      }
      if (!hasSecureStorePlugin) {
        missing.push('expo.plugins["expo-secure-store"]');
      }
      appOk = missing.length === 0;
      appDetail = appOk
        ? `app.json defines projectId, android.package (${androidPackage}), scheme (${scheme}), and expo-secure-store plugin.`
        : `app.json missing: ${missing.join(', ')}`;
    } catch {
      appDetail = 'app.json is not valid JSON.';
    }
  }
  checks.push({
    id: 'release-app-json-config',
    category: 'release-pipeline',
    passed: appOk,
    detail: appDetail,
  });

  const ciYaml = readTextIfExists(path.join(repoRoot, '.github', 'workflows', 'ci.yml')) ?? '';
  const placeholderLines = ciYaml
    .split(/\r?\n/)
    .filter((line) => /echo.*placeholder/i.test(line) || /name:\s*["']?Placeholder:/i.test(line));
  checks.push({
    id: 'release-ci-no-placeholders',
    category: 'release-pipeline',
    passed: ciYaml.length > 0 && placeholderLines.length === 0,
    detail:
      ciYaml.length === 0
        ? '.github/workflows/ci.yml not found.'
        : placeholderLines.length === 0
          ? '.github/workflows/ci.yml has zero placeholder echo lines.'
          : `Found ${placeholderLines.length} placeholder line(s) in .github/workflows/ci.yml.`,
  });

  const jobs = parseCiJobs(ciYaml);
  const buildJob = jobs.get('build');
  const deployJob = jobs.get('deploy');
  const buildPushOnly = Boolean(
    buildJob?.ifExpr && /github\.event_name\s*==\s*'push'/.test(buildJob.ifExpr)
  );
  const deployMainPushOnly = Boolean(
    deployJob?.ifExpr &&
      /github\.event_name\s*==\s*'push'/.test(deployJob.ifExpr) &&
      /github\.ref\s*==\s*'refs\/heads\/main'/.test(deployJob.ifExpr) &&
      !/refs\/heads\/develop/.test(deployJob.ifExpr)
  );
  checks.push({
    id: 'release-ci-phase-gates',
    category: 'release-pipeline',
    passed: buildPushOnly && deployMainPushOnly,
    detail:
      buildPushOnly && deployMainPushOnly
        ? 'Phase 4 (build) and Phase 5 (deploy) gate on push; Phase 5 gates strictly on refs/heads/main.'
        : `Phase 4/5 gating failed (buildPushOnly=${buildPushOnly}, deployMainPushOnly=${deployMainPushOnly}).`,
  });

  const bpRaw = readTextIfExists(path.join(repoRoot, 'scripts', 'branch-protection-body.json'));
  let bpOk = false;
  let bpDetail = 'scripts/branch-protection-body.json not found.';
  if (bpRaw !== null) {
    try {
      const bp = JSON.parse(bpRaw);
      const contexts = Array.isArray(bp?.required_status_checks?.contexts)
        ? bp.required_status_checks.contexts
        : [];
      const jobNames = new Set(Array.from(jobs.values()).map((j) => j.name).filter(Boolean));
      const nonExternal = contexts.filter((ctx) => ctx !== 'CodeRabbit');
      const unmatched = nonExternal.filter((ctx) => !jobNames.has(ctx));
      bpOk = nonExternal.length > 0 && unmatched.length === 0;
      bpDetail = bpOk
        ? `All ${nonExternal.length} non-CodeRabbit branch-protection contexts match ci.yml job names.`
        : `Unmatched branch-protection contexts: ${unmatched.join(', ')}`;
    } catch {
      bpDetail = 'scripts/branch-protection-body.json is not valid JSON.';
    }
  }
  checks.push({
    id: 'release-branch-protection-parity',
    category: 'release-pipeline',
    passed: bpOk,
    detail: bpDetail,
  });

  return checks;
}

async function expectRejects(fn) {
  try {
    await fn();
    return false;
  } catch {
    return true;
  }
}

async function auditCryptoKeyRotation(repoRoot) {
  const cryptoModulePath = path.join(repoRoot, 'supabase', 'functions', '_shared', 'gmetrix-crypto.ts');
  if (!fs.existsSync(cryptoModulePath)) {
    // Partial repo roots (e.g. negative-test fixtures) fail this check instead of aborting the audit.
    return [
      {
        id: 'crypto-module-present',
        category: 'crypto-key-rotation',
        passed: false,
        detail: 'supabase/functions/_shared/gmetrix-crypto.ts not found under the audited repo root.',
      },
    ];
  }
  const { encryptKeyCode, decryptKeyCode } = await import(pathToFileURL(cryptoModulePath).href);

  const checks = [];
  const keyV1 = 'audit-v1-key-material-32-bytes!!';
  const keyV2 = 'audit-v2-key-material-32-bytes!!';
  const wrongKey = 'audit-wrong-key-material-32bytes';
  const samplePii = '2026-000142|Juan Dela Cruz';
  const sampleGmetrixKey = 'GMX-2026-ABCD-9876';

  const encPiiV1 = await encryptKeyCode(samplePii, keyV1, 1);
  const encKeyV1 = await encryptKeyCode(sampleGmetrixKey, keyV1, 1);
  const decPiiV1 = await decryptKeyCode(encPiiV1.byteaHex, { 1: keyV1 });
  const decKeyV1 = await decryptKeyCode(encKeyV1.byteaHex, { 1: keyV1 });

  const v1Ok =
    decPiiV1.keyVersion === 1 &&
    decPiiV1.plaintext === samplePii &&
    decKeyV1.keyVersion === 1 &&
    decKeyV1.plaintext === sampleGmetrixKey;

  checks.push({
    id: 'crypto-aead-v1-roundtrip',
    category: 'crypto-key-rotation',
    passed: v1Ok,
    detail: v1Ok
      ? 'Production gmetrix-crypto AES-256-GCM envelope round-trips PII and GMetrix key under v1.'
      : 'AEAD v1 encrypt/decrypt round-trip failed.',
  });

  const encPiiV2 = await encryptKeyCode(decPiiV1.plaintext, keyV2, 2);
  const encKeyV2 = await encryptKeyCode(decKeyV1.plaintext, keyV2, 2);
  const mixedRing = { 1: keyV1, 2: keyV2 };
  const [mixedPiiV1, mixedPiiV2, mixedKeyV1, mixedKeyV2] = await Promise.all([
    decryptKeyCode(encPiiV1.byteaHex, mixedRing),
    decryptKeyCode(encPiiV2.byteaHex, mixedRing),
    decryptKeyCode(encKeyV1.byteaHex, mixedRing),
    decryptKeyCode(encKeyV2.byteaHex, mixedRing),
  ]);

  const rotationOk =
    encPiiV2.byteaHex !== encPiiV1.byteaHex &&
    encKeyV2.byteaHex !== encKeyV1.byteaHex &&
    mixedPiiV1.keyVersion === 1 &&
    mixedPiiV1.plaintext === samplePii &&
    mixedPiiV2.keyVersion === 2 &&
    mixedPiiV2.plaintext === samplePii &&
    mixedKeyV1.keyVersion === 1 &&
    mixedKeyV1.plaintext === sampleGmetrixKey &&
    mixedKeyV2.keyVersion === 2 &&
    mixedKeyV2.plaintext === sampleGmetrixKey;

  checks.push({
    id: 'crypto-aead-rotate-v1-to-v2',
    category: 'crypto-key-rotation',
    passed: rotationOk,
    detail: rotationOk
      ? 'v1 -> v2 rotation succeeds against production gmetrix-crypto and mixed ring {1, 2} decrypts both versions.'
      : 'AEAD v1 -> v2 rotation or mixed-ring decryption failed.',
  });

  const tamperedCipher = new Uint8Array(encPiiV2.ciphertext);
  tamperedCipher[tamperedCipher.length - 1] ^= 0xff;
  const tamperedHeader = new Uint8Array(encPiiV2.ciphertext);
  new DataView(tamperedHeader.buffer).setUint32(0, 1, false);

  const [tamperCipherRejected, tamperHeaderRejected, wrongKeyRejected, missingVerRejected] =
    await Promise.all([
      expectRejects(() => decryptKeyCode(tamperedCipher, mixedRing)),
      expectRejects(() => decryptKeyCode(tamperedHeader, mixedRing)),
      expectRejects(() => decryptKeyCode(encPiiV2.byteaHex, { 2: wrongKey })),
      expectRejects(() => decryptKeyCode(encPiiV2.byteaHex, { 1: keyV1 })),
    ]);

  const failClosedOk =
    tamperCipherRejected && tamperHeaderRejected && wrongKeyRejected && missingVerRejected;

  checks.push({
    id: 'crypto-aead-fail-closed',
    category: 'crypto-key-rotation',
    passed: failClosedOk,
    detail: failClosedOk
      ? 'Tampered ciphertext, modified version AAD header, wrong key, and missing key version all fail closed.'
      : `AEAD fail-closed check failed (cipher=${tamperCipherRejected}, aad=${tamperHeaderRejected}, wrongKey=${wrongKeyRejected}, missingVer=${missingVerRejected}).`,
  });

  return checks;
}

export async function runSecurityReleaseAudit(repoRoot = DEFAULT_REPO_ROOT) {
  const { checks: rlsChecks, statements } = auditSqlMigrations(repoRoot);
  const piiChecks = auditRa10173Pii(repoRoot, statements);
  const isolationChecks = auditWebAdminIsolation(repoRoot);
  const releaseChecks = auditReleasePipeline(repoRoot);
  const cryptoChecks = await auditCryptoKeyRotation(repoRoot);

  const checks = [
    ...rlsChecks,
    ...piiChecks,
    ...isolationChecks,
    ...releaseChecks,
    ...cryptoChecks,
  ];
  const passedCount = checks.filter((c) => c.passed).length;
  const failedCount = checks.length - passedCount;

  return {
    passed: failedCount === 0,
    passedCount,
    failedCount,
    totalCount: checks.length,
    checks,
  };
}

function printSummary(result) {
  const header = `MyCCS Security & Release Audit: ${result.passedCount}/${result.totalCount} passed`;
  console.log(header);
  console.log('-'.repeat(header.length));
  for (const check of result.checks) {
    const badge = check.passed ? 'PASS' : 'FAIL';
    console.log(`[${badge}] (${check.category}) ${check.id}: ${check.detail}`);
  }
}

function isMainModule() {
  if (typeof process.argv[1] !== 'string' || process.argv[1].length === 0) {
    return false;
  }
  const entry = path.resolve(process.argv[1]);
  const self = fileURLToPath(import.meta.url);
  return process.platform === 'win32'
    ? entry.toLowerCase() === self.toLowerCase()
    : entry === self;
}

if (isMainModule()) {
  const asJson = process.argv.includes('--json');
  const result = await runSecurityReleaseAudit();
  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printSummary(result);
  }
  process.exitCode = result.passed ? 0 : 1;
}
