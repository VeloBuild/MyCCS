# Proposal: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)

- **Jira Reference:** `SCRUM-15`
- **Roadmap Spec:** `spec-06-events-and-offline-qr` (Milestone 3, Events, Offline Attendance & Conditional Forms, `openspec/ROADMAP.md`)
- **Owning Requirements:** `FR-EVT` (`FR-EVT-01`, `FR-EVT-02`, `FR-EVT-03`), `FR-ATT` (`FR-ATT-01`, `FR-ATT-02`, `FR-ATT-03`, `FR-ATT-04`, `FR-ATT-05`), `SAB §6`, `SAB §7.1`, `SAB §8`, `ADR-004`, `ADR-006`, `ADR-007`

## Why

Student organizations currently track campus seminar and workshop attendance with paper sheets and ad-hoc forms that break in zero-connectivity venues and fail to distinguish on-time, late, check-out, and auto-checkout states. Delivering onsite and online event management, an offline-first SQLite scan queue with pre-synced `clock_offset_ms` and minimal display-name roster caching, and idempotent server-side multi-officer reconciliation completes the core `spec-06` attendance foundation of Milestone 3 under RA 10173 privacy rules.

## What Changes

- Add shared event, registration, attendance scan, reconciliation, and online meeting URL validation contracts plus the pure deterministic offline/server attendance engine (`clock_offset_ms`, window classification, cooldown suppression, officer rescan check-out, multi-officer reconciliation, and auto-checkout) in `shared/events.ts` and `shared/attendance-engine.ts` (re-exported via `shared/index.ts`), and extend `MobileHubRoute` in `shared/dept-org.ts` with an `events` tab.
- Add a PostgreSQL migration (`supabase/migrations/20261202000001_spec06_events_and_offline_qr.sql`) creating `public.events`, `public.event_registrations`, `public.attendance_scans`, and `public.attendance_records` with mandatory RLS, `FORCE ROW LEVEL SECURITY`, explicit `GRANT` statements for `authenticated`, `SECURITY INVOKER` guards (including `org-media` flyer WebP validation), atomic capacity-enforced registration RPCs (`register_for_event`, `cancel_event_registration`), officer pre-event bootstrap RPC (`get_event_attendance_bootstrap` returning `serverNow`, event rules, and minimal display-name + event-scoped QR digest roster with zero `student_id`/`email` or raw QR secrets), `service_role`-only atomic reconciliation RPC (`sync_attendance_scans_batch`), and idempotent `run_attendance_auto_checkout` job function (scheduled with `pg_cron` when available plus on-demand officer/admin trigger).
- Implement `POST /functions/v1/sync-attendance-scans` verifying CORS, caller JWT, active host-org `officer` or `admin` authorization, bounded request payload, server-side permanent QR token (`v1.<profile_id>.<short_hmac>`) cryptographic verification against `myccs_qr_hmac_secret` and active `profiles`, idempotent batch scan ingestion (`client_scan_id` UUID), multi-officer reconciliation, auto-checkout convergence, and large clock/sync skew audit flagging.
- Implement the mobile offline-first SQLite persistence layer (`src/services/offlineAttendanceDb.ts` using `expo-sqlite`-compatible async SQLite driver verified against real SQLite via `node:sqlite`), events/registration/sync service (`src/services/events.ts`), and offline scanner/reconnection sync orchestrator (`src/services/offlineAttendanceSync.ts`) prior to UI wiring.
- Wire the mobile Events & Officer Offline QR Scanner UI (`src/hooks/useEventsAndAttendance.ts`, `src/components/EventsAndAttendanceView.tsx`, `src/components/OfficerQrScannerView.tsx`) into `src/screens/MyCcsHubScreen.tsx` supporting onsite/online event creation, validated Zoom/Meet/Teams join links for registered students, registration with capacity enforcement, offline QR scanning with visual name flash and cooldown feedback, and pending queue sync.
- Add SQL RLS/reconciliation/auto-checkout tests (`tests/api/events-offline-qr-rls.sql`), Postman/Newman API collection (`tests/api/attendance-sync.postman_collection.json`), and Jest unit/SQLite/component tests (`tests/unit/events-attendance-backend.test.ts`, `tests/unit/offline-attendance-sqlite.test.ts`, `tests/unit/mobile-events-ui.test.ts`).

## Capabilities

### New Capabilities
- `events-and-offline-qr`: Onsite and online event lifecycle and capacity-guarded registration, validated meeting links for online events, pre-event clock-offset and minimal display-name roster caching, offline SQLite officer permanent QR scanning with cooldown and visual anti-proxy verification, and idempotent server-side multi-officer check-in/check-out reconciliation with automatic check-out timeout.

### Modified Capabilities
None. Existing `auth-identity`, `core-schema-rls`, `web-admin-scaffold`, `dept-and-org-pages`, and `gmetrix-csv-and-push` requirements remain intact.

## Out of Scope

Per the MVP cutline (`docs/jira/PRD_MyCCS.md` §6) and roadmap sequencing:
- Non-CCS guest passes (`g1.` tokens), event `audience` (`ccs_only | open`), public web registration (`/e/:eventId`), entrance kiosk (`/e/:eventId/kiosk`), walk-in guests, and guest PII retention purge (`spec-06b-guest-passes`, implemented separately after `spec-06`).
- Post-event conditional evaluation forms and host evaluation metrics (`spec-07-conditional-forms-metrics`).
- Native Expo EAS build plugin wiring (`expo-sqlite` / `expo-camera` config plugins and physical-device hardware QA, deferred to `spec-08-qa-security-release`).
- Certificates of attendance, payment processing, or live Zoom/Meet/Teams API integrations.

## Impact

- **Shared Contracts (`shared/`):** New `shared/events.ts`, `shared/attendance-engine.ts`; updated `shared/dept-org.ts` and `shared/index.ts`.
- **Backend (`supabase/`):** New `supabase/migrations/20261202000001_spec06_events_and_offline_qr.sql`, `supabase/functions/sync-attendance-scans/{core.ts,index.ts,deno.json}`; updated `supabase/config.toml` and `supabase/development/01_web_admin_placeholder_data.sql`.
- **Mobile App (root):** New `src/services/{offlineAttendanceDb,events,offlineAttendanceSync}.ts`, `src/hooks/useEventsAndAttendance.ts`, `src/components/{EventsAndAttendanceView,OfficerQrScannerView}.tsx`; updated `src/screens/MyCcsHubScreen.tsx` and `package.json`.
- **Tests (`tests/`):** New `tests/api/events-offline-qr-rls.sql`, `tests/api/attendance-sync.postman_collection.json`, `tests/unit/{events-attendance-backend,offline-attendance-sqlite,mobile-events-ui}.test.ts`.
