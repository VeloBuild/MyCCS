import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { PublicProfileDto } from '../../shared/auth';
import { SettingsView } from '../../src/components/SettingsView';
import { AuthIdentityScreen } from '../../src/screens/AuthIdentityScreen';
import {
  type AuthSupabaseClient,
  deleteCurrentAccount,
} from '../../src/services/auth';
import {
  resolvePublicLegalRoute,
  resolveWebAdminRoute,
} from '../../shared/web-admin';
import { AttendanceRecordSchema } from '../../shared/events';
import { CertificationKeyBatchSchema } from '../../shared/gmetrix';
import { handleDeleteMyAccountRequest } from '../../supabase/functions/delete-my-account/core';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';
import {
  PRIVACY_POLICY_LAST_UPDATED,
  PRIVACY_POLICY_VERSION,
} from '../../src/legal/privacyPolicyContent';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

const MOCK_PROFILE: PublicProfileDto = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  email: 'student@lpunetwork.edu.ph',
  fullName: 'Juan Dela Cruz',
  role: 'student',
  qrToken:
    'v1.550e8400-e29b-41d4-a716-446655440000.0123456789abcdef01234567',
  keyVersion: 1,
};

function createMockClient(): {
  client: AuthSupabaseClient;
  signUp: jest.Mock;
} {
  const signUp = jest.fn().mockResolvedValue({ data: {}, error: null });
  return {
    signUp,
    client: {
      auth: {
        signUp,
        verifyOtp: jest.fn(),
        signInWithPassword: jest.fn(),
        signOut: jest.fn().mockResolvedValue({ error: null }),
        getSession: jest
          .fn()
          .mockResolvedValue({ data: { session: null }, error: null }),
      },
      rpc: jest.fn(),
    },
  };
}

describe('RA 10173 Privacy Policy & In-App Disclosures', () => {
  it('blocks sign-up when RA 10173 consent checkbox is unchecked and opens offline Privacy Policy from Auth screen', async () => {
    const { client, signUp } = createMockClient();
    const screen = await render(
      <AppPreferencesProvider>
        <AuthIdentityScreen client={client} />
      </AppPreferencesProvider>
    );

    await fireEvent.changeText(
      screen.getByTestId('email-input'),
      'juan@lpunetwork.edu.ph'
    );
    await fireEvent.changeText(
      screen.getByTestId('password-input'),
      'Password123!'
    );
    await fireEvent.changeText(
      screen.getByTestId('fullname-input'),
      'Juan Dela Cruz'
    );
    await fireEvent.changeText(
      screen.getByTestId('student-id-input'),
      '2026-0001'
    );

    await fireEvent.press(screen.getByTestId('signup-button'));
    expect(signUp).not.toHaveBeenCalled();
    expect(screen.getByTestId('error-text').props.children).toMatch(
      /RA 10173 Privacy Policy/
    );

    await fireEvent.press(screen.getByTestId('auth-privacy-policy-link'));
    expect(screen.getByTestId('privacy-policy-view')).toBeTruthy();
    expect(
      screen.getByTestId('privacy-policy-version-label').props.children.join('')
    ).toContain(PRIVACY_POLICY_VERSION);
    expect(
      screen.getByTestId('privacy-policy-version-label').props.children.join('')
    ).toContain(PRIVACY_POLICY_LAST_UPDATED);

    await fireEvent.press(screen.getByTestId('privacy-policy-back-button'));
    expect(screen.getByTestId('signup-button')).toBeTruthy();
  });

  it('opens offline Privacy Policy and runs Account Deletion flow from SettingsView', async () => {
    const onDeleteAccount = jest.fn().mockResolvedValue(undefined);
    const screen = await render(
      <AppPreferencesProvider>
        <SettingsView
          profile={MOCK_PROFILE}
          onBack={jest.fn()}
          onDeleteAccount={onDeleteAccount}
        />
      </AppPreferencesProvider>
    );

    await fireEvent.press(screen.getByTestId('settings-privacy-policy-button'));
    expect(screen.getByTestId('privacy-policy-view')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('privacy-policy-back-button'));
    expect(screen.getByTestId('settings-view')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('settings-delete-account-button'));
    expect(screen.getByTestId('settings-delete-account-panel')).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId('settings-confirm-delete-account-button')
    );
    expect(onDeleteAccount).not.toHaveBeenCalled();

    await fireEvent.changeText(
      screen.getByTestId('settings-delete-confirm-input'),
      'DELETE'
    );
    await fireEvent.press(
      screen.getByTestId('settings-confirm-delete-account-button')
    );
    await waitFor(() => {
      expect(onDeleteAccount).toHaveBeenCalledTimes(1);
    });
  });

  it('falls back to DPO email & web deletion guidance when onDeleteAccount is not wired', async () => {
    const openUrlSpy = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(undefined as never);

    const screen = await render(
      <AppPreferencesProvider>
        <SettingsView profile={MOCK_PROFILE} onBack={jest.fn()} />
      </AppPreferencesProvider>
    );

    await fireEvent.press(screen.getByTestId('settings-delete-account-button'));
    await fireEvent.changeText(
      screen.getByTestId('settings-delete-confirm-input'),
      'DELETE'
    );
    await fireEvent.press(
      screen.getByTestId('settings-confirm-delete-account-button')
    );

    await waitFor(() => {
      expect(screen.getByTestId('settings-delete-account-notice')).toBeTruthy();
    });
    expect(openUrlSpy).toHaveBeenCalledWith(
      expect.stringContaining('mailto:alexisrellon.dev@gmail.com')
    );
    openUrlSpy.mockRestore();
  });

  it('resolves public legal routes (/privacy, /terms, /delete-account) outside the web-admin auth guard', () => {
    for (const path of ['/privacy', '/terms', '/delete-account'] as const) {
      expect(resolvePublicLegalRoute(path)).toBe(path);
      expect(
        resolveWebAdminRoute(path, { status: 'unauthenticated' })
      ).toEqual({ route: path, redirectTo: null });
      expect(resolveWebAdminRoute(path, { status: 'loading' })).toEqual({
        route: path,
        redirectTo: null,
      });
    }
    expect(resolvePublicLegalRoute('/login')).toBeNull();
  });

  it('calls POST /functions/v1/delete-my-account and signs out locally on success', async () => {
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const client: AuthSupabaseClient = {
      auth: {
        signUp: jest.fn(),
        verifyOtp: jest.fn(),
        signInWithPassword: jest.fn(),
        signOut,
        getSession: jest.fn().mockResolvedValue({
          data: { session: { access_token: 'tok-123' } },
          error: null,
        }),
      },
      rpc: jest.fn(),
    };
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ deleted: true }),
    }) as unknown as typeof fetch;

    await deleteCurrentAccount(
      client,
      { supabaseUrl: 'https://proj.supabase.co', publishableKey: 'sb_pub_1' },
      fetchMock
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://proj.supabase.co/functions/v1/delete-my-account',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer tok-123',
          apikey: 'sb_pub_1',
        }),
      })
    );
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('verifies delete-my-account Edge Function core rejects unauthenticated calls and deletes atomically via deleteAuthUser', async () => {
    const reqUnauth = new Request('https://proj.supabase.co/functions/v1/delete-my-account', {
      method: 'POST',
    });
    const unauthRes = await handleDeleteMyAccountRequest(reqUnauth, {
      supabaseUrl: 'https://proj.supabase.co',
      allowedOrigins: ['https://myccs-web-admin.pages.dev'],
      verifyUser: jest.fn(),
      deleteAuthUser: jest.fn(),
    });
    expect(unauthRes.status).toBe(401);

    const payload = Buffer.from(
      JSON.stringify({
        sub: MOCK_PROFILE.id,
        iss: 'https://proj.supabase.co/auth/v1',
        aud: 'authenticated',
        role: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
        session_id: '550e8400-e29b-41d4-a716-446655440099',
      })
    ).toString('base64url');
    const token = `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`;
    const deleteAuthUser = jest.fn().mockResolvedValue(undefined);

    const reqAuth = new Request('https://proj.supabase.co/functions/v1/delete-my-account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const okRes = await handleDeleteMyAccountRequest(reqAuth, {
      supabaseUrl: 'https://proj.supabase.co',
      allowedOrigins: ['https://myccs-web-admin.pages.dev'],
      verifyUser: jest.fn().mockResolvedValue({ id: MOCK_PROFILE.id }),
      verifyActiveSession: jest.fn().mockResolvedValue('ok'),
      deleteAuthUser,
    });

    expect(okRes.status).toBe(200);
    expect(deleteAuthUser).toHaveBeenCalledWith(MOCK_PROFILE.id);
  });

  it('accepts mixed active and anonymized audit rows in AttendanceRecordSchema and CertificationKeyBatchSchema', () => {
    const eventId = '550e8400-e29b-41d4-a716-446655440001';
    const certId = '550e8400-e29b-41d4-a716-446655440002';

    const records = [
      AttendanceRecordSchema.parse({
        id: '550e8400-e29b-41d4-a716-446655440010',
        event_id: eventId,
        student_profile_id: MOCK_PROFILE.id,
        checked_in_at: '2026-12-10T09:00:00+08:00',
        checked_out_at: null,
        checkout_source: null,
        status: 'present',
      }),
      AttendanceRecordSchema.parse({
        id: '550e8400-e29b-41d4-a716-446655440011',
        event_id: eventId,
        student_profile_id: null,
        checked_in_at: '2026-12-10T09:05:00+08:00',
        checked_out_at: null,
        checkout_source: null,
        status: 'late',
      }),
    ];
    expect(records[0].student_profile_id).toBe(MOCK_PROFILE.id);
    expect(records[1].student_profile_id).toBeNull();

    const batches = [
      CertificationKeyBatchSchema.parse({
        id: '550e8400-e29b-41d4-a716-446655440020',
        certification_id: certId,
        uploaded_by_admin_id: MOCK_PROFILE.id,
        total_rows: 10,
        assigned_count: 8,
        rejected_count: 2,
        created_at: '2026-12-10T09:00:00+08:00',
      }),
      CertificationKeyBatchSchema.parse({
        id: '550e8400-e29b-41d4-a716-446655440021',
        certification_id: certId,
        uploaded_by_admin_id: null,
        total_rows: 5,
        assigned_count: 5,
        rejected_count: 0,
        created_at: '2026-12-10T10:00:00+08:00',
      }),
    ];
    expect(batches[0].uploaded_by_admin_id).toBe(MOCK_PROFILE.id);
    expect(batches[1].uploaded_by_admin_id).toBeNull();
  });

  it('resets privacy consent checkbox when signing out and a second unprovisioned account signs in', async () => {
    const signInWithPassword = jest
      .fn()
      .mockResolvedValueOnce({
        data: {
          user: { id: MOCK_PROFILE.id, email: 'first@lpunetwork.edu.ph' },
          session: { access_token: 'tok-first' },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          user: {
            id: '550e8400-e29b-41d4-a716-446655440099',
            email: 'second@lpunetwork.edu.ph',
          },
          session: { access_token: 'tok-second' },
        },
        error: null,
      });

    const rpc = jest.fn().mockImplementation((fn: string) => {
      if (fn === 'get_my_profile') {
        return Promise.resolve({ data: null, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const client: AuthSupabaseClient = {
      auth: {
        signUp: jest.fn(),
        verifyOtp: jest.fn(),
        signInWithPassword,
        signOut: jest.fn().mockResolvedValue({ error: null }),
        getSession: jest
          .fn()
          .mockResolvedValue({ data: { session: null }, error: null }),
      },
      rpc,
    };

    const screen = await render(
      <AppPreferencesProvider>
        <AuthIdentityScreen client={client} />
      </AppPreferencesProvider>
    );

    // First account signs in -> lands on complete-profile-form -> accepts consent -> signs out
    await fireEvent.press(screen.getByTestId('switch-signin-tab'));
    await fireEvent.changeText(
      screen.getByTestId('email-input'),
      'first@lpunetwork.edu.ph'
    );
    await fireEvent.changeText(
      screen.getByTestId('password-input'),
      'Password123!'
    );
    await fireEvent.press(screen.getByTestId('signin-button'));

    await waitFor(() => {
      expect(screen.getByTestId('complete-profile-form')).toBeTruthy();
    });

    await fireEvent.press(
      screen.getByTestId('complete-privacy-consent-checkbox')
    );
    expect(
      screen.getByTestId('complete-privacy-consent-checkbox').props
        .accessibilityState.checked
    ).toBe(true);

    await fireEvent.press(screen.getByTestId('signout-button'));
    await waitFor(() => {
      expect(screen.getByTestId('signin-button')).toBeTruthy();
    });

    // Verify sign-out itself reset consent independently before second-account sign-in
    await fireEvent.press(screen.getByTestId('switch-signup-tab'));
    expect(
      screen.getByTestId('privacy-consent-checkbox').props.accessibilityState
        .checked
    ).toBe(false);
    await fireEvent.press(screen.getByTestId('switch-signin-tab'));

    // Second account signs in -> complete-privacy-consent-checkbox MUST start unchecked
    await fireEvent.changeText(
      screen.getByTestId('email-input'),
      'second@lpunetwork.edu.ph'
    );
    await fireEvent.changeText(
      screen.getByTestId('password-input'),
      'Password123!'
    );
    await fireEvent.press(screen.getByTestId('signin-button'));

    await waitFor(() => {
      expect(screen.getByTestId('complete-profile-form')).toBeTruthy();
    });

    expect(
      screen.getByTestId('complete-privacy-consent-checkbox').props
        .accessibilityState.checked
    ).toBe(false);
  });
});
