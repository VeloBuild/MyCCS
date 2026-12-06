# Proposal

## Why

Mobile screens on campus WiFi hang on spinners whenever the network is slow, and every screen navigation refetches data the app just loaded. The Sprint 4 UX hard targets (`AGENTS.md`: Android cold start <5 s, "keep already-loaded content visible on weak/lost connections") and the PRD offline posture demand a device-side cache. A second driver is defect cost: BUG-019, BUG-022, BUG-25, BUG-028 and BUG-029 in `openspec/ROADMAP.md` are all hand-rolled request-guard races (`reqIdRef`, `mutationEpochRef`, stale-refresh overwrites) that a proven cache/query library eliminates as a class. Tracked as **SCRUM-18**; adds roadmap item **`spec-09-client-query-cache`** to `openspec/ROADMAP.md` (post-MVP hardening slice; all of spec-01…07 are implemented).

## What Changes

- Add **TanStack Query v5** (`@tanstack/react-query`) as the client data layer with stale-while-revalidate semantics: render cached data instantly, refetch in background on mount/focus.
- Add **persisted cache** (`@tanstack/query-async-storage-persister` + `@react-native-async-storage/async-storage`) so reads survive cold starts — the campus-WiFi pain case.
- Wrap `App.tsx` in `PersistQueryClientProvider` (inside the existing `AppPreferencesProvider`); add a single shared `QueryClient` with SWR defaults (bounded `staleTime`, retry w/ backoff, `gcTime`).
- Migrate mobile **read paths** (`src/services/deptOrg.ts`, `certifications.ts`, `events.ts`, `forms.ts` reads consumed by `src/hooks/*` and `src/screens/MyCcsHubScreen.tsx`) to `useQuery`/`useMutation`, replacing manual request-ID race guards.
- Clear the persisted cache on **every sign-out / account switch** (`queryClient.clear()`) — shared-device protection so the next user never sees the previous user's cached keys, events, or profile data.
- Add roadmap item `spec-09-client-query-cache` to `openspec/ROADMAP.md` and create Jira ticket **SCRUM-18**.

**Out of scope (MVP cutline, `docs/jira/PRD_MyCCS.md`):** no server-side/Redis cache (Supabase Postgres stays the only server cache tier — a phone cannot talk to Redis and Supabase does not host it); no Realtime/push cache invalidation (SWR background refetch convergence is the accepted freshness contract); no new offline **mutation** queue (attendance scans keep the existing spec-06 SQLite queue); no `web-admin/` changes; no `supabase/` changes (no migrations, functions, or RLS edits — zero DB surface).

## Capabilities

### New Capabilities

- `client-query-cache`: Device-side cached data layer for the mobile app — stale-while-revalidate reads persisted across cold starts, race-free background refetch, and mandatory cache invalidation on sign-out.

### Modified Capabilities

<!-- None: existing capability requirements are unchanged. The events/offline-qr
     SQLite scan queue and all Supabase contracts keep their current specs. -->

## Impact

- **Code (root mobile only):** `App.tsx`, `src/lib/queryClient.ts` (new), `src/hooks/*`, `src/services/{deptOrg,certifications,events,forms}.ts` (read paths), `src/services/auth.ts` (sign-out cache clear), `src/screens/MyCcsHubScreen.tsx`.
- **Dependencies (added):** `@tanstack/react-query`, `@tanstack/query-async-storage-persister`, `@react-native-async-storage/async-storage`.
- **Untouched:** `web-admin/`, `shared/` contracts, `supabase/` (migrations, Edge Functions, RLS), the spec-06 offline attendance SQLite queue.
- **Tests:** Jest unit tests for cache rehydration, sign-out clearing, and migrated hooks; coverage thresholds (80/75/80/80) must hold.
