# Tasks

## 1. Setup — dependencies, query client, provider

- [ ] 1.1 Install `@tanstack/react-query`, `@tanstack/query-async-storage-persister`, `@react-native-async-storage/async-storage`; verify `npx tsc --noEmit` passes with the new types
- [ ] 1.2 Create `src/lib/queryClient.ts`: module-level `QueryClient` with SWR defaults (design Decisions 3–4) + AsyncStorage persister (`maxAge` 24 h, `debounceMs` 1000, `buster: 'client-query-cache-v1'`, corrupt-payload try/catch); verify with a Jest test that a persisted payload rehydrates into a fresh client and an unknown `buster`/corrupt JSON degrades to a cold fetch (spec: Cache persists across app restarts)
- [ ] 1.3 Wrap `App.tsx` in `PersistQueryClientProvider` inside the existing `AppPreferencesProvider`; verify the existing `tests/unit/App.test.tsx` render test still passes unchanged
- [ ] 1.4 Create Jira ticket **SCRUM-18** and add roadmap item `spec-09-client-query-cache` (unchecked) to `openspec/ROADMAP.md` Milestone 4 area; verify the proposal's SCRUM/spec-09 references resolve to real entries

## 2. Sign-out cache invalidation (security gate)

- [ ] 2.1 In `src/services/auth.ts` `signOut()`, call `queryClient.clear()` + persister removal alongside the existing session wipe, on success and failure paths (network-independent, BUG-017 precedent); verify with a Jest test that sign-out clears all cached queries and the persisted store even when the Supabase sign-out call rejects (spec: Sign-out invalidates all cached user data, both scenarios)

## 3. Hook migration — read paths to useQuery

- [ ] 3.1 Migrate dept/org reads in `src/services/deptOrg.ts` consumers (dept info, orgs, org posts, announcements — keep `.limit(100)`) to `useQuery` with keys per design Decision 5; delete superseded request-ID race guards; verify with a Jest test for single-flight coalescing of two rapid triggers and cached-first render (spec: Cached reads render immediately, Single-flight concurrent fetches)
- [ ] 3.2 Migrate certification-keys/notifications reads in `src/hooks/useKeysAndAlerts.ts` to `useQuery` keyed `['cert-keys', profileId]` (deep-link open still triggers invalidation/refetch); verify with a Jest test that the deep-link path refetches a stale key and renders cached content during the refetch (spec: Stale-while-revalidate freshness, Pull-to-refresh scenario)
- [ ] 3.3 Migrate events/attendance-view reads in `src/hooks/useEventsAndAttendance.ts` to `useQuery` keyed `['events', profileId]` — **do not touch** `offlineAttendanceDb.ts` / `offlineAttendanceSync.ts` / the SQLite scan queue; verify with a Jest test that the offline SQLite queue still enqueues/syncs while the events read serves from cache (spec: Refetch failure keeps cached content)
- [ ] 3.4 Migrate form reads in `src/hooks/useOrgMembershipForms.ts` / `src/hooks/useEventEvaluationForms.ts` to `useQuery` (mutation/optimistic-revision checks stay; component-local form drafts stay); verify with a Jest test that a failed background form refetch keeps rendered forms visible with a retry affordance (spec: Refetch failure keeps cached content)

## 4. Integration verification

- [ ] 4.1 Run `bash .agents/skills/myccs-workflow/scripts/gates.sh` (`tsc --noEmit` + `npm test -- --ci` with 80/75/80/80 coverage thresholds); verify all green
- [ ] 4.2 Verify zero out-of-scope diffs: `git status` shows changes only under `App.tsx`, `src/**`, `tests/**`, `openspec/`, `package.json`/lockfile — nothing under `web-admin/`, `shared/`, `supabase/`
- [ ] 4.3 On-device smoke (single `agent-device` command session per AGENTS.md): sign in, load Keys/Events, force-close + relaunch offline to confirm cached render, sign out and sign in as a second account to confirm no first-account data renders; verify via `agent-device snapshot -i`/screenshot evidence, then `agent-device close`

## Workflow follow-up

- Open the `SCRUM-18` branch (`feat/SCRUM-18-client-query-cache`), run `gh-ship.sh develop`, and transition the Jira ticket to "In Review" per `myccs-workflow`.
- After review/approval: check off `spec-09-client-query-cache` in `openspec/ROADMAP.md`, run `graphify update .`, and archive the change.
