# Design

## Context

Boot today: `App.tsx` mounts `SafeAreaProvider` → `PersistQueryClientProvider` → `AppPreferencesProvider` → `AuthIdentityScreen`. Readiness signals already exist but are unused for launch UX: `useAppPreferences().isHydrated` (`src/theme/appPreferences.tsx`), `onSuccess`/`onError` of `PersistQueryClientProvider` (`src/lib/queryClient.ts`), and the session-restore effect in `src/screens/AuthIdentityScreen.tsx` (`restoreAuthenticatedSession`, which may end signed-out, revoked, MFA-pending, authenticated, or errored). See proposal.md — Why.

## Goals / Non-Goals

**Goals:**
- Branded native splash with no blank frame; hidden exactly once, only when the first meaningful frame is ready
- No sign-in flash for returning users; no theme flash after preferences hydrate
- Bounded: the splash can never be held beyond the timeout, online or offline
- Accessible, reduce-motion-aware, testable with injected gates

**Non-Goals:**
- Animated splash, remote-config splash, force-update/maintenance gate
- Changes to auth, cache, or offline-queue semantics
- Any `web-admin/`, `shared/`, or `supabase/` change

## Decisions

1. **`expo-splash-screen`** (install via `npx expo install`; verify current config-plugin options and `preventAutoHideAsync`/`hideAsync` API against docs before implementing). Native splash uses `assets/splash-icon.png`, `resizeMode: contain`, brand background from `docs/design-token.json` / `DESIGN.md` (no new color literals).
2. **Boot gate hook** `src/hooks/useBootGate.ts`: inputs `prefsHydrated`, `cacheRestored`, `sessionSettled` plus `timeoutMs` (default 4000). Returns `{ ready, timedOut }`. `ready` = all gates true OR timeout elapsed. Pure state logic with no native imports, so Jest can drive it with fake timers; the native `hideAsync()` call lives in a thin ref-guarded effect in `App.tsx` so it fires once.
3. **Gate wiring**: `prefsHydrated` from `useAppPreferences().isHydrated`; `cacheRestored` set by `PersistQueryClientProvider` `onSuccess` **and** `onError` (a corrupt cache must not block launch; spec-09 already degrades to a cold fetch); `sessionSettled` lifted from `AuthIdentityScreen` via a new optional `onSessionRestoreSettled` callback fired on every exit path of the restore effect. Because the gate reads preferences context, implement it as a small `BootGate` child under the providers.
4. **Initial-loading state** `src/components/BootLoadingView.tsx`: crest (`src/theme/ccsCrest.ts`) + `ActivityIndicator`, `accessibilityRole="progressbar"`, `accessibilityLabel="Loading MyCCS"`, polite live region. Rendered by `AuthIdentityScreen` while restore is pending (instead of the sign-in form). Theme tokens only; no fixed text heights.
5. **Timeout behavior**: on timeout the native splash hides and `BootLoadingView` continues until `sessionSettled`. If restore then fails/offline, existing handling applies (`formatUserFacingError`, "Please sign in again"). *shortcut: reuse the sign-in screen as the retry path; add a dedicated retry action when restore failures are reported.*
6. **Transition**: `reduceMotion` true → immediate swap; false → 200 ms fade of the app root via existing `MotionPrimitives`. Splash image and `BootLoadingView` crest share the same centered position (no layout shift).
7. **Theme flash**: the native splash is static light (`app.json` `userInterfaceStyle: "light"`); because the gate holds the splash until `prefsHydrated`, the first React frame already has the stored theme. *shortcut: no dark native splash variant; add a dark splash image + `userInterfaceStyle: "automatic"` if dark mode becomes a launch-level setting.*
8. **Surfaces touched**: root mobile only — `app.json`, `package.json` (+lock), `App.tsx`, `src/hooks/useBootGate.ts` (new), `src/components/BootLoadingView.tsx` (new), `src/screens/AuthIdentityScreen.tsx` (callback + pending render), `tests/unit/*`. **No `web-admin/`, no `shared/`, no `supabase/migrations/`, no `supabase/functions/`.**
9. **DB surface**: **none.** No tables, so no RLS, `GRANT`, or encryption/blind-index rules apply. The splash/loading UI renders no PII and persists nothing new.

## Risks / Trade-offs

- [Splash held too long on slow SecureStore/AsyncStorage reads] → hard 4 s timeout. Upgrade path: tune `timeoutMs` from Android cold-start measurements (<5 s target).
- [`hideAsync` never called because of an error before the gate effect runs] → timeout fallback in the gate; `preventAutoHideAsync` rejection is swallowed so default auto-hide still applies.
- [Expo Go and web ignore native splash config] → verify on the Android emulator via `agent-device` and a dev/preview build; Jest covers gate logic only.
- [Fast Refresh / Strict Mode double-invokes effects] → ref-guarded single `hideAsync`.
- [Coverage thresholds (80/75/80/80)] → the new hook is pure and fully unit-tested; `BootLoadingView` gets a render test.
