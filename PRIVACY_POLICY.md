# MyCCS Privacy Policy

> **Disclaimer:** This document is generated for compliance preparation and informational purposes only and does not constitute formal legal advice. Before publishing to the Apple App Store, Google Play Store, or public web hosting, have the Personal Information Controller's designated Data Protection Officer (DPO) and Philippine legal counsel review every section marked `[⚠️ LEGAL REVIEW REQUIRED]`.

---

## Pre-Upload Checklist (DPO & Engineering) — complete before publishing

Full detail: [STORE_PRIVACY_SUBMISSION.md](./STORE_PRIVACY_SUBMISSION.md) §0. Never fabricate a PIC or DPO value.

**Placeholders for the DPO**
- [ ] PIC legal entity name — Part 1, Preamble, §11
- [ ] DPO full name, email, phone and office address — Part 1, Preamble, §6, §8, §11
- [ ] Public Privacy Policy URL and Account Deletion URL — Part 1, §6, §11
- [ ] Effective date — Part 2 header
- [ ] Production Supabase region — §3
- [ ] Institutional retention period — §5
- [ ] Deletion processing SLA (§6), request response timeframe (§8), notice period (§10)
- [ ] Data Processing Agreements with Supabase, Resend, Expo, and Cloudflare — §3
- [ ] Sign-off on every `[⚠️ LEGAL REVIEW REQUIRED]` marker — §1.2, §1.3, §5, §9

**Engineering items this policy depends on**
- [x] **E1** Officer offline SQLite wipe on Sign Out and account deletion (`OfflineAttendanceStore.clearAllData` wired into `signOutCurrentSession` and `deleteCurrentAccount`, plus AES-256-GCM encryption of pending `qr_token` and `android.allowBackup: false` in `app.json`).
- [x] **E2** Android Photo Picker (`expo-image-picker` / `PickVisualMedia`) wired into organization media and event flyer uploads with `cameraPermission: false` and `microphonePermission: false`.
- [x] **E3** `expo-camera` is active in v1.0.0 with `NSCameraUsageDescription` in `app.json:16`, in-context rationale, paused unmount, and a visible "Camera live" indicator.

---

## Part 1: Privacy Policy Summary (Quick Reference)

| Attribute | Details |
| :--- | :--- |
| **Product Name** | **MyCCS** (College of Computer Studies Department Mobile Application & Web Admin Portal) |
| **Policy Version & Last Updated** | `v1.0.0` — December 10, 2026 |
| **Personal Information Controller (PIC)** | `[INSERT OFFICIAL INSTITUTION / ENTITY NAME — e.g., Lyceum of the Philippines University — College of Computer Studies / VeloBuild Developer Account Name (must match Apple App Store Connect & Google Play Console Developer Name)]` |
| **Data Protection Officer (DPO)** | `[INSERT DPO FULL NAME]`, `[INSERT DPO EMAIL — e.g., dpo@lpunetwork.edu.ph]`, `[INSERT DPO PHONE & OFFICE ADDRESS]` |
| **Public Privacy Policy URL** | `[INSERT PUBLIC HOSTED URL — e.g., https://myccs-web-admin.pages.dev/privacy]` *(Required for Apple App Store Connect & Google Play Console)* |
| **Web Account Deletion Request URL** | `[INSERT PUBLIC WEB DELETION URL — e.g., https://myccs-web-admin.pages.dev/delete-account]` *(Required for Google Play Data Safety)* |
| **Governing Jurisdiction** | **Republic of the Philippines** — Data Privacy Act of 2012 (**Republic Act No. 10173**), its Implementing Rules and Regulations (IRR), and **National Privacy Commission (NPC)** issuances |
| **Target Users** | Verified `@lpunetwork.edu.ph` college students, student organization officers, and CCS faculty/administrators in the Philippines (plus planned open-event guests in a future release) |
| **Personal Information (PI) Collected** | Full name, institutional email (`@lpunetwork.edu.ph`), opaque QR pass token, session/device labels, Expo push notification token & OS platform (planned; not collected in `v1.0.0`), organization memberships, event registrations, form answers, notification logs, and server IP/connection logs |
| **Sensitive Personal Information (SPI) Collected** | Student ID number (AES-256 encrypted at rest; never displayed on QR passes or shared with peers), institutional education affiliation & role (`student`, `officer`, `admin`), academic certification voucher assignments (AES-256-GCM encrypted), event attendance records, and any sensitive details voluntarily entered in free-text form responses |
| **Third-Party Personal Information Processors (PIPs)** | **Supabase, Inc.** (cloud database, authentication, storage, Edge Functions), **Resend** (transactional OTP & password reset email SMTP), **Expo / 650 Industries, Inc.** (content-free push notification routing), **Cloudflare, Inc.** (Web Admin hosting; planned Turnstile bot protection for future guest passes) |
| **Data Selling / Cross-App Tracking** | **None.** MyCCS does **not** sell personal data, displays **no** third-party ads, and performs **no** cross-app tracking (no IDFA/AAID, no third-party analytics or ad SDKs) |
| **Key Data Subject Rights (RA 10173 Sec. 16)** | Right to be Informed, Object, Access, Rectification, Erasure or Blocking, Damages/Indemnification, Data Portability, and Right to Lodge a Complaint with the **National Privacy Commission (NPC)** |

---

## Part 2: Full Privacy Policy Document

**Effective Date:** `[INSERT EFFECTIVE DATE — e.g., December 10, 2026]`  
**Last Updated:** December 10, 2026  
**Policy Version:** `1.0.0`

### Preamble & Data Privacy Commitment

This Privacy Policy explains how **`[INSERT PIC LEGAL ENTITY / DEVELOPER NAME]`** ("**we**", "**us**", or "**MyCCS**"), acting as the **Personal Information Controller (PIC)** under the **Philippine Data Privacy Act of 2012 (Republic Act No. 10173)** and its Implementing Rules and Regulations (**IRR**), collects, uses, stores, protects, shares, and disposes of your personal data when you use:

1. The **MyCCS Mobile Application** (iOS and Android, package `com.velobuild.myccs`); and
2. The **MyCCS Web Admin Portal** (for authorized College of Computer Studies faculty and administrators).

We process all personal data strictly in accordance with the three General Data Privacy Principles under **Section 11 of RA 10173** and **Section 18 of its IRR**:
- **Transparency:** You are informed of the exact nature, purpose, and extent of personal data processing before collection.
- **Legitimate Purpose:** Data is collected and processed solely for declared, specified, and legitimate academic, student-organization, and department administration purposes.
- **Proportionality:** Only the minimum personal data adequate, relevant, and strictly necessary for each feature is collected.

If you have questions about this Privacy Policy or wish to exercise your rights under RA 10173, contact our Data Protection Officer (DPO) at **`[INSERT DPO EMAIL]`**.

---

### 1. Personal Information vs. Sensitive Personal Information We Collect

Under **Section 3(g)** and **Section 3(l) of RA 10173**, we separate **Personal Information (PI)** from **Sensitive Personal Information (SPI)** and clearly distinguish between **currently live features (`v1.0.0`)** and **planned roadmap features** not yet active in production.

#### 1.1 Personal Information (PI) — Live in `v1.0.0`

| Data Field / Category | Source / Table | Mandatory or Optional | Collection Method | Processing Purpose | Lawful Basis (RA 10173 Sec. 12) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Full Name** (`full_name_enc`) | `public.profiles` (AES-256 encrypted) | Mandatory | Entered directly at sign-up (editable in Profile) | Display your identity on your Digital CCS Pass, organization membership rosters, and officer attendance verification screens | Sec. 12(a) Consent; Sec. 12(b) Fulfillment of institutional service |
| **Institutional Email Address** (`email`, `email_enc`, `email_blind_index`) | `auth.users`, `public.profiles` (AES-256 encrypted + HMAC-SHA256 blind index) | Mandatory | Entered directly at sign-up (`@lpunetwork.edu.ph` only) | Verify institutional eligibility via 6-digit email OTP, sign in, reset passwords, and privately match GMetrix certification voucher CSVs via blind index | Sec. 12(a) Consent; Sec. 12(b) Contract/Service delivery |
| **Account Credentials & 2FA/TOTP Factors** | `auth.users`, `auth.mfa_factors` | Password mandatory; TOTP 2FA optional | Entered/enrolled directly by user | Authenticate your account and optionally protect sign-in with Time-Based One-Time Password (TOTP) 2FA | Sec. 12(b) Service delivery; Sec. 12(f) Legitimate interest (account security) |
| **Opaque Permanent QR Pass Token** (`qr_token`) | `public.profiles` (`v1.<uuid>.<hmac>`) | Mandatory (auto-generated) | Generated server-side on profile provisioning | Provide an offline-verifiable digital attendance credential without exposing your Student ID | Sec. 12(b) Service delivery |
| **Active Session & Device Label** (`active_session_id`, `device_label`) | `public.user_active_sessions` | Mandatory (automatic) | Generated automatically on sign-in | Enforce single-active-session security and immediately revoke displaced sessions across devices | Sec. 12(f) Legitimate interest (prevent unauthorized account sharing/takeover) |
| **Push Notification Token & OS Platform** (`expo_push_token`, `platform`) | `public.push_tokens` | **Planned** (not collected in `v1.0.0`) | Collected only after push notifications ship and you grant the OS notification permission | Deliver content-free push alerts for GMetrix key assignments, organization applications, and events | Sec. 12(a) Consent |
| **In-App Notification History** | `public.notifications` | Automatic | Generated by department/org actions | Display your personal alert inbox (`gmetrix_key`, `org_application`, `event`) and read state | Sec. 12(b) Service delivery |
| **Organization Media Uploads** (Officers/Admins only) | `org-media` Storage bucket (public WebP) | Optional (Officers/Admins only) | Selected and uploaded by authorized officers/admins | Publish organization logos, cover images, and event flyers (all EXIF metadata is stripped server-side before storage) | Sec. 12(a) Consent; Sec. 12(b) Service delivery |
| **Technical Connection & Server Logs** (IP address, request timestamps, user-agent) | Supabase & Cloudflare infrastructure logs | Automatic | Collected automatically by cloud processors | Maintain network security, rate-limit authentication/OTP abuse, and troubleshoot service reliability | Sec. 12(f) Legitimate interest (infrastructure security) |

#### 1.2 Sensitive Personal Information (SPI) — Live in `v1.0.0`

`[⚠️ LEGAL REVIEW REQUIRED]` *Under Section 3(l)(2) and Section 3(l)(3) of RA 10173, information about an individual's education and unique institutional/government-issued identifiers may be classified as Sensitive Personal Information. Confirm with the DPO and legal counsel whether explicit, unbundled written/electronic consent (Section 13(a)) is required for all items below.*

| Data Field / Category | Source / Table | Mandatory or Optional | Protection Mechanism | Processing Purpose | Lawful Basis (RA 10173 Sec. 13) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Private Student ID Number** (`student_id_enc`) | `public.profiles` | Mandatory | **AES-256 encrypted at rest** (`pgcrypto` via Vault keys); **never** exposed in client APIs, **never** encoded in QR passes, and **never** visible to other students | Institutional identity verification and administrative record alignment within CCS | Sec. 13(a) Explicit unbundled consent at registration |
| **Educational Affiliation & Department Role** (`@lpunetwork.edu.ph`, `role`: `student` \| `officer` \| `admin`) | `auth.users`, `public.profiles`, `public.org_memberships` | Mandatory | Enforced by server-side domain Auth Hook and PostgreSQL Row-Level Security (RLS) | Restrict platform access to verified CCS community members and enforce role-based permissions | Sec. 13(a) Explicit consent; Sec. 13(b) Institutional/academic administration |
| **Academic Certification Keys & Assignment Logs** (`key_code_enc`, `assigned_at`, `viewed_at`) | `public.certification_keys` | Optional (Admin-assigned) | **AES-256-GCM encrypted at rest**; decrypted only on authenticated request with `Cache-Control: no-store`; **never** included in push notification payloads | Securely distribute GMetrix and academic certification vouchers to assigned students | Sec. 13(a) Explicit consent; Sec. 13(b) Educational program fulfillment |
| **Event Registration & Physical Attendance Records** (`checked_in_at`, `checked_out_at`, `status`, `adjusted_scanned_at`) | `public.event_registrations`, `public.attendance_scans`, `public.attendance_records` | Optional (per event) | RLS-restricted to the student and authorized host-org officers/admins; the officer offline cache stores display names AES-256-GCM encrypted on device and clears QR tokens once their scan syncs | Record verified attendance at CCS onsite/online events and gate online meeting URLs to registered attendees | Sec. 13(a) Explicit consent; Sec. 13(b) Academic/org event verification |
| **Organization Application & Event Evaluation Form Responses** (`answers_json`) | `public.form_submissions` | Optional (per form) | RLS-restricted to the submitting user and authorized org officers/admins; **excluded** from unencrypted local AsyncStorage cache | Process student organization membership applications and aggregate post-event evaluation metrics | Sec. 13(a) Explicit consent (and avoid entering unnecessary health/government-ID SPI in free-text fields) |

#### 1.3 Planned / Upcoming Roadmap Features (Not Yet Active in `v1.0.0`)

To maintain full transparency against our published product roadmap (`openspec/ROADMAP.md`), the following data processing activities are **planned for future releases** and are **not active** in `v1.0.0`:
- **Open-Event Guest Passes (`spec-06b-guest-passes`, planned):** If enabled in a future release, non-CCS guests registering for open events via public web or kiosk routes will provide their name and email (encrypted at rest + blind-indexed) with explicit consent and Cloudflare Turnstile anti-bot verification, subject to an automated 30-day post-event PII purge (`purge_guest_pii()`). `[⚠️ LEGAL REVIEW REQUIRED — DPO to confirm official guest retention period before launch.]`
- **Native Push Notifications (`expo-notifications`, planned):** The OS notification permission will be requested only when push notifications ship, in context, with a prominent pre-permission disclosure.
- **Passkey / WebAuthn Sign-In (planned):** Optional passwordless sign-in via platform authenticators may be introduced in a future update.

---

### 2. Device Permissions & Local Storage

MyCCS requests only the minimum device capabilities required for specific user-initiated features:

| Device Capability / Storage | Status in `v1.0.0` | Why It Is Used | User Control |
| :--- | :--- | :--- | :--- |
| **Screen Brightness** (`expo-brightness`) | Active (user-triggered) | User-triggered screen brightness boost while viewing Digital ID (window-scoped; no system permission required; restored automatically). Raised when you tap **Max brightness** on your Digital ID QR pass so officers can scan it easily | Manual toggle on Identity Pass |
| **Camera** (QR Attendance Scanner) | Installed (`expo-camera`); active status to be confirmed before release (E3) | Used **only** by authorized officers on demand to scan student QR passes during events; no photos or videos are recorded or stored | On-demand OS permission; revocable in OS Settings |
| **Push Notifications** | **Planned** — no notification permission is requested until push notifications ship | Once shipped, delivers content-free alerts when a GMetrix certification key is assigned, an organization application is reviewed, or an event alert is sent | Optional OS permission; revocable in OS Settings |
| **Photo Picker** (Android `PickVisualMedia`) | Used only by Officers/Admins | Allows authorized officers/admins to select one organization logo, cover image, or event flyer through the system photo picker. No broad storage or media-library permission is requested. EXIF metadata (including GPS coordinates) is stripped before storage | On-demand system picker |
| **Expo SecureStore** (Encrypted Keychain/Keystore) | Active | Stores your Supabase authentication session tokens securely on-device using OS-level hardware encryption | Cleared immediately on Sign Out |
| **AsyncStorage** (Local Query Cache) | Active | Caches non-sensitive read data (announcements, department info, org directory, events) for up to 24 hours for fast offline-first viewing. Sensitive families (`cert-keys`, `membership-applications`, `form-submission`, `evaluation-submission`, `evaluation-metrics`) are **strictly excluded** from AsyncStorage and kept in-memory only | Cleared immediately on Sign Out or account switch |
| **Local Offline SQLite** (Officers only) | Active (fail-closed adapter) | Queues QR scan records and event roster entries on officer devices during zero-connectivity events until they sync to Supabase. Student display names are AES-256-GCM encrypted with a key held in the device keystore; QR tokens are cleared from the local table once their scan syncs | Removed when synced; wiped on Sign Out and account deletion (E1) |

MyCCS does **not** request or access: GPS/precise location, contacts, microphone, SMS/call logs, health/fitness sensors, or advertising identifiers (IDFA/AAID).

---

### 3. Third-Party Personal Information Processors (PIPs) & Cross-Border Data Transfers

`[⚠️ LEGAL REVIEW REQUIRED]` *Under Section 21 of RA 10173 and NPC Advisory Opinion / Circular guidelines on outsourcing and cross-border transfers, ensure a signed Data Processing Agreement (DPA) is executed with each processor below and confirm the exact Supabase AWS region configured for production.*

We do **not** sell, rent, or trade your personal data. We share personal data **only** with the following trusted Personal Information Processors (PIPs) strictly as necessary to operate MyCCS:

| Processor | Role & Purpose | Data Processed | Hosting / Transfer Location | Cross-Border Safeguards |
| :--- | :--- | :--- | :--- | :--- |
| **Supabase, Inc.** | Primary cloud infrastructure: PostgreSQL database, Authentication, Storage (`org-media`), Realtime session broadcast, and Deno Edge Functions | All account, profile (AES-256 encrypted PII), organization, event, attendance, certification key (AES-256-GCM encrypted), and form data; standard connection/IP logs | Hosted cloud region outside the Philippines (e.g., AWS Singapore `ap-southeast-1` or US — `[CONFIRM EXACT PRODUCTION REGION]`) | TLS 1.2+/1.3 in transit, AES-256 at rest, PostgreSQL RLS, Vault-managed encryption keys, and Supabase DPA |
| **Resend** (`smtp.resend.com`) | Custom SMTP transactional email delivery | Institutional email address (`@lpunetwork.edu.ph`), 6-digit signup OTP codes, and password reset links | United States / global cloud infrastructure | TLS-encrypted SMTP transport; used strictly for transactional authentication emails |
| **Expo (650 Industries, Inc.)** | Push notification relay (`exp.host/--/api/v2/push/send`) | Expo push token (`ExponentPushToken[...]`) and **content-free** notification text/deep link (no raw GMetrix keys, no Student IDs, no student names) | United States / global cloud infrastructure | HTTPS/TLS in transit; content-free payload architecture |
| **Cloudflare, Inc.** | Web Admin static SPA hosting (`Cloudflare Pages`); planned Turnstile anti-bot verification for future guest routes | Standard HTTP/IP edge logs for Web Admin faculty/admin users (and Turnstile challenge tokens if future guest passes are enabled) | Global edge network (including Manila PoP) | HTTPS/TLS in transit; zero-PII static frontend bundle |
| **Third-Party Video Conferencing Providers** (Zoom, Google Meet, Microsoft Teams) | External online event links opened by registered students | Only when you voluntarily click an online event meeting URL to leave MyCCS; governed by that provider's own privacy policy | Provider-determined | Validated HTTPS allowlist; MyCCS does not transmit your Student ID or credentials to these providers |

---

### 4. Data Collection, Use & Sharing Summary (App Store & Google Play Alignment)

| Data Category | Collected? | Linked to User Identity? | Used for Cross-App Tracking? | Shared with Third Parties? | Purpose |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Contact Info** (Full Name, `@lpunetwork.edu.ph` Email) | Yes | Yes | No | Processors only (Supabase, Resend SMTP) | App Functionality (Auth, Digital Pass, Key Matching) |
| **Identifiers** (User UUID, Private Student ID, Opaque QR Token, Push Token) | Yes | Yes | No | Processors only (Supabase, Expo Push) | App Functionality & Account Security |
| **User Content** (Form Submissions, Org/Event Posts & Media) | Yes | Yes | No | Processors only (Supabase) | App Functionality |
| **Diagnostics / Security Logs** (Session ID, Device Label, Server IP Logs) | Yes | Yes (Session) / No (Infra) | No | Processors only (Supabase, Cloudflare) | Fraud Prevention, Single-Session Security & Reliability |
| **Location, Financial, Health, Contacts, Browsing, Search, Ad Data** | **No** | N/A | **No** | **No** | Not collected |

---

### 5. Data Retention & Secure Disposal

`[⚠️ LEGAL REVIEW REQUIRED]` *Confirm exact academic-record retention schedules with the CCS Dean, University Registrar, and DPO to align with CHED/institutional archiving rules and RA 10173 IRR Section 19(d).*

We retain personal data only for as long as necessary to fulfill the legitimate purposes described in this Policy or as required by Philippine law and institutional academic policies:

| Data Category | Retention Period | Disposal / Anonymization Method |
| :--- | :--- | :--- |
| **Active User Accounts & Profiles** (`auth.users`, `profiles`) | Duration of active enrollment/employment at LPU CCS, or until you request account deletion | Permanent erasure from `auth.users` and cascading deletion of personal profile/PII tables upon verified deletion request; Vault-encrypted fields become cryptographically unrecoverable |
| **Local Device Auth Tokens & Query Cache** (`SecureStore`, `AsyncStorage`) | Active session only (AsyncStorage cache max 24 hours) | Wiped immediately upon Sign Out, session displacement, or account deletion |
| **Officer Offline SQLite Cache** (`local_attendance_scans`, `local_event_roster`) | Until each scan or roster entry syncs to the server | Cleared from the device once synced; wiped on Sign Out and account deletion (E1) |
| **Push Notification Tokens** (`push_tokens`) | Until sign-out, device unregistration, or `DeviceNotRegistered` feedback from Expo Push | Permanently deleted from `public.push_tokens` |
| **Event Attendance Records & Audit Logs** (`attendance_scans`, `attendance_records`, `certification_key_batches`) | `[INSERT INSTITUTIONAL RETENTION — e.g., 1 academic year / 5 years for academic accreditation audit]` | `[⚠️ LEGAL REVIEW REQUIRED]` Upon account deletion, direct PII in `profiles` is removed/anonymized while non-identifying aggregate attendance counts or required institutional audit records are anonymized or purged per retention schedule |
| **Organization Media** (`org-media` bucket) | Duration of active organization/event | Manual or administrative deletion from Supabase Storage when replaced or retired |
| **Planned Open-Event Guest PII** (`event_guests`, future feature) | 30 days after event end (default) | Automated daily `pg_cron` purge (`purge_guest_pii()`) overwriting encrypted name/email and blind index |

---

### 6. Account & Data Deletion (In-App and Web Requests)

In compliance with **RA 10173 Section 16(e)** (Right to Erasure or Blocking), **Apple App Store Review Guideline 5.1.1(v)**, and the **Google Play Account Deletion Policy**, you may request permanent deletion of your MyCCS account and associated personal data at any time.

#### Option A: In-App Account Deletion (Inside MyCCS)
1. Open the **MyCCS** app and sign in to your account.
2. Tap the **Settings** icon (gear icon in the top-right header).
3. Scroll to the **Privacy, Legal & Account Deletion** section.
4. Tap **Delete Account**, review the deletion summary, and confirm your permanent deletion request.
5. Our servers permanently delete your account, and your local session, SecureStore credentials, and cached data are cleared from the device.

#### Option B: External / Web Deletion Request (If You Uninstalled the App)
If you no longer have the MyCCS app installed, you may request permanent account deletion without reinstalling by:
1. Visiting our public Account Deletion Request page at **`[INSERT PUBLIC WEB DELETION URL — e.g., https://myccs-web-admin.pages.dev/delete-account]`**; **or**
2. Sending an email from your registered `@lpunetwork.edu.ph` address to **`[INSERT DPO EMAIL — e.g., dpo@lpunetwork.edu.ph]`** with the subject line **`MyCCS Account Deletion Request`**.

#### What Happens When You Delete Your Account
- **Permanently Deleted:** Your `auth.users` login credentials and MFA factors, encrypted `profiles` record (Full Name, Institutional Email, Student ID, QR Pass Token), active session records, push tokens, notification inbox, organization memberships, event registrations, form submissions, and assigned certification key records.
- **Temporarily Retained / Anonymized for Legal or Institutional Obligations:** `[⚠️ LEGAL REVIEW REQUIRED]` Historical attendance audit entries (`attendance_scans`, `attendance_records`) and admin batch audit logs (`certification_key_batches`) may be anonymized or retained only for the minimum period required by university academic/accreditation rules or Philippine law before permanent disposal.
- **Processing Timeframe:** Verified deletion requests are processed within **`[INSERT SLA — e.g., 15 business days]`** (and no later than 30 calendar days) in accordance with NPC guidelines.

---

### 7. Security Measures

We implement organizational, physical, and technical security measures mandated by **Section 20 of RA 10173**:
- **Encryption in Transit:** All mobile, web admin, API, and database communications use HTTPS/TLS.
- **Field-Level Encryption at Rest:** Student IDs, full names, and emails are encrypted in PostgreSQL using AES-256 (`pgcrypto`) with Supabase Vault-managed keys supporting multi-version key rotation; GMetrix certification keys are encrypted with AES-256-GCM.
- **Blind Indexing:** Email matching for GMetrix CSV imports uses keyed HMAC-SHA256 blind indexes so plaintext emails are not exposed in lookup tables.
- **Strict Access Controls:** PostgreSQL Row-Level Security (`ENABLE` + `FORCE RLS`) and explicit `GRANT`s isolate user data by role (`student`, `officer`, `admin`), reinforced by single-active-session enforcement and optional TOTP Two-Factor Authentication (2FA).
- **Sensitive Cache Isolation:** Certification keys and form submissions are strictly excluded from unencrypted local AsyncStorage.
- **Offline Cache Encryption:** Student display names in the officer offline SQLite cache are encrypted with AES-256-GCM on the device.
- **Media Metadata Stripping:** Uploaded organization and event images are re-encoded to WebP with all EXIF metadata stripped server-side.
- **Breach Notification:** In the event of a personal data breach requiring notification under **NPC Circular No. 16-03**, we will notify the **National Privacy Commission** and affected data subjects within **72 hours** of knowledge or reasonable belief that a breach occurred.

No digital system is 100% immune to risk; however, we continuously audit our codebase (CodeQL, Snyk, RLS test suites, and RA 10173 PII release audits) to protect your data.

---

### 8. Your Rights as a Data Subject (RA 10173 Section 16)

Under **Section 16 of Republic Act No. 10173**, you have the following statutory rights:
1. **Right to be Informed:** To be informed whether your personal data is being or has been processed, including the purpose, scope, recipients, and retention period.
2. **Right to Object:** To object to the processing of your personal data (including withdrawing consent for optional features such as push notifications or organization forms), subject to legal or institutional requirements.
3. **Right to Access:** To obtain reasonable access to your personal data held by MyCCS, its sources, recipients, and processing methods.
4. **Right to Rectification:** To dispute and have inaccurate or erroneous personal data corrected without undue delay (you may update your Full Name directly inside the app's Profile screen, or contact the DPO for other corrections).
5. **Right to Erasure or Blocking:** To suspend, withdraw, or order the blocking, removal, or destruction of your personal data from our systems when it is incomplete, outdated, unlawfully obtained, or no longer necessary for its declared purpose.
6. **Right to Damages / Indemnification:** To be indemnified for any damages sustained due to inaccurate, incomplete, outdated, false, unlawfully obtained, or unauthorized use of your personal data.
7. **Right to Data Portability:** To obtain a copy of your electronically processed personal data in a structured, commonly used electronic format.
8. **Right to Lodge a Complaint with the NPC:** If you believe your data privacy rights have been violated, you have the right to file a complaint with the **National Privacy Commission (NPC)**:
   - **Website:** https://privacy.gov.ph
   - **Address:** 5th Floor, Philippine International Convention Center (PICC), Vicente Sotto Street, Pasay City, Metro Manila 1307, Philippines
   - **Email:** info@privacy.gov.ph / complaints@privacy.gov.ph

To exercise any of these rights, email our DPO at **`[INSERT DPO EMAIL]`**. We will verify your institutional identity and respond within **`[INSERT RESPONSE TIMEFRAME — e.g., 15 business days]`**.

---

### 9. Children's Privacy & Minimum Age Requirement

MyCCS is designed exclusively for **college students, student organization officers, and university faculty/administrators** holding verified `@lpunetwork.edu.ph` institutional accounts (typically aged **18 years and older**). We do **not** knowingly collect personal data from children under **13 years of age** (and we configure Apple App Store and Google Play Target Audience ratings strictly for college/adult audiences, not directed to children).

`[⚠️ LEGAL REVIEW REQUIRED]` *Under Philippine law, individuals under 18 are minors. If any incoming college freshmen using `@lpunetwork.edu.ph` accounts are aged 16–17, confirm with the DPO and university legal counsel whether parental/guardian consent collected during university enrollment covers MyCCS academic/department processing.* If we learn that personal data of a child under 13 has been collected without verified legal authority, we will promptly delete it.

---

### 10. Changes to This Privacy Policy

We may update this Privacy Policy to reflect new features (such as planned roadmap milestones), security enhancements, or NPC regulatory updates. When we make material changes:
- We will update the **Last Updated** date and **Policy Version** in this document and inside the MyCCS app.
- We will notify you via an in-app notice or department announcement at least **`[INSERT NOTICE PERIOD — e.g., 15 or 30 days]`** before material changes take effect.
- Where required by RA 10173 (such as new processing purposes or new SPI collection), we will request fresh, unbundled consent.

---

### 11. Contact Information (PIC & DPO)

- **Personal Information Controller (PIC):** `[INSERT OFFICIAL ENTITY / DEVELOPER NAME]`
- **Data Protection Officer (DPO):** `[INSERT DPO FULL NAME]`
- **Privacy & Data Subject Requests Email:** `[INSERT DPO EMAIL — e.g., dpo@lpunetwork.edu.ph]`
- **Office Address:** `[INSERT COLLEGE OF COMPUTER STUDIES / UNIVERSITY ADDRESS, PHILIPPINES]`
- **Public Privacy Policy URL:** `[INSERT PUBLIC HOSTED URL]`
- **Account Deletion Request URL:** `[INSERT PUBLIC WEB DELETION URL]`

---

## Part 3: Customization & Compliance Notes (Internal Engineering & Legal Checklist)

### Items Marked `[⚠️ LEGAL REVIEW REQUIRED]`
1. **SPI Classification & Unbundled Consent (Section 1.2):** Confirm with the DPO whether Student ID, educational role, attendance records, and certification voucher assignments require explicit RA 10173 Sec. 13(a) opt-in consent at sign-up (implemented as an unbundled opt-in checkbox in `AuthIdentityScreen.tsx`).
2. **Cross-Border Cloud Hosting & DPAs (Section 3):** Confirm the exact Supabase production AWS region and execute Data Processing Agreements (DPAs) with Supabase, Resend, Expo, and Cloudflare.
3. **Retention Schedules & Audit-Record Anonymization (Section 5 & 6):** Confirm exact university retention periods for `attendance_scans`, `attendance_records`, and `certification_key_batches`. Engineering status: `delete-my-account` is implemented and wired. Migration `20261211000001_account_deletion_anonymize.sql` sets the references on these tables to `ON DELETE SET NULL`, so deletion runs end to end.
4. **Minors Aged 16–17 (Section 9):** Confirm whether university enrollment consent covers 16–17-year-old freshmen using `@lpunetwork.edu.ph`.
5. **Planned Guest Pass Retention (Section 1.3 & 5):** Confirm the 30-day `GUEST_RETENTION_DAYS` purge window before activating `spec-06b-guest-passes`.

### Pre-Publication Checklist
- [ ] Replace all `[INSERT ...]` placeholders with verified PIC entity name, DPO contact details, and live HTTPS URLs.
- [ ] Verify PIC / Developer Name matches Apple App Store Connect and Google Play Console developer account identity.
- [ ] Publish `PRIVACY_POLICY.md` at a public, non-authenticated HTTPS URL (e.g., `/privacy` route on Cloudflare Pages) and publish a public `/delete-account` page for Google Play compliance.
- [ ] Complete DPO & Philippine legal counsel sign-off.
- [ ] Sync any final legal edits into `shared/legal-content.ts` (rendered by both the offline in-app viewer and `web-admin/` `/privacy`).
