import { z } from 'zod';
import {
  isSecretSupabaseKeyPrefix,
  isSupabaseServiceRoleJwt,
} from './supabase-key-guard';

const INSTITUTIONAL_EMAIL_DOMAIN = '@lpunetwork.edu.ph' as const;
const INSTITUTIONAL_EMAIL_REGEX = /^[a-z0-9._%+-]+@lpunetwork\.edu\.ph$/;
const OTP_CODE_REGEX = /^\d{6}$/;
const OPAQUE_QR_TOKEN_REGEX =
  /^v1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{24}$/;

export function normalizeInstitutionalEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export function isInstitutionalEmail(rawEmail: string): boolean {
  return INSTITUTIONAL_EMAIL_REGEX.test(normalizeInstitutionalEmail(rawEmail));
}

export const InstitutionalEmailSchema = z
  .string()
  .transform((value) => normalizeInstitutionalEmail(value))
  .refine((value) => INSTITUTIONAL_EMAIL_REGEX.test(value), {
    message: `Signup restricted to verified ${INSTITUTIONAL_EMAIL_DOMAIN} institutional accounts.`,
  });

export const RoleSchema = z.enum(['student', 'officer', 'admin']);
export type UserRole = z.infer<typeof RoleSchema>;

export const OtpCodeSchema = z
  .string()
  .trim()
  .regex(OTP_CODE_REGEX, 'OTP must be a 6-digit numeric code.');

export const TotpCodeSchema = z
  .string()
  .trim()
  .regex(OTP_CODE_REGEX, 'Authenticator code must be a 6-digit numeric code.');

export const MfaAssuranceLevelSchema = z.enum(['aal1', 'aal2']);
export type MfaAssuranceLevel = z.infer<typeof MfaAssuranceLevelSchema>;

export const MfaFactorSummarySchema = z
  .object({
    id: z.string().uuid(),
    friendlyName: z.string().trim().min(1).max(80).nullable(),
    factorType: z.literal('totp'),
    status: z.enum(['verified', 'unverified']),
  })
  .strict();
export type MfaFactorSummary = z.infer<typeof MfaFactorSummarySchema>;

export const ActiveSessionClaimSchema = z
  .object({
    profileId: z.string().uuid(),
    activeSessionId: z.string().uuid(),
    deviceLabel: z.string().trim().min(1).max(64),
    claimedAt: z.string().min(1),
  })
  .strict();
export type ActiveSessionClaim = z.infer<typeof ActiveSessionClaimSchema>;

export const EnsureActiveSessionClaimSchema = ActiveSessionClaimSchema.extend({
  newlyClaimed: z.boolean(),
}).strict();
export type EnsureActiveSessionClaim = z.infer<typeof EnsureActiveSessionClaimSchema>;

export const ActiveSessionStatusSchema = z
  .object({
    active: z.boolean(),
    reason: z.enum(['ok', 'session_revoked', 'mfa_required']),
    activeSessionId: z.string().uuid().nullable(),
  })
  .strict();
export type ActiveSessionStatus = z.infer<typeof ActiveSessionStatusSchema>;

export const SESSION_REVOKED_MESSAGE =
  'You were signed out because your account was logged in on another device.';

export const MFA_REQUIRED_MESSAGE =
  'Enter the 6-digit code from your authenticator app to continue.';

const JWT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function extractSessionIdFromAccessToken(
  accessToken: string | null | undefined
): string | null {
  if (!accessToken || typeof accessToken !== 'string') {
    return null;
  }
  const parts = accessToken.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      '='
    );
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(decoded) as Record<string, unknown>;
    const rawSessionId = payload.session_id;
    if (typeof rawSessionId === 'string' && JWT_UUID_REGEX.test(rawSessionId.trim())) {
      return rawSessionId.trim().toLowerCase();
    }
    return null;
  } catch {
    return null;
  }
}

export function isSessionRevokedError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  return /session revoked|signed in on another device|session_revoked|session_not_found|session from session_id claim in jwt does not exist/i.test(
    `${code} ${message}`
  );
}

export function isMfaRequiredError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  return /two-factor authentication verification required|mfa_required|aal2/i.test(message);
}

export const QrTokenSchema = z
  .string()
  .regex(OPAQUE_QR_TOKEN_REGEX, 'Invalid opaque QR token format.');

export const SignupRequestSchema = z.object({
  email: InstitutionalEmailSchema,
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  studentId: z.string().trim().min(4, 'Student ID is required.').max(32),
});
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

export const SignInRequestSchema = z.object({
  email: InstitutionalEmailSchema,
  password: z.string().min(1, 'Password is required.'),
});
export type SignInRequest = z.infer<typeof SignInRequestSchema>;

export const VerifyOtpRequestSchema = z.object({
  email: InstitutionalEmailSchema,
  token: OtpCodeSchema,
});
export type VerifyOtpRequest = z.infer<typeof VerifyOtpRequestSchema>;

export const PublicProfileDtoSchema = z
  .object({
    id: z.string().uuid(),
    email: InstitutionalEmailSchema,
    fullName: z.string().trim().min(1),
    role: RoleSchema,
    qrToken: QrTokenSchema,
    keyVersion: z.number().int().min(1),
  })
  .strict();
export type PublicProfileDto = z.infer<typeof PublicProfileDtoSchema>;

export interface ProfileProjectionInput {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  qrToken: string;
  keyVersion: number;
  studentId?: string;
  student_id?: string;
}

/**
 * Projects a verified profile into a public/QR-safe DTO, stripping any private student_id.
 */
export function toPublicProfileDto(record: ProfileProjectionInput): PublicProfileDto {
  return PublicProfileDtoSchema.parse({
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    role: record.role,
    qrToken: record.qrToken,
    keyVersion: record.keyVersion,
  });
}

export const SupabaseClientEnvSchema = z.object({
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL.'),
  SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(1, 'SUPABASE_PUBLISHABLE_KEY is required.')
    .refine(
      (value) => !isSecretSupabaseKeyPrefix(value),
      'SUPABASE_SECRET_KEY must never be used as a publishable client key.'
    )
    .refine(
      (value) => !isSupabaseServiceRoleJwt(value),
      'Supabase service_role JWTs must never be used as a publishable client key.'
    ),
});
export type SupabaseClientEnv = z.infer<typeof SupabaseClientEnvSchema>;

export const SupabaseServerEnvSchema = SupabaseClientEnvSchema.extend({
  SUPABASE_SECRET_KEY: z.string().min(1, 'SUPABASE_SECRET_KEY is required.'),
  SUPABASE_JWKS_URL: z.string().url('SUPABASE_JWKS_URL must be a valid URL.'),
});
export type SupabaseServerEnv = z.infer<typeof SupabaseServerEnvSchema>;
