# Proposal: QA Hardening, Security Key-Rotation Audit & v1.0.0 Release Pipeline (`spec-08-qa-security-release`)

- **Jira Reference:** `SCRUM-17`
- **Roadmap Spec:** `spec-08-qa-security-release` (Milestone 4, Hardening, QA & Production Cutover, `openspec/ROADMAP.md`)
- **Owning Requirements:** `CI/CD Spec §3–5`, `SAB §8`, `ADR-008`, `ADR-009`, `FR-AUTH`, `FR-ATT`, `FR-CERT`, `FR-FORM`

## Why

MyCCS has completed Milestones 1–3 across mobile, `web-admin/`, `shared/`, and Supabase, but Milestone 4 release readiness still has four gaps: (1) `.github/workflows/ci.yml` leaves Newman API tests, Phase 4 EAS Build, and Phase 5 Cloudflare Pages / Supabase deployment as echo placeholders and lacks `eas.json`; (2) PostgreSQL PII decryption in `get_my_profile()` and `provision_profile()` still hardcodes `key_version = 1` without a `service_role` key-rotation dry-run/live RPC and `get_pii_encryption_key_for_version()` falls back to v1 instead of failing closed for missing `v>1` Vault secrets; (3) there is no automated RA 10173 security + release-readiness audit script or optional staging-backed Playwright smoke spec; and (4) the three MVP QA flows (offline QR sync, GMetrix CSV -> push deep link -> key retrieval, and key rotation dry run) need end-to-end integration and release verification before `v1.0.0` cutover.

## What Changes

- **PostgreSQL Key Rotation & Multi-Version PII Decryption (`supabase/migrations/20261204000001_spec08_qa_security_key_rotation.sql`):**
  - Harden `public.get_pii_encryption_key_for_version(p_key_version)` so `p_key_version > 1` fails closed (`42501`) when `myccs_pii_encryption_key_v<N>` is absent in Vault (only `v1` falls back to `myccs_pii_encryption_key`).
  - Add `public.get_active_pii_key_version()` (`service_role` / internal helper) and update `public.get_my_profile()` and `public.provision_profile()` to decrypt/encrypt using the row's or active `key_version`.
  - Add `public.rotate_profiles_pii_key_version(p_target_key_version integer, p_dry_run boolean DEFAULT true, p_batch_limit integer DEFAULT 500)` (`SECURITY DEFINER`, `service_role` only) supporting non-mutating dry-run verification and atomic batched re-encryption while preserving `email_blind_index` and `qr_token`.
- **CI/CD, EAS & Release Configuration (`eas.json`, `.github/workflows/ci.yml`, `scripts/run-newman-suite.mjs`, `tests/e2e/web-admin-staging-smoke.spec.ts`):**
  - Add `eas.json` with `development`, `preview` (internal Android APK), and `production` (`autoIncrement: true`) build profiles aligned with `app.json`.
  - Add `scripts/run-newman-suite.mjs` that validates all 5 `tests/api/*.postman_collection.json` collections (schema, assertions, zero secret leakage) and executes real Newman API runs against live/local Supabase when configured or a deterministic local HTTP contract harness when secretless CI runs, emitting JUnit XML and HTML reports to `./reports/newman/`.
  - Replace all echo placeholders in `.github/workflows/ci.yml` across Phase 3 Newman, Phase 4 EAS Build (guarded on `EXPO_TOKEN`, `push` to `develop`/`main`), and Phase 5 Production Deploy (`push` to `main` only: Cloudflare Pages `wrangler pages deploy` for `web-admin/dist` + Supabase `db push` & Edge Function deployments).
  - Add optional staging-backed Playwright smoke check (`tests/e2e/web-admin-staging-smoke.spec.ts`, gated on `STAGING_WEB_ADMIN_URL`, addressing the `spec-03` Shortcut Ledger item).
- **Automated Security Audit, Integration Suite & Release Runbook (`scripts/verify/security-release-audit.mjs`, `tests/api/security-key-rotation-rls.sql`, `tests/unit/qa-security-release.test.ts`, `docs/release/v1.0.0-qa-release-checklist.md`):**
  - Add `scripts/verify/security-release-audit.mjs` verifying RLS + `FORCE RLS` + explicit `GRANT`s across all migrations, RA 10173 PII isolation, `web-admin/` bundle isolation, `eas.json`/`ci.yml`/`branch-protection-body.json` alignment, and AEAD key-rotation dry runs (`v1 -> v2`).
  - Add SQL RLS/key-rotation contract test (`tests/api/security-key-rotation-rls.sql`) wired into `package.json` `db:test`.
  - Add Jest unit + end-to-end integration tests (`tests/unit/qa-security-release.test.ts`) covering key rotation, offline QR scan -> SQLite -> `sync-attendance-scans/core.ts`, GMetrix CSV import -> content-free push -> `myccs://keys` deep link -> `my-certification-keys/core.ts`, and release/CI config invariants.
  - Add `docs/release/v1.0.0-qa-release-checklist.md` documenting physical-device QA, production secret setup, key-rotation runbook, and `develop -> main` release PR + `gh-release.sh v1.0.0` cutover.

## Capabilities

### New Capabilities
- `qa-security-release`: Automated Newman API contract runner, EAS build profile configuration, guarded Phase 4/5 CI/CD deployment definitions, PostgreSQL PII key-rotation dry-run/live RPC with multi-version decryption, RA 10173 security/release audit verifier, optional staging Playwright smoke test, and `v1.0.0` cutover runbook.

### Modified Capabilities
None. All existing `auth-identity`, `core-schema-rls`, `web-admin-scaffold`, `dept-and-org-pages`, `gmetrix-csv-and-push`, `events-and-offline-qr`, and `conditional-forms-metrics` contracts remain backward-compatible for `key_version = 1`.

## Out of Scope

Per `docs/jira/PRD_MyCCS.md` §6, `AGENTS.md` (Expo Free Plan local-only emulation), and irreversible-action boundaries:
- Executing cloud EAS builds (`eas build` / `--eas`), live Cloudflare Pages / Supabase production deploys, force-pushing, or cutting/publishing the live `v1.0.0` GitHub Release on `main` without explicit operator release sign-off.
- Installing native prebuild-only packages (`expo-camera`, `expo-sqlite`, `expo-notifications`) in this Expo Go-verified slice; injectable adapters preserve Expo Go compatibility for local emulator smoke QA and must be bound to native prebuild drivers in the mobile entrypoint before shipping store APKs/AABs that require device-persistent offline SQLite, camera QR scanning, and remote push tokens (`shortcut: native Expo Go compatibility preserved via injectable drivers; bind native prebuild drivers before store release`).
- Phase 2 features (automated GMetrix email delivery, AND/OR form trees, org social interactions, multi-campus expansion).

## Impact

- **Backend (`supabase/`):** New `supabase/migrations/20261204000001_spec08_qa_security_key_rotation.sql`.
- **CI/CD & Build Config:** New `eas.json`; updated `.github/workflows/ci.yml` and `package.json`.
- **Verification & QA Scripts (`scripts/`):** New `scripts/run-newman-suite.mjs`, `scripts/verify/security-release-audit.mjs`.
- **Tests (`tests/`):** New `tests/api/security-key-rotation-rls.sql`, `tests/e2e/web-admin-staging-smoke.spec.ts`, `tests/unit/qa-security-release.test.ts`.
- **Docs (`docs/release/`, `openspec/`):** New `docs/release/v1.0.0-qa-release-checklist.md`; updated `openspec/ROADMAP.md`.
