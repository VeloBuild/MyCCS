# Proposal

## Why

A post-merge (`SCRUM-18` / `6ba6bfb`) security and Dependabot audit of `develop` uncovered one High-severity MFA/session/key-rotation bypass in `public.update_my_full_name()`, two client query-cache persistence gaps that leave User A's cached records in `AsyncStorage` after server-side revocation or during sign-out cleanup, three Medium-severity CI/CD secret-exposure and mutable-reference risks in `.github/workflows/ci.yml`, and three open npm Dependabot alerts (`terser`, `minimatch`, `glob`). Remediating these defects before the `develop` -> `main` `v1.0.0` release cutover closes all confirmed trust-boundary violations across `spec-08-qa-security-release` (`SCRUM-17`) and `spec-09-client-query-cache` (`SCRUM-18`).

## What Changes

- **Harden `public.update_my_full_name(text)` (`supabase/migrations/`)**: Enforce `is_current_session_mfa_satisfied()` and `is_current_session_active()` before mutating `full_name_enc` or returning decrypted PII/QR fields, and resolve the encryption key via `get_pii_encryption_key_for_version(key_version)` instead of hardcoding v1 (`myccs_pii_encryption_key`).
- **Close client query-cache revocation and wipe-race leaks (`src/lib/queryClient.ts`, `src/services/auth.ts`, `src/screens/AuthIdentityScreen.tsx`)**: Wipe persisted `MYCCS_QUERY_CACHE` whenever `restoreAuthenticatedSession()` finds a genuinely missing session (`!error && !session`), revoked session, or confirmed non-retryable auth/refresh-token error, or detects an account switch (while preserving persisted cache on retryable offline fetch errors), and block `asyncStoragePersister.persistClient()` whenever `clearingPersistedCache` is active while cancelling in-flight queries and re-clearing memory after `removeClient()`.
- **Scope CI secrets and pin workflow supply chain (`.github/workflows/ci.yml`, `package.json`)**: Remove `EXPO_TOKEN` from workflow-level `env:` (scoping it strictly to the `push`-only Phase 4 `build` job), withhold `NEWMAN_ENV_FILE` on `pull_request` so PR runs use `synthetic-contract-smoke`, declare top-level `permissions: { contents: read }`, and pin third-party actions (`snyk/actions/node`) to 40-char commit SHAs and CI CLI tools (`newman`, `wrangler`) to lockfile-pinned `devDependencies`.
- **Resolve open Dependabot alerts and review PRs (`package.json`, `package-lock.json`)**: Land Dependabot security PR #85 (`minimatch` `11.0.10`, `terser` `5.51.4`) to close alerts #66 and #67, evaluate `glob` alert #63 (`13.0.7` -> `14.0.6` or upstream override update), and process the remaining passing Dependabot PRs (#80-#84) via `coderabbit-pr-gate`.

### Out of Scope (MVP Cutline — `docs/jira/PRD_MyCCS.md`)

- Adding end-to-end encryption on `AsyncStorage` query payloads (already scoped out in `spec-09`; sensitive PII families remain excluded from dehydration via `SENSITIVE_QUERY_KEY_PREFIXES`, and device-local event caching relies on strict sign-out/revocation wipes).
- Modifying non-vulnerable features, adding new mobile screens, or deploying to production/TestFlight/Cloudflare Pages.
- Unrelated major dependency bumps with failing CI checks (PRs #71, #72, #73) or unreviewed major bumps (#70, #74) unless explicitly approved separately.

## Capabilities

### New Capabilities

- `client-cache-isolation`: Guarantees persisted TanStack Query cache isolation across server-side session revocation, account switching, and concurrent in-flight callbacks during wipe.
- `ci-supply-chain-security`: Enforces least-privilege secret scoping, immutable supply-chain pinning in CI/CD workflows, and timely resolution of open Dependabot security advisories.

### Modified Capabilities

- `auth-identity`: Profile name updates via `update_my_full_name` MUST enforce active-session and `aal2` TOTP MFA checks plus `key_version`-aware encryption/decryption, and mobile session restoration MUST clear persisted client caches on missing, revoked, or non-retryable invalid sessions and account switches while preserving persisted cache on retryable offline fetch errors.

## Impact

- **Database**: New Supabase SQL migration replacing `public.update_my_full_name(text)`.
- **Mobile Client**: `src/lib/queryClient.ts`, `src/services/auth.ts`, `src/screens/AuthIdentityScreen.tsx`, plus unit tests in `tests/unit/`.
- **CI/CD & Dependencies**: `.github/workflows/ci.yml`, `package.json`, `package-lock.json`, and open GitHub Dependabot PRs.
- **Verification**: `scripts/verify/security-release-audit.mjs`, Jest unit tests (`auth-signout-cache`, `query-client-cache`), Supabase SQL / Newman API tests for `update_my_full_name` MFA/revocation rejection and key rotation, and CI workflow dry-run checks.
