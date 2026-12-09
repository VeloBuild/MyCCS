# Tasks

## 1. Setup — plugin, assets, tracking

- [ ] 1.1 Create Jira ticket **SCRUM-19**; confirm roadmap item `spec-10-app-splash-loading` in `openspec/ROADMAP.md`; verify the proposal's SCRUM/spec-10 references resolve to real entries
- [x] 1.2 `npx expo install expo-splash-screen`; confirm plugin options against current docs; configure `app.json` (`splash-icon.png`, `resizeMode: contain`, brand background from design tokens); verify `npx tsc --noEmit` and `npx expo config --type public` succeed
- [ ] 1.3 Confirm `assets/splash-icon.png` dimensions/padding suit the Android 12+ splash; replace the asset only if cropped (verify on emulator). Note: static check done (1024×1024, not cropped, left unchanged); the asset is still the Expo template placeholder, so a brand asset is a follow-up; emulator verification pending in 4.1

## 2. Boot gate logic (pure, testable)

- [x] 2.1 Create `src/hooks/useBootGate.ts` (`prefsHydrated`, `cacheRestored`, `sessionSettled`, `timeoutMs` default 4000 → `{ ready, timedOut }`); Jest fake-timer tests: all gates → ready; one gate pending → not ready; timeout → ready + `timedOut`; late gate after timeout keeps `ready` true (spec: Splash held until boot gates settle, Splash is bounded by a timeout)
- [x] 2.2 Add optional `onSessionRestoreSettled` to `AuthIdentityScreen`, fired on every restore exit path (no session, revoked, MFA, authenticated, error); extend `tests/unit/auth-identity.test.ts` for each path (spec: Session restore settles on every outcome)

## 3. Wiring and UI

- [x] 3.1 `App.tsx`: `preventAutoHideAsync()` at module load (rejection swallowed); add a `BootGate` child under the providers combining the three gates (`PersistQueryClientProvider` `onSuccess` and `onError` both set `cacheRestored`); call `hideAsync()` once via ref when `ready`; verify existing `tests/unit/App.test.tsx` passes with the splash module mocked
- [x] 3.2 Create `src/components/BootLoadingView.tsx` (crest + indicator, progressbar role, label, polite live region, theme tokens, no fixed text heights); render it from `AuthIdentityScreen` while restore is pending instead of the sign-in form; Jest render test for pending vs settled (spec: No sign-in flash for returning users, Accessible initial-loading state)
- [x] 3.3 Reduce-motion-aware 200 ms fade of the app root using `MotionPrimitives`; test that `reduceMotion` swaps with no animation (spec: Reduce motion honored on launch transition)

## 4. Verification

- [ ] 4.1 Android emulator via `agent-device` (single bypass-sandbox command): cold start shows splash then app with no sign-in flash for a restored session; airplane-mode cold start reaches loading/sign-in within the timeout; screenshot evidence; measure cold start against the <5 s target
- [ ] 4.2 Verify at largest system font size and with a screen reader that `BootLoadingView` is announced and not clipped
- [x] 4.3 Run `npm test -- --coverage --ci`, `npx tsc --noEmit`, lint; `openspec validate add-app-splash-loading`; `graphify update .`
