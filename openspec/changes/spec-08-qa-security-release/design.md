# Design: QA Hardening, Security Key-Rotation Audit & v1.0.0 Release Pipeline (`spec-08-qa-security-release`)

## Scope & Touched Surfaces

- **Backend (`supabase/migrations/`):** `20261204000001_spec08_qa_security_key_rotation.sql`
- **Build & CI/CD (root):** `eas.json`, `.github/workflows/ci.yml`, `package.json`
- **Verification & QA Tooling (`scripts/`):** `scripts/run-newman-suite.mjs`, `scripts/verify/security-release-audit.mjs`
- **Tests (`tests/`):** `tests/api/security-key-rotation-rls.sql`, `tests/e2e/web-admin-staging-smoke.spec.ts`, `tests/unit/qa-security-release.test.ts`
- **Docs (`docs/release/`, `openspec/`):** `docs/release/v1.0.0-qa-release-checklist.md`, `openspec/ROADMAP.md`

No new `public` tables are created; existing `public.profiles` RLS (`ENABLE` + `FORCE ROW LEVEL SECURITY`) and `GRANT`s remain intact.

## Core Data Shapes & Domain Contracts

### 1. PostgreSQL PII Key Rotation (`20261204000001_spec08_qa_security_key_rotation.sql`)

- **`public.get_pii_encryption_key_for_version(p_key_version integer)`** (`SECURITY DEFINER`, revoked from `PUBLIC, anon, authenticated`):
  - Rejects `p_key_version IS NULL OR p_key_version < 1` (`22023`).
  - Queries `vault.decrypted_secrets` for `'myccs_pii_encryption_key_v' || p_key_version::text`.
  - If found and `length >= 16`, returns it.
  - **Fail-closed rule:** Only `p_key_version = 1` falls back to `public.get_identity_secret('myccs_pii_encryption_key')`. Any `p_key_version > 1` without a valid versioned Vault secret raises `42501`.
- **`public.get_active_pii_key_version()`** (`SECURITY DEFINER`, revoked from `PUBLIC, anon, authenticated`):
  - Reads the highest positive integer `<N>` from `vault.decrypted_secrets` where `name ~ '^myccs_pii_encryption_key_v[1-9][0-9]*$'` and `length(decrypted_secret) >= 16`; defaults to `1` when only the base secret exists.
- **`public.get_my_profile()`** & **`public.provision_profile(p_full_name, p_student_id)`**:
  - `get_my_profile()` decrypts `email_enc` and `full_name_enc` using `public.get_pii_encryption_key_for_version(v_row.key_version)`.
  - `provision_profile()` encrypts using `v_key_version := public.get_active_pii_key_version()` and `public.get_pii_encryption_key_for_version(v_key_version)`.
- **`public.rotate_profiles_pii_key_version(p_target_key_version integer, p_dry_run boolean DEFAULT true, p_batch_limit integer DEFAULT 500)`** (`SECURITY DEFINER`, revoked from `PUBLIC, anon, authenticated`, `GRANT EXECUTE` to `service_role` ONLY):
  - Return shape (`jsonb`):
    ```json
    {
      "dryRun": true,
      "targetKeyVersion": 2,
      "candidateCount": 12,
      "verifiedCount": 12,
      "rotatedCount": 0,
      "remainingCount": 12
    }
    ```
  - Validates `p_target_key_version >= 1` (`22023`), `p_batch_limit BETWEEN 1 AND 1000` (`22023`), and resolves `v_target_key := public.get_pii_encryption_key_for_version(p_target_key_version)` upfront (fail-closed before scanning rows).
  - Selects up to `p_batch_limit` active rows (`deleted_at IS NULL AND key_version <> p_target_key_version`, ordered by `created_at ASC, id ASC`, `FOR UPDATE SKIP LOCKED` when `p_dry_run = false`).
  - Decrypts `student_id_enc`, `full_name_enc`, `email_enc` with `get_pii_encryption_key_for_version(row.key_version)` and verifies round-trip re-encryption with `v_target_key` (`cipher-algo=aes256`).
  - Mutates `profiles` only when `p_dry_run IS FALSE` (updating `student_id_enc`, `full_name_enc`, `email_enc`, `key_version`, `updated_at`; leaving `email_blind_index` and `qr_token` untouched).

### 2. Newman API Suite Runner (`scripts/run-newman-suite.mjs`)

- Pure validation + execution state model:
  - Discovers all `tests/api/*.postman_collection.json` (sorted deterministically).
  - Validates each collection: valid JSON, Postman v2.1 schema, non-empty `info.name`, recursive request audit verifying every request has a `test` event with assertions, and zero hardcoded secrets (`sb_secret_`, real JWT payloads, `eyJhbGci...` literals).
  - Execution mode:
    - **Live mode** (`NEWMAN_ENV_FILE` or `SUPABASE_URL` + `SUPABASE_PUBLISHABLE_KEY` set): invokes `newman run <collection>` with `-e` / `--env-var` and `-r cli,junit,htmlextra` writing to `reports/newman/`.
    - **Contract harness mode** (secretless PR CI): starts an ephemeral `127.0.0.1` Node `http` contract server implementing MyCCS security boundary responses (CORS 403 without `ACAO`, anon 401/403 on PostgREST/RPC/Edge Functions, invalid JWT 401) and runs real `newman run` (when `newman` CLI is on PATH) or built-in HTTP contract verification when `newman` is absent locally, always emitting valid JUnit XML to `reports/newman/junit-contracts.xml`.

### 3. Security & Release Verifier (`scripts/verify/security-release-audit.mjs`)

- Structured check registry (`AuditCheck[]` with `{ id, category, passed, detail }`) covering:
  1. SQL migration RLS + `FORCE RLS` + explicit `GRANT` + zero `anon` table grants.
  2. RA 10173 static guards (no `student_id` in `PublicProfileDto`, no raw GMetrix key in push notification body/title builders, opaque `v1.` QR format).
  3. `web-admin/` isolation (`.easignore`, `metro.config.js`, `jest.config.js`, `web-admin/wrangler.jsonc`, `web-admin/public/_headers` CSP/X-Frame-Options/nosniff/noindex).
  4. `eas.json` profiles (`development`, `preview`, `production`) & `app.json` alignment.
  5. `.github/workflows/ci.yml` zero echo placeholders, strict `push`-only Phases 4–5, and 1:1 `scripts/branch-protection-body.json` context matching.
  6. Key-rotation dry-run verification using WebCrypto AES-256-GCM across key versions `1 -> 2` (matching `shared/identity-crypto.ts` and `gmetrix-crypto.ts` binary envelope).

### 4. EAS & CI/CD Cutover (`eas.json`, `.github/workflows/ci.yml`)

- `eas.json`: `cli.version >= 16.0.0`, `development` (`developmentClient: true`, `distribution: "internal"`), `preview` (`distribution: "internal"`, Android `apk`), `production` (`autoIncrement: true`, Android `app-bundle`).
- `.github/workflows/ci.yml`:
  - Phase 2 CodeQL: adds `queries: security-extended` alongside default queries.
  - Phase 3 Newman: installs `newman` + `newman-reporter-htmlextra`, runs `node scripts/run-newman-suite.mjs`, uploads `./reports/newman/`.
  - Phase 4 Build (`push` to `develop`/`main`): selects `preview` (`develop`) or `production` (`main`), runs `npx eas-cli build --platform ${{ matrix.platform }} --profile $PROFILE --non-interactive --no-wait` when `EXPO_TOKEN` is configured (fails on `main` if missing, warns on `develop`).
  - Phase 5 Deploy (`push` to `main` only): links Supabase project, runs `npx supabase db push`, and deploys all 4 currently implemented Edge Functions in `supabase/functions/` (`compress-image`, `import-gmetrix-keys`, `my-certification-keys`, `sync-attendance-scans`), then builds `web-admin/` with production `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` and deploys `web-admin/dist` via `npx --yes wrangler@4 pages deploy`.
