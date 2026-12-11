# Changelog

All notable changes to **MyCCS** (Mobile App, Web Admin Portal, Shared Contracts, and Supabase Backend) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Pending for `v1.0.0` GA Release
- Finalize Personal Information Controller (PIC), Data Protection Officer (DPO), and retention placeholders in `PRIVACY_POLICY.md` and `shared/legal-content.ts`.
- Complete DPO & Philippine legal counsel sign-off on `[⚠️ LEGAL REVIEW REQUIRED]` markers.
- Merge `develop` → `main`, verify Phase 5 CD deployment, and tag `v1.0.0`.

---

## [1.0.0-rc.1] - 2026-12-11 *(Pre-Release)*

### Added
- **RA 10173 Privacy Policy & Store Compliance:**
  - Authored Philippine Data Privacy Act of 2012 (RA 10173) + Apple App Store & Google Play compliant `PRIVACY_POLICY.md` and `STORE_PRIVACY_SUBMISSION.md`.
  - Bundled offline legal content (`shared/legal-content.ts`, `src/legal/privacyPolicyContent.ts`) and in-app `PrivacyPolicyView` accessible from `AuthIdentityScreen` and `SettingsView`.
  - Added unbundled opt-in RA 10173 consent gate on Sign Up and prominent permission disclosures (`SettingsView`, `OfficerQrScannerView`).
  - Added public, unauthenticated legal routes (`/privacy`, `/terms`, `/delete-account`) in `web-admin/` outside the admin auth guard (`PublicLegalView`).
  - Configured iOS `bundleIdentifier`, `infoPlist` purpose strings, and `privacyManifests` (`NSPrivacyTracking = false`, Required Reason APIs) in `app.json`.
- **Self-Service Account Deletion & Audit Anonymization:**
  - Added SQL migration `20261211000001_account_deletion_anonymize.sql` converting `attendance_scans`, `attendance_records`, and `certification_key_batches` profile FKs to `ON DELETE SET NULL` plus `service_role`-only `prepare_account_deletion()` RPC.
  - Added `delete-my-account` Deno 2 Edge Function (JWT + active-session + MFA-verified erasure) wired to `SettingsView` with a `"Type DELETE"` confirmation guardrail.
- **Core Platform Features (Milestones 1–4):**
  - Institutional `@lpunetwork.edu.ph` Email/Password + 6-digit OTP authentication (`before-user-created` Auth Hook, Resend SMTP, AES-256 encrypted `profiles`, HMAC-SHA256 blind index, opaque permanent `v1.` QR pass, Expo SecureStore chunked sessions).
  - 3-role RBAC (`student`, `officer`, `admin`) with `ENABLE` + `FORCE` Row-Level Security and explicit `GRANT`s across 17 public tables.
  - Standalone `web-admin/` Vite + React SPA on Cloudflare Pages (`#60`) with GMetrix CSV bulk key distribution, formula-injection sanitization, content-free Expo Push alerts, and faculty-to-admin promotion (`#65`).
  - Department About screen, Main/Sub-Org directory, announcements feed, and `compress-image` EXIF-stripping WebP Edge Function (`#64`).
  - Onsite & online events, offline SQLite QR attendance scanner with clock-offset calibration, cooldown suppression, multi-officer sync, and auto-checkout cron (`#68`).
  - Conditional membership & post-event evaluation forms with 1-level `visibleIf` visibility and PostgreSQL host metrics RPC (`#78`).
  - Single-active-session enforcement with Realtime session displacement broadcast, TOTP 2FA (`aal2`), and multi-version Vault PII key rotation (`#79`).
  - TanStack Query v5 stale-while-revalidate client cache with 24-hour AsyncStorage persistence and sensitive-family exclusion (`#86`).
  - M3 / CCS Crest design system, Lottie animated splash, boot loading gate, and motion primitives (`#62`, `#88`, `#89`).

### Security
- Hardened `update_my_full_name()` with MFA, active-session, and `key_version`-aware encryption; isolated client query-cache wipes against sign-out races (`#87`).
- Resolved all 26 npm audit advisories via dependency updates and lockfile overrides (`#90`, `#91`).
- Verified 23/23 checks in `npm run qa:security-audit`, 34/34 Jest suites (427/427 tests), 5/5 Newman contract collections, `web-admin` production build, and Android + iOS Hermes Expo bundle exports.
