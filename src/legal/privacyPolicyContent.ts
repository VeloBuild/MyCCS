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
  id: 'camera' | 'notifications' | 'brightness' | 'photos';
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
    status: 'Planned',
    whatIsAccessed:
      'None in v1.0.0. No push token is acquired and no notification permission is requested.',
    whyItIsUsed:
      'When shipped: delivers content-free alerts for GMetrix certification key assignments, organization applications, and events (never contains raw keys or Student IDs).',
    description:
      'Planned — no notification permission is requested until push notifications ship.',
  },
  {
    id: 'brightness',
    title: 'Screen Brightness',
    status: 'User-triggered',
    whatIsAccessed:
      'Window brightness level, raised while your Digital ID QR pass is open and restored to the prior level when you close it.',
    whyItIsUsed:
      'Improves QR code readability during event check-in.',
    description:
      'User-triggered screen brightness boost while viewing Digital ID (window-scoped; no system permission required; restored automatically).',
  },
  {
    id: 'photos',
    title: 'Photos & Media Uploads',
    status: 'Officers & Admins only',
    whatIsAccessed:
      'Only the single image you pick for an organization logo, cover image, or event flyer. No broad storage or media-library access.',
    whyItIsUsed:
      'Lets authorized officers and admins publish organization media. Images are re-encoded to WebP and EXIF metadata (including GPS) is stripped server-side.',
    description:
      'Selected through the Android system Photo Picker (PickVisualMedia), which requires no broad storage permission. Used only when officers or admins upload organization or event media.',
  },
];
