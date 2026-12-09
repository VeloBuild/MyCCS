# Proposal

## Why

Cold start has no designed first impression. `app.json` has no `splash` config or `expo-splash-screen` plugin (`assets/splash-icon.png` is unused), so the OS shows its default blank launch frame. After that, `App.tsx` renders `AuthIdentityScreen` immediately while three async boot gates are still pending: preference hydration (`AppPreferencesProvider.isHydrated`), query-cache rehydration (`PersistQueryClientProvider`, spec-09) and session restore (`restoreAuthenticatedSession`). The user can see the sign-in form flash before a valid session restores, and a default theme flash before stored dark mode applies. AGENTS.md hard targets (Android cold start <5 s, perceived performance, explicit loading states) require a controlled launch sequence. Tracked as **SCRUM-19** (ticket to be created); adds roadmap item **`spec-10-app-splash-loading`** to `openspec/ROADMAP.md` (post-MVP UX hardening, follows `spec-09-client-query-cache`).

## What Changes

- Configure the **native splash** (`expo-splash-screen` plugin in `app.json`: `assets/splash-icon.png`, brand background) and hold it with `preventAutoHideAsync()` until the app is ready.
- Add a single **boot gate** in `App.tsx` that aggregates readiness: preferences hydrated + query cache restored + session restore settled, then calls `hideAsync()` once.
- Add a hard **boot timeout** (default 4 s) so a slow or offline restore can never trap the user on the splash; on timeout, hide the splash and render an in-app **initial-loading state** (branded) until restore settles.
- Replace the pre-restore sign-in flash: `AuthIdentityScreen` shows the initial-loading state (not the sign-in form) while session restore is pending.
- Honor `reduceMotion` for the splash-to-app transition (fade only when motion is allowed) and keep the loading state accessible (`accessibilityLabel`, live region, 200 % font scaling safe).
- Add roadmap item `spec-10-app-splash-loading` and create Jira ticket **SCRUM-19**.

**Out of scope (MVP cutline, `docs/jira/PRD_MyCCS.md`):** no animated/Lottie splash; no remote-config or server-driven splash content; no force-update or maintenance gate; no per-screen skeleton redesign beyond the boot loading state; no `web-admin/`, `shared/`, or `supabase/` changes (zero DB surface); no change to session storage or restore semantics (spec-01), cache semantics (spec-09) or the spec-06 SQLite queue.

## Capabilities

### New Capabilities

- `app-splash-loading`: Controlled cold-start sequence — native splash held until boot gates settle, bounded by a timeout, followed by an accessible initial-loading state with no sign-in or theme flash.

### Modified Capabilities

- `auth-identity`: session restore now exposes a settled signal consumed by the boot gate (no change to restore, MFA, or revocation behavior).
