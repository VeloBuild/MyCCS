# Tasks: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)

- **Jira Reference:** `SCRUM-15`
- **Spec:** [specs/events-and-offline-qr/spec.md](./specs/events-and-offline-qr/spec.md)
- **Design:** [design.md](./design.md)

## 1. Shared Event Contracts & Pure Attendance Engine (`shared/`)

- [x] 1.1 Create `shared/events.ts` (Zod DTOs for `events`, `event_registrations`, `attendance_scans`, `attendance_records`, Zoom/Meet/Teams `OnlineMeetingUrlSchema`, bootstrap & sync request/response schemas, and RBAC helpers), extend `MobileHubRoute` in `shared/dept-org.ts` with `events`, and export from `shared/index.ts`; verify with `npx tsc --noEmit`.
- [x] 1.2 Create `shared/attendance-engine.ts` (`computeClockOffsetMs`, `computeAdjustedScannedAt`, `isSuspiciousClockSkew`, SHA-256 `computeEventQrTokenDigest`, `classifyCheckInStatus`, `evaluateLocalScan` state machine, `reconcileStudentScans`, and `applyAutoCheckout`) and export from `shared/index.ts`; verify with unit assertions on clock offset, cooldown suppression, officer rescan check-out, multi-officer reconciliation, and auto-checkout.

## 2. Database Migration, RLS, Reconciliation RPCs & Edge Function (`supabase/`, `tests/api/`, `tests/unit/`)

- [x] 2.1 Create `supabase/migrations/20261202000001_spec06_events_and_offline_qr.sql` (`events`, `event_registrations`, `attendance_scans`, `attendance_records`, RLS + `FORCE RLS`, explicit `GRANT`s with column-level `meeting_url` restriction, `SECURITY INVOKER` flyer/mutation triggers, `list_visible_events`, `get_event_meeting_url`, `register_for_event`, `cancel_event_registration`, `get_event_attendance_bootstrap`, `get_attendance_qr_secret`, `sync_attendance_scans_batch`, `run_attendance_auto_checkout`, `finalize_event_auto_checkout`, and guarded `pg_cron` schedule), update `supabase/config.toml`, `supabase/development/01_web_admin_placeholder_data.sql`, and `package.json` `db:test`; verify migration invariants and RLS/reconciliation contract via `tests/api/events-offline-qr-rls.sql`.
- [x] 2.2 Implement `supabase/functions/sync-attendance-scans/{core.ts,index.ts,deno.json}` (CORS, JWT, host-org `officer`/`admin` RBAC, bounded JSON body, server-side `v1.` QR HMAC verification against `myccs_qr_hmac_secret` and active `profiles`, idempotent batch reconciliation, and skew audit flagging) plus `tests/api/attendance-sync.postman_collection.json` and `tests/unit/events-attendance-backend.test.ts`; verify `npm test -- tests/unit/events-attendance-backend.test.ts` passes.

## 3. Mobile Offline SQLite Queue, Pre-Event Sync & Event Services (`src/services/`, `tests/unit/`)

- [x] 3.1 Implement `src/services/offlineAttendanceDb.ts` (SQLite DDL/indexes/transactions for `local_event_cache`, `local_event_roster`, and `local_attendance_scans` via `expo-sqlite`-compatible `SqliteDatabaseDriver`), `src/services/events.ts` (events CRUD, flyer upload via `compress-image`, registration RPCs, bootstrap fetch, sync Edge Function call, auto-checkout trigger, attendance summary), and `src/services/offlineAttendanceSync.ts` (pre-event cache sync, offline QR scan capture with visual display-name & cooldown feedback, idempotent reconnect sync); verify against a real in-memory SQLite engine (`node:sqlite`) in `tests/unit/offline-attendance-sqlite.test.ts`.

## 4. Mobile Events & Officer Offline QR Scanner UI (`src/hooks/`, `src/components/`, `src/screens/`, `tests/unit/`)

- [x] 4.1 Implement `src/hooks/useEventsAndAttendance.ts`, `src/components/EventsAndAttendanceView.tsx`, and `src/components/OfficerQrScannerView.tsx`, wire the `Events` tab into `src/screens/MyCcsHubScreen.tsx`, and add `tests/unit/mobile-events-ui.test.ts` covering onsite/online event display, validated meeting links for registered students, registration/capacity handling, officer event creation, offline QR scanning, visual name flash, cooldown suppression, and reconnect sync; verify `npm test -- tests/unit/mobile-events-ui.test.ts tests/unit/dept-org-pages.test.ts tests/unit/mobile-gmetrix-keys.test.ts` passes.

## 5. Full Verification, Audits, CodeRabbit & Coverage Gates

- [x] 5.1 Run full verification (`npx tsc --noEmit`, `npm run web-admin:build`, `npm test -- --coverage --ci`, `openspec validate spec-06-events-and-offline-qr --strict`, `openspec-verify-change`), execute `ponytail-audit` and apply logged findings, run `no-comments` (`comment-sicko`), run local WSL `coderabbit review --agent` and apply confirmed fixes, and re-verify all checks green.

## Workflow follow-up

- Archive `spec-06-events-and-offline-qr` via `openspec-archive-change` (sync main spec to `openspec/specs/events-and-offline-qr/spec.md`), check off `spec-06-events-and-offline-qr` and log any bugs/shortcuts in `openspec/ROADMAP.md`, and run `graphify update .`.
- Push `feat/SCRUM-15-spec-06-events-and-offline-qr`, open PR targeting `develop`, verify CI checks green, run `coderabbit-pr-gate` (`--wait`), apply valid findings until green, and Squash & Merge into `develop`.
