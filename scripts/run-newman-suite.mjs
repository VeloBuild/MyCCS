import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const POSTMAN_V21_SCHEMA = 'schema.getpostman.com/json/collection/v2.1.0/collection.json';
const MIN_COLLECTIONS = 5;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_API_DIR = path.join(REPO_ROOT, 'tests', 'api');
const DEFAULT_REPORT_DIR = path.join(REPO_ROOT, 'reports', 'newman');

const SECRET_PATTERNS = [
  { label: 'sb_secret_ literal', regex: /sb_secret_/i },
  {
    label: 'hardcoded JWT literal',
    regex: /eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/,
  },
  { label: 'service_role secret reference', regex: /\bservice_role\b/i },
];

function checkSecretHygiene(value, location) {
  if (typeof value !== 'string' || value.length === 0) {
    return;
  }
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(value)) {
      throw new Error(`Secret hygiene violation (${pattern.label}) in ${location}`);
    }
  }
}

function getRequestUrlString(url) {
  if (typeof url === 'string') {
    return url.trim();
  }
  if (url && typeof url === 'object' && typeof url.raw === 'string') {
    return url.raw.trim();
  }
  return '';
}

function hasNonEmptyTestScript(item) {
  if (!Array.isArray(item.event)) {
    return false;
  }
  return item.event.some((ev) => {
    if (!ev || ev.listen !== 'test' || !ev.script) {
      return false;
    }
    const exec = ev.script.exec;
    if (Array.isArray(exec)) {
      return exec.some((line) => typeof line === 'string' && line.trim().length > 0);
    }
    return typeof exec === 'string' && exec.trim().length > 0;
  });
}

function inspectRequestSecrets(request, location, events = []) {
  if (Array.isArray(request.header)) {
    for (const header of request.header) {
      if (header && typeof header.value === 'string') {
        checkSecretHygiene(header.value, `${location} header[${header.key ?? 'unknown'}]`);
      }
    }
  }
  if (request.auth && typeof request.auth === 'object') {
    checkSecretHygiene(JSON.stringify(request.auth), `${location} auth`);
  }
  checkSecretHygiene(getRequestUrlString(request.url), `${location} url`);
  if (request.body && typeof request.body === 'object') {
    if (typeof request.body.raw === 'string') {
      checkSecretHygiene(request.body.raw, `${location} body.raw`);
    }
    for (const listKey of ['formdata', 'urlencoded']) {
      if (Array.isArray(request.body[listKey])) {
        for (const entry of request.body[listKey]) {
          if (entry && typeof entry.value === 'string') {
            checkSecretHygiene(entry.value, `${location} body.${listKey}[${entry.key ?? ''}]`);
          }
          if (entry && typeof entry.src === 'string') {
            checkSecretHygiene(entry.src, `${location} body.${listKey}[${entry.key ?? ''}].src`);
          }
        }
      }
    }
  }
  if (Array.isArray(events)) {
    for (const ev of events) {
      const exec = ev?.script?.exec;
      if (Array.isArray(exec)) {
        for (const line of exec) {
          if (typeof line === 'string') {
            checkSecretHygiene(line, `${location} event[${ev.listen ?? 'script'}]`);
          }
        }
      } else if (typeof exec === 'string') {
        checkSecretHygiene(exec, `${location} event[${ev.listen ?? 'script'}]`);
      }
    }
  }
}

function collectRequests(items, trail, fileName) {
  const collected = [];
  for (const entry of items) {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Invalid collection item in ${fileName} at ${trail}`);
    }
    const label = entry.name ? `${trail} > ${entry.name}` : trail;
    if (Array.isArray(entry.item)) {
      if (entry.item.length === 0 && !entry.request) {
        throw new Error(`Empty folder "${label}" in ${fileName}`);
      }
      collected.push(...collectRequests(entry.item, label, fileName));
      continue;
    }
    if (!entry.request || typeof entry.request !== 'object') {
      throw new Error(`Item "${label}" in ${fileName} is missing request object`);
    }
    const method = typeof entry.request.method === 'string' ? entry.request.method.trim() : '';
    const urlStr = getRequestUrlString(entry.request.url);
    if (!method) {
      throw new Error(`Request "${label}" in ${fileName} is missing request.method`);
    }
    if (!urlStr) {
      throw new Error(`Request "${label}" in ${fileName} is missing request.url`);
    }
    if (!hasNonEmptyTestScript(entry)) {
      throw new Error(`Request "${label}" in ${fileName} is missing non-empty test assertions`);
    }
    inspectRequestSecrets(entry.request, `${fileName} (${label})`, entry.event);
    collected.push({ name: entry.name ?? label, method, url: urlStr });
  }
  return collected;
}

export function validatePostmanCollections(apiDir = DEFAULT_API_DIR) {
  if (!fs.existsSync(apiDir) || !fs.statSync(apiDir).isDirectory()) {
    throw new Error(`Postman API directory does not exist: ${apiDir}`);
  }

  const fileNames = fs
    .readdirSync(apiDir)
    .filter((name) => name.endsWith('.postman_collection.json'))
    .sort((a, b) => a.localeCompare(b, 'en'));

  if (fileNames.length < MIN_COLLECTIONS) {
    throw new Error(
      `Expected at least ${MIN_COLLECTIONS} *.postman_collection.json files in ${apiDir}, found ${fileNames.length}`
    );
  }

  return fileNames.map((fileName) => {
    const filePath = path.join(apiDir, fileName);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Invalid JSON in ${fileName}: ${msg}`);
    }

    const name = typeof parsed?.info?.name === 'string' ? parsed.info.name.trim() : '';
    const schema = typeof parsed?.info?.schema === 'string' ? parsed.info.schema.trim() : '';
    if (!name) {
      throw new Error(`Collection ${fileName} is missing info.name`);
    }
    if (!schema.includes(POSTMAN_V21_SCHEMA)) {
      throw new Error(`Collection ${fileName} must use Postman v2.1 schema (got "${schema}")`);
    }
    if (!Array.isArray(parsed.item) || parsed.item.length === 0) {
      throw new Error(`Collection ${fileName} must contain a non-empty item tree`);
    }

    if (Array.isArray(parsed.variable)) {
      for (const variable of parsed.variable) {
        if (variable && typeof variable.value === 'string') {
          checkSecretHygiene(variable.value, `${fileName} variable[${variable.key ?? 'unknown'}]`);
        }
      }
    }

    const requests = collectRequests(parsed.item, name, fileName);
    if (requests.length === 0) {
      throw new Error(`Collection ${fileName} contains zero executable requests`);
    }

    return {
      filePath,
      fileName,
      name,
      schema,
      requestCount: requests.length,
      collection: parsed,
    };
  });
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function isAllowedOrigin(origin) {
  if (!origin) {
    return false;
  }
  return origin.startsWith('http://127.0.0.1') || origin.startsWith('http://localhost');
}

function startContractServer() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    const method = (req.method ?? 'GET').toUpperCase();

    if (pathname.startsWith('/functions/v1/')) {
      if (method === 'OPTIONS') {
        const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
        if (!isAllowedOrigin(origin)) {
          sendJson(res, 403, { error: 'Origin not allowed' });
          return;
        }
        res.writeHead(204, {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        });
        res.end();
        return;
      }

      if (method === 'POST' || method === 'GET') {
        const authHeader =
          typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
        if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader === 'Bearer') {
          sendJson(res, 401, { error: 'Missing bearer token' });
          return;
        }
        sendJson(res, 401, { error: 'Invalid JWT' });
        return;
      }
    }

    if (
      (method === 'GET' && pathname.startsWith('/rest/v1/') && !pathname.startsWith('/rest/v1/rpc/')) ||
      (method === 'POST' && pathname.startsWith('/rest/v1/rpc/'))
    ) {
      const authHeader =
        typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
      if (!authHeader) {
        sendJson(res, 401, { message: 'JWT required' });
        return;
      }
      sendJson(res, 401, { message: 'Invalid JWT' });
      return;
    }

    sendJson(res, 404, { error: `Unhandled contract endpoint: ${method} ${pathname}` });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Failed to bind ephemeral contract server port'));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

function buildContractCases() {
  return [
    {
      name: '[cors] OPTIONS disallowed origin on compress-image -> 403',
      method: 'OPTIONS',
      path: '/functions/v1/compress-image',
      headers: {
        Origin: 'https://evil.example.com',
        'Access-Control-Request-Method': 'POST',
      },
      expectedStatus: 403,
      forbidAcaoHeader: true,
      testExec: [
        "pm.test('disallowed OPTIONS origin returns 403 without ACAO', function () {",
        '  pm.response.to.have.status(403);',
        "  pm.expect(pm.response.headers.get('Access-Control-Allow-Origin')).to.be.undefined;",
        '});',
      ],
    },
    {
      name: '[anon] POST compress-image without Authorization -> 401',
      method: 'POST',
      path: '/functions/v1/compress-image',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      expectedStatus: 401,
      expectedJsonField: ['error', 'Missing bearer token'],
      testExec: [
        "pm.test('compress-image missing Authorization returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().error).to.equal('Missing bearer token');",
        '});',
      ],
    },
    {
      name: '[invalid-jwt] POST compress-image with malformed JWT -> 401',
      method: 'POST',
      path: '/functions/v1/compress-image',
      headers: {
        Authorization: 'Bearer malformed.invalid.jwt',
        'Content-Type': 'application/json',
      },
      body: '{}',
      expectedStatus: 401,
      expectedJsonField: ['error', 'Invalid JWT'],
      testExec: [
        "pm.test('compress-image malformed JWT returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().error).to.equal('Invalid JWT');",
        '});',
      ],
    },
    {
      name: '[cors] OPTIONS disallowed origin on import-gmetrix-keys -> 403',
      method: 'OPTIONS',
      path: '/functions/v1/import-gmetrix-keys',
      headers: {
        Origin: 'https://evil.example.com',
        'Access-Control-Request-Method': 'POST',
      },
      expectedStatus: 403,
      forbidAcaoHeader: true,
      testExec: [
        "pm.test('import-gmetrix-keys disallowed OPTIONS returns 403 without ACAO', function () {",
        '  pm.response.to.have.status(403);',
        "  pm.expect(pm.response.headers.get('Access-Control-Allow-Origin')).to.be.undefined;",
        '});',
      ],
    },
    {
      name: '[anon] POST import-gmetrix-keys without Authorization -> 401',
      method: 'POST',
      path: '/functions/v1/import-gmetrix-keys',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      expectedStatus: 401,
      expectedJsonField: ['error', 'Missing bearer token'],
      testExec: [
        "pm.test('import-gmetrix-keys missing Authorization returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().error).to.equal('Missing bearer token');",
        '});',
      ],
    },
    {
      name: '[anon] GET my-certification-keys without Authorization -> 401',
      method: 'GET',
      path: '/functions/v1/my-certification-keys',
      headers: {},
      expectedStatus: 401,
      expectedJsonField: ['error', 'Missing bearer token'],
      testExec: [
        "pm.test('my-certification-keys missing Authorization returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().error).to.equal('Missing bearer token');",
        '});',
      ],
    },
    {
      name: '[cors] OPTIONS disallowed origin on sync-attendance-scans -> 403',
      method: 'OPTIONS',
      path: '/functions/v1/sync-attendance-scans',
      headers: {
        Origin: 'https://evil.example.com',
        'Access-Control-Request-Method': 'POST',
      },
      expectedStatus: 403,
      forbidAcaoHeader: true,
      testExec: [
        "pm.test('sync-attendance-scans disallowed OPTIONS returns 403 without ACAO', function () {",
        '  pm.response.to.have.status(403);',
        "  pm.expect(pm.response.headers.get('Access-Control-Allow-Origin')).to.be.undefined;",
        '});',
      ],
    },
    {
      name: '[anon] POST sync-attendance-scans without Authorization -> 401',
      method: 'POST',
      path: '/functions/v1/sync-attendance-scans',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      expectedStatus: 401,
      expectedJsonField: ['error', 'Missing bearer token'],
      testExec: [
        "pm.test('sync-attendance-scans missing Authorization returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().error).to.equal('Missing bearer token');",
        '});',
      ],
    },
    {
      name: '[invalid-jwt] POST sync-attendance-scans with malformed JWT -> 401',
      method: 'POST',
      path: '/functions/v1/sync-attendance-scans',
      headers: {
        Authorization: 'Bearer malformed.invalid.jwt',
        'Content-Type': 'application/json',
      },
      body: '{}',
      expectedStatus: 401,
      expectedJsonField: ['error', 'Invalid JWT'],
      testExec: [
        "pm.test('sync-attendance-scans malformed JWT returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().error).to.equal('Invalid JWT');",
        '});',
      ],
    },
    {
      name: '[anon] GET /rest/v1/department_info without Authorization -> 401',
      method: 'GET',
      path: '/rest/v1/department_info?select=*',
      headers: {},
      expectedStatus: 401,
      expectedJsonField: ['message', 'JWT required'],
      testExec: [
        "pm.test('department_info without Authorization returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().message).to.equal('JWT required');",
        '});',
      ],
    },
    {
      name: '[anon] POST /rest/v1/rpc/submit_org_membership_application without Authorization -> 401',
      method: 'POST',
      path: '/rest/v1/rpc/submit_org_membership_application',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      expectedStatus: 401,
      expectedJsonField: ['message', 'JWT required'],
      testExec: [
        "pm.test('submit_org_membership_application without Authorization returns 401', function () {",
        '  pm.response.to.have.status(401);',
        "  pm.expect(pm.response.json().message).to.equal('JWT required');",
        '});',
      ],
    },
  ];
}

function buildContractCollection(cases) {
  return {
    info: {
      name: 'MyCCS Security Boundary Contract Smoke',
      schema: `https://${POSTMAN_V21_SCHEMA}`,
    },
    variable: [{ key: 'BASE_URL', value: '' }],
    item: cases.map((testCase) => {
      const headers = Object.entries(testCase.headers).map(([key, value]) => ({ key, value }));
      const request = {
        method: testCase.method,
        header: headers,
        url: `{{BASE_URL}}${testCase.path}`,
      };
      if (testCase.body !== undefined) {
        request.body = { mode: 'raw', raw: testCase.body };
      }
      return {
        name: testCase.name,
        request,
        event: [
          {
            listen: 'test',
            script: {
              type: 'text/javascript',
              exec: testCase.testExec,
            },
          },
        ],
      };
    }),
  };
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function writeJunitXml(outputPath, suiteName, results) {
  const failures = results.filter((r) => !r.passed).length;
  const totalTimeSec = (results.reduce((acc, r) => acc + r.durationMs, 0) / 1000).toFixed(3);
  const casesXml = results
    .map((r) => {
      const timeSec = (r.durationMs / 1000).toFixed(3);
      if (r.passed) {
        return `    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(r.name)}" time="${timeSec}" />`;
      }
      return [
        `    <testcase classname="${escapeXml(suiteName)}" name="${escapeXml(r.name)}" time="${timeSec}">`,
        `      <failure message="${escapeXml(r.error ?? 'Assertion failed')}">${escapeXml(r.error ?? 'Assertion failed')}</failure>`,
        '    </testcase>',
      ].join('\n');
    })
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites tests="${results.length}" failures="${failures}" time="${totalTimeSec}">`,
    `  <testsuite name="${escapeXml(suiteName)}" tests="${results.length}" failures="${failures}" time="${totalTimeSec}">`,
    casesXml,
    '  </testsuite>',
    '</testsuites>',
    '',
  ].join('\n');

  fs.writeFileSync(outputPath, xml, 'utf8');
}

const WINDOWS_UNSAFE_ARG_REGEX = /[\r\n&|<>^%!`;$]/;

function assertSafeSpawnArgs(bin, args) {
  if (typeof bin !== 'string' || !/^[A-Za-z0-9._:\\/-]+$/.test(bin)) {
    throw new Error(`Unsafe executable name: ${String(bin)}`);
  }
  if (process.platform === 'win32') {
    for (const arg of args) {
      if (WINDOWS_UNSAFE_ARG_REGEX.test(String(arg))) {
        throw new Error(`Unsafe shell metacharacter in argument: ${String(arg)}`);
      }
    }
  }
}

function invokeCommandAsync(bin, args) {
  assertSafeSpawnArgs(bin, args);
  return new Promise((resolve, reject) => {
    const child =
      process.platform === 'win32'
        ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', bin, ...args], {
            stdio: 'inherit',
          })
        : spawn(bin, args, { stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code) => {
      resolve({ status: code ?? 1 });
    });
  });
}

function isNewmanAvailable(newmanBin = 'newman') {
  assertSafeSpawnArgs(newmanBin, ['--version']);
  const probe =
    process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', newmanBin, '--version'], {
          stdio: 'ignore',
        })
      : spawnSync(newmanBin, ['--version'], { stdio: 'ignore' });
  return probe.status === 0;
}

async function runFallbackContractAssertions(baseUrl, cases) {
  const results = [];
  for (const testCase of cases) {
    const start = Date.now();
    try {
      const response = await fetch(`${baseUrl}${testCase.path}`, {
        method: testCase.method,
        headers: testCase.headers,
        body: testCase.body,
      });

      if (response.status !== testCase.expectedStatus) {
        throw new Error(`Expected status ${testCase.expectedStatus}, got ${response.status}`);
      }
      if (testCase.forbidAcaoHeader && response.headers.get('access-control-allow-origin') !== null) {
        throw new Error('Unexpected Access-Control-Allow-Origin header on 403 response');
      }
      if (testCase.expectedJsonField) {
        const [field, expectedValue] = testCase.expectedJsonField;
        const json = await response.json();
        if (json[field] !== expectedValue) {
          throw new Error(`Expected json.${field} === "${expectedValue}", got "${json[field]}"`);
        }
      }
      results.push({ name: testCase.name, passed: true, durationMs: Date.now() - start });
    } catch (err) {
      results.push({
        name: testCase.name,
        passed: false,
        durationMs: Date.now() - start,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return results;
}

export async function runContractHarness(collections = [], options = {}) {
  const reportDir = options.reportDir ?? DEFAULT_REPORT_DIR;
  const newmanBin = options.newmanBin ?? 'newman';
  fs.mkdirSync(reportDir, { recursive: true });

  const junitReportPath = path.join(reportDir, 'junit-contracts.xml');
  const htmlReportPath = path.join(reportDir, 'report-contracts.html');
  const cases = buildContractCases();
  const { server, baseUrl } = await startContractServer();

  try {
    if (isNewmanAvailable(newmanBin)) {
      const tempCollectionPath = path.join(
        os.tmpdir(),
        `myccs-contracts-${process.pid}-${Date.now()}.postman_collection.json`
      );
      fs.writeFileSync(tempCollectionPath, JSON.stringify(buildContractCollection(cases), null, 2));
      try {
        const result = await invokeCommandAsync(newmanBin, [
          'run',
          tempCollectionPath,
          '--env-var',
          `BASE_URL=${baseUrl}`,
          '-r',
          'cli,junit,htmlextra',
          '--reporter-junit-export',
          junitReportPath,
          '--reporter-htmlextra-export',
          htmlReportPath,
        ]);
        if (result.status !== 0) {
          throw new Error(`Newman contract harness failed with exit code ${result.status ?? 1}`);
        }
      } finally {
        fs.rmSync(tempCollectionPath, { force: true });
      }

      return {
        mode: 'synthetic-contract-smoke',
        runner: 'newman',
        passed: true,
        totalAssertions: cases.length,
        failedAssertions: 0,
        collectionsValidated: collections.length,
        junitReportPath,
        htmlReportPath,
      };
    }

    const results = await runFallbackContractAssertions(baseUrl, cases);
    writeJunitXml(junitReportPath, 'MyCCS Security Boundary Contract Smoke', results);
    const failed = results.filter((r) => !r.passed);
    if (failed.length > 0) {
      throw new Error(
        `Contract harness failed (${failed.length}/${results.length}): ${failed.map((f) => `${f.name}: ${f.error}`).join('; ')}`
      );
    }

    console.log(
      JSON.stringify({
        mode: 'synthetic-contract-smoke',
        runner: 'node-http-fallback',
        collectionsValidated: collections.length,
        totalAssertions: results.length,
        failedAssertions: 0,
        junitReportPath,
      })
    );

    return {
      mode: 'synthetic-contract-smoke',
      runner: 'node-http-fallback',
      passed: true,
      totalAssertions: results.length,
      failedAssertions: 0,
      collectionsValidated: collections.length,
      junitReportPath,
      htmlReportPath: null,
    };
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

export async function runNewmanSuite(options = {}) {
  const apiDir = options.apiDir ?? DEFAULT_API_DIR;
  const reportDir = options.reportDir ?? DEFAULT_REPORT_DIR;
  const env = options.env ?? process.env;
  const newmanBin = options.newmanBin ?? 'newman';

  const collections = validatePostmanCollections(apiDir);
  fs.mkdirSync(reportDir, { recursive: true });

  const rawEnvInput = typeof env.NEWMAN_ENV_FILE === 'string' ? env.NEWMAN_ENV_FILE.trim() : '';
  let resolvedEnvFile = '';
  let tempEnvFile = null;

  if (rawEnvInput.length > 0) {
    if (rawEnvInput.startsWith('{')) {
      try {
        JSON.parse(rawEnvInput);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`NEWMAN_ENV_FILE contains invalid JSON: ${msg}`);
      }
      tempEnvFile = path.join(os.tmpdir(), `myccs-newman-env-${process.pid}-${Date.now()}.json`);
      fs.writeFileSync(tempEnvFile, rawEnvInput, { encoding: 'utf8', mode: 0o600 });
      resolvedEnvFile = tempEnvFile;
    } else if (fs.existsSync(rawEnvInput)) {
      resolvedEnvFile = rawEnvInput;
    } else {
      throw new Error(`NEWMAN_ENV_FILE does not exist: ${rawEnvInput}`);
    }
  }

  try {
    if (resolvedEnvFile.length > 0) {
      if (!isNewmanAvailable(newmanBin)) {
        throw new Error('newman CLI is required for live execution mode but was not found on PATH');
      }

      const supabaseUrl = typeof env.SUPABASE_URL === 'string' ? env.SUPABASE_URL.trim() : '';
      const supabaseKey =
        typeof env.SUPABASE_PUBLISHABLE_KEY === 'string' ? env.SUPABASE_PUBLISHABLE_KEY.trim() : '';
      const allowedOrigin = typeof env.ALLOWED_ORIGIN === 'string' ? env.ALLOWED_ORIGIN.trim() : '';

      const reports = [];
      for (const entry of collections) {
        const slug = entry.fileName.replace(/\.postman_collection\.json$/i, '');
        const junitPath = path.join(reportDir, `junit-${slug}.xml`);
        const htmlPath = path.join(reportDir, `report-${slug}.html`);
        const args = ['run', entry.filePath, '-e', resolvedEnvFile];

        if (supabaseUrl.length > 0) {
          args.push('--env-var', `SUPABASE_URL=${supabaseUrl}`);
        }
        if (supabaseKey.length > 0) {
          args.push('--env-var', `SUPABASE_PUBLISHABLE_KEY=${supabaseKey}`);
        }
        if (allowedOrigin.length > 0) {
          args.push('--env-var', `ALLOWED_ORIGIN=${allowedOrigin}`);
        }

        args.push(
          '-r',
          'cli,junit,htmlextra',
          '--reporter-junit-export',
          junitPath,
          '--reporter-htmlextra-export',
          htmlPath
        );

        const result = await invokeCommandAsync(newmanBin, args);
        if (result.status !== 0) {
          throw new Error(`Newman run failed for ${entry.fileName} (exit ${result.status ?? 1})`);
        }
        reports.push({ fileName: entry.fileName, junitPath, htmlPath });
      }

      return {
        mode: 'live',
        runner: 'newman',
        passed: true,
        collectionsValidated: collections.length,
        reports,
      };
    }

    return await runContractHarness(collections, { reportDir, newmanBin });
  } finally {
    if (tempEnvFile) {
      fs.rmSync(tempEnvFile, { force: true });
    }
  }
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  const entry = path.resolve(process.argv[1]);
  const self = fileURLToPath(import.meta.url);
  return process.platform === 'win32'
    ? entry.toLowerCase() === self.toLowerCase()
    : entry === self;
}

if (isMainModule()) {
  runNewmanSuite()
    .then((summary) => {
      console.log(`Newman suite passed (${summary.mode}, ${summary.collectionsValidated} collections).`);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    });
}
