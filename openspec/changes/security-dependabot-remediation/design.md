# Design

## Context

See `proposal.md` for motivation and scope. On `origin/develop` (`6ba6bfb`), three distinct trust-boundary gaps remain open:
1. Database RPC `public.update_my_full_name(text)` (`supabase/migrations/20261205000001_spec09_update_full_name.sql`) runs as `SECURITY DEFINER` without calling `is_current_session_mfa_satisfied()` or `is_current_session_active()`, and hardcodes the v1 PII key (`get_identity_secret('myccs_pii_encryption_key')`).
2. Client query cache persistence (`src/lib/queryClient.ts`, `src/services/auth.ts`, `src/screens/AuthIdentityScreen.tsx`) hydrates `MYCCS_QUERY_CACHE` before auth verification and only clears it on explicit `signOut`, Realtime revocation, or `isSessionRevokedError()` — missing server-revoked `session: null` / refresh-token errors on startup, account switches, and callbacks resolving while `clearPersistedQueryCache()` awaits storage deletion.
3. CI/CD workflow (`.github/workflows/ci.yml`) exposes `EXPO_TOKEN` at workflow root, passes `NEWMAN_ENV_FILE` to `pull_request` runs, omits top-level `permissions`, and relies on mutable refs (`snyk/actions/node@master`, global `npm install -g newman`, `npx --yes wrangler@4`), alongside three open Dependabot alerts (`terser`, `minimatch`, `glob`).

## Surfaces Touched

- **Database**: `supabase/migrations/<timestamp>_harden_update_my_full_name.sql`
- **Mobile Client**: `src/lib/queryClient.ts`, `src/services/auth.ts`, `src/screens/AuthIdentityScreen.tsx`
- **CI/CD & Dependencies**: `.github/workflows/ci.yml`, `package.json`, `package-lock.json`, `web-admin/package.json` (only if `wrangler` devDependency added there or root)
- **Tests & Audit**: `tests/unit/auth-signout-cache.test.ts`, `tests/unit/query-client-cache.test.ts`, `tests/api/*` (or Supabase SQL verification), `scripts/verify/security-release-audit.mjs`

*(No changes to `shared/` or `supabase/functions/`.)*

## Goals / Non-Goals

**Goals:**
- Enforce MFA `aal2`, active single-session checks, and `key_version`-aware encryption/decryption in `public.update_my_full_name(text)`.
- Ensure zero stale user data remains in memory or `AsyncStorage` across startup revocation/errors, account switches, and mid-wipe async callbacks.
- Eliminate secret exposure on `pull_request` CI jobs, pin mutable CI supply-chain references, and close the 3 open Dependabot alerts.

**Non-Goals:**
- Encrypting `AsyncStorage` payloads at rest (already excluded by `spec-09` design; sensitive PII families stay excluded via `SENSITIVE_QUERY_KEY_PREFIXES`).
- Merging red or unreviewed major Dependabot PRs (#70-#74).

## Decisions

1. **Additive SQL migration for `update_my_full_name` instead of editing `20261205000001`**
   - *Choice*: Add a new forward migration with `CREATE OR REPLACE FUNCTION public.update_my_full_name(p_full_name text)` preserving `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated;`.
   - *Rationale*: `20261205000001` is already merged to `develop`; an additive migration safely updates staged/production databases without migration-history drift.
   - *Implementation*: Select `key_version` first (`FOR UPDATE` or single-query update after resolving `v_key_version`), enforce `is_current_session_mfa_satisfied()` and `is_current_session_active()` right after `v_uid IS NULL`, and resolve `v_pii_key := public.get_pii_encryption_key_for_version(v_key_version)`.

2. **Startup + account-switch wipe + full-window wipe guard in `queryClient.ts` & `auth.ts`**
   - *Choice*: Clear persisted cache in `restoreAuthenticatedSession()` on genuinely missing sessions (`!error && !data.session`), confirmed invalid/expired refresh or JWT auth errors, and revoked sessions, while preserving persisted cache on retryable/transient offline fetch errors (and preserving the mounted workspace on foreground `AppState` resume). Serialize `ensureQueryCacheForAccount()` transitions with a monotonic sequence check and an `isStillCurrent` session verification immediately before clearing or writing ownership (aborting `restoreAuthenticatedSession()` with `{ session: null, profile: null }` if session revalidation fails or switches accounts, without altering the newer account's cache). Read in-memory queries after the storage check in `ensureQueryCacheForAccount()`, and guard `asyncStoragePersister.persistClient()` on `if (clearingCache || clearingPersistedCache)` while cancelling queries (`await queryClient.cancelQueries()`) and running a final `queryClient.clear()` after `removeClient()`.
   - *Alternative considered*: Keying `AsyncStorage` per `profileId`. *Rejected*: Requires knowing `profileId` synchronously before `PersistQueryClientProvider` mounts and still leaves previous users' keys on disk.

3. **CI secret scoping & supply-chain pinning in `.github/workflows/ci.yml`**
   - *Choice*: Remove `EXPO_TOKEN` from root `env:` and attach it only to `expo/expo-github-action` + `Run EAS Build` in the `push`-only `build` job. Conditionalize `NEWMAN_ENV_FILE`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` so `pull_request` runs `scripts/run-newman-suite.mjs` in built-in secret-free `synthetic-contract-smoke` mode, while `push` passes staging secrets. Add root `permissions: { contents: read }`. Pin `snyk/actions/node` and `expo/expo-github-action` by 40-char commit SHA, pin `wrangler@4.171.1` in root `devDependencies` (`npx --no-install wrangler`), and pin exact immutable versions `newman@6.2.3` + `newman-reporter-htmlextra@1.23.1` in the `newman` CI step rather than root `package.json` (adding `newman` to root `devDependencies` pulls in `postman-collection -> @faker-js/faker@5.5.3`, an unfixable HIGH vulnerability that fails `Phase 2 · Snyk SCA`).
   - *Alternative considered*: Putting `newman` in root `devDependencies`. *Rejected*: Fails Snyk `--severity-threshold=high` due to unfixable `@faker-js/faker@5.5.3` inside `postman-collection`.

4. **Dependabot remediation strategy**
   - *Choice*: Merge PR #85 (`minimatch` `11.0.10`, `terser` `5.51.4`) to close alerts #66 and #67, and check if `glob@14.0.6` can be adopted safely via `devDependencies`/`overrides` (or confirm whether Jest/`test-exclude`/`expo-mcp` break on `glob@14` before updating `package.json`). Verify `terser` `5.51.3+` sourcemap `includeSources` behavior does not affect Metro/Vite builds.

## Risks / Trade-offs

- **[Risk] Wiping cache on retryable offline refresh errors discards offline data when an access token expires without connectivity** → *Mitigation*: Classify errors via `isRetryableAuthError()` before clearing cache in both `restoreAuthenticatedSession()` and foreground `AppState` resume. On foreground `AppState` resume, retryable network/fetch errors (`AuthRetryableFetchError`, status `0`/`408`/`429`/`5xx`, offline fetch failures) return early, preserving both the mounted authenticated workspace and the persisted cache. On cold startup (`restoreAuthenticatedSession()`), retryable errors preserve the persisted cache (without claiming the unmounted workspace renders while `getSession()` fails), whereas confirmed invalid tokens, revoked sessions, and genuinely missing sessions (`!error && !session`) always wipe.
- **[Risk] `glob` major bump (`13.0.7` -> `14.0.6`) may alter CLI/API exports for `expo` or `jest` transitive consumers** → *Mitigation*: Test `npm test`, `npm run lint`/`typecheck`, and `expo export` after updating `overrides` before committing.
- **[Risk] `snyk/actions/node` SHA pinning requires verifying the exact commit SHA on GitHub** → *Mitigation*: Resolve the SHA directly via `gh api` during implementation.
