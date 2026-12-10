# MyCCS App Store Connect & Google Play Console — Privacy Submission Guide

> **Source of Truth:** Mapped directly to the MyCCS codebase audit (`supabase/migrations/`, `supabase/functions/`, `package.json`, `app.json`, `src/`) and [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) (`v1.0.0`, December 10, 2026).  
> **App Identifiers:** Expo slug `MyCCS` · Android package `com.alexisrellon.MyCCS` · Web Admin `https://myccs-web-admin.pages.dev`

---

## 1. Apple App Store Connect — App Privacy ("Nutrition Labels")

### 1.1 High-Level Declarations
- **Do you or your third-party partners collect data from this app?** → **Yes**
- **Cross-App Tracking (App Tracking Transparency / Guideline 5.1.2):** → **No** (Zero ad SDKs, zero IDFA access, zero cross-app/cross-site tracking; ATT prompt is **not** required).
- **Sign in with Apple Parity (Guideline 4.8):** → **Not Applicable** (`v1.0.0` uses institutional `@lpunetwork.edu.ph` Email/Password + 6-digit OTP + optional TOTP 2FA only; no Google/Facebook/third-party social OAuth is enabled).
- **In-App Account Deletion (Guideline 5.1.1(v)):** → **UI Wired** in `Settings → Privacy, Legal & Account Deletion → Delete Account` (`src/components/SettingsView.tsx`). **Pre-submission blocker:** wire backend `delete-my-account` Edge Function / RPC to anonymize `ON DELETE RESTRICT` rows (`attendance_scans`, `attendance_records`, `certification_key_batches`) and hard-delete `auth.users` so in-app deletion executes automatically end-to-end.

### 1.2 Exact Apple App Privacy Data Category Mapping

| Apple Data Category | Apple Data Type | Collected? | Linked to User? | Used to Track You? | Purpose | Codebase Source |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| **Contact Info** | **Name** | Yes | Yes | No | App Functionality | `public.profiles.full_name_enc` (AES-256 encrypted) |
| **Contact Info** | **Email Address** | Yes | Yes | No | App Functionality | `auth.users.email`, `public.profiles.email_enc`, `email_blind_index` (`@lpunetwork.edu.ph`); Resend SMTP for OTP/reset |
| **Identifiers** | **User ID** | Yes | Yes | No | App Functionality | `auth.users.id`, `public.profiles.id`, `student_id_enc` (AES-256 encrypted), `qr_token` (`v1.<uuid>.<hmac>`) |
| **Identifiers** | **Device ID** *(Push Token)* | Yes (Optional) | Yes | No | App Functionality | `public.push_tokens.expo_push_token`, `platform` (relayed to Expo Push API with content-free payloads) |
| **User Content** | **Photos or Videos** *(Officers/Admins only)* | Yes (Optional) | Yes | No | App Functionality | `org-media` Storage bucket via `compress-image` Edge Function (EXIF stripped, WebP) |
| **User Content** | **Other User Content** | Yes (Optional) | Yes | No | App Functionality | `public.form_submissions.answers_json`, `public.announcements`, `public.events` |
| **Diagnostics / Other** | **Other Diagnostic Data** *(Session & Security Metadata)* | Yes | Yes | No | App Functionality (Fraud Prevention & Security) | `public.user_active_sessions` (`active_session_id`, `device_label`); Supabase/Cloudflare IP & rate-limit logs |
| **Location, Financial Info, Health & Fitness, Contacts, Browsing History, Search History, Purchases, Advertising Data** | *All subtypes* | **No** | N/A | **No** | Not Collected | Verified absent from `package.json`, `app.json`, and `supabase/` |

### 1.3 iOS `PrivacyInfo.xcprivacy` & `Info.plist` Verification Checklist

Because MyCCS uses Expo managed workflow (`app.json` + EAS Build), verify the generated native iOS project (via `expo prebuild` or EAS Build inspection) before App Store submission:

- [ ] **`PrivacyInfo.xcprivacy` (`ios.privacyManifests` in `app.json`):**
  - `NSPrivacyTracking`: `false`
  - `NSPrivacyTrackingDomains`: `[]`
  - `NSPrivacyCollectedDataTypes`: mirror Section 1.2 above (Name, Email Address, User ID, Device ID, Photos/Videos, Other User Content) with `NSPrivacyCollectedDataTypeTracking = false` and `NSPrivacyCollectedDataTypeLinked = true`.
  - `NSPrivacyAccessedAPITypes` (Required Reason APIs used by React Native / Expo SDK / AsyncStorage):
    - `NSPrivacyAccessedAPICategoryUserDefaults` → Reason `CA92.1` (app-only preferences & AsyncStorage)
    - `NSPrivacyAccessedAPICategoryFileTimestamp` → Reason `C617.1` (Expo / Metro / SQLite file access inside app container)
    - `NSPrivacyAccessedAPICategorySystemBootTime` → Reason `35F9.1` (RN timers/animations)
    - `NSPrivacyAccessedAPICategoryDiskSpace` → Reason `E174.1` (Expo / SQLite storage checks)
- [ ] **`Info.plist` Usage Description Strings (`ios.infoPlist` in `app.json`):**
  - `NSCameraUsageDescription` *(required once `expo-camera` is installed)*: `"MyCCS uses the camera only when authorized officers scan student Digital ID QR passes for event attendance. No photos or videos are saved."`
  - `NSPhotoLibraryUsageDescription` *(if native image picker is used for org media)*: `"MyCCS accesses your photo library only when officers or admins select an organization logo, cover image, or event flyer to upload."`
  - Confirm **no** unused `NSLocationWhenInUseUsageDescription`, `NSMicrophoneUsageDescription`, `NSContactsUsageDescription`, or `NSUserTrackingUsageDescription` keys exist.
- [ ] **App Store Connect URLs:**
  - **Privacy Policy URL:** `[INSERT PUBLIC HTTPS URL — e.g., https://myccs-web-admin.pages.dev/privacy]`
  - **Developer Entity Name:** Must exactly match the PIC name in `PRIVACY_POLICY.md`.

---

## 2. Google Play Console — Data Safety Form & Account Deletion Mapping

### 2.1 High-Level Data Safety Answers
- **Does your app collect or share any of the required user data types?** → **Yes**
- **Is all of the user data collected by your app encrypted in transit?** → **Yes** (HTTPS/TLS enforced across Supabase Auth, PostgREST, Storage, Edge Functions, Resend SMTP, and Expo Push API).
- **Do you provide a way for users to request that their data is deleted?** → **Yes** (In-app via `Settings → Privacy, Legal & Account Deletion → Delete Account` + external Web Deletion URL).
- **Does your app contain ads?** → **No**
- **Does your app use Advertising ID (`AD_ID`)?** → **No**
- **Target Audience:** **18 and over** (College students and university faculty; **not** directed to children under 13).

> **Google Play "Collected" vs. "Shared" Note:** Under Google Play's Data Safety policy, transferring user data to **service providers** (processors like Supabase, Resend, Expo, Cloudflare) strictly to process data on the developer's behalf is classified as **Collected (Not Shared)** — **not** third-party "Sharing".

### 2.2 Exact Google Play Data Safety Taxonomy Mapping

| Google Play Category | Google Play Data Type | Collected? | Shared? | Processed Ephemerally? | Required or Optional? | Encrypted in Transit? | User Can Request Deletion? | Purpose | Codebase Source |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Personal info** | **Name** | Yes | No *(service providers only)* | No | Required | Yes | Yes | App functionality, Account management | `public.profiles.full_name_enc` |
| **Personal info** | **Email address** | Yes | No *(service providers only)* | No | Required | Yes | Yes | App functionality, Account management | `auth.users.email`, `public.profiles.email_enc`, Resend SMTP |
| **Personal info** | **User IDs** | Yes | No *(service providers only)* | No | Required | Yes | Yes | App functionality, Account management | `auth.users.id`, `profiles.student_id_enc`, `profiles.qr_token` |
| **Photos and videos** | **Photos** *(Officers/Admins only)* | Yes | No *(service providers only)* | No | Optional | Yes | Yes | App functionality | `org-media` bucket via `compress-image` (EXIF stripped) |
| **App activity** | **Other user-generated content** | Yes | No *(service providers only)* | No | Optional | Yes | Yes | App functionality | `form_submissions.answers_json`, `announcements`, `events` |
| **App activity** | **Other actions** *(Event registrations, attendance, key views)* | Yes | No *(service providers only)* | No | Optional | Yes | Yes | App functionality | `event_registrations`, `attendance_records`, `certification_keys.viewed_at` |
| **Device or other IDs** | **Device or other IDs** *(Expo Push Token & Session ID)* | Yes | No *(service providers only)* | No | Optional (Push) / Required (Session) | Yes | Yes | App functionality, Fraud prevention & security | `push_tokens.expo_push_token`, `user_active_sessions` |
| **Location, Financial info, Health & fitness, Messages, Audio, Files & docs, Calendar, Contacts, Web browsing, App info & performance (crash/analytics SDKs)** | *All subtypes* | **No** | **No** | N/A | N/A | N/A | N/A | Not Collected | Verified absent from codebase |

### 2.3 Google Play Console Mandatory Fields Checklist
- [ ] **Privacy Policy URL (App Content → Privacy Policy):** Public, non-authenticated HTTPS page hosting `PRIVACY_POLICY.md` (e.g., `https://myccs-web-admin.pages.dev/privacy`). Must load in a standard browser without sign-in.
- [ ] **Account Deletion URL (App Content → Data Safety → Delete account URL):** Public, non-authenticated HTTPS page (e.g., `https://myccs-web-admin.pages.dev/delete-account`) displaying:
  - Developer/App name (**MyCCS**) matching Play Store listing;
  - Steps to request account deletion without the app installed (web form or verified `@lpunetwork.edu.ph` email to DPO);
  - Exact list of data permanently deleted vs. temporarily retained/anonymized and retention timeframe.
- [ ] **In-App Account Deletion Path:** Accessible in `Settings → Privacy, Legal & Account Deletion → Delete Account`.
- [ ] **Android Permissions Audit (`app.json` / `AndroidManifest.xml`):**
  - Confirm `CAMERA` permission is only requested once `expo-camera` is wired and preceded by the prominent disclosure in `OfficerQrScannerView.tsx`.
  - Confirm `POST_NOTIFICATIONS` (Android 13+) is only requested once `expo-notifications` is wired and preceded by the prominent disclosure in `SettingsView.tsx` / onboarding.
  - Confirm `com.google.android.gms.permission.AD_ID` is **not** declared.

---

## 3. Pre-Submission Engineering & Legal Blockers (Must Complete Before Store Release)

1. **Host Public Legal Pages:** Add public, unauthenticated routes (`/privacy` and `/delete-account`) to `web-admin/` (Cloudflare Pages) outside the admin auth guard so both stores' automated crawlers and uninstalled users can access them.
2. **Wire Automated Backend Account Deletion:** Implement a `SECURITY DEFINER` RPC or Edge Function (`delete-my-account`) that anonymizes/clears `ON DELETE RESTRICT` foreign keys (`attendance_scans`, `attendance_records`, `certification_key_batches`), purges `profiles` PII, and deletes the user from `auth.users`, then connect it to `SettingsView`'s `onDeleteAccount` prop.
3. **Replace All Placeholders:** Fill in all `[INSERT ...]` PIC entity name, DPO contact info, production Supabase AWS region, and live HTTPS URLs in `PRIVACY_POLICY.md` and `src/legal/privacyPolicyContent.ts`.
4. **DPO & Legal Sign-Off:** Review all `[⚠️ LEGAL REVIEW REQUIRED]` markers in `PRIVACY_POLICY.md` (RA 10173 Sec. 13 SPI consent, cross-border DPAs, retention schedules, 16–17-year-old freshmen consent).
5. **Re-Audit Upon Roadmap Feature Launch:** When `spec-06b-guest-passes` (Cloudflare Turnstile + `event_guests`), `expo-camera`, or `expo-notifications` ship, update `app.json` (`ios.privacyManifests`, `ios.infoPlist`), `PRIVACY_POLICY.md`, and both store consoles before releasing that build.
