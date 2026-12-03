# Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)

- **Jira Reference:** `SCRUM-15`
- **Roadmap Spec:** `spec-06-events-and-offline-qr` (`openspec/ROADMAP.md`)
- **Related Specs:** [proposal.md](./proposal.md), [specs/events-and-offline-qr/spec.md](./specs/events-and-offline-qr/spec.md)
- **Authoritative Architecture:** `docs/jira/Software_Architecture_Baseline.md` (§5, §6, §7.1, §8, `ADR-004`, `ADR-006`, `ADR-007`), `DESIGN.md`

## Context

`spec-01` created encrypted `public.profiles` with permanent opaque QR tokens (`v1.<profile_id>.<24hex>` signed with Vault secret `myccs_qr_hmac_secret`). `spec-02` established `public.organizations`, `public.org_memberships`, and anti-recursion RBAC helpers (`is_active_profile()`, `is_admin()`, `is_org_officer(uuid)`). `spec-04` established `org-media` WebP EXIF-stripped image uploads (`compress-image`, already supporting `kind = 'flyer'`) and `MyCcsHubScreen`. `spec-05` established `_shared/edge-auth.ts`, `_shared/gmetrix-crypto.ts`, `get_pii_encryption_key_for_version()`, and the hook-based hub pattern (`useKeysAndAlerts`). `spec-06-events-and-offline-qr` builds the Milestone 3 event management and offline-first permanent QR attendance slice (see `proposal.md` - Why).

## Goals / Non-Goals

**Goals:**
- Keep one source of truth for event DTOs, Zoom/Meet/Teams URL validation, clock-offset calculation, window classification, cooldown suppression, local scan state transitions, multi-officer reconciliation, and auto-checkout in `shared/events.ts` and `shared/attendance-engine.ts`.
- Never ship `myccs_qr_hmac_secret`, raw `qr_token` rosters, `student_id`, or `email` to officer devices: pre-event bootstrap serves decrypted `displayName` + event-scoped `SHA-256(event_id || ':' || qr_token)` digests only, and server sync re-verifies every scanned QR token cryptographically against `myccs_qr_hmac_secret` and active `profiles`.
- Guarantee idempotent, order-independent reconciliation across multiple offline officer devices via `client_scan_id` primary keys and deterministic `(adjusted_scanned_at ASC, client_scan_id ASC)` replay inside one PostgreSQL transaction.
- Build and test the entire data, backend, SQLite queue, and sync feature layer before wiring the mobile UI.

**Non-Goals:**
- Guest passes (`g1.` tokens), `events.audience`, public web registration, kiosk links, and guest PII purge (`spec-06b-guest-passes`).
- Post-event conditional evaluation forms (`spec-07-conditional-forms-metrics`).
- Native Expo config plugins (`expo-sqlite`, `expo-camera`) and EAS build profiles (`spec-08-qa-security-release`).

## Surfaces Touched

- **`shared/`:**
  - `shared/events.ts`: Zod schemas (`EventModalitySchema`, `EventStatusSchema`, `AttendanceStatusSchema`, `CheckoutSourceSchema`, `OnlineMeetingUrlSchema`, `EventSchema`, `EventCreateInputSchema`, `EventUpdateInputSchema`, `EventRegistrationSchema`, `AttendanceRecordSchema`, `EventBootstrapResponseSchema`, `SyncAttendanceScansRequestSchema`, `SyncAttendanceScansResponseSchema`), allowed meeting-host parser (Zoom, Google Meet, MS Teams), and RBAC helpers (`canManageEvent`, `canScanEventAttendance`).
  - `shared/attendance-engine.ts`: Pure `computeClockOffsetMs`, `computeAdjustedScannedAt`, `isSuspiciousClockSkew`, `computeEventQrTokenDigest` (SHA-256 hex), `classifyCheckInStatus`, `evaluateLocalScan` (typed discriminated union state machine), `reconcileStudentScans`, and `applyAutoCheckout`.
  - `shared/dept-org.ts`: Extend `MobileHubRoute` union with `{ tab: 'events'; view: { kind: 'list' } | { kind: 'detail'; eventId: string } | { kind: 'create' } | { kind: 'edit'; eventId: string } | { kind: 'scanner'; eventId: string } }`.
  - `shared/index.ts`: Export `./events` and `./attendance-engine`.
- **`supabase/`:**
  - `supabase/migrations/20261202000001_spec06_events_and_offline_qr.sql`: Tables `events`, `event_registrations`, `attendance_scans`, `attendance_records`; indexes; RLS + `FORCE ROW LEVEL SECURITY` + explicit `GRANT`s; `SECURITY INVOKER` triggers (`guard_events_mutation`, `guard_events_flyer_url`); `authenticated` RPCs (`register_for_event`, `cancel_event_registration`, `get_event_attendance_bootstrap`, `finalize_event_auto_checkout`); `service_role`-only RPCs (`get_attendance_qr_secret`, `sync_attendance_scans_batch`, `run_attendance_auto_checkout`); optional `pg_cron` schedule block when `pg_cron` extension is installed.
  - `supabase/functions/sync-attendance-scans/{core.ts,index.ts,deno.json}`: Pure HTTP handler + Deno 2 entrypoint for `POST /functions/v1/sync-attendance-scans` reusing `../_shared/edge-auth.ts` and `../_shared/gmetrix-crypto.ts`.
  - `supabase/config.toml`: Add `[functions.sync-attendance-scans]` with `verify_jwt = false`.
  - `supabase/development/01_web_admin_placeholder_data.sql`: Seed sample dev onsite and online events for local QA.
- **Mobile App (root):**
  - `src/services/offlineAttendanceDb.ts`: `SqliteDatabaseDriver` interface matching `expo-sqlite` async API, SQLite schema migration (`local_event_cache`, `local_event_roster`, `local_attendance_scans`), transactional queue read/write/mark-synced/mark-rejected operations, and lazy `expo-sqlite` loader.
  - `src/services/events.ts`: Typed Supabase REST/RPC/Edge Function client for events CRUD, flyer upload via `compress-image` (`kind: 'flyer'`), `register_for_event`, `cancel_event_registration`, `get_event_attendance_bootstrap`, `POST /functions/v1/sync-attendance-scans`, `finalize_event_auto_checkout`, and attendance summary fetch.
  - `src/services/offlineAttendanceSync.ts`: Offline scanner session controller orchestrating pre-event SQLite cache hydration (`clock_offset_ms`, event rules, display roster), instant offline QR scan evaluation + SQLite enqueue (`client_scan_id` UUID), and idempotent reconnect batch upload.
  - `src/hooks/useEventsAndAttendance.ts`: State hook managing events, registrations, officer event mutations, and offline scanner state.
  - `src/components/EventsAndAttendanceView.tsx` & `src/components/OfficerQrScannerView.tsx`: CCS Crest events directory, event detail with registration + validated online meeting link, event create/edit composer, and offline QR scanner view with visual name flash, cooldown banner, queue badge, and sync controls.
  - `src/screens/MyCcsHubScreen.tsx`: Wire `Events` tab into `TAB_ITEMS` and hub body.
  - `package.json`: Append `tests/api/events-offline-qr-rls.sql` to `db:test`.
- **`tests/`:**
  - `tests/api/events-offline-qr-rls.sql`: Rolled-back SQL/RLS/trigger/capacity/bootstrap/reconciliation/auto-checkout verification suite.
  - `tests/api/attendance-sync.postman_collection.json`: Newman collection testing JWT, host-org RBAC, tampered QR rejection, duplicate `client_scan_id` idempotency, multi-officer reconciliation, and skew flagging.
  - `tests/unit/events-attendance-backend.test.ts`: Jest unit tests for `shared/events.ts`, `shared/attendance-engine.ts`, `sync-attendance-scans/core.ts`, migration SQL invariants, and Postman collection integrity.
  - `tests/unit/offline-attendance-sqlite.test.ts`: Jest integration tests exercising `offlineAttendanceDb.ts`, `events.ts`, and `offlineAttendanceSync.ts` against a real in-memory SQLite database (`node:sqlite`).
  - `tests/unit/mobile-events-ui.test.ts`: Jest component tests for `EventsAndAttendanceView`, `OfficerQrScannerView`, and `MyCcsHubScreen` Events tab flows.

## Database Schema, RLS, Grants & Privacy

| Table | `authenticated` GRANTs | RLS Summary | Mutation Guards |
| :--- | :--- | :--- | :--- |
| `public.events` | `SELECT, INSERT, UPDATE` (soft-delete via `deleted_at`) | Active profiles SELECT non-deleted non-draft events (`status <> 'draft'`); host org `officer` & `admin` SELECT all non-deleted org events (incl. `draft`), INSERT & UPDATE scoped to active host org (`is_org_officer(organization_id) OR is_admin()`). Online `meeting_url` masked from unregistered students via dedicated `get_event_meeting_url` / RLS-safe projection or column check (see Decision 2). | `CHECK` on `ends_at > starts_at`, modality/meeting_url invariant, window/cooldown/auto-checkout positive bounds; `SECURITY INVOKER` `guard_events_flyer_url()` verifies non-null `flyer_url` references an existing `org-media` `orgs/<org_id>/flyer/<uuid>.webp` object; `guard_events_mutation()` prevents changing `organization_id` or soft-deleting by non-host. |
| `public.event_registrations` | `SELECT, DELETE` (inserts via atomic `register_for_event` RPC to prevent capacity race) | Own rows SELECT/DELETE (`profile_id = (select auth.uid()) AND is_active_profile()`); host org `officer` & `admin` SELECT for their event. | `UNIQUE(event_id, profile_id)`; `register_for_event(p_event_id)` locks the `events` row `FOR UPDATE`, verifies `status IN ('published','ongoing')` and `deleted_at IS NULL`, checks current count `< capacity`, and inserts idempotently. |
| `public.attendance_scans` | `SELECT` only (host org `officer` & `admin`) | Host org `officer` & `admin` SELECT scans for their org's events; zero direct `INSERT`/`UPDATE`/`DELETE` for `authenticated`. | Append-only (`client_scan_id uuid PRIMARY KEY`); server-only inserts via `service_role` in `sync_attendance_scans_batch` after QR HMAC verification; stores `clock_offset_ms`, `adjusted_scanned_at`, `synced_at`, `skew_flagged`. |
| `public.attendance_records` | `SELECT` only | Own rows SELECT (`student_profile_id = (select auth.uid()) AND is_active_profile()`); host org `officer` & `admin` SELECT for their org's events; zero direct `INSERT`/`UPDATE`/`DELETE` for `authenticated`. | `UNIQUE(event_id, student_profile_id)`; materialized idempotently by `sync_attendance_scans_batch` and `run_attendance_auto_checkout`; `CHECK (checkout_source IS NULL OR checkout_source IN ('scan', 'auto'))`, `CHECK (status IN ('present', 'late', 'absent'))`, `CHECK ((checked_out_at IS NULL) = (checkout_source IS NULL))`. |

- **Privacy & Crypto Rules (`RA 10173`, `ADR-006`, `ADR-007`):**
  - `get_event_attendance_bootstrap(p_event_id)` decrypts ONLY `profiles.full_name_enc` via `get_pii_encryption_key_for_version(p.key_version)` and hashes `p_event_id::text || ':' || p.qr_token` with SHA-256 (`qrTokenDigest`). It never returns `student_id`, `email`, raw `qr_token`, or `myccs_qr_hmac_secret`.
  - `sync-attendance-scans` loads `myccs_qr_hmac_secret` via `service_role`-only `get_attendance_qr_secret()` (cached 60s, or `QR_HMAC_SECRET` env override for tests) and verifies every submitted `qrToken` using constant-time HMAC-SHA256 (`v1:<profile_id>`) AND confirms `profiles.qr_token` matches and `deleted_at IS NULL` inside `sync_attendance_scans_batch`.
  - Zero `anon` privileges on any `spec-06` table or RPC.

## Core Data Shapes

```ts
export type EventModality = 'onsite' | 'online';
export type EventStatus = 'draft' | 'published' | 'ongoing' | 'completed' | 'archived';
export type AttendanceStatus = 'present' | 'late' | 'absent';
export type CheckoutSource = 'scan' | 'auto';

export type LocalScanDecision =
  | { outcome: 'rejected_format'; reason: string }
  | { outcome: 'rejected_tampered'; profileId: string; reason: string }
  | {
      outcome: 'cooldown_suppressed';
      profileId: string;
      displayName: string | null;
      retryAfterSecs: number;
      lastAcceptedAt: string;
    }
  | {
      outcome: 'accepted_check_in';
      profileId: string;
      displayName: string | null;
      status: AttendanceStatus;
      verifiedOffline: boolean;
      adjustedScannedAt: string;
    }
  | {
      outcome: 'accepted_check_out';
      profileId: string;
      displayName: string | null;
      verifiedOffline: boolean;
      adjustedScannedAt: string;
    };
```

## Decisions

1. **Event-Scoped QR Token Digests for Offline Verification + Server HMAC Verification on Sync**
   - *Decision:* `get_event_attendance_bootstrap` returns `SHA-256(event_id || ':' || qr_token)` per student instead of shipping `myccs_qr_hmac_secret` or raw `qr_token` values to officer devices. Offline scanner checks format + cached digest; uncached well-formed tokens queue as `verifiedOffline: false`; `sync-attendance-scans` always performs authoritative HMAC + `profiles` verification server-side.
   - *Rationale:* Prevents officer device compromise from forging permanent QR tokens or replaying student QR tokens at other events, while preserving `< 200ms` offline validation and visual name display.
   - *Alternative Considered:* Shipping `myccs_qr_hmac_secret` to mobile clients — rejected as catastrophic secret exposure violating `rules.md §2`.

2. **Server-Enforced Online `meeting_url` Visibility (`list_visible_events` / Masked View or RPC)**
   - *Decision:* Keep `public.events.meeting_url` stored on `public.events` (matching SAB §6 ERD), revoke direct `SELECT (meeting_url)` for `authenticated` via column-level GRANTs on `public.events` (granting `SELECT` on all non-sensitive columns only), and expose `get_event_meeting_url(p_event_id uuid)` (returning `meeting_url` strictly to registered students, host-org officers, and admins) alongside `list_visible_events()` RPC returning `meeting_url` conditionally (`CASE WHEN is_registered OR is_host_officer OR is_admin THEN meeting_url ELSE NULL END`).
   - *Rationale:* Enforces `FR-EVT-02` ("visible to registered students") at the PostgreSQL layer rather than trusting client UI filtering, while preserving the exact SAB §6 `public.events` column layout.
   - *Alternative Considered:* Allowing `authenticated` to `SELECT meeting_url` on `events` and hiding it in React Native — rejected because any unregistered student could query PostgREST directly for `meeting_url`.

3. **Edge Function `POST /functions/v1/sync-attendance-scans` + Atomic PostgreSQL `sync_attendance_scans_batch` RPC**
   - *Decision:* Run CORS, JWT, host-officer/admin RBAC, bounded JSON body validation, and QR HMAC verification in `sync-attendance-scans`, then call `service_role`-only `sync_attendance_scans_batch` to insert scans (`ON CONFLICT (client_scan_id) DO NOTHING`), recompute `attendance_records` deterministically from all valid scans for affected students, and run auto-checkout convergence in one transaction.
   - *Rationale:* Prevents client-forged scans, keeps multi-officer reconciliation race-safe and idempotent, and cleanly positions `sync-attendance-scans` to accept `g1.` guest passes in `spec-06b-guest-passes`.
   - *Alternative Considered:* Direct PostgREST inserts to `attendance_scans` with row triggers — rejected because triggers cannot return structured per-scan rejection arrays or run cleanly with Edge-level HMAC verification.

4. **Real SQLite DDL/DML via Injectable `SqliteDatabaseDriver` (Verified on `node:sqlite`)**
   - *Decision:* Write genuine SQLite tables/indexes/transactions in `src/services/offlineAttendanceDb.ts` against an `expo-sqlite`-compatible async driver interface, verifying every query against Node 24's built-in `node:sqlite` in Jest.
   - *Rationale:* Matches `spec-05`'s `PushTokenDriver` precedent (avoiding unconfigured native Expo plugins before `eas.json` in `spec-08`) while proving actual SQLite SQL execution, constraints, and transactions in CI.

## Risks / Trade-offs

- **[Native SQLite & Camera Expo Config Plugins]** → `shortcut: Offline SQLite storage and QR barcode capture use expo-sqlite/expo-camera-compatible injectable drivers (with lazy expo-sqlite binding and manual/camera callback scanner input) without installing native Expo plugins yet; wire expo-sqlite and expo-camera plugins plus physical-device QA in spec-08-qa-security-release`.
- **[`pg_cron` Availability Across Postgres Environments]** → Migration schedules `run_attendance_auto_checkout` via `pg_cron` only when `cron.schedule` is installed; `sync_attendance_scans_batch` and `finalize_event_auto_checkout` also run idempotent auto-checkout convergence so auto-checkout works identically in local dev, CI, and Supabase Cloud.
- **[Large Clock Skew on Offline Devices]** → Devices with clock drift `> 5 minutes` or sync delay `> 24 hours` still preserve scans without data loss, while setting `attendance_scans.skew_flagged = true` for organizer audit review.

## Migration Plan

1. Commit `shared/`, `supabase/migrations/20261202000001_spec06_events_and_offline_qr.sql`, `supabase/config.toml`, `supabase/development/01_web_admin_placeholder_data.sql`, `supabase/functions/sync-attendance-scans/`, `src/`, `package.json`, and `tests/` atomically in the `SCRUM-15` PR targeting `develop`.
2. Rollback drops the `spec-06` cron job (if scheduled), RPCs, triggers, and tables (`attendance_records`, `attendance_scans`, `event_registrations`, `events`) in reverse dependency order after verifying no live attendance records depend on them.
