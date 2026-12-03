# events-and-offline-qr Specification

## Purpose

Defines the database schema, RLS and explicit GRANT controls, onsite and online event lifecycle and capacity-guarded registration, validated meeting URLs, pre-event clock-offset and minimal display-name roster caching, offline SQLite officer permanent QR scanning, and idempotent server-side multi-officer reconciliation with automatic check-out (`FR-EVT-01`, `FR-EVT-02`, `FR-EVT-03`, `FR-ATT-01`, `FR-ATT-02`, `FR-ATT-03`, `FR-ATT-04`, `FR-ATT-05`, `ADR-004`, `ADR-006`, `ADR-007`).

## ADDED Requirements

### Requirement: Events, Registrations, Attendance Scans & Records Schema with RLS (`FR-EVT-01`, `FR-ATT-02`, `SAB §6`)
The database MUST provide `public.events`, `public.event_registrations`, `public.attendance_scans`, and `public.attendance_records` with RLS enabled and forced, explicit `GRANT`s for `authenticated`, zero `anon` privileges, `org-media` flyer WebP guards, and 3-role RBAC enforcement.

#### Scenario: Active student views published events and registers without cross-user attendance leakage
- **WHEN** an authenticated `student` queries `public.events`, `public.event_registrations`, `public.attendance_scans`, and `public.attendance_records`
- **THEN** the student reads non-deleted non-draft events and only their own `event_registrations` and `attendance_records`, cannot read `draft` events or another student's registrations or attendance rows, and cannot directly insert or alter `attendance_scans` or `attendance_records`

#### Scenario: Host organization officer or admin manages events while non-host officers are blocked
- **WHEN** an approved `officer` of an active host organization or an `admin` creates or updates an event for that organization, while an `officer` of an unrelated organization attempts the same write
- **THEN** the host officer and `admin` writes succeed with validated timing, modality, and `org-media` flyer WebP checks, while the unrelated officer's write is rejected by RLS

### Requirement: Onsite & Online Events with Validated Meeting Links and Capacity Enforcement (`FR-EVT-01`, `FR-EVT-02`, `FR-EVT-03`)
Events MUST enforce modality invariants (`online` requires a validated Zoom, Google Meet, or Microsoft Teams HTTPS URL; `onsite` prohibits `meeting_url` and configures grace, late, cooldown, and auto-checkout rules), hide online meeting links from unregistered students, and enforce optional registration capacity atomically.

#### Scenario: Online event enforces validated meeting URL and restricts link access to registered attendees
- **WHEN** an officer creates an `online` event with an HTTPS Zoom, Google Meet, or MS Teams URL (or attempts a non-allowlisted/non-HTTPS URL) and students view the event before and after registering
- **THEN** invalid or non-allowlisted URLs are rejected, valid online events succeed, unregistered students do not receive `meeting_url`, and registered students, host officers, and admins receive `meeting_url`

#### Scenario: Concurrent registrations respect event capacity limit without overbooking
- **WHEN** multiple active students call `register_for_event` for a `published` or `ongoing` event whose `capacity` is reached
- **THEN** registrations up to `capacity` succeed idempotently per `(event_id, profile_id)` and additional registrations are rejected with a capacity error while soft-deleted or `draft`/`completed`/`archived` events reject new registrations

### Requirement: Pre-Event Clock Offset Sync & Privacy-Minimized Display Roster (`FR-ATT-01`, `FR-ATT-03`, `ADR-006`, `ADR-007`)
When an authorized host officer or admin opens an onsite event online, the backend MUST return authoritative `serverNow`, event attendance rules, and a minimal display roster containing only `profileId`, decrypted `displayName`, registration status, and an event-scoped SHA-256 digest of the student's opaque QR token—never `student_id`, `email`, raw QR tokens, or `myccs_qr_hmac_secret`.

#### Scenario: Host officer caches event rules, clock offset, and display roster into local SQLite
- **WHEN** an approved host officer or `admin` calls the pre-event bootstrap RPC for an active onsite event
- **THEN** the backend computes `serverNow` and event-scoped QR token digests without returning `student_id`, `email`, raw `qr_token`, or signing secrets, and the mobile client stores `clock_offset_ms = server_now - device_now`, window rules, and the display roster in local SQLite

#### Scenario: Non-host officer or student attempts to fetch event bootstrap roster
- **WHEN** a `student` or an officer of a different organization calls the pre-event bootstrap RPC
- **THEN** the database rejects the call with privilege error `42501`

### Requirement: Offline SQLite Officer Permanent QR Scanning & Cooldown Guard (`FR-ATT-01`, `FR-ATT-02`, `FR-ATT-03`, `FR-ATT-04`, `ADR-004`, `ADR-006`)
Officers MUST be able to scan permanent opaque student QR tokens (`v1.<profile_id>.<short_hmac>`) with zero connectivity, verify cached event-scoped token digests locally, compute `adjusted_scanned_at = device_now + clock_offset_ms`, enforce cooldown suppression, flash the student's display name for visual anti-proxy verification, and persist scans into local SQLite with an idempotent `client_scan_id` UUID.

#### Scenario: Offline scan accepts check-in, suppresses cooldown duplicate, and accepts post-cooldown check-out
- **WHEN** an officer scans a valid student QR offline during the on-time or late window, rescans within `cooldown_secs`, and rescans again after `cooldown_secs`
- **THEN** the first scan writes a pending SQLite `attendance_scans` row with `adjusted_scanned_at` and flashes `displayName` with `present`/`late`/`absent` status, the in-cooldown rescan is suppressed with clear retry-after feedback without queueing a duplicate scan, and the post-cooldown rescan queues a check-out scan

#### Scenario: Offline scanner rejects malformed or tampered QR tokens
- **WHEN** an officer scans a non-`v1.` string or a `v1.<profile_id>.<hmac>` token whose digest disagrees with the cached roster digest for that `profile_id`
- **THEN** the scanner rejects the scan locally without writing to the SQLite sync queue

### Requirement: Idempotent Multi-Officer Server Reconciliation & Auto-Checkout (`FR-ATT-04`, `FR-ATT-05`, `SAB §7.1`)
`POST /functions/v1/sync-attendance-scans` MUST verify caller JWT, host-org `officer`/`admin` role, and every student QR token against `myccs_qr_hmac_secret` and active `profiles`, ingest scans idempotently by `client_scan_id`, reconcile multi-officer check-in/cooldown/check-out into `attendance_records`, flag large clock skew, and apply automatic check-out (`checkout_source = 'auto'`) after `auto_checkout_mins`.

#### Scenario: Two officers sync out-of-order offline scans from separate doors
- **WHEN** Officer A and Officer B upload overlapping batches for the same student across different timestamps (including duplicate `client_scan_id` retries, an in-cooldown scan from Door B, and a later check-out scan)
- **THEN** `attendance_scans` deduplicates by `client_scan_id`, `attendance_records` converges idempotently to the earliest valid check-in (with `status` computed from `starts_at`, `on_time_grace_mins`, and `late_window_mins`), drops in-cooldown duplicates, sets `checked_out_at` with `checkout_source = 'scan'` to the latest valid post-cooldown scan, and rejects any forged or inactive QR token without rolling back valid scans

#### Scenario: Auto-checkout marks unclosed check-ins after configured duration and yields to later real check-out scans
- **WHEN** `run_attendance_auto_checkout` runs after `checked_in_at + auto_checkout_mins` has elapsed for a student with `checked_out_at IS NULL`, and subsequently a delayed offline officer check-out scan syncs
- **THEN** auto-checkout sets `checked_out_at = checked_in_at + auto_checkout_mins` with `checkout_source = 'auto'`, and when the delayed valid officer check-out scan later syncs, reconciliation converges `checked_out_at` to the officer's `adjusted_scanned_at` with `checkout_source = 'scan'`

### Requirement: Mobile Events & Officer Offline Scanner UI (`FR-EVT-01`, `FR-EVT-02`, `FR-ATT-02`, `FR-ATT-04`)
The mobile app MUST provide an `Events` hub tab listing onsite and online events, exposing validated meeting URLs to registered students, letting officers create/manage events and launch the offline QR scanner with pre-event cache sync, visual student name flash, cooldown/check-out feedback, pending queue count, and reconnect sync.

#### Scenario: Student registers for an online event and views its meeting link while an officer runs offline QR check-in/check-out
- **WHEN** an authenticated student opens the `Events` tab to register for an online event and an authenticated host officer opens an onsite event's scanner, syncs pre-event cache, scans a student QR offline, and triggers sync upon reconnect
- **THEN** the student sees registration confirmation and the validated meeting link, and the officer sees visual student name feedback, pending SQLite queue increments, and zero pending scans after successful reconciliation
