import { createElement } from 'react';
import { AppState } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  extractSessionIdFromAccessToken,
  isMfaRequiredError,
  isSessionRevokedError,
  SESSION_REVOKED_MESSAGE,
  TotpCodeSchema,
} from '../../shared/auth';
import { resolveWebAdminRoute } from '../../shared/web-admin';
import { AccountSecuritySection } from '../../src/components/AccountSecuritySection';
import { AuthIdentityScreen } from '../../src/screens/AuthIdentityScreen';
import {
  checkActiveSessionHealth,
  enrollTotpFactor,
  restoreAuthenticatedSession,
  signInWithInstitutionalEmail,
  signOutCurrentSession,
  subscribeToSessionRevocation,
  unenrollTotpFactor,
  verifyMfaSignInChallenge,
  verifyTotpEnrollment,
  type AuthSupabaseClient,
} from '../../src/services/auth';
import {
  authenticateEdgeRequest,
  createEdgeSessionVerifier,
  validateJwtClaims,
} from '../../supabase/functions/_shared/edge-auth';
import { handleMyCertificationKeysRequest } from '../../supabase/functions/my-certification-keys/core';

declare const require: (id: string) => unknown;
declare const process: { cwd: () => string };

const fs = require('node:fs') as {
  readFileSync(filePath: string, encoding: 'utf8'): string;
};
const path = require('node:path') as {
  join(...parts: string[]): string;
};

const REPO_ROOT = process.cwd();
const SUPABASE_URL = 'https://myccs-auth.supabase.co';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const FACTOR_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SESSION_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const QR_TOKEN = `v1.${USER_ID}.0123456789abcdef01234567`;

const STUDENT_PROFILE = {
  id: USER_ID,
  email: 'student.sec@lpunetwork.edu.ph',
  fullName: 'Maria Santos',
  role: 'student' as const,
  qrToken: QR_TOKEN,
  keyVersion: 1,
};

function makeJwt(claims: Record<string, unknown>): string {
  const b64 = (obj: Record<string, unknown>): string =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const nowSec = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    iss: `${SUPABASE_URL}/auth/v1`,
    aud: 'authenticated',
    role: 'authenticated',
    sub: USER_ID,
    iat: nowSec - 30,
    exp: nowSec + 3600,
    ...claims,
  })}.sig`;
}

function createMobileAuthMock() {
  const signUp = jest.fn();
  const verifyOtp = jest.fn();
  const signInWithPassword = jest.fn();
  const signOut = jest.fn().mockResolvedValue({ error: null });
  const getSession = jest.fn();
  const enroll = jest.fn();
  const challengeAndVerify = jest.fn();
  const listFactors = jest.fn().mockResolvedValue({
    data: { all: [], totp: [], phone: [] },
    error: null,
  });
  const unenroll = jest.fn();
  const getAuthenticatorAssuranceLevel = jest.fn().mockResolvedValue({
    data: { currentLevel: 'aal1', nextLevel: 'aal1', currentAuthenticationMethods: [] },
    error: null,
  });
  const rpc = jest.fn();

  const channelBuilder: {
    on: jest.Mock;
    subscribe: jest.Mock;
    unsubscribe: jest.Mock;
  } = {
    on: jest.fn().mockReturnThis(),
    subscribe: jest.fn(
      (cb?: (status: string) => void) => {
        cb?.('SUBSCRIBED');
        return channelBuilder;
      }
    ),
    unsubscribe: jest.fn().mockResolvedValue('ok'),
  };
  const channel = jest.fn().mockImplementation(() => channelBuilder);

  const client: AuthSupabaseClient = {
    auth: {
      signUp,
      verifyOtp,
      signInWithPassword,
      signOut,
      getSession,
      mfa: {
        enroll,
        challengeAndVerify,
        listFactors,
        unenroll,
        getAuthenticatorAssuranceLevel,
      },
    },
    channel: channel as unknown as AuthSupabaseClient['channel'],
    rpc,
  };

  return {
    client,
    mocks: {
      signInWithPassword,
      signOut,
      getSession,
      enroll,
      challengeAndVerify,
      listFactors,
      unenroll,
      getAuthenticatorAssuranceLevel,
      rpc,
      channel,
      channelBuilder,
    },
  };
}

describe('Single-session-per-user enforcement and Free-Tier TOTP 2FA', () => {
  describe('shared JWT session_id & error helpers', () => {
    it('extracts valid UUID session_id from JWT payload and ignores non-UUID tokens', () => {
      const token = makeJwt({ session_id: SESSION_A_ID.toUpperCase() });
      expect(extractSessionIdFromAccessToken(token)).toBe(SESSION_A_ID);
      expect(extractSessionIdFromAccessToken('not-a-jwt')).toBeNull();
      expect(extractSessionIdFromAccessToken(makeJwt({ session_id: 'invalid' }))).toBeNull();
      expect(isSessionRevokedError(new Error('Session revoked: signed in on another device.'))).toBe(
        true
      );
      expect(isMfaRequiredError(new Error('Two-factor authentication verification required.'))).toBe(
        true
      );
      expect(TotpCodeSchema.safeParse('123456').success).toBe(true);
      expect(TotpCodeSchema.safeParse('12345').success).toBe(false);
    });
  });

  describe('mobile auth single-session & TOTP 2FA lifecycle', () => {
    it('claims single active session and revokes other devices on password login when 2FA is off', async () => {
      const { client, mocks } = createMobileAuthMock();
      const jwtA = makeJwt({ session_id: SESSION_A_ID, aal: 'aal1' });

      mocks.signInWithPassword.mockResolvedValueOnce({
        data: {
          session: { access_token: jwtA, user: { id: USER_ID, email: STUDENT_PROFILE.email } },
          user: { id: USER_ID, email: STUDENT_PROFILE.email },
        },
        error: null,
      });
      mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === 'claim_active_session') {
          return {
            data: {
              profileId: USER_ID,
              activeSessionId: SESSION_A_ID,
              deviceLabel: 'mobile',
              claimedAt: '2026-12-04T15:00:00.000Z',
            },
            error: null,
          };
        }
        if (fn === 'get_my_profile') {
          return { data: STUDENT_PROFILE, error: null };
        }
        return { data: null, error: null };
      });

      const res = await signInWithInstitutionalEmail(client, {
        email: STUDENT_PROFILE.email,
        password: 'Password123!',
      });

      expect(res.mfaRequired).toBeUndefined();
      expect(res.profile?.email).toBe(STUDENT_PROFILE.email);
      expect(mocks.rpc).toHaveBeenCalledWith('claim_active_session', {
        p_device_label: 'mobile',
      });
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'others' });
    });

    it('blocks password-only session takeover when verified TOTP 2FA is enrolled until challenge passes', async () => {
      const { client, mocks } = createMobileAuthMock();
      const aal1Jwt = makeJwt({ session_id: SESSION_B_ID, aal: 'aal1' });
      const aal2Jwt = makeJwt({ session_id: SESSION_B_ID, aal: 'aal2' });

      mocks.signInWithPassword.mockResolvedValueOnce({
        data: {
          session: { access_token: aal1Jwt, user: { id: USER_ID, email: STUDENT_PROFILE.email } },
          user: { id: USER_ID, email: STUDENT_PROFILE.email },
        },
        error: null,
      });
      mocks.getAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: { currentLevel: 'aal1', nextLevel: 'aal2', currentAuthenticationMethods: [] },
        error: null,
      });
      mocks.listFactors.mockResolvedValueOnce({
        data: {
          all: [],
          totp: [{ id: FACTOR_ID, friendly_name: 'Phone Auth', factor_type: 'totp', status: 'verified' }],
          phone: [],
        },
        error: null,
      });

      const signInRes = await signInWithInstitutionalEmail(client, {
        email: STUDENT_PROFILE.email,
        password: 'Password123!',
      });

      expect(signInRes.mfaRequired).toBe(true);
      expect(signInRes.mfaFactorId).toBe(FACTOR_ID);
      expect(signInRes.profile).toBeNull();
      // Crucial security invariant: prior device is NOT kicked before 2FA succeeds.
      expect(mocks.rpc).not.toHaveBeenCalled();
      expect(mocks.signOut).not.toHaveBeenCalled();

      mocks.challengeAndVerify.mockResolvedValueOnce({ data: { user: { id: USER_ID } }, error: null });
      mocks.getSession.mockResolvedValueOnce({
        data: { session: { access_token: aal2Jwt, user: { id: USER_ID, email: STUDENT_PROFILE.email } } },
        error: null,
      });
      mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === 'claim_active_session') {
          return {
            data: {
              profileId: USER_ID,
              activeSessionId: SESSION_B_ID,
              deviceLabel: 'mobile',
              claimedAt: '2026-12-04T15:05:00.000Z',
            },
            error: null,
          };
        }
        if (fn === 'get_my_profile') {
          return { data: STUDENT_PROFILE, error: null };
        }
        return { data: null, error: null };
      });

      const verified = await verifyMfaSignInChallenge(client, FACTOR_ID, '654321');
      expect(verified.profile?.id).toBe(USER_ID);
      expect(mocks.challengeAndVerify).toHaveBeenCalledWith({
        factorId: FACTOR_ID,
        code: '654321',
      });
      expect(mocks.rpc).toHaveBeenCalledWith('claim_active_session', {
        p_device_label: 'mobile',
      });
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'others' });
    });

    it('clears local session and flags sessionRevoked when Device A restores after Device B takes over', async () => {
      const { client, mocks } = createMobileAuthMock();
      const displacedJwt = makeJwt({ session_id: SESSION_A_ID, aal: 'aal1' });

      mocks.getSession.mockResolvedValueOnce({
        data: { session: { access_token: displacedJwt, user: { id: USER_ID, email: STUDENT_PROFILE.email } } },
        error: null,
      });
      mocks.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Session revoked: signed in on another device.' },
      });

      const restored = await restoreAuthenticatedSession(client);
      expect(mocks.rpc).toHaveBeenCalledWith('ensure_active_session_claimed', {
        p_device_label: 'mobile',
      });
      expect(restored).toEqual({
        session: null,
        profile: null,
        sessionRevoked: true,
      });
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    it('claims unbound legacy session on mobile restore and signs out other sessions only when newlyClaimed', async () => {
      const { client, mocks } = createMobileAuthMock();
      const jwtA = makeJwt({ session_id: SESSION_A_ID, aal: 'aal1' });

      mocks.getSession.mockResolvedValue({
        data: { session: { access_token: jwtA, user: { id: USER_ID, email: STUDENT_PROFILE.email } } },
        error: null,
      });
      mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === 'ensure_active_session_claimed') {
          return {
            data: {
              profileId: USER_ID,
              activeSessionId: SESSION_A_ID,
              deviceLabel: 'mobile',
              claimedAt: '2026-12-04T00:00:00.000Z',
              newlyClaimed: true,
            },
            error: null,
          };
        }
        if (fn === 'get_my_profile') {
          return { data: STUDENT_PROFILE, error: null };
        }
        return { data: null, error: null };
      });

      const newlyClaimed = await restoreAuthenticatedSession(client);
      expect(newlyClaimed.profile?.id).toBe(USER_ID);
      expect(mocks.rpc).toHaveBeenCalledWith('ensure_active_session_claimed', {
        p_device_label: 'mobile',
      });
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'others' });

      mocks.signOut.mockClear();
      mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === 'ensure_active_session_claimed') {
          return {
            data: {
              profileId: USER_ID,
              activeSessionId: SESSION_A_ID,
              deviceLabel: 'mobile',
              claimedAt: '2026-12-04T00:00:00.000Z',
              newlyClaimed: false,
            },
            error: null,
          };
        }
        if (fn === 'get_my_profile') {
          return { data: STUDENT_PROFILE, error: null };
        }
        return { data: null, error: null };
      });

      const alreadyClaimed = await restoreAuthenticatedSession(client);
      expect(alreadyClaimed.profile?.id).toBe(USER_ID);
      expect(mocks.signOut).not.toHaveBeenCalledWith({ scope: 'others' });
    });

    it('recovers from GoTrue session_not_found during getMfaStatus on restore without surfacing raw error', async () => {
      const { client, mocks } = createMobileAuthMock();
      const displacedJwt = makeJwt({ session_id: SESSION_A_ID, aal: 'aal1' });

      mocks.getSession.mockResolvedValueOnce({
        data: { session: { access_token: displacedJwt, user: { id: USER_ID, email: STUDENT_PROFILE.email } } },
        error: null,
      });
      mocks.getAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: null,
        error: {
          message: 'Session from session_id claim in JWT does not exist',
          code: 'session_not_found',
        },
      });

      const restored = await restoreAuthenticatedSession(client);
      expect(restored).toEqual({
        session: null,
        profile: null,
        sessionRevoked: true,
      });
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    it('lets unprovisioned users proceed to profile completion when claim_active_session reports missing profile', async () => {
      const { client, mocks } = createMobileAuthMock();
      const jwtA = makeJwt({ session_id: SESSION_A_ID, aal: 'aal1' });

      mocks.signInWithPassword.mockResolvedValueOnce({
        data: {
          session: { access_token: jwtA, user: { id: USER_ID, email: STUDENT_PROFILE.email } },
          user: { id: USER_ID, email: STUDENT_PROFILE.email },
        },
        error: null,
      });
      mocks.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Active profile is required to claim a session.' },
      });

      const res = await signInWithInstitutionalEmail(client, {
        email: STUDENT_PROFILE.email,
        password: 'Password123!',
      });
      expect(res.profile).toBeNull();
      expect(res.user.id).toBe(USER_ID);
    });

    it('cleans up abandoned unverified TOTP factors before enrolling a fresh factor', async () => {
      const { client, mocks } = createMobileAuthMock();
      const staleFactorId = '33333333-3333-4333-8333-333333333333';

      mocks.listFactors.mockResolvedValueOnce({
        data: {
          all: [
            { id: staleFactorId, factor_type: 'totp', status: 'unverified', friendly_name: 'Old' },
          ],
          totp: [],
          phone: [],
        },
        error: null,
      });
      mocks.unenroll.mockResolvedValueOnce({ data: { id: staleFactorId }, error: null });
      mocks.enroll.mockResolvedValueOnce({
        data: {
          id: FACTOR_ID,
          friendly_name: 'MyCCS Authenticator',
          totp: {
            secret: 'JBSWY3DPEHPK3PXP',
            uri: 'otpauth://totp/MyCCS?secret=JBSWY3DPEHPK3PXP',
          },
        },
        error: null,
      });

      const enrolled = await enrollTotpFactor(client, 'MyCCS Authenticator');
      expect(mocks.unenroll).toHaveBeenCalledWith({ factorId: staleFactorId });
      expect(enrolled.factorId).toBe(FACTOR_ID);
    });

    it('enrolls, verifies, checks session health, unenrolls TOTP 2FA, and signs out locally', async () => {
      const { client, mocks } = createMobileAuthMock();
      const jwtA = makeJwt({ session_id: SESSION_A_ID, aal: 'aal2' });

      mocks.enroll.mockResolvedValueOnce({
        data: {
          id: FACTOR_ID,
          friendly_name: 'MyCCS Authenticator',
          totp: {
            qr_code: '<svg></svg>',
            secret: 'JBSWY3DPEHPK3PXP',
            uri: 'otpauth://totp/MyCCS?secret=JBSWY3DPEHPK3PXP',
          },
        },
        error: null,
      });
      const enrolled = await enrollTotpFactor(client, 'MyCCS Authenticator');
      expect(enrolled.factorId).toBe(FACTOR_ID);
      expect(enrolled.secret).toBe('JBSWY3DPEHPK3PXP');

      mocks.challengeAndVerify.mockResolvedValueOnce({ data: {}, error: null });
      mocks.getSession.mockResolvedValueOnce({
        data: { session: { access_token: jwtA } },
        error: null,
      });
      mocks.rpc.mockResolvedValueOnce({
        data: {
          profileId: USER_ID,
          activeSessionId: SESSION_A_ID,
          deviceLabel: 'mobile',
          claimedAt: '2026-12-04T15:10:00.000Z',
        },
        error: null,
      });
      await verifyTotpEnrollment(client, FACTOR_ID, '112233');
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'others' });

      mocks.rpc.mockResolvedValueOnce({
        data: { active: true, reason: 'ok', activeSessionId: SESSION_A_ID },
        error: null,
      });
      await expect(checkActiveSessionHealth(client)).resolves.toEqual({
        active: true,
        reason: 'ok',
        activeSessionId: SESSION_A_ID,
      });

      mocks.unenroll.mockResolvedValueOnce({ data: { id: FACTOR_ID }, error: null });
      await unenrollTotpFactor(client, FACTOR_ID);
      expect(mocks.unenroll).toHaveBeenCalledWith({ factorId: FACTOR_ID });

      mocks.getSession.mockResolvedValueOnce({
        data: { session: { access_token: jwtA } },
        error: null,
      });
      mocks.rpc.mockResolvedValueOnce({ data: { released: true }, error: null });
      await signOutCurrentSession(client);
      expect(mocks.rpc).toHaveBeenCalledWith('release_active_session');
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });
  });

  describe('web-admin route contract for mfa_required state', () => {
    it('routes mfa_required state to /login until 2FA verification completes', () => {
      const mfaState = {
        status: 'mfa_required' as const,
        email: 'dean.sec@lpunetwork.edu.ph',
        factorId: FACTOR_ID,
      };
      expect(resolveWebAdminRoute('/', mfaState)).toEqual({
        route: '/login',
        redirectTo: '/login',
      });
      expect(resolveWebAdminRoute('/login', mfaState)).toEqual({
        route: '/login',
        redirectTo: null,
      });
      expect(SESSION_REVOKED_MESSAGE).toMatch(/another device/i);
    });
  });

  describe('Edge Function single-session JWT validation', () => {
    it('extracts sessionId and aal and returns 401 session_revoked when verifyActiveSession rejects', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const jwtA = makeJwt({ session_id: SESSION_A_ID, aal: 'aal2', iat: nowSec - 10, exp: nowSec + 3600 });

      const claims = validateJwtClaims(jwtA, `${SUPABASE_URL}/auth/v1`, nowSec);
      expect(claims).toEqual({
        ok: true,
        sub: USER_ID,
        sessionId: SESSION_A_ID,
        aal: 'aal2',
      });

      const req = new Request(`${SUPABASE_URL}/functions/v1/my-certification-keys`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${jwtA}`,
          Origin: 'https://myccs-web-admin.pages.dev',
        },
      });

      const revokedRes = await authenticateEdgeRequest(req, {
        allowedMethod: 'GET',
        allowedOrigins: ['https://myccs-web-admin.pages.dev'],
        supabaseUrl: SUPABASE_URL,
        verifyUser: async () => ({ id: USER_ID }),
        verifyActiveSession: async () => false,
        nowSeconds: () => nowSec,
      });
      expect(revokedRes.ok).toBe(false);
      if (!revokedRes.ok) {
        expect(revokedRes.response.status).toBe(401);
        await expect(revokedRes.response.json()).resolves.toMatchObject({
          code: 'session_revoked',
        });
      }

      const activeRes = await authenticateEdgeRequest(req, {
        allowedMethod: 'GET',
        allowedOrigins: ['https://myccs-web-admin.pages.dev'],
        supabaseUrl: SUPABASE_URL,
        verifyUser: async () => ({ id: USER_ID }),
        verifyActiveSession: async (_uid, sid) => sid === SESSION_A_ID,
        nowSeconds: () => nowSec,
      });
      expect(activeRes.ok).toBe(true);
      if (activeRes.ok) {
        expect(activeRes.sessionId).toBe(SESSION_A_ID);
        expect(activeRes.aal).toBe('aal2');
      }

      const verifier = createEdgeSessionVerifier({
        rpc: async (fn, params) => {
          expect(fn).toBe('verify_edge_session_access');
          if (params?.p_aal === 'aal1') {
            return { data: 'mfa_required', error: null };
          }
          return {
            data: params?.p_session_id === SESSION_A_ID ? 'ok' : 'session_revoked',
            error: null,
          };
        },
      });

      const aal1Req = new Request(`${SUPABASE_URL}/functions/v1/my-certification-keys`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${makeJwt({ session_id: SESSION_A_ID, aal: 'aal1', iat: nowSec - 10, exp: nowSec + 3600 })}`,
          Origin: 'https://myccs-web-admin.pages.dev',
        },
      });
      const mfaBlocked = await handleMyCertificationKeysRequest(aal1Req, {
        supabaseUrl: SUPABASE_URL,
        allowedOrigins: ['https://myccs-web-admin.pages.dev'],
        verifyUser: async () => ({ id: USER_ID }),
        verifyActiveSession: verifier,
        loadCallerProfile: async () => ({ active: true }),
        loadKeyRing: async () => ({ 1: 'test-key-material-32-bytes-minimum!' }),
        loadOwnEncryptedKeys: async () => [],
        nowSeconds: () => nowSec,
      });
      expect(mfaBlocked.status).toBe(403);
      await expect(mfaBlocked.json()).resolves.toMatchObject({ code: 'mfa_required' });
    });
  });

  describe('Mobile UI components for 2FA and live foreground revocation', () => {
    it('renders Unavailable + Retry when offline in AccountSecuritySection and completes enroll/verify/disable', async () => {
      const { client, mocks } = createMobileAuthMock();
      const jwtA = makeJwt({ session_id: SESSION_A_ID, aal: 'aal2' });

      mocks.getAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: null,
        error: { message: 'Network request failed' },
      });

      const screen = await render(createElement(AccountSecuritySection, { authClient: client }));

      await waitFor(() => {
        expect(screen.getByTestId('mfa-status-badge')).toHaveTextContent('Unavailable');
      });
      expect(screen.getByTestId('mfa-retry-button')).toBeTruthy();

      fireEvent.press(screen.getByTestId('mfa-retry-button'));
      await waitFor(() => {
        expect(screen.getByTestId('mfa-status-badge')).toHaveTextContent('Off');
      });

      mocks.enroll.mockResolvedValueOnce({
        data: {
          id: FACTOR_ID,
          friendly_name: 'MyCCS Authenticator',
          totp: {
            secret: 'JBSWY3DPEHPK3PXP',
            uri: 'otpauth://totp/MyCCS?secret=JBSWY3DPEHPK3PXP',
          },
        },
        error: null,
      });
      fireEvent.press(screen.getByTestId('mfa-enable-button'));
      await waitFor(() => {
        expect(screen.getByTestId('mfa-enrollment-panel')).toBeTruthy();
        expect(screen.getByTestId('mfa-enroll-secret')).toHaveTextContent('JBSWY3DPEHPK3PXP');
      });

      mocks.challengeAndVerify.mockResolvedValueOnce({ data: {}, error: null });
      mocks.getSession.mockResolvedValueOnce({
        data: { session: { access_token: jwtA } },
        error: null,
      });
      mocks.rpc.mockResolvedValueOnce({
        data: {
          profileId: USER_ID,
          activeSessionId: SESSION_A_ID,
          deviceLabel: 'mobile',
          claimedAt: '2026-12-04T15:15:00.000Z',
        },
        error: null,
      });
      mocks.listFactors.mockResolvedValueOnce({
        data: {
          all: [],
          totp: [{ id: FACTOR_ID, friendly_name: 'MyCCS Authenticator', factor_type: 'totp', status: 'verified' }],
          phone: [],
        },
        error: null,
      });
      mocks.getAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: { currentLevel: 'aal2', nextLevel: 'aal2', currentAuthenticationMethods: [] },
        error: null,
      });

      await fireEvent.changeText(screen.getByTestId('mfa-enroll-code-input'), '123456');
      fireEvent.press(screen.getByTestId('mfa-enroll-confirm-button'));
      await waitFor(() => {
        expect(screen.getByTestId('mfa-status-badge')).toHaveTextContent('Enabled');
      });

      mocks.unenroll.mockResolvedValueOnce({ data: { id: FACTOR_ID }, error: null });
      fireEvent.press(screen.getByTestId('mfa-disable-button'));
      await waitFor(() => {
        expect(screen.getByTestId('mfa-status-badge')).toHaveTextContent('Off');
      });
    });

    it('completes mobile MFA sign-in challenge and evicts active session on foreground AppState resume', async () => {
      const { client, mocks } = createMobileAuthMock();
      const aal1Jwt = makeJwt({ session_id: SESSION_B_ID, aal: 'aal1' });
      const aal2Jwt = makeJwt({ session_id: SESSION_B_ID, aal: 'aal2' });
      let appStateListener: ((state: string) => void) | null = null;
      const removeSpy = jest.fn();
      const addListenerSpy = jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((_type, handler) => {
          appStateListener = handler as (state: string) => void;
          return { remove: removeSpy } as ReturnType<typeof AppState.addEventListener>;
        });

      try {
        const aal1SessionRes = {
          data: { session: { access_token: aal1Jwt, user: { id: USER_ID, email: STUDENT_PROFILE.email } } },
          error: null,
        };
        mocks.getSession
          .mockResolvedValueOnce(aal1SessionRes)
          .mockResolvedValueOnce(aal1SessionRes);
        mocks.getAuthenticatorAssuranceLevel.mockResolvedValueOnce({
          data: { currentLevel: 'aal1', nextLevel: 'aal2', currentAuthenticationMethods: [] },
          error: null,
        });
        mocks.listFactors.mockResolvedValueOnce({
          data: {
            all: [],
            totp: [{ id: FACTOR_ID, friendly_name: 'Phone Auth', factor_type: 'totp', status: 'verified' }],
            phone: [],
          },
          error: null,
        });

        const screen = await render(createElement(AuthIdentityScreen, { client }));
        await waitFor(() => {
          expect(screen.getByTestId('mfa-challenge-form')).toBeTruthy();
        });

        mocks.challengeAndVerify.mockResolvedValueOnce({ data: {}, error: null });
        mocks.getSession.mockResolvedValueOnce({
          data: { session: { access_token: aal2Jwt, user: { id: USER_ID, email: STUDENT_PROFILE.email } } },
          error: null,
        });
        mocks.rpc.mockImplementation(async (fn: string) => {
          if (fn === 'claim_active_session') {
            return {
              data: {
                profileId: USER_ID,
                activeSessionId: SESSION_B_ID,
                deviceLabel: 'mobile',
                claimedAt: '2026-12-04T15:20:00.000Z',
              },
              error: null,
            };
          }
          if (fn === 'get_my_profile') {
            return { data: STUDENT_PROFILE, error: null };
          }
          if (fn === 'validate_active_session') {
            return {
              data: { active: false, reason: 'session_revoked', activeSessionId: null },
              error: null,
            };
          }
          return { data: null, error: null };
        });

        await fireEvent.changeText(screen.getByTestId('mfa-code-input'), '654321');
        fireEvent.press(screen.getByTestId('verify-mfa-button'));

        await waitFor(() => {
          expect(screen.getAllByText(STUDENT_PROFILE.fullName).length).toBeGreaterThan(0);
        });

        mocks.getSession.mockResolvedValueOnce({
          data: { session: { access_token: aal2Jwt, user: { id: USER_ID, email: STUDENT_PROFILE.email } } },
          error: null,
        });
        expect(appStateListener).not.toBeNull();
        appStateListener!('active');

        await waitFor(() => {
          expect(screen.getByTestId('error-text')).toHaveTextContent(SESSION_REVOKED_MESSAGE);
        });
      } finally {
        addListenerSpy.mockRestore();
      }
    });
  });

  describe('Realtime session-revocation broadcast', () => {
    it('subscribes to the private per-user topic, evicts on matching revokedSessionId, and unsubscribes', async () => {
      const { client, mocks } = createMobileAuthMock();
      const onRevoked = jest.fn();
      mocks.getSession.mockResolvedValueOnce({
        data: {
          session: {
            access_token: makeJwt({ session_id: SESSION_A_ID, aal: 'aal2' }),
            user: { id: USER_ID, email: STUDENT_PROFILE.email },
          },
        },
        error: null,
      });

      const unsubscribe = await subscribeToSessionRevocation(client, onRevoked);

      expect(mocks.channel).toHaveBeenCalledWith(`session:${USER_ID}`, {
        config: { private: true },
      });
      const onCalls = mocks.channelBuilder.on.mock.calls as unknown as Array<
        [string, { event: string }, (message: unknown) => void]
      >;
      const broadcastCall = onCalls.find((c) => c[0] === 'broadcast');
      expect(broadcastCall).toBeDefined();
      expect(broadcastCall![1]).toEqual({ event: 'session_revoked' });
      const handler = broadcastCall![2];

      handler({ payload: { revokedSessionId: SESSION_B_ID } });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(onRevoked).not.toHaveBeenCalled();
      expect(mocks.signOut).not.toHaveBeenCalledWith({ scope: 'local' });

      handler({ payload: { revokedSessionId: SESSION_A_ID } });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(onRevoked).toHaveBeenCalledTimes(1);

      unsubscribe();
      expect(mocks.channelBuilder.unsubscribe).toHaveBeenCalled();
    });

    it('returns a noop unsubscribe and never opens a channel without a bound session', async () => {
      const { client, mocks } = createMobileAuthMock();
      mocks.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });

      const unsubscribe = await subscribeToSessionRevocation(client, jest.fn());

      expect(mocks.channel).not.toHaveBeenCalled();
      expect(typeof unsubscribe).toBe('function');
      expect(() => unsubscribe()).not.toThrow();
    });

    it('signs the displaced device out of the signed-in screen the moment the broadcast arrives', async () => {
      const { client, mocks } = createMobileAuthMock();
      const liveJwt = makeJwt({ session_id: SESSION_A_ID, aal: 'aal2' });
      mocks.getSession
        .mockResolvedValueOnce({
          data: {
            session: {
              access_token: liveJwt,
              user: { id: USER_ID, email: STUDENT_PROFILE.email },
            },
          },
          error: null,
        })
        .mockResolvedValue({
          data: {
            session: {
              access_token: liveJwt,
              user: { id: USER_ID, email: STUDENT_PROFILE.email },
            },
          },
          error: null,
        });
      mocks.getAuthenticatorAssuranceLevel.mockResolvedValue({
        data: { currentLevel: 'aal2', nextLevel: 'aal2', currentAuthenticationMethods: [] },
        error: null,
      });
      mocks.listFactors.mockResolvedValue({
        data: { all: [], totp: [], phone: [] },
        error: null,
      });
      mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === 'ensure_active_session_claimed') {
          return {
            data: {
              profileId: USER_ID,
              activeSessionId: SESSION_A_ID,
              deviceLabel: 'mobile',
              claimedAt: '2026-12-04T00:00:00.000Z',
              newlyClaimed: false,
            },
            error: null,
          };
        }
        return { data: STUDENT_PROFILE, error: null };
      });

      const screen = await render(createElement(AuthIdentityScreen, { client }));
      await waitFor(() => {
        expect(screen.getAllByText(STUDENT_PROFILE.fullName).length).toBeGreaterThan(0);
      });

      const onCalls = mocks.channelBuilder.on.mock.calls as unknown as Array<
        [string, { event: string }, (message: unknown) => void]
      >;
      const broadcastCall = onCalls.find((c) => c[0] === 'broadcast');
      expect(broadcastCall).toBeDefined();
      broadcastCall![2]({ payload: { revokedSessionId: SESSION_A_ID } });

      await waitFor(() => {
        expect(screen.getByTestId('error-text')).toHaveTextContent(SESSION_REVOKED_MESSAGE);
      });
    });
  });

  describe('Supabase config & SQL migration invariants', () => {
    it('enables Free-Tier TOTP MFA in config.toml and wires single-session migration and SQL test', () => {
      const configToml = fs.readFileSync(path.join(REPO_ROOT, 'supabase', 'config.toml'), 'utf8');
      expect(configToml).toMatch(/\[auth\.mfa\.totp\][\s\S]*enroll_enabled\s*=\s*true[\s\S]*verify_enabled\s*=\s*true/);

      const migrationSql = fs.readFileSync(
        path.join(REPO_ROOT, 'supabase', 'migrations', '20261204000002_spec08_single_session_and_mfa.sql'),
        'utf8'
      );
      expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.user_active_sessions');
      expect(migrationSql).toContain('ALTER TABLE public.user_active_sessions ENABLE ROW LEVEL SECURITY');
      expect(migrationSql).toContain('ALTER TABLE public.user_active_sessions FORCE ROW LEVEL SECURITY');
      expect(migrationSql).toContain('public.claim_active_session');
      expect(migrationSql).toContain('public.is_current_session_mfa_satisfied');

      const pkg = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')
      ) as { scripts: Record<string, string> };
      expect(pkg.scripts['db:test']).toContain('tests/api/single-session-mfa-rls.sql');

      const broadcastSql = fs.readFileSync(
        path.join(REPO_ROOT, 'supabase', 'migrations', '20261204000003_spec08_session_displacement_broadcast.sql'),
        'utf8'
      );
      expect(broadcastSql).toContain('CREATE TRIGGER user_active_sessions_displacement_broadcast');
      expect(broadcastSql).toContain('AFTER UPDATE OF active_session_id ON public.user_active_sessions');
      expect(broadcastSql).toContain("realtime.send(");
      expect(broadcastSql).toContain("'session_revoked'");
      expect(broadcastSql).toContain('ON realtime.messages');
      expect(broadcastSql).toContain("topic = 'session:' || auth.uid()::text");

      const webAdminAuthTs = fs.readFileSync(
        path.join(REPO_ROOT, 'web-admin', 'src', 'services', 'adminAuth.ts'),
        'utf8'
      );
      expect(webAdminAuthTs).toContain("'ensure_active_session_claimed'");
      expect(webAdminAuthTs).toContain(
        'ensureClaimedSessionToken: data.session.access_token'
      );
    });
  });
});
