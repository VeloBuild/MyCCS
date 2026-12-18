# MyCCS App Store Connect & Google Play Console — Privacy Submission Guide

> **Source of Truth:** Mapped directly to the MyCCS codebase audit (`supabase/migrations/`, `supabase/functions/`, `package.json`, `app.json`, `src/`) and [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) (`v1.0.0`, December 17, 2026).  
> **App Identifiers:** Expo slug `MyCCS` · Android package `com.velobuild.myccs` · Google Play Developer `ReColor` · Supabase Region `ap-northeast-1` (Tokyo) · Web Admin `https://myccs-web-admin.pages.dev`

---

## 0. DPO & Engineering Submission Record (Verified for v1.0.0)

### 0.1 Confirmed Institutional & Store Details

| # | Field | Confirmed Value | Where Applied |
| :---: | :--- | :--- | :--- |
| P1 | PIC / Developer Name | **ReColor** *(matches Google Play Console Developer Name)* | §1.3, [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) Part 1, Preamble, §11 |
| P2 | DPO Contact | **Alexis John Rellon** · `alexisrellon.dev@gmail.com` · `+63 947 399 3939` · College of Computer Studies, Lyceum of the Philippines University, Philippines | PRIVACY_POLICY Part 1, Preamble, §6, §8, §11; `shared/legal-content.ts` |
| P3 | Public Privacy Policy URL | `https://myccs-web-admin.pages.dev/privacy` | §1.3, §2.3, PRIVACY_POLICY Part 1, §11; `shared/legal-content.ts` |
| P4 | Public Account Deletion URL | `https://myccs-web-admin.pages.dev/delete-account` | §2.3, PRIVACY_POLICY Part 1, §6, §11; `shared/legal-content.ts` |
| P5 | Effective Date | **December 17, 2026** (`v1.0.0`) | PRIVACY_POLICY Part 1 & 2; `shared/legal-content.ts` |
| P6 | Production Supabase AWS Region | **Northeast Asia (Tokyo) — `ap-northeast-1`** | PRIVACY_POLICY §3 |
| P7 | Institutional Retention Period | **1 academic year** (up to **5 years** for institutional/CHED accreditation audit) | PRIVACY_POLICY §5 |
| P8 | Deletion Request SLA | Immediate in-app; **15 business days** (max **30 calendar days**) for external requests | PRIVACY_POLICY §6 |
| P9 | DSR Response Timeframe | **15 business days** (max **30 calendar days**) | PRIVACY_POLICY §8 |
| P10 | Material Change Notice Period | **30 days** advance notice | PRIVACY_POLICY §10; `shared/legal-content.ts` |
| P11 | Processor DPAs | Standard DPAs reviewed & accepted for Supabase, Resend, Expo, Cloudflare | PRIVACY_POLICY §3 |
| P12 | Target Audience & DPO Sign-Off | **18 and over (18+)** confirmed; DPO sign-off complete | §2.1, PRIVACY_POLICY §1.2, §5, §9 |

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
- [x] **App Store Connect URLs:**
  - **Privacy Policy URL:** `https://myccs-web-admin.pages.dev/privacy`
  - **Developer Entity Name:** `ReColor` (matches Play Console Developer Name)

---

## 2. Google Play Console — Data Safety Form & Account Deletion Mapping

### 2.1 High-Level Data Safety Answers
- **Does your app collect or share any of the required user data types?** → **Yes**
- **Is all of the user data collected by your app encrypted in transit?** → **Yes** (HTTPS/TLS enforced across Supabase Auth, PostgREST, Storage, Edge Functions, Resend SMTP, and Expo Push API).
- **Do you provide a way for users to request that their data is deleted?** → **Yes** (In-app via `Settings → Privacy, Legal & Account Deletion → Delete Account` + external Web Deletion URL).
- **Does your app contain ads?** → **No**
- **Does your app use Advertising ID (`AD_ID`)?** → **No**
- **Target Audience:** **18 and over (18+)** — verified `@lpunetwork.edu.ph` college students, student organization officers, and CCS faculty/administrators. Not directed to children under 13.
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
- [x] **Privacy Policy URL (App Content → Privacy Policy):** `https://myccs-web-admin.pages.dev/privacy` (public, non-authenticated HTTPS page).
- [x] **Account Deletion URL (App Content → Data Safety → Delete account URL):** `https://myccs-web-admin.pages.dev/delete-account` displaying developer/app identity (**MyCCS / ReColor**), DPO email (`alexisrellon.dev@gmail.com`), deleted vs. anonymized categories, and 15-business-day SLA.
- [x] **In-App Account Deletion Path:** Accessible in `Settings → Privacy, Legal & Account Deletion → Delete Account` (implemented and wired; see §1.1).
- [x] **Android Permissions Audit (`app.json`):**
  - `CAMERA` requested only through `expo-camera` with `recordAudioAndroid: false` and in-context disclosure (`QrCameraSlot.tsx` + `OfficerQrScannerView.tsx`).
  - `POST_NOTIFICATIONS` not requested in `v1.0.0` (planned).
  - Photo selection uses Android **Photo Picker** (`expo-image-picker` with `microphonePermission: false`; `CAMERA` is retained exclusively for `expo-camera` QR scanning because `expo-image-picker`'s `cameraPermission: false` blocks `CAMERA` app-wide), and `app.json` blocks `WRITE_SETTINGS`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` with `allowBackup: false`.
  - `com.google.android.gms.permission.AD_ID` is **not** declared.

---

## 3. Pre-Submission Engineering & Legal Status

1. ✅ **Public Legal Pages — Resolved.** `/privacy`, `/terms`, and `/delete-account` resolve as public routes outside the web-admin auth guard (`shared/web-admin.ts`).
2. ✅ **Automated Backend Account Deletion — Resolved.** `delete-my-account` is implemented and wired to the in-app Delete Account flow (see §1.1).
3. ✅ **Engineering items E1–E3 (§0.2) — Resolved.** Offline SQLite wipe + encrypted pending `qr_token` + `allowBackup: false`, Android Photo Picker (`expo-image-picker`), and camera disclosures verified.
4. ✅ **Placeholders P1–P12 (§0.1) & DPO Sign-Off — Resolved.** Developer (`ReColor`), DPO (`Alexis John Rellon`, `alexisrellon.dev@gmail.com`, `+63 947 399 3939`), Supabase region (`ap-northeast-1`), URLs, `18+` audience, DPAs, retention, and 30-day notice period confirmed.
5. **Final Build Check Before Play Upload:** Inspect the EAS production AAB merged manifest (`apkanalyzer manifest print`) to confirm zero unexpected `exported="true"` library components or permissions.
6. **Re-Audit Upon Roadmap Feature Launch:** When `spec-06b-guest-passes` (Cloudflare Turnstile + `event_guests`), or push notifications (`expo-notifications`) ship, update `app.json` (`ios.privacyManifests`, `ios.infoPlist`), [PRIVACY_POLICY.md](./PRIVACY_POLICY.md), and both store consoles before releasing that build.
