# Tasks

## 1. Database Profile RPC Hardening

- [x] 1.1 Create forward SQL migration replacing `public.update_my_full_name(p_full_name text)` to enforce `is_current_session_mfa_satisfied()` and `is_current_session_active()` right after `v_uid IS NULL`, resolve the encryption key via `public.get_pii_encryption_key_for_version(v_key_version)`, and preserve `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated;` — verify `supabase db reset` (or migration check) and `node scripts/verify/security-release-audit.mjs` pass.
- [ ] 1.2 Add execution-level behavioral verification (Supabase SQL / Newman API assertions under `tests/api/`) confirming `update_my_full_name` rejects `aal1` MFA-pending tokens and displaced single-session tokens with `42501` without modifying `full_name_enc`, and succeeds for rotated `key_version >= 2` profiles (static migration & audit-script contract checks live in `tests/unit/update-full-name-migration.test.ts`).

## 2. Client Query Cache Revocation & Wipe-Race Isolation

- [x] 2.1 Update `clearPersistedQueryCache()` and `asyncStoragePersister.persistClient()` in `src/lib/queryClient.ts` to skip persistence whenever `clearingCache || clearingPersistedCache`, call `await queryClient.cancelQueries()` before clearing, and run a final `queryClient.clear()` after `basePersister.removeClient()` settles — verify with a new regression test in `tests/unit/query-client-cache.test.ts` simulating an in-flight `setQueryData` callback during async wipe.
- [x] 2.2 Update `restoreAuthenticatedSession()` in `src/services/auth.ts` and sign-in/OTP/MFA account-transition handling in `src/screens/AuthIdentityScreen.tsx` (or `src/services/auth.ts`) to call `await clearPersistedQueryCache()` on missing session (`!data.session`), refresh-token/auth errors, and account switches — verify with unit tests in `tests/unit/auth-signout-cache.test.ts` covering displaced `session: null`, refresh errors, and User A -> User B transitions.

## 3. CI/CD Secret Scoping & Supply-Chain Pinning

- [x] 3.1 Update `.github/workflows/ci.yml` to add top-level `permissions: { contents: read }`, remove `EXPO_TOKEN` from workflow-level `env:` (moving it exclusively to the `push`-only `build` job), and withhold `NEWMAN_ENV_FILE` on `pull_request` so `newman` executes in secret-free `synthetic-contract-smoke` mode — verify `node scripts/verify/security-release-audit.mjs` and workflow YAML validation pass.
- [x] 3.2 Pin `snyk/actions/node` and `expo/expo-github-action` in `.github/workflows/ci.yml` to resolved 40-character commit SHAs, replace floating `npx --yes wrangler@4` with lockfile-pinned `wrangler@4.171.1` invoked via `npx --no-install wrangler`, and pin exact immutable `newman@6.2.3` + `newman-reporter-htmlextra@1.23.1` in CI (keeping `newman`'s unfixable `@faker-js/faker` HIGH CVE out of root Snyk SCA) — verify lockfile integrity and `security-release-audit.mjs` pass.

## 4. Dependabot Alert & PR Remediation

- [ ] 4.1 Local lockfile overrides applied (`terser@5.51.4`, `minimatch@11.0.10`, `glob@14.0.8` verified in `package-lock.json`); remaining remote step: merge this remediation PR (or PR #85 via `coderabbit-pr-gate`) into `develop` and confirm `gh api repos/VeloBuild/MyCCS/dependabot/alerts?state=open` shows alerts #63, #66, #67 closed.
- [ ] 4.2 Review and process passing non-major Dependabot PRs (#80-#84) via `coderabbit-pr-gate`, and record triage dispositions for #70-#74 — verify `gh pr list --author "dependabot[bot]" --state open` matches expected state.

## 5. End-to-End Verification

- [x] 5.1 Run full `npm test` (25/25 suites, 368/368 tests), `npx --no-install tsc --noEmit`, `node scripts/verify/security-release-audit.mjs` (23/23), and `node scripts/run-newman-suite.mjs` (`synthetic-contract-smoke`) across the worktree — verify all suites pass with zero regressions.
