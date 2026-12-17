# MyCCS App Store Connect & Google Play Console — Privacy Submission Guide

> **Source of Truth:** Mapped directly to the MyCCS codebase audit (`supabase/migrations/`, `supabase/functions/`, `package.json`, `app.json`, `src/`) and [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) (`v1.0.0`, December 10, 2026).  
> **App Identifiers:** Expo slug `MyCCS` · Android package `com.velobuild.myccs` · Web Admin `https://myccs-web-admin.pages.dev`

---

## 0. DPO Fill-In Checklist & Pre-Upload Gaps (complete before any store upload)

Do **not** fabricate PIC or DPO details. The Personal Information Controller and Data Protection Officer supply every value below.

### 0.1 Institutional placeholders (DPO / PIC)

| # | Placeholder or decision | Where it appears | Owner |
| :---: | :--- | :--- | :--- |
| P1 | PIC legal entity name (must exactly match the App Store Connect and Google Play developer name) | §1.3, [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) Part 1, Preamble, §11 | DPO / CCS administration |
| P2 | DPO full name, DPO email, DPO phone and office address | [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) Part 1, Preamble, §6, §8, §11 | DPO |
| P3 | Public HTTPS Privacy Policy URL (default `https://myccs-web-admin.pages.dev/privacy`; confirm production host) | §1.3, §2.3, PRIVACY_POLICY Part 1 | DPO / Engineering |
| P4 | Public HTTPS account deletion URL (default `https://myccs-web-admin.pages.dev/delete-account`; confirm production host) | §2.3, PRIVACY_POLICY Part 1, §6 | DPO / Engineering |
| P5 | Effective date of the policy | PRIVACY_POLICY Part 2 header | DPO |
| P6 | Production Supabase AWS region | PRIVACY_POLICY §3 | Engineering + DPO |
| P7 | Institutional retention period for attendance and audit records | PRIVACY_POLICY §5 | CCS Dean / University Registrar / DPO |
| P8 | Deletion-request processing SLA | PRIVACY_POLICY §6 | DPO |
| P9 | Data-subject request response timeframe | PRIVACY_POLICY §8 | DPO |
| P10 | Notice period before material policy changes | PRIVACY_POLICY §10 | DPO |
| P11 | Signed Data Processing Agreements with Supabase, Resend, Expo, and Cloudflare | PRIVACY_POLICY §3 | DPO / Legal |
| P12 | Every `[⚠️ LEGAL REVIEW REQUIRED]` marker (SPI consent, retention, 16–17 freshmen consent, planned guest-pass retention) | PRIVACY_POLICY §1.2, §1.3, §5, §9 | DPO + Philippine legal counsel |

### 0.2 Engineering items verified for v1.0.0

- [x] **E1 — Officer SQLite wipe implemented.** `OfflineAttendanceStore.clearAllData()` clears `local_attendance_scans`, `local_event_roster`, and `local_event_cache` on Sign Out and account deletion (`src/services/auth.ts`), pending `qr_token` values are encrypted at rest with AES-256-GCM, and `app.json` sets `android.allowBackup: false`.
- [x] **E2 — Android Photo Picker wired.** `expo-image-picker` (`src/utils/imagePicker.ts`, `launchImageLibraryAsync({ mediaTypes: ['images'] })`) is wired into organization media and event flyer uploads with `cameraPermission: false`, `microphonePermission: false`, and legacy storage permissions blocked in `app.json`.
- [x] **E3 — Camera disclosures verified.** `expo-camera` is active (`package.json`, `app.json:16` `NSCameraUsageDescription`, `app.json:68-72` `recordAudioAndroid: false`, `src/components/QrCameraSlot.tsx` in-context rationale + live indicator + paused unmount).

---

## 1. Apple App Store Connect — App Privacy ("Nutrition Labels")

### 1.1 High-Level Declarations
- **Do you or your third-party partners collect data from this app?** → **Yes**
- **Cross-App Tracking (App Tracking Transparency / Guideline 5.1.2):** → **No** (Zero ad SDKs, zero IDFA access, zero cross-app/cross-site tracking; ATT prompt is **not** required).
- **Sign in with Apple Parity (Guideline 4.8):** → **Not Applicable** (`v1.0.0` uses institutional `@lpunetwork.edu.ph` Email/Password + 6-digit OTP + optional TOTP 2FA only; no Google/Facebook/third-party social OAuth is enabled).
- **In-App Account Deletion (Guideline 5.1.1(v)):** → **Implemented & Wired.** `Settings → Privacy, Legal & Account Deletion → Delete Account` (`src/components/SettingsView.tsx`) calls the `delete-my-account` Edge Function (`supabase/functions/delete-my-account/`), which deletes the `auth.users` row. Deleting the auth user cascades to `public.profiles`, sessions, and push tokens. Historical attendance and audit foreign keys were re-pointed to `ON DELETE SET NULL` by migration `20261211000001_account_deletion_anonymize.sql`, so deletion completes end to end without manual steps.

### 1.2 Exact Apple App Privacy Data Category Mapping

| Apple Data Category | Apple Data Type | Collected? | Linked to User? | Used to Track You? | Purpose | Codebase Source |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| **Contact Info** | **Name** | Yes | Yes | No | App Functionality | `public.profiles.full_name_enc` (AES-256 encrypted); officer offline cache display names (AES-256-GCM encrypted on device) |
| **Contact Info** | **Email Address** | Yes | Yes | No | App Functionality | `auth.users.email`, `public.profiles.email_enc`, `email_blind_index` (`@lpunetwork.edu.ph`); Resend SMTP for OTP/reset |
| **Identifiers** | **User ID** | Yes | Yes | No | App Functionality | `auth.users.id`, `public.profiles.id`, `student_id_enc` (AES-256 encrypted), `qr_token` (`v1.<uuid>.<hmac>`) |
| **Identifiers** | **Device ID** *(Push Token)* | **No — planned** | — | — | — | Not collected in `v1.0.0`. `public.push_tokens` exists but no token is acquired until push notifications ship; add this row then. |
| **User Content** | **Photos or Videos** *(Officers/Admins only)* | Yes (Optional) | Yes | No | App Functionality | `org-media` Storage bucket via `compress-image` Edge Function (EXIF stripped, WebP) |
| **User Content** | **Other User Content** | Yes (Optional) | Yes | No | App Functionality | `public.form_submissions.answers_json`, `public.announcements`, `public.events` |
| **Diagnostics / Other** | **Other Diagnostic Data** *(Session, Connection & Security Metadata)* | Yes | Yes | No | App Functionality (Fraud Prevention & Security) | `public.user_active_sessions` (`active_session_id`, `device_label`); Supabase/Cloudflare connection and security logs (IP address, request timestamps, user agent) for rate limiting |
| **Location, Financial Info, Health & Fitness, Contacts, Browsing History, Search History, Purchases, Advertising Data** | *All subtypes* | **No** | N/A | **No** | Not Collected | Verified absent from `package.json`, `app.json`, and `supabase/` |

### 1.3 iOS `PrivacyInfo.xcprivacy` & `Info.plist` Verification Checklist

Because MyCCS uses Expo managed workflow (`app.json` + EAS Build), verify the generated native iOS project (via `expo prebuild` or EAS Build inspection) before App Store submission:

- [ ] **`PrivacyInfo.xcprivacy` (`ios.privacyManifests` in `app.json`):**
  - `NSPrivacyTracking`: `false`
  - `NSPrivacyTrackingDomains`: `[]`
  - `NSPrivacyCollectedDataTypes`: mirror the **collected** types in Section 1.2 (Name, Email Address, User ID, Other Diagnostic Data, Photos/Videos, Other User Content), each with `NSPrivacyCollectedDataTypeTracking = false` and `NSPrivacyCollectedDataTypeLinked = true`. Add Device ID only when push notifications ship.
  - `NSPrivacyAccessedAPITypes` (Required Reason APIs used by React Native / Expo SDK / AsyncStorage):
    - `NSPrivacyAccessedAPICategoryUserDefaults` → Reason `CA92.1` (app-only preferences & AsyncStorage)
    - `NSPrivacyAccessedAPICategoryFileTimestamp` → Reason `C617.1` (Expo / Metro / SQLite file access inside app container)
    - `NSPrivacyAccessedAPICategorySystemBootTime` → Reason `35F9.1` (RN timers/animations)
    - `NSPrivacyAccessedAPICategoryDiskSpace` → Reason `E174.1` (Expo / SQLite storage checks)
- [ ] **`Info.plist` Usage Description Strings (`ios.infoPlist` in `app.json`):**
  - `NSCameraUsageDescription` *(required: `expo-camera` is installed — see E3)*: `"MyCCS uses the camera only when authorized officers scan student Digital ID QR passes for event attendance. No photos or videos are saved."`
  - `NSPhotoLibraryUsageDescription` *(if a native image picker is used for org media; see E2)*: `"MyCCS accesses your photo library only when officers or admins select an organization logo, cover image, or event flyer to upload."`
  - Confirm **no** unused `NSLocationWhenInUseUsageDescription`, `NSMicrophoneUsageDescription`, `NSContactsUsageDescription`, or `NSUserTrackingUsageDescription` keys exist.
- [ ] **App Store Connect URLs:**
  - **Privacy Policy URL:** Public HTTPS URL — see checklist item P3.
  - **Developer Entity Name:** Must exactly match the PIC name — see checklist item P1.

---

## 2. Google Play Console — Data Safety Form & Account Deletion Mapping

### 2.1 High-Level Data Safety Answers
- **Does your app collect or share any of the required user data types?** → **Yes**
- **Is all of the user data collected by your app encrypted in transit?** → **Yes** (HTTPS/TLS enforced across Supabase Auth, PostgREST, Storage, Edge Functions, Resend SMTP, and Expo Push API).
- **Do you provide a way for users to request that their data is deleted?** → **Yes** (In-app via `Settings → Privacy, Legal & Account Deletion → Delete Account` + external Web Deletion URL).
- **Does your app contain ads?** → **No**
- **Does your app use Advertising ID (`AD_ID`)?** → **No**
- **Target Audience:** College students, student organization officers, and CCS faculty/administrators with verified `@lpunetwork.edu.ph` accounts. The app is **not** directed to children under 13. `[⚠️ LEGAL REVIEW REQUIRED]` Select the Play age-group answer only after the DPO confirms consent coverage for 16–17-year-old freshmen (see [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) §9).
- **On-device caches:** Expo SecureStore, the AsyncStorage query cache, and the officer offline SQLite cache stay on the device. They are listed below for transparency. The data types they hold are reported under the rows that describe the server-side data.

> **Google Play "Collected" vs. "Shared" Note:** Under Google Play's Data Safety policy, transferring user data to **service providers** (processors like Supabase, Resend, Expo, Cloudflare) strictly to process data on the developer's behalf is classified as **Collected (Not Shared)** — **not** third-party "Sharing".

### 2.2 Exact Google Play Data Safety Taxonomy Mapping

| Google Play Category | Google Play Data Type | Collected? | Shared? | Processed Ephemerally? | Required or Optional? | Encrypted in Transit? | User Can Request Deletion? | Purpose | Codebase Source |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Personal info** | **Name** | Yes | No *(service providers only)* | No | Required | Yes | Yes | App functionality, Account management | `public.profiles.full_name_enc`; officer offline cache display names (encrypted on device) |
| **Personal info** | **Email address** | Yes | No *(service providers only)* | No | Required | Yes | Yes | App functionality, Account management | `auth.users.email`, `public.profiles.email_enc`, Resend SMTP |
| **Personal info** | **User IDs** | Yes | No *(service providers only)* | No | Required | Yes | Yes | App functionality, Account management | `auth.users.id`, `profiles.student_id_enc`, `profiles.qr_token` |
| **Photos and videos** | **Photos** *(Officers/Admins only)* | Yes | No *(service providers only)* | No | Optional | Yes | Yes | App functionality | `org-media` bucket via `compress-image` (EXIF stripped) |
| **App activity** | **Other user-generated content** | Yes | No *(service providers only)* | No | Optional | Yes | Yes | App functionality | `form_submissions.answers_json`, `announcements`, `events` |
| **App activity** | **Other actions** *(Event registrations, attendance, key views)* | Yes | No *(service providers only)* | No | Optional | Yes | Yes | App functionality | `event_registrations`, `attendance_records`, `certification_keys.viewed_at` |
| **Device or other IDs** | **Session ID** | Yes | No *(service providers only)* | No | Required | Yes | Yes | App functionality, Fraud prevention & security | `public.user_active_sessions` (`active_session_id`, `device_label`) |
| **Device or other IDs** | **IP address & connection/security logs** | Yes | No *(service providers only)* | No | Required | Yes | Yes | Fraud prevention & security, Reliability | Supabase and Cloudflare connection/security logs (rate limiting); matches the "Technical Connection Logs" entry in `shared/legal-content.ts`. `[verify the Play Console category for IP address]` |
| **Device or other IDs** | **Expo Push Token** | **No — planned** | — | — | — | — | — | Planned | Not collected in `v1.0.0`; add this row when push notifications ship (`public.push_tokens`) |
| **Location, Financial info, Health & fitness, Messages, Audio, Files & docs, Calendar, Contacts, Web browsing, App info & performance (crash/analytics SDKs)** | *All subtypes* | **No** | **No** | N/A | N/A | N/A | N/A | Not Collected | Verified absent from codebase |

### 2.3 Google Play Console Mandatory Fields Checklist
- [ ] **Privacy Policy URL (App Content → Privacy Policy):** Public, non-authenticated HTTPS page hosting `PRIVACY_POLICY.md` (default `https://myccs-web-admin.pages.dev/privacy`; see P3). Must load in a standard browser without sign-in.
- [ ] **Account Deletion URL (App Content → Data Safety → Delete account URL):** Public, non-authenticated HTTPS page (default `https://myccs-web-admin.pages.dev/delete-account`; see P4) displaying:
  - Developer/App name (**MyCCS**) matching Play Store listing;
  - Steps to request account deletion without the app installed (web form or verified `@lpunetwork.edu.ph` email to DPO);
  - Exact list of data permanently deleted vs. temporarily retained/anonymized and retention timeframe.
- [ ] **In-App Account Deletion Path:** Accessible in `Settings → Privacy, Legal & Account Deletion → Delete Account` (implemented and wired; see §1.1).
- [ ] **Android Permissions Audit (`app.json` / `AndroidManifest.xml`):**
  - Confirm `CAMERA` permission is requested only through `expo-camera` (installed; see E3) and preceded by the prominent disclosure in `OfficerQrScannerView.tsx`.
  - Confirm `POST_NOTIFICATIONS` (Android 13+) is requested only once `expo-notifications` is wired and preceded by an in-context disclosure. Push notifications are **planned** and not requested in `v1.0.0`.
  - Photo selection for org media and event flyers uses the Android **Photo Picker** (`PickVisualMedia`), which needs no broad storage permission. Confirm `app.json` declares no `READ_MEDIA_*`, `READ_EXTERNAL_STORAGE`, or `WRITE_EXTERNAL_STORAGE` permission (see E2).
  - Confirm `com.google.android.gms.permission.AD_ID` is **not** declared.

---

## 3. Pre-Submission Engineering & Legal Status

1. ✅ **Public Legal Pages — Resolved.** `/privacy`, `/terms`, and `/delete-account` resolve as public routes outside the web-admin auth guard (`shared/web-admin.ts`).
2. ✅ **Automated Backend Account Deletion — Resolved.** `delete-my-account` is implemented and wired to the in-app Delete Account flow (see §1.1).
3. ⚠️ **Engineering gaps E1–E3 (§0.2)** — open. Clear each one, or correct the matching disclosure, before upload.
4. ⚠️ **Replace all placeholders P1–P12 (§0.1)** — open. Owned by the DPO.
5. ⚠️ **DPO & Legal Sign-Off** — open. Review every `[⚠️ LEGAL REVIEW REQUIRED]` marker in [PRIVACY_POLICY.md](./PRIVACY_POLICY.md).
6. **Re-Audit Upon Roadmap Feature Launch:** When `spec-06b-guest-passes` (Cloudflare Turnstile + `event_guests`), or push notifications (`expo-notifications`) ship, update `app.json` (`ios.privacyManifests`, `ios.infoPlist`), [PRIVACY_POLICY.md](./PRIVACY_POLICY.md), and both store consoles before releasing that build.
