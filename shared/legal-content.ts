export const PRIVACY_POLICY_VERSION = '1.0.0';
export const PRIVACY_POLICY_LAST_UPDATED = 'December 17, 2026';
export const PRIVACY_POLICY_JURISDICTION =
  'Republic of the Philippines (Data Privacy Act of 2012 — RA 10173)';
export const PRIVACY_POLICY_CONTROLLER_NAME = 'ReColor';
export const PRIVACY_POLICY_DPO_NAME = 'Alexis John Rellon';
export const PRIVACY_POLICY_DPO_EMAIL = 'alexisrellon.dev@gmail.com';
export const PRIVACY_POLICY_DPO_PHONE = '+63 947 399 3939';
export const PRIVACY_POLICY_PUBLIC_URL =
  'https://myccs-web-admin.pages.dev/privacy';
export const TERMS_PUBLIC_URL = 'https://myccs-web-admin.pages.dev/terms';
export const ACCOUNT_DELETION_WEB_URL =
  'https://myccs-web-admin.pages.dev/delete-account';

export const TERMS_VERSION = '1.0.0';
export const TERMS_LAST_UPDATED = 'December 17, 2026';

export interface LegalDocumentSection {
  id: string;
  title: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}

export const PRIVACY_POLICY_SECTIONS: ReadonlyArray<LegalDocumentSection> = [
  {
    id: 'preamble',
    title: '1. Data Privacy Commitment (RA 10173)',
    paragraphs: [
      'MyCCS processes personal data strictly in accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), its Implementing Rules and Regulations (IRR), and National Privacy Commission (NPC) issuances.',
      'All processing adheres to Transparency, Legitimate Purpose, and Proportionality. We do not sell personal data, display third-party ads, or perform cross-app tracking.',
    ],
  },
  {
    id: 'personal-information',
    title: '2. Personal Information (PI) We Collect',
    paragraphs: [
      'Collected under Section 12 of RA 10173 (consent, institutional service delivery, and legitimate security interest):',
    ],
    bullets: [
      'Full Name (AES-256 encrypted at rest) — shown on your Digital CCS Pass, org rosters, and officer attendance verification.',
      'Institutional Email (@lpunetwork.edu.ph; AES-256 encrypted + HMAC-SHA256 blind-indexed) — used for 6-digit OTP verification, sign-in, password reset, and private GMetrix key matching.',
      'Account Credentials & Optional TOTP 2FA — managed by Supabase Auth for account security.',
      'Opaque Permanent QR Pass Token (v1.<uuid>.<hmac>) — used for offline-verifiable event attendance without exposing your Student ID.',
      'Active Session & Device Label — enforces single-active-session security and revokes displaced sessions.',
      'Push Notification Token — planned, not collected in v1.0.0. When push notifications ship, an Expo push token is collected only with your OS notification permission.',
      'In-App Notification History — your personal alert inbox and read state.',
      'Technical Connection Logs — standard IP and request logs collected by cloud processors (Supabase, Cloudflare) for rate limiting and security.',
    ],
  },
  {
    id: 'sensitive-personal-information',
    title: '3. Sensitive Personal Information (SPI)',
    paragraphs: [
      'Processed with heightened protection under Section 13 of RA 10173 (explicit unbundled consent and institutional administration):',
    ],
    bullets: [
      'Private Student ID Number — AES-256 encrypted at rest via Vault-managed keys; never shown on your QR pass, never returned to other students, and never exposed in client APIs.',
      'Educational Affiliation & Role (student, officer, admin) — verified via @lpunetwork.edu.ph domain restriction and PostgreSQL Row-Level Security (RLS).',
      'GMetrix Certification Keys — AES-256-GCM encrypted at rest, decrypted only on authenticated request (Cache-Control: no-store), and never sent in push notifications.',
      'Event Attendance & Organization Form Submissions — restricted by RLS and excluded from unencrypted local AsyncStorage.',
    ],
  },
  {
    id: 'permissions-local-storage',
    title: '4. Device Permissions & Local Storage',
    paragraphs: [
      'MyCCS requests only the minimum capabilities needed for user-initiated features and never accesses GPS location, contacts, microphone, SMS, health data, or advertising IDs.',
    ],
    bullets: [
      'Expo SecureStore (Hardware Keychain/Keystore): stores your Supabase auth session tokens; cleared on Sign Out.',
      'AsyncStorage Cache: stores non-sensitive read data (announcements, organizations, events) for up to 24 hours. Certification keys, membership applications, and form or evaluation submissions are excluded and kept in memory only. The cache is wiped on Sign Out.',
      'Officer Offline SQLite (officer devices only): queues QR scan records and event roster entries during offline events until they sync. Student display names are encrypted with AES-256-GCM (key held in the device keystore), and QR tokens are cleared from the local table once their scan syncs.',
      'Organization Media (Officers/Admins): logos, covers, and flyers are selected with the system photo picker (no broad storage permission) and converted to WebP with all EXIF metadata stripped server-side.',
    ],
  },
  {
    id: 'third-party-processors',
    title: '5. Personal Information Processors & Cross-Border Hosting',
    paragraphs: [
      'We share data only with vetted cloud processors strictly to operate MyCCS. Because cloud infrastructure may operate outside the Philippines, transfers are protected by TLS encryption in transit, AES-256 encryption at rest, and processor Data Processing Agreements:',
    ],
    bullets: [
      'Supabase, Inc. — cloud PostgreSQL database (AWS Northeast Asia / Tokyo ap-northeast-1), Auth, Storage (org-media), Realtime session broadcast, and Edge Functions.',
      'Resend — transactional SMTP delivery for 6-digit email OTPs and password resets.',
      'Expo (650 Industries, Inc.) — relay for content-free push notifications once push notifications ship.',
      'Cloudflare, Inc. — Web Admin portal static hosting (and planned Turnstile anti-bot verification for future open-event guest passes).',
    ],
  },
  {
    id: 'retention-and-deletion',
    title: '6. Data Retention & Account Deletion',
    paragraphs: [
      'Active accounts are retained while you are enrolled or affiliated with CCS, or until you request deletion. Local session tokens and cached data are cleared immediately upon Sign Out.',
      'You can permanently delete your account directly inside Settings → Privacy, Legal & Account Deletion → Delete Account. If you uninstalled the app, submit a deletion request via our web deletion portal or email our Data Protection Officer from your @lpunetwork.edu.ph address.',
      'Account deletion permanently removes your login credentials, encrypted profile, Student ID, QR token, sessions, push tokens, org memberships, registrations, form submissions, and certification key assignments. Historical attendance audit records required by university academic policy are anonymized (unlinked from your personal profile) before your account is erased.',
    ],
  },
  {
    id: 'data-subject-rights',
    title: '7. Your Rights Under RA 10173 (Section 16)',
    paragraphs: ['As a Philippine Data Subject, you have the right to:'],
    bullets: [
      'Be Informed about how your personal data is collected and processed.',
      'Object to processing or withdraw consent for optional features.',
      'Access your personal data and request a portable electronic copy.',
      'Rectify inaccurate data (you may edit your Full Name directly in Profile).',
      'Request Erasure or Blocking of your personal data.',
      'Claim Indemnification / Damages for unlawful or inaccurate processing.',
      'Lodge a complaint with the National Privacy Commission (NPC) at https://privacy.gov.ph or complaints@privacy.gov.ph.',
    ],
  },
  {
    id: 'children-and-contact',
    title: '8. Eligibility, Policy Updates & DPO Contact',
    paragraphs: [
      'MyCCS (published by ReColor) is exclusively for adult college students, organization officers, and university faculty (aged 18 and over) with verified @lpunetwork.edu.ph accounts and is not directed to children under 13.',
      'Material updates to this policy will be announced in-app at least 30 days in advance with an updated version and Last Updated date. For privacy inquiries or rights requests (processed within 15 business days, max 30 calendar days), contact our Data Protection Officer, Alexis John Rellon, at alexisrellon.dev@gmail.com or +63 947 399 3939.',
    ],
  },
];

export const TERMS_SECTIONS: ReadonlyArray<LegalDocumentSection> = [
  {
    id: 'acceptance',
    title: '1. Acceptance & Institutional Eligibility',
    paragraphs: [
      'By creating an account or using the MyCCS mobile application or Web Admin portal, you agree to these Terms and Conditions and the MyCCS Privacy Policy.',
      'Access is restricted to verified College of Computer Studies (CCS) students, student organization officers, and faculty/administrators holding an active @lpunetwork.edu.ph institutional email account.',
    ],
  },
  {
    id: 'account-security',
    title: '2. Account Security & Single Active Session',
    paragraphs: [
      'You are responsible for safeguarding your institutional password, optional TOTP authenticator app, and permanent Digital CCS QR Pass. MyCCS enforces one active session per account; signing in on a new device automatically revokes your prior session.',
      'Sharing your Digital QR Pass or credentials to falsify event attendance or access another student’s certification keys is strictly prohibited and may result in account suspension and institutional disciplinary action.',
    ],
  },
  {
    id: 'acceptable-use',
    title: '3. Acceptable Use & Role Responsibilities',
    paragraphs: [
      'Students, officers, and administrators must use MyCCS solely for legitimate academic, student organization, event attendance, and certification distribution activities:',
    ],
    bullets: [
      'Do not attempt to bypass Row-Level Security, forge QR tokens, inject CSV formulas, or upload malicious files.',
      'Organization officers and administrators must publish only accurate, authorized announcements, event details, and compliant media.',
      'GMetrix certification keys assigned to your account are personal and non-transferable.',
    ],
  },
  {
    id: 'availability-and-termination',
    title: '4. Service Availability & Account Deletion',
    paragraphs: [
      'MyCCS is provided on an "as-available" basis for institutional use. Offline attendance scanning and local caching are provided as best-effort conveniences and require reconnection to sync with server records.',
      'You may permanently delete your account at any time in-app (Settings → Delete Account) or via the public Account Deletion Request page. Governing law is the Republic of the Philippines.',
    ],
  },
];
