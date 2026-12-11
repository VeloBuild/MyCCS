import type { LegalDocumentSection } from '../../shared/legal-content';

export {
  ACCOUNT_DELETION_WEB_URL,
  PRIVACY_POLICY_DPO_EMAIL,
  PRIVACY_POLICY_JURISDICTION,
  PRIVACY_POLICY_LAST_UPDATED,
  PRIVACY_POLICY_PUBLIC_URL,
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_VERSION,
  TERMS_LAST_UPDATED,
  TERMS_PUBLIC_URL,
  TERMS_SECTIONS,
  TERMS_VERSION,
} from '../../shared/legal-content';

export type PrivacyPolicySection = LegalDocumentSection;

export interface PermissionDisclosureItem {
  id: 'camera' | 'notifications' | 'brightness';
  title: string;
  status: string;
  whatIsAccessed: string;
  whyItIsUsed: string;
  description: string;
}

export const PERMISSION_DISCLOSURES: ReadonlyArray<PermissionDisclosureItem> = [
  {
    id: 'camera',
    title: 'Camera',
    status: 'On-Demand',
    whatIsAccessed:
      'Live camera preview (no photos or videos are recorded or stored).',
    whyItIsUsed:
      'Used strictly on demand by authorized officers to scan student Digital ID QR passes during events.',
    description:
      'Used on demand by authorized officers for QR attendance scanning. No photos or videos are saved.',
  },
  {
    id: 'notifications',
    title: 'Push Notifications',
    status: 'System Managed',
    whatIsAccessed: 'Device push token (ExponentPushToken) and OS platform.',
    whyItIsUsed:
      'Delivers content-free alerts for GMetrix certification key assignments, organization applications, and events (never contains raw keys or Student IDs).',
    description:
      'Delivers content-free Access Key assignments and department alerts without exposing raw keys.',
  },
  {
    id: 'brightness',
    title: 'Screen Brightness',
    status: 'Automatic',
    whatIsAccessed:
      'Temporary hardware screen brightness level while viewing your QR pass.',
    whyItIsUsed:
      'Improves QR code readability during event check-in and automatically restores your prior brightness when closed.',
    description:
      'Temporarily boosts brightness for Digital ID QR scans and restores it automatically.',
  },
];
