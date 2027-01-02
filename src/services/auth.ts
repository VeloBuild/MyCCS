import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  ActiveSessionClaimSchema,
  ActiveSessionStatusSchema,
  EnsureActiveSessionClaimSchema,
  type ActiveSessionClaim,
  type ActiveSessionStatus,
  type EnsureActiveSessionClaim,
  extractSessionIdFromAccessToken,
  InstitutionalEmailSchema,
  isMfaRequiredError,
  isSessionRevokedError,
  type MfaAssuranceLevel,
  type MfaFactorSummary,
  MfaFactorSummarySchema,
  type PublicProfileDto,
  SignInRequestSchema,
  type SignInRequest,
  SignupRequestSchema,
  type SignupRequest,
  toPublicProfileDto,
  TotpCodeSchema,
  type UserRole,
  VerifyOtpRequestSchema,
  type VerifyOtpRequest,
} from '../../shared/auth';
import {
  clearPersistedQueryCache,
  ensureQueryCacheForAccount,
} from '../lib/queryClient';
import { assertHttpBaseUrl, fetchWithTimeout } from '../lib/edgeFunctions';
import { clearOfflineAttendanceOnSignOut } from './offlineAttendanceDb';

/**
 * Wipes every locally persisted per-account store (offline SQLite scans/roster
 * and the persisted query cache). Each wipe is isolated so one failure (or a
 * SQLite database that was never opened) never blocks sign-out or the other wipe.
 */
async function clearLocalAccountData(): Promise<void> {
  try {
    await clearOfflineAttendanceOnSignOut();
  } finally {
    await clearPersistedQueryCache();
  }
}

export type AuthSessionUser = Pick<User, 'id' | 'email'>;
export type AuthSession = Partial<Pick<Session, 'access_token'>> & {
  user?: AuthSessionUser;
};

export interface AuthMfaClient {
  enroll: SupabaseClient['auth']['mfa']['enroll'];
  challengeAndVerify: SupabaseClient['auth']['mfa']['challengeAndVerify'];
  listFactors: SupabaseClient['auth']['mfa']['listFactors'];
  unenroll: SupabaseClient['auth']['mfa']['unenroll'];
  getAuthenticatorAssuranceLevel: SupabaseClient['auth']['mfa']['getAuthenticatorAssuranceLevel'];
}

export interface AuthSupabaseClient {
  auth: Pick<
    SupabaseClient['auth'],
    'signUp' | 'verifyOtp' | 'signInWithPassword' | 'signOut' | 'getSession'
  > &
    Partial<Pick<SupabaseClient['auth'], 'resetPasswordForEmail' | 'updateUser' | 'resend'>> & {
      mfa?: Partial<AuthMfaClient>;
    };

  channel?: SupabaseClient['channel'];

  rpc(
    fn: string,
    params?: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface MfaStatusSummary {
  currentLevel: MfaAssuranceLevel | null;
  nextLevel: MfaAssuranceLevel | null;
  mfaRequired: boolean;
  totpFactors: MfaFactorSummary[];
  primaryTotpFactorId: string | null;
}

export interface TotpEnrollmentChallenge {
  factorId: string;
  totpUri: string;
  secret: string;
  friendlyName: string | null;
}

const PasswordResetEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Please enter a valid email address.');

const UpdatePasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.');

const ProvisionProfileInputSchema = SignupRequestSchema.pick({
  fullName: true,
  studentId: true,
});

interface ProvisionedProfileRow {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  qrToken: string;
  keyVersion: number;
}

export async function getMfaStatus(
  client: AuthSupabaseClient
): Promise<MfaStatusSummary> {
  const mfa = client.auth.mfa;
  if (
    !mfa ||
    typeof mfa.getAuthenticatorAssuranceLevel !== 'function' ||
    typeof mfa.listFactors !== 'function'
  ) {
    return {
      currentLevel: null,
      nextLevel: null,
      mfaRequired: false,
      totpFactors: [],
      primaryTotpFactorId: null,
    };
  }

  const [aalRes, factorsRes] = await Promise.all([
    mfa.getAuthenticatorAssuranceLevel(),
    mfa.listFactors(),
  ]);

  if (aalRes.error) {
    throw Object.assign(new Error(aalRes.error.message), {
      code: (aalRes.error as { code?: string }).code,
      status: (aalRes.error as { status?: number }).status,
    });
  }
  if (factorsRes.error) {
    throw Object.assign(new Error(factorsRes.error.message), {
      code: (factorsRes.error as { code?: string }).code,
      status: (factorsRes.error as { status?: number }).status,
    });
  }

  const rawTotp = Array.isArray(factorsRes.data?.totp) ? factorsRes.data.totp : [];
  const totpFactors: MfaFactorSummary[] = [];
  for (const factor of rawTotp) {
    const parsed = MfaFactorSummarySchema.safeParse({
      id: factor.id,
      friendlyName: factor.friendly_name?.trim() || null,
      factorType: 'totp',
      status: factor.status === 'verified' ? 'verified' : 'unverified',
    });
    if (parsed.success) {
      totpFactors.push(parsed.data);
    }
  }

  const verifiedTotp = totpFactors.filter((factor) => factor.status === 'verified');
  const rawCurrentLevel = aalRes.data?.currentLevel;
  const currentLevel: MfaAssuranceLevel | null =
    rawCurrentLevel === 'aal1' ? 'aal1' : rawCurrentLevel === 'aal2' ? 'aal2' : null;
  const rawNextLevel = aalRes.data?.nextLevel;
  const nextLevel: MfaAssuranceLevel | null =
    rawNextLevel === 'aal1' ? 'aal1' : rawNextLevel === 'aal2' ? 'aal2' : null;
  const primaryTotpFactorId = verifiedTotp[0]?.id ?? null;
  const mfaRequired =
    Boolean(primaryTotpFactorId) &&
    currentLevel !== 'aal2' &&
    nextLevel === 'aal2';

  return {
    currentLevel,
    nextLevel,
    mfaRequired,
    totpFactors,
    primaryTotpFactorId,
  };
}

export async function enforceSingleActiveSession(
  client: AuthSupabaseClient,
  accessToken: string | null | undefined,
  deviceLabel = 'mobile'
): Promise<ActiveSessionClaim | null> {
  const sessionId = extractSessionIdFromAccessToken(accessToken);
  if (!sessionId) {
    return null;
  }

  const { data, error } = await client.rpc('claim_active_session', {
    p_device_label: deviceLabel,
  });
  if (error || !data) {
    throw new Error(
      error?.message ?? 'Unable to bind this device as your active session.'
    );
  }

  const claim = ActiveSessionClaimSchema.parse(data);
  const { error: revokeOthersError } = await client.auth.signOut({
    scope: 'others',
  });
  if (revokeOthersError) {
    // Non-fatal for current device because server-side user_active_sessions already blocks displaced JWTs.
    void revokeOthersError;
  }

  return claim;
}

export async function ensureRestoredSessionClaimed(
  client: AuthSupabaseClient,
  accessToken: string | null | undefined,
  deviceLabel = 'mobile'
): Promise<EnsureActiveSessionClaim | null> {
  const sessionId = extractSessionIdFromAccessToken(accessToken);
  if (!sessionId) {
    return null;
  }

  const { data, error } = await client.rpc('ensure_active_session_claimed', {
    p_device_label: deviceLabel,
  });
  if (error || !data) {
    throw new Error(error?.message ?? 'Unable to verify active session.');
  }

  const claim = EnsureActiveSessionClaimSchema.parse(data);
  if (claim.newlyClaimed) {
    const { error: revokeOthersError } = await client.auth.signOut({
      scope: 'others',
    });
    if (revokeOthersError) {
      // Non-fatal for current device because server-side user_active_sessions already blocks displaced JWTs.
      void revokeOthersError;
    }
  }

  return claim;
}

export async function checkActiveSessionHealth(
  client: AuthSupabaseClient
): Promise<ActiveSessionStatus> {
  const { data, error } = await client.rpc('validate_active_session');
  if (error || !data) {
    throw new Error(error?.message ?? 'Unable to validate active session.');
  }
  return ActiveSessionStatusSchema.parse(data);
}

export type UnsubscribeSessionRevocation = () => void;

export async function subscribeToSessionRevocation(
  client: AuthSupabaseClient,
  onRevoked: () => void
): Promise<UnsubscribeSessionRevocation> {
  if (typeof client.channel !== 'function') {
    return () => undefined;
  }

  const { data: sessionData } = await client.auth.getSession();
  const uid = sessionData?.session?.user?.id;
  const sessionId = extractSessionIdFromAccessToken(
    sessionData?.session?.access_token
  );
  if (!uid || !sessionId) {
    return () => undefined;
  }

  const channel = client.channel(`session:${uid}`, {
    config: { private: true },
  });
  let revoked = false;

  channel
    .on('broadcast', { event: 'session_revoked' }, (message: unknown) => {
      if (revoked) {
        return;
      }
      const payloadSessionId = (
        message as { payload?: { revokedSessionId?: unknown } } | null
      )?.payload?.revokedSessionId;
      if (payloadSessionId === sessionId) {
        revoked = true;
        void client.auth
          .signOut({ scope: 'local' })
          .catch(() => undefined)
          .finally(() => clearPersistedQueryCache())
          .then(() => onRevoked());
      }
    })
    .subscribe((status: string) => {
      void status;
    });

  return () => {
    void channel
      .unsubscribe()
      .catch(() => undefined);
  };
}

function isUnprovisionedProfileClaimError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');
  return /active profile (?:is )?required|profile not found/i.test(message);
}

export function isAuthTokenInvalidError(error: unknown): boolean {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 401 || status === 403) {
    return true;
  }

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');

  return /invalid refresh token|refresh token not found|refresh_token_not_found|refresh_token_already_used|jwt expired|invalid jwt|bad_jwt|invalid claim|token (?:is )?expired|invalid_grant|not authenticated|authentication required|unauthorized|user from sub claim in jwt does not exist|session_expired|pgrst301|pgrst302|pgrst303|42501/i.test(
    `${code} ${message}`
  );
}

export function isRetryableAuthError(error: unknown): boolean {
  if (!error || isSessionRevokedError(error) || isAuthTokenInvalidError(error)) {
    return false;
  }

  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name ?? '')
      : '';
  if (name === 'AuthRetryableFetchError') {
    return true;
  }

  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 0 || status === 408 || status === 429 || (Number.isFinite(status) && status >= 500)) {
    return true;
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message ?? '')
        : String(error ?? '');

  return /network request failed|failed to fetch|fetch failed|network error|timeout|timed out|offline|econnrefused|enotfound|etimedout|aborted/i.test(
    message
  );
}

async function isCurrentSessionAccount(
  client: AuthSupabaseClient,
  expectedAccountId: string | null | undefined
): Promise<boolean> {
  if (!expectedAccountId) {
    return false;
  }
  try {
    const latest = await client.auth.getSession();
    if (latest.error || !latest.data?.session) {
      return false;
    }
    const latestUserId = latest.data.session.user?.id;
    return !latestUserId || latestUserId === expectedAccountId;
  } catch {
    return false;
  }
}

export async function enrollTotpFactor(
  client: AuthSupabaseClient,
  friendlyName = 'MyCCS Authenticator'
): Promise<TotpEnrollmentChallenge> {
  const mfa = client.auth.mfa;
  if (!mfa || typeof mfa.enroll !== 'function') {
    throw new Error('Two-factor authentication is not available on this auth client.');
  }

  if (typeof mfa.listFactors === 'function' && typeof mfa.unenroll === 'function') {
    try {
      const existing = await mfa.listFactors();
      const staleUnverified = (existing.data?.all ?? []).filter(
        (factor) => factor.factor_type === 'totp' && factor.status === 'unverified'
      );
      for (const stale of staleUnverified) {
        try {
          await mfa.unenroll({ factorId: stale.id });
        } catch {
          // Best-effort cleanup of abandoned unverified factor before re-enrolling.
        }
      }
    } catch {
      // Proceed to enroll if listing factors fails transiently.
    }
  }

  const trimmedName = friendlyName.trim().slice(0, 80) || 'MyCCS Authenticator';
  const { data, error } = await mfa.enroll({
    factorType: 'totp',
    friendlyName: trimmedName,
  });

  if (error || !data?.id || !data.totp?.uri || !data.totp?.secret) {
    throw new Error(
      error?.message ?? 'Unable to start two-factor authenticator enrollment.'
    );
  }

  return {
    factorId: data.id,
    totpUri: data.totp.uri,
    secret: data.totp.secret,
    friendlyName: data.friendly_name?.trim() || trimmedName,
  };
}

export async function verifyTotpEnrollment(
  client: AuthSupabaseClient,
  factorId: string,
  code: string,
  deviceLabel = 'mobile'
): Promise<void> {
  const parsedFactorId = z.string().uuid('Invalid authenticator factor ID.').parse(factorId);
  const parsedCode = TotpCodeSchema.parse(code);
  const mfa = client.auth.mfa;
  if (!mfa || typeof mfa.challengeAndVerify !== 'function') {
    throw new Error('Two-factor authentication is not available on this auth client.');
  }

  const { error } = await mfa.challengeAndVerify({
    factorId: parsedFactorId,
    code: parsedCode,
  });
  if (error) {
    throw new Error(error.message);
  }

  const { data: sessionData } = await client.auth.getSession();
  await enforceSingleActiveSession(
    client,
    sessionData?.session?.access_token,
    deviceLabel
  );
}

export async function unenrollTotpFactor(
  client: AuthSupabaseClient,
  factorId: string
): Promise<void> {
  const parsedFactorId = z.string().uuid('Invalid authenticator factor ID.').parse(factorId);
  const mfa = client.auth.mfa;
  if (!mfa || typeof mfa.unenroll !== 'function') {
    throw new Error('Two-factor authentication is not available on this auth client.');
  }

  const { error } = await mfa.unenroll({ factorId: parsedFactorId });
  if (error) {
    throw new Error(error.message);
  }
}

export async function provisionCurrentUserProfile(
  client: AuthSupabaseClient,
  input: { fullName: string; studentId: string }
): Promise<PublicProfileDto> {
  const parsed = ProvisionProfileInputSchema.parse(input);
  const { data: rpcData, error: rpcError } = await client.rpc('provision_profile', {
    p_full_name: parsed.fullName,
    p_student_id: parsed.studentId,
  });

  if (rpcError || !rpcData) {
    throw new Error(rpcError?.message ?? 'Failed to provision encrypted profile.');
  }

  return toPublicProfileDto(rpcData as ProvisionedProfileRow);
}

export async function signUpWithInstitutionalEmail(
  client: AuthSupabaseClient,
  input: SignupRequest
): Promise<{ email: string; requiresOtpVerification: boolean }> {
  const parsed = SignupRequestSchema.parse(input);
  const { data, error } = await client.auth.signUp({
    email: parsed.email,
    password: parsed.password,
    options: {
      data: { full_name: parsed.fullName },
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  // Supabase obfuscates an already-confirmed account as a user with no identities
  // and sends no email; surface it instead of routing to an OTP that never arrives.
  if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
    throw new Error('An account with this email already exists. Please sign in instead.');
  }

  return {
    email: parsed.email,
    requiresOtpVerification: !data.session,
  };
}

const RESEND_RATE_LIMIT_MESSAGE =
  'Please wait a minute before requesting another verification code.';

function isRateLimitError(error: { message: string; status?: number; code?: string }): boolean {
  return (
    error.status === 429 ||
    error.code === 'over_email_send_rate_limit' ||
    error.code === 'over_request_rate_limit' ||
    /rate limit|too many requests|security purposes/i.test(error.message)
  );
}

export async function resendSignupOtp(
  client: AuthSupabaseClient,
  email: string
): Promise<void> {
  const parsedEmail = InstitutionalEmailSchema.parse(email);
  if (typeof client.auth.resend !== 'function') {
    throw new Error('Resending the verification code is not available on this auth client.');
  }
  const { error } = await client.auth.resend({ type: 'signup', email: parsedEmail });
  if (error) {
    throw new Error(isRateLimitError(error) ? RESEND_RATE_LIMIT_MESSAGE : error.message);
  }
}

async function requireQueryCacheOwnership(
  accountId: string | null | undefined
): Promise<void> {
  if (!accountId) {
    await clearPersistedQueryCache();
    return;
  }
  const owned = await ensureQueryCacheForAccount(accountId, {
    clearIfUnowned: true,
  });
  if (!owned) {
    throw new Error('Account session changed while signing in. Please try again.');
  }
}

export async function verifySignupOtpAndProvisionProfile(
  client: AuthSupabaseClient,
  input: VerifyOtpRequest & { fullName: string; studentId: string }
): Promise<PublicProfileDto> {
  const verified = VerifyOtpRequestSchema.parse({
    email: input.email,
    token: input.token,
  });
  const profileInput = ProvisionProfileInputSchema.parse({
    fullName: input.fullName,
    studentId: input.studentId,
  });

  const { data: otpData, error: otpError } = await client.auth.verifyOtp({
    email: verified.email,
    token: verified.token,
    type: 'signup',
  });

  if (otpError || !otpData.session || !otpData.user) {
    throw new Error(otpError?.message ?? 'Invalid or expired 6-digit OTP.');
  }

  const profile = await provisionCurrentUserProfile(client, profileInput);
  await enforceSingleActiveSession(client, otpData.session.access_token, 'mobile');
  await requireQueryCacheOwnership(profile.id);
  return profile;
}

export async function fetchCurrentProfile(
  client: AuthSupabaseClient
): Promise<PublicProfileDto | null> {
  const { data, error } = await client.rpc('get_my_profile');
  if (error) {
    throw Object.assign(new Error(error.message), {
      code: (error as { code?: string }).code,
      status: (error as { status?: number }).status,
    });
  }
  if (!data) {
    return null;
  }
  return toPublicProfileDto(data as ProvisionedProfileRow);
}

export async function updateFullName(
  client: AuthSupabaseClient,
  fullName: string
): Promise<PublicProfileDto> {
  const parsedName = SignupRequestSchema.shape.fullName.parse(fullName);
  const { data, error } = await client.rpc('update_my_full_name', {
    p_full_name: parsedName,
  });
  if (error || !data) {
    throw new Error(error?.message ?? 'Unable to update your name.');
  }
  return toPublicProfileDto(data as ProvisionedProfileRow);
}

export async function signInWithInstitutionalEmail(
  client: AuthSupabaseClient,
  input: SignInRequest
): Promise<{
  session: AuthSession;
  user: AuthSessionUser;
  profile: PublicProfileDto | null;
  mfaRequired?: boolean;
  mfaFactorId?: string;
}> {
  const parsed = SignInRequestSchema.parse(input);
  const { data, error } = await client.auth.signInWithPassword({
    email: parsed.email,
    password: parsed.password,
  });

  if (error || !data.session || !data.user) {
    throw new Error(error?.message ?? 'Invalid institutional credentials.');
  }

  const mfaStatus = await getMfaStatus(client);
  if (mfaStatus.mfaRequired && mfaStatus.primaryTotpFactorId) {
    await requireQueryCacheOwnership(data.user.id);
    return {
      session: data.session,
      user: data.user,
      profile: null,
      mfaRequired: true,
      mfaFactorId: mfaStatus.primaryTotpFactorId,
    };
  }

  try {
    await enforceSingleActiveSession(client, data.session.access_token, 'mobile');
  } catch (err) {
    if (isUnprovisionedProfileClaimError(err)) {
      await requireQueryCacheOwnership(data.user.id);
      return { session: data.session, user: data.user, profile: null };
    }
    throw err;
  }
  const profile = await fetchCurrentProfile(client);
  await requireQueryCacheOwnership(profile?.id ?? data.user.id);
  return { session: data.session, user: data.user, profile };
}

export async function verifyMfaSignInChallenge(
  client: AuthSupabaseClient,
  factorId: string,
  code: string
): Promise<{
  session: AuthSession | null;
  profile: PublicProfileDto | null;
}> {
  const parsedFactorId = z.string().uuid('Invalid authenticator factor ID.').parse(factorId);
  const parsedCode = TotpCodeSchema.parse(code);
  const mfa = client.auth.mfa;
  if (!mfa || typeof mfa.challengeAndVerify !== 'function') {
    throw new Error('Two-factor authentication is not available on this auth client.');
  }

  const { error } = await mfa.challengeAndVerify({
    factorId: parsedFactorId,
    code: parsedCode,
  });
  if (error) {
    throw new Error(error.message);
  }

  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) {
    throw new Error(sessionError.message);
  }

  try {
    await enforceSingleActiveSession(
      client,
      sessionData.session?.access_token,
      'mobile'
    );
  } catch (err) {
    if (isUnprovisionedProfileClaimError(err)) {
      await requireQueryCacheOwnership(sessionData.session?.user?.id);
      return { session: sessionData.session, profile: null };
    }
    throw err;
  }
  const profile = await fetchCurrentProfile(client);
  await requireQueryCacheOwnership(profile?.id ?? sessionData.session?.user?.id);
  return { session: sessionData.session, profile };
}

export async function signOutCurrentSession(
  client: AuthSupabaseClient
): Promise<void> {
  try {
    try {
      const sessionRes = await client.auth.getSession();
      if (extractSessionIdFromAccessToken(sessionRes?.data?.session?.access_token)) {
        await client.rpc('release_active_session');
      }
    } catch {
      // Best-effort release; local sign-out must still complete offline.
    }

    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) {
      throw new Error(error.message);
    }
  } finally {
    // Cache wipe must not depend on network success (BUG-017 precedent): a
    // shared device must never serve the next account this user's cached data.
    await clearLocalAccountData();
  }
}

export async function restoreAuthenticatedSession(
  client: AuthSupabaseClient
): Promise<{
  session: AuthSession | null;
  profile: PublicProfileDto | null;
  mfaRequired?: boolean;
  mfaFactorId?: string;
  sessionRevoked?: boolean;
}> {
  const { data, error } = await client.auth.getSession();
  if (error) {
    if (!isRetryableAuthError(error)) {
      await clearPersistedQueryCache();
    }
    throw new Error(error.message);
  }
  if (!data.session) {
    await clearPersistedQueryCache();
    return { session: null, profile: null };
  }

  const initialUserId = data.session.user?.id;
  let primaryTotpFactorId: string | null = null;
  try {
    const mfaStatus = await getMfaStatus(client);
    primaryTotpFactorId = mfaStatus.primaryTotpFactorId;
    if (mfaStatus.mfaRequired && primaryTotpFactorId) {
      const owned = await ensureQueryCacheForAccount(initialUserId, {
        clearIfUnowned: true,
        isStillCurrent: () => isCurrentSessionAccount(client, initialUserId),
      });
      if (!owned) {
        return { session: null, profile: null };
      }
      return {
        session: data.session,
        profile: null,
        mfaRequired: true,
        mfaFactorId: primaryTotpFactorId,
      };
    }

    try {
      await ensureRestoredSessionClaimed(client, data.session.access_token, 'mobile');
    } catch (err) {
      if (!isUnprovisionedProfileClaimError(err)) {
        throw err;
      }
    }

    const profile = await fetchCurrentProfile(client);
    const resolvedAccountId = profile?.id ?? initialUserId;
    const owned = await ensureQueryCacheForAccount(resolvedAccountId, {
      clearIfUnowned: true,
      isStillCurrent: () => isCurrentSessionAccount(client, resolvedAccountId),
    });
    if (!owned) {
      return { session: null, profile: null };
    }
    return { session: data.session, profile };
  } catch (err) {
    if (isSessionRevokedError(err)) {
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore signOut failure while clearing displaced local session.
      } finally {
        await clearPersistedQueryCache();
      }
      return { session: null, profile: null, sessionRevoked: true };
    }
    if (isMfaRequiredError(err) && primaryTotpFactorId) {
      const owned = await ensureQueryCacheForAccount(initialUserId, {
        clearIfUnowned: true,
        isStillCurrent: () => isCurrentSessionAccount(client, initialUserId),
      });
      if (!owned) {
        return { session: null, profile: null };
      }
      return {
        session: data.session,
        profile: null,
        mfaRequired: true,
        mfaFactorId: primaryTotpFactorId,
      };
    }
    if (isAuthTokenInvalidError(err)) {
      await clearPersistedQueryCache();
    }
    throw err;
  }
}

export async function requestPasswordReset(
  client: AuthSupabaseClient,
  email: string
): Promise<void> {
  const parsedEmail = PasswordResetEmailSchema.parse(email);
  if (typeof client.auth.resetPasswordForEmail !== 'function') {
    throw new Error('Password reset is not available on this auth client.');
  }
  const { error } = await client.auth.resetPasswordForEmail(parsedEmail);
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateAccountPassword(
  client: AuthSupabaseClient,
  newPassword: string
): Promise<void> {
  const parsedPassword = UpdatePasswordSchema.parse(newPassword);
  if (typeof client.auth.updateUser !== 'function') {
    throw new Error('Password update is not available on this auth client.');
  }
  const { error } = await client.auth.updateUser({ password: parsedPassword });
  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteCurrentAccount(
  client: AuthSupabaseClient,
  config: { supabaseUrl: string; publishableKey: string },
  fetchFn: typeof fetch = fetch
): Promise<void> {
  const { data: sessionData, error: sessionError } =
    await client.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionError || !accessToken) {
    throw new Error('Please sign in again before deleting your account.');
  }

  const baseUrl = assertHttpBaseUrl(config.supabaseUrl, 'Supabase URL');
  const response = await fetchWithTimeout(fetchFn, `${baseUrl}/functions/v1/delete-my-account`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: config.publishableKey,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    let serverMessage = 'Unable to delete your account right now. Please try again.';
    try {
      const body = (await response.json()) as { error?: unknown };
      if (typeof body.error === 'string' && body.error.trim().length > 0) {
        serverMessage = body.error.trim();
      }
    } catch {
      // Fall back to default error message.
    }
    throw new Error(serverMessage);
  }

  try {
    await client.auth.signOut({ scope: 'local' });
  } catch {
    // Ignore local sign-out failure after server-side user deletion.
  } finally {
    await clearLocalAccountData();
  }
}
