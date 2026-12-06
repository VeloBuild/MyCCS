# Design

## Context

`App.tsx` renders two screens inside `AppPreferencesProvider`; all data flows through hand-rolled `useState`/`useEffect` loops in `src/hooks/*` guarded by request-ID refs (the source of BUG-019/022/025/028/029). `src/services/*.ts` are already clean async wrappers over supabase-js. Session lives in SecureStore (2048-byte-chunked, BUG-012); spec-06's offline attendance queue is a separate SQLite write path that must not be disturbed. See proposal.md — Why for motivation.

## Goals / Non-Goals

**Goals:**
- One proven cache/query layer replacing per-hook manual race guards
- Instant cached renders + background revalidation (SWR), persisted across cold starts
- Mandatory cache wipe on sign-out/account switch
- Zero server-side changes; reads keep flowing through existing RLS paths

**Non-Goals:**
- Realtime/push invalidation (SWR convergence is the accepted freshness contract)
- New offline mutation queue (spec-06 SQLite scan queue unchanged)
- `web-admin/`, `shared/`, `supabase/` changes of any kind
- Global state store (Zustand/Redux) — query cache is the only added store

## Decisions

1. **TanStack Query v5 + AsyncStorage persister** over MMKV-persister or hand-rolled cache. AsyncStorage is the Expo-boring pick (pure JS, works on Expo Go/web via localStorage fallback, no config plugin); MMKV adds a native module for a speed gain irrelevant at campus-data scale. Hand-rolled was rejected: TanStack already solved dedupe, retry, races, GC, rehydration.
2. **Provider topology**: `PersistQueryClientProvider` wraps the app *inside* `AppPreferencesProvider` in `App.tsx`. One module-level `QueryClient` exported from new `src/lib/queryClient.ts` so the auth service can call `queryClient.clear()` imperatively without prop drilling. `AuthIdentityScreen`/`MyCcsHubScreen` sit under the provider, so hooks work on both screens.
3. **Persistence config**: `maxAge = 24h` (aligned with `gcTime`), `debounceMs = 1000`, `buster = 'client-query-cache-v1'`. Buster bump on any cached-shape change discards old persisted JSON instead of rehydrating incompatible shapes. `PersisterOptions` wrapped in try/catch — a corrupt persisted payload degrades to a cold fetch, never a crash.
4. **Query defaults** (in `src/lib/queryClient.ts`): `staleTime: 30_000`, `gcTime: 24h`, `retry: 2` (exponential backoff), `networkMode: 'offlineFirst'` (render cache first, attempt fetch), `refetchOnWindowFocus: true` (matters on Expo web). Explicit-refresh gestures use `refetchQueries`/`invalidateQueries` to bypass `staleTime` (spec: Pull-to-refresh scenario).
5. **Query-key convention**: `['dept-info']`, `['orgs', orgId]`, `['org-posts', orgId]`, `['announcements']`, `['events', profileId]`, `['cert-keys', profileId]`, `['forms', formScope]`. User-scoped reads embed `profileId` so a rehydrated cache can never render account A's rows under account B even for the instant before sign-out clearing runs.
6. **Sign-out invalidation**: `signOut()` in `src/services/auth.ts` calls `queryClient.clear()` + `persistQueryClientRemove(persister)` before/alongside the existing SecureStore session wipe, including the offline/5xx failure paths (BUG-017 precedent: sign-out must not depend on network success).
7. **Migration mechanics**: service functions are reused verbatim as `queryFn`s — no service rewrite. `src/hooks/*` convert their read state to `useQuery`; manual `reqIdRef`/`mutationEpochRef` guards are deleted where the query layer now covers them (load/refresh races; mutation-in-flight locks that protect editor UX stay). `MyCcsHubScreen` screen-level reads (announcements, dept/org feed) migrate; component-local edit/draft state stays as-is per the "persist half-finished form state" UX rule.
8. **Surfaces touched**: root mobile only — `App.tsx`, `src/lib/queryClient.ts` (new), `src/lib/supabase.ts` (no change), `src/services/{auth,deptOrg,certifications,events,forms}.ts` (read paths), `src/hooks/*`, `src/screens/MyCcsHubScreen.tsx`, `tests/unit/*`. **No `web-admin/`, no `shared/`, no `supabase/migrations/`, no `supabase/functions/`.**
9. **DB surface**: **none.** No new tables; therefore no RLS policies, explicit `GRANT`s, or encryption/blind-index rules apply. The cache stores only RLS-filtered results the device already received post-auth (device-local, same threat model as the spec-06 SQLite roster cache).

## Risks / Trade-offs

- [Cached certification keys go stale after a faculty CSV import until SWR converges] → Accepted per the user's stale-while-revalidate-everywhere decision; push deep links and explicit refresh invalidate the key on open. Upgrade path: Realtime subscription on affected tables (shortcut: SWR-only invalidation; add Realtime when users report staleness beyond seconds).
- [Persisted cache grows large on long sessions] → `gcTime` 24h + `maxAge` 24h bound it; existing `.limit(100)` announcement caps kept. Upgrade path: persister size cap if storage warnings appear.
- [Corrupt/incompatible persisted JSON after app upgrade] → `buster` version + try/catch rehydration fallback to cold fetch.
- [Coverage thresholds (80/75/80/80) at risk while deleting hook code] → New tests target rehydration, sign-out clear, single-flight, and migrated hooks; deleted guards remove untestable ref-juggling code.
- [AsyncStorage single JSON blob rewrite per persisted change] → `debounceMs = 1000` coalesces; campus-data scale keeps payloads small.

## Migration Plan

Single feature-additive PR on `SCRUM-18` branch: provider + queryClient first (no behavior change), then hook-by-hook migration in the same PR, sign-out clear, tests. Rollback = revert PR; the persisted cache is disposable (rehydrated client discards unknown busters), so no data migration exists or is needed.

## Open Questions

None — staleness contract (SWR everywhere) and topology (client-side only) were settled with the user before this proposal.
