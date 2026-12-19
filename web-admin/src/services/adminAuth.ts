import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ActiveSessionClaimSchema,
  type ActiveSessionStatus,
  ActiveSessionStatusSchema,
  type EnsureActiveSessionClaim,
  EnsureActiveSessionClaimSchema,
  extractSessionIdFromAccessToken,
  isSessionRevokedError,
  MFA_REQUIRED_MESSAGE,
  type ProfileProjectionInput,
  type PublicProfileDto,
  SESSION_REVOKED_MESSAGE,
  SignInRequestSchema,
  toPublicProfileDto,
  TotpCodeSchema,
} from '@shared/auth';
import {
  type AdminSessionState,
  evaluateAdminAccess,
  formatWebAdminError,
} from '@shared/web-admin';

export interface WebAdminMfaClient {
  challengeAndVerify: SupabaseClient['auth']['mfa']['challengeAndVerify'];
  listFactors: SupabaseClient['auth']['mfa']['listFactors'];
  getAuthenticatorAssuranceLevel: SupabaseClient['auth']['mfa']['getAuthenticatorAssuranceLevel'];
}

export interface WebAdminSupabaseClient {
  auth: Pick<
    SupabaseClient['auth'],
    'getSession' | 'signInWithPassword' | 'signOut' | 'onAuthStateChange'
  > & {
    mfa?: Partial<WebAdminMfaClient>;
  };
  channel?: SupabaseClient['channel'];
  rpc(
    fn: string,
    params?: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

let internalSignOutDepth = 0;

export function isInternalAdminSignOut(): boolean {
  return internalSignOutDepth > 0;
}

async function revokeLocalSessionSafely(client: WebAdminSupabaseClient): Promise<void> {
  internalSignOutDepth += 1;
  try {
    await client.auth.signOut({ scope: 'local' });
  } catch {
    return;
  } finally {
    internalSignOutDepth -= 1;
  }
}

async function detectPendingAdminMfaFactorId(
  client: WebAdminSupabaseClient
): Promise<string | null> {
  const mfa = client.auth.mfa;
  if (
    !mfa ||
    typeof mfa.getAuthenticatorAssuranceLevel !== 'function' ||
    typeof mfa.listFactors !== 'function'
  ) {
    return null;
  }

  const [aalRes, factorsRes] = await Promise.all([
    mfa.getAuthenticatorAssuranceLevel(),
    mfa.listFactors(),
  ]);
  if (aalRes.error || factorsRes.error) {
    return null;
  }

  if (aalRes.data?.currentLevel === 'aal2' || aalRes.data?.nextLevel !== 'aal2') {
    return null;
  }

  const verifiedTotp = (factorsRes.data?.totp ?? []).find(
    (factor) => factor.status === 'verified'
  );
  return verifiedTotp?.id ?? null;
}

type ClaimAdminSessionResult =
  | { outcome: 'claimed' | 'skipped' }
  | { outcome: 'forbidden'; role: 'student' | 'officer' | 'unprovisioned'; reason: string };

function parseForbiddenRoleFromClaimError(
  message: string
): 'student' | 'officer' | 'unprovisioned' | null {
  const match = /Admin role required to claim web-admin session \(role=(student|officer)\)/i.exec(
    message
  );
  if (match?.[1]) {
    return match[1].toLowerCase() as 'student' | 'officer';
  }
  if (/active profile (?:is )?required|profile not found/i.test(message)) {
    return 'unprovisioned';
  }
  return null;
}

async function claimSingleAdminSessionIfSupported(
  client: WebAdminSupabaseClient,
  accessToken: string | null | undefined,
  mode: 'claim' | 'ensure' = 'claim'
): Promise<ClaimAdminSessionResult> {
  const sessionId = extractSessionIdFromAccessToken(accessToken);
  if (!sessionId) {
    return { outcome: 'skipped' };
  }

  const rpcName =
    mode === 'ensure' ? 'ensure_active_session_claimed' : 'claim_active_session';
  const { data, error } = await client.rpc(rpcName, {
    p_device_label: 'web-admin',
    p_require_admin: true,
  });
  if (error) {
    const blockedRole = parseForbiddenRoleFromClaimError(error.message);
    if (blockedRole) {
      return {
        outcome: 'forbidden',
        role: blockedRole,
        reason:
          blockedRole === 'unprovisioned'
            ? 'Your institutional account does not have an active MyCCS profile provisioned yet.'
            : 'MyCCS Web Admin is restricted to CCS Department Admins and Faculty. Non-admin accounts must use the MyCCS mobile app.',
      };
    }
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error('Unable to claim single active session for Web Admin.');
  }

  let shouldRevokeOthers = true;
  if (mode === 'ensure') {
    const claim: EnsureActiveSessionClaim = EnsureActiveSessionClaimSchema.parse(data);
    shouldRevokeOthers = claim.newlyClaimed;
  } else {
    ActiveSessionClaimSchema.parse(data);
  }

  if (shouldRevokeOthers) {
    try {
      await client.auth.signOut({ scope: 'others' });
    } catch {
      // Non-fatal: user_active_sessions already enforces single-session server-side.
    }
  }

  return { outcome: 'claimed' };
}

async function fetchVerifiedProfile(
  client: WebAdminSupabaseClient
): Promise<PublicProfileDto | null> {
  const { data, error } = await client.rpc('get_my_profile');
  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    return null;
  }
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Unexpected profile payload returned by server.');
  }
  return toPublicProfileDto(data as ProfileProjectionInput);
}

async function resolveProfileSession(
  client: WebAdminSupabaseClient,
  fallbackEmail?: string,
  options?: {
    claimSingleSessionToken?: string | null;
    ensureClaimedSessionToken?: string | null;
  }
): Promise<AdminSessionState> {
  const sessionToken =
    options?.claimSingleSessionToken ?? options?.ensureClaimedSessionToken;
  const sessionMode = options?.claimSingleSessionToken ? 'claim' : 'ensure';
  if (sessionToken) {
    try {
      const claimResult = await claimSingleAdminSessionIfSupported(
        client,
        sessionToken,
        sessionMode
      );
      if (claimResult.outcome === 'forbidden') {
        await revokeLocalSessionSafely(client);
        return {
          status: 'forbidden',
          email: fallbackEmail?.trim().toLowerCase() ?? '',
          role: claimResult.role,
          reason: claimResult.reason,
        };
      }
    } catch (err) {
      await revokeLocalSessionSafely(client);
      if (isSessionRevokedError(err)) {
        return {
          status: 'unauthenticated',
          message: SESSION_REVOKED_MESSAGE,
          noticeTone: 'info',
        };
      }
      return {
        status: 'unauthenticated',
        message: formatWebAdminError(
          err,
          'Unable to claim single active session for Web Admin.'
        ),
        noticeTone: 'error',
      };
    }
  }

  let profile: PublicProfileDto | null;
  try {
    profile = await fetchVerifiedProfile(client);
  } catch (err) {
    await revokeLocalSessionSafely(client);
    if (isSessionRevokedError(err)) {
      return {
        status: 'unauthenticated',
        message: SESSION_REVOKED_MESSAGE,
        noticeTone: 'info',
      };
    }
    return {
      status: 'unauthenticated',
      message: formatWebAdminError(err, 'Unable to verify institutional profile.'),
      noticeTone: 'error',
    };
  }

  const access = evaluateAdminAccess(profile, fallbackEmail);
  if (access.allowed) {
    return { status: 'authenticated', profile: access.profile };
  }

  await revokeLocalSessionSafely(client);
  return {
    status: 'forbidden',
    email: access.email,
    role: access.role,
    reason: access.reason,
  };
}

export async function restoreAdminSession(
  client: WebAdminSupabaseClient
): Promise<AdminSessionState> {
  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      return {
        status: 'unauthenticated',
        message: formatWebAdminError(
          error,
          'We could not restore your session. Please sign in again.'
        ),
        noticeTone: 'error',
      };
    }
    if (!data.session) {
      return { status: 'unauthenticated' };
    }

    const pendingFactorId = await detectPendingAdminMfaFactorId(client);
    if (pendingFactorId) {
      return {
        status: 'mfa_required',
        email: data.session.user?.email ?? '',
        factorId: pendingFactorId,
        message: MFA_REQUIRED_MESSAGE,
        noticeTone: 'info',
      };
    }

    return resolveProfileSession(client, data.session.user?.email, {
      ensureClaimedSessionToken: data.session.access_token,
    });
  } catch (err) {
    return {
      status: 'unauthenticated',
      message: formatWebAdminError(err, 'Unable to read browser session storage.'),
      noticeTone: 'error',
    };
  }
}

export async function signInAsAdmin(
  client: WebAdminSupabaseClient,
  input: { email: string; password: string }
): Promise<AdminSessionState> {
  const parsed = SignInRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: 'unauthenticated',
      message:
        parsed.error.issues[0]?.message ??
        'Enter a valid @lpunetwork.edu.ph institutional email and password.',
      noticeTone: 'error',
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.session || !data.user) {
      return {
        status: 'unauthenticated',
        message: formatWebAdminError(
          error,
          'Invalid institutional email or password. Please check your credentials and try again.'
        ),
        noticeTone: 'error',
      };
    }

    const pendingFactorId = await detectPendingAdminMfaFactorId(client);
    if (pendingFactorId) {
      return {
        status: 'mfa_required',
        email: data.user.email ?? parsed.data.email,
        factorId: pendingFactorId,
        message: MFA_REQUIRED_MESSAGE,
        noticeTone: 'info',
      };
    }

    return resolveProfileSession(client, data.user.email ?? parsed.data.email, {
      claimSingleSessionToken: data.session.access_token,
    });
  } catch (err) {
    return {
      status: 'unauthenticated',
      message: formatWebAdminError(err, 'Unable to complete sign-in.'),
      noticeTone: 'error',
    };
  }
}

export async function verifyAdminMfaChallenge(
  client: WebAdminSupabaseClient,
  input: { factorId: string; code: string; email: string }
): Promise<AdminSessionState> {
  const parsedCode = TotpCodeSchema.safeParse(input.code);
  if (!parsedCode.success) {
    return {
      status: 'mfa_required',
      email: input.email,
      factorId: input.factorId,
      message:
        parsedCode.error.issues[0]?.message ??
        'Authenticator code must be a 6-digit numeric code.',
      noticeTone: 'error',
    };
  }

  const mfa = client.auth.mfa;
  if (!mfa || typeof mfa.challengeAndVerify !== 'function') {
    await revokeLocalSessionSafely(client);
    return {
      status: 'unauthenticated',
      message: 'Two-factor authentication is unavailable on this client.',
      noticeTone: 'error',
    };
  }

  try {
    const { error } = await mfa.challengeAndVerify({
      factorId: input.factorId,
      code: parsedCode.data,
    });
    if (error) {
      return {
        status: 'mfa_required',
        email: input.email,
        factorId: input.factorId,
        message: formatWebAdminError(
          error,
          'That authenticator code could not be verified. Check the current 6-digit code and try again.'
        ),
        noticeTone: 'error',
      };
    }

    const { data: sessionData } = await client.auth.getSession();
    return resolveProfileSession(client, input.email, {
      claimSingleSessionToken: sessionData?.session?.access_token,
    });
  } catch (err) {
    return {
      status: 'mfa_required',
      email: input.email,
      factorId: input.factorId,
      message: formatWebAdminError(err, 'Unable to verify authenticator code.'),
      noticeTone: 'error',
    };
  }
}

export async function checkAdminSessionHealth(
  client: WebAdminSupabaseClient
): Promise<ActiveSessionStatus | null> {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) {
    throw new Error(sessionError.message);
  }
  const accessToken = sessionData?.session?.access_token;
  if (!extractSessionIdFromAccessToken(accessToken)) {
    return null;
  }

  const { data, error } = await client.rpc('validate_active_session');
  if (error || !data) {
    throw new Error(error?.message ?? 'Unable to validate active session.');
  }
  return ActiveSessionStatusSchema.parse(data);
}

export async function handleDisplacedAdminSession(
  client: WebAdminSupabaseClient
): Promise<AdminSessionState> {
  await revokeLocalSessionSafely(client);
  return {
    status: 'unauthenticated',
    message: SESSION_REVOKED_MESSAGE,
    noticeTone: 'info',
  };
}

export async function subscribeToAdminSessionRevocation(
  client: WebAdminSupabaseClient,
  onRevoked: () => void
): Promise<() => void> {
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

export async function signOutAdmin(
  client: WebAdminSupabaseClient
): Promise<AdminSessionState> {
  try {
    const sessionRes = await client.auth.getSession();
    if (extractSessionIdFromAccessToken(sessionRes?.data?.session?.access_token)) {
      await client.rpc('release_active_session');
    }
  } catch {
    // Best-effort release; local sign-out always runs.
  }
  await revokeLocalSessionSafely(client);
  return {
    status: 'unauthenticated',
    message: 'You have been signed out of MyCCS Web Admin.',
    noticeTone: 'info',
  };
}
