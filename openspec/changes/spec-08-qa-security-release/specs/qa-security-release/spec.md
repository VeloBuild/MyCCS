# qa-security-release Specification

## Purpose

Defines the Milestone 4 QA automation, CI/CD release pipeline wiring, RA 10173 PII key-rotation dry-run/live mechanism, security audit gates, and `v1.0.0` cutover verification requirements (`SCRUM-17`, `CI/CD Spec §3–5`, `SAB §8`, `ADR-008`, `ADR-009`).

## ADDED Requirements

### Requirement: Multi-Version PII Decryption and Service-Role Key Rotation RPC (`SAB §8`, `ADR-008`, `FR-AUTH`)
PostgreSQL PII helpers MUST fail closed when a requested `key_version > 1` lacks its versioned Vault secret `myccs_pii_encryption_key_v<N>`, `get_my_profile()` and `provision_profile()` MUST honor `key_version`, and a `service_role`-only `rotate_profiles_pii_key_version(p_target_key_version, p_dry_run, p_batch_limit)` RPC MUST support both non-mutating dry-run verification and batched live re-encryption without altering `email_blind_index` or `qr_token`.

#### Scenario: Dry-run and live PII key rotation from key_version 1 to 2 preserves profile access and blind index
- **WHEN** Vault contains `myccs_pii_encryption_key` (v1) and `myccs_pii_encryption_key_v2` (v2), `service_role` calls `rotate_profiles_pii_key_version(2, true, 500)` and then `rotate_profiles_pii_key_version(2, false, 500)`
- **THEN** the dry run reports `candidateCount > 0`, `verifiedCount = candidateCount`, and `rotatedCount = 0` without modifying `public.profiles`, the live run updates `key_version` to `2` while keeping `email_blind_index` and `qr_token` unchanged, and `get_my_profile()`, `list_admin_profiles()`, and `promote_faculty_by_email()` all decrypt the rotated profile accurately

#### Scenario: Non-service callers and missing target Vault secrets fail closed
- **WHEN** an `anon` or `authenticated` caller invokes `rotate_profiles_pii_key_version`, OR `service_role` requests `key_version = 99` when `myccs_pii_encryption_key_v99` is absent in Vault
- **THEN** PostgreSQL rejects the request with privilege error `42501` without falling back to the v1 key or mutating any row

### Requirement: Real Newman API Suite Execution in CI (`CI/CD Spec §3`)
Phase 3 of `.github/workflows/ci.yml` MUST replace the Newman echo stub with a real runner (`scripts/run-newman-suite.mjs`) that validates all `tests/api/*.postman_collection.json` files (Postman v2.1 schema, assertion coverage, zero hardcoded secrets) and executes real Newman runs with JUnit XML and HTML reports in `./reports/newman/` (against live/local Supabase when configured, or against a deterministic local HTTP contract harness in secretless PR CI).

#### Scenario: Newman suite executes without echo stubs in secretless CI and live-env modes
- **WHEN** `node scripts/run-newman-suite.mjs` runs in CI without live Supabase credentials, or with `NEWMAN_ENV_FILE` / live `SUPABASE_URL` credentials provided
- **THEN** all 5 `tests/api/*.postman_collection.json` collections pass structural and secret-hygiene validation, Newman executes real HTTP contract checks emitting JUnit XML in `./reports/newman/`, and any schema/assertion/HTTP regression exits non-zero

### Requirement: EAS Build Profiles, Cloudflare Pages, and Post-Merge Phase 4/5 CD Wiring (`CI/CD Spec §3–4`, `ADR-009`)
The repository MUST provide `eas.json` (`development`, `preview`, `production` profiles aligned with `app.json`) and wire real, secret-guarded commands in `.github/workflows/ci.yml` for Phase 4 EAS Build (`push` to `develop`/`main`) and Phase 5 Production Deploy (`push` to `main` only: Cloudflare Pages `web-admin/` deploy + Supabase migrations and Edge Functions), with zero placeholder echo stubs and zero pre-merge `pull_request` deploys.

#### Scenario: CI workflow enforces strict PR-vs-push separation and zero placeholder stubs
- **WHEN** `.github/workflows/ci.yml`, `eas.json`, `web-admin/wrangler.jsonc`, and `scripts/branch-protection-body.json` are audited
- **THEN** `.github/workflows/ci.yml` contains zero placeholder echo stubs, Phases 4–5 execute strictly on `github.event_name == 'push'` (`Phase 5` strictly on `refs/heads/main`), `eas.json` defines valid `development`/`preview`/`production` profiles, and required branch-protection check names match CI job names 1:1

### Requirement: Automated RA 10173 Security Audit and Optional Staging Playwright Smoke Check (`SAB §8`, `FR-ATT`, `FR-CERT`)
The repository MUST provide a deterministic `scripts/verify/security-release-audit.mjs` verifier covering RLS/`FORCE RLS`/`GRANT` hygiene across all migrations, RA 10173 PII isolation, `web-admin/` isolation, and multi-version AEAD key-rotation dry run, plus an optional staging-backed Playwright smoke spec (`tests/e2e/web-admin-staging-smoke.spec.ts`) gated on `STAGING_WEB_ADMIN_URL`.

#### Scenario: Security and release audit verifies all RA 10173 and deployment invariants
- **WHEN** `node scripts/verify/security-release-audit.mjs` and `npm test` execute
- **THEN** every `public` table migration passes RLS + `FORCE RLS` + explicit `GRANT` checks, AEAD key-rotation dry runs (`v1 -> v2`) pass across `shared/identity-crypto.ts` and `gmetrix-crypto.ts`, end-to-end offline QR sync and GMetrix CSV -> deep link -> My Keys integration flows pass, and `tests/e2e/web-admin-staging-smoke.spec.ts` skips cleanly when `STAGING_WEB_ADMIN_URL` is unset or validates live security headers and login routing when set

### Requirement: Single Active Session Per User (`FR-AUTH`, `SAB §8`)
The system MUST enforce at most one active authenticated session per user across devices on Supabase Free Tier via `public.user_active_sessions` binding each session to the JWT `session_id` claim, checked inside `is_active_profile()`, `current_user_role()`, `get_my_profile()`, and Edge Function auth, paired with `auth.signOut({ scope: 'others' })` on every new claim.

#### Scenario: Signing in on a second device immediately revokes the prior device session
- **WHEN** a user signed in on Device A signs in on Device B (completing TOTP 2FA first if enrolled) and claims `public.user_active_sessions`
- **THEN** Device B becomes the sole active session, Device A's refresh tokens are revoked via `signOut({ scope: 'others' })`, and Device A's existing access JWT is immediately rejected (`42501` / `session_revoked`) by `get_my_profile()`, `validate_active_session()`, and RLS policies before JWT expiration

### Requirement: Free-Tier TOTP 2FA (`FR-AUTH`, `SAB §8`)
The system MUST provide optional TOTP App Authenticator 2FA (`auth.mfa.totp`, free on all Supabase plans) that blocks `aal1` session claiming and data access whenever a verified TOTP factor is enrolled.

#### Scenario: Verified TOTP 2FA prevents password-only session takeover and enforces aal2
- **WHEN** an account has a verified TOTP factor enrolled and an attacker signs in with password only (`aal1`)
- **THEN** the client requires a 6-digit TOTP verification challenge before claiming the active session, PostgreSQL rejects `aal1` calls to `claim_active_session()`, `get_my_profile()`, and RLS-protected tables with `42501`, and only a verified `aal2` session succeeds

