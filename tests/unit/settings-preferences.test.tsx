import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Linking, StyleSheet, Text } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { PublicProfileDto } from '../../shared/auth';
import { SettingsView } from '../../src/components/SettingsView';
import {
  type AuthSupabaseClient,
  requestPasswordReset,
  updateAccountPassword,
} from '../../src/services/auth';
import {
  AppPreferencesProvider,
  CCS_CREST_DARK_COLORS,
  FONT_SCALE_MULTIPLIER,
  getAppThemeColors,
  getThemeColors,
  resetMemoryPreferencesForTesting,
  useAppPreferences,
} from '../../src/theme/appPreferences';
import { CCS_CREST_COLORS } from '../../src/theme/ccsCrest';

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

function createMockAuthClient(overrides?: {
  resetPasswordForEmail?: jest.Mock;
  updateUser?: jest.Mock;
}): AuthSupabaseClient {
  return {
    auth: {
      signUp: jest.fn(),
      verifyOtp: jest.fn(),
      signInWithPassword: jest.fn(),
      signOut: jest.fn(),
      getSession: jest.fn(),
      ...(overrides?.resetPasswordForEmail
        ? { resetPasswordForEmail: overrides.resetPasswordForEmail }
        : {}),
      ...(overrides?.updateUser ? { updateUser: overrides.updateUser } : {}),
    },
    rpc: jest.fn(),
  };
}

function PreferencesProbe() {
  const { themeMode, isDark, fontScale, fontMultiplier, highContrast, reduceMotion } =
    useAppPreferences();
  return (
    <Text testID="prefs-probe">
      {JSON.stringify({
        themeMode,
        isDark,
        fontScale,
        fontMultiplier,
        highContrast,
        reduceMotion,
      })}
    </Text>
  );
}

describe('appPreferences theme tokens and helpers', () => {
  it('defines CCS_CREST_DARK_COLORS with every key of CCS_CREST_COLORS', () => {
    const lightKeys = Object.keys(CCS_CREST_COLORS).sort();
    const darkKeys = Object.keys(CCS_CREST_DARK_COLORS).sort();
    expect(darkKeys).toEqual(lightKeys);
    expect(CCS_CREST_DARK_COLORS.crestCanvas).toBe('#081426');
    expect(CCS_CREST_DARK_COLORS.paperWhite).toBe('#10223D');
    expect(CCS_CREST_DARK_COLORS.inkPrimary).toBe('#F4F8FD');
  });

  it('returns appropriate palettes from getThemeColors for light, dark, and highContrast', () => {
    const light = getThemeColors(false, false);
    expect(light.crestCanvas).toBe(CCS_CREST_COLORS.crestCanvas);

    const dark = getThemeColors(true, false);
    expect(dark.crestCanvas).toBe(CCS_CREST_DARK_COLORS.crestCanvas);

    const lightHc = getThemeColors(false, true);
    expect(lightHc.inkPrimary).toBe('#000000');
    expect(lightHc.crestCanvas).toBe('#FFFFFF');

    const darkHc = getThemeColors(true, true);
    expect(darkHc.inkPrimary).toBe('#FFFFFF');
    expect(darkHc.crestCanvas).toBe('#000000');
  });

  it('exposes derived semantic action tokens for light, dark, and high contrast', () => {
    const light = getAppThemeColors(false, false);
    expect(light.primaryActionBg).toBe(CCS_CREST_COLORS.heroBlue);
    expect(light.primaryActionBgPressed).toBe(CCS_CREST_COLORS.heroBlueDeep);
    expect(light.onPrimaryAction).toBe(CCS_CREST_COLORS.paperWhite);
    expect(light.cardSurface).toBe(CCS_CREST_COLORS.paperWhite);
    expect(light.cardSurfaceBorder).toBe(CCS_CREST_COLORS.crestRule);

    const dark = getAppThemeColors(true, false);
    expect(dark.primaryActionBg).toBe(CCS_CREST_DARK_COLORS.circuitBlue);
    expect(dark.primaryActionBgPressed).toBe(
      CCS_CREST_DARK_COLORS.circuitBlueDeep
    );
    expect(dark.onPrimaryAction).toBe(CCS_CREST_DARK_COLORS.crestCanvas);
    expect(dark.cardSurface).toBe(CCS_CREST_DARK_COLORS.paperWhite);
    expect(dark.cardSurfaceBorder).toBe(CCS_CREST_DARK_COLORS.crestRule);

    const darkHcPalette = getThemeColors(true, true);
    const darkHc = getAppThemeColors(true, true);
    expect(darkHc.primaryActionBg).toBe(darkHcPalette.circuitBlue);
    expect(darkHc.primaryActionBgPressed).toBe(darkHcPalette.circuitBlueDeep);
    expect(darkHc.onPrimaryAction).toBe(darkHcPalette.crestCanvas);
    expect(darkHc.cardSurface).toBe(darkHcPalette.paperWhite);
    expect(darkHc.cardSurfaceBorder).toBe(darkHcPalette.crestRule);
  });

  it('keeps getThemeColors palette-only while getAppThemeColors adds semantic tokens', () => {
    expect('primaryActionBg' in getThemeColors(false, false)).toBe(false);
    expect('primaryActionBg' in getAppThemeColors(false, false)).toBe(true);
    expect('cardSurface' in getThemeColors(false, false)).toBe(false);
    expect('cardSurface' in getAppThemeColors(false, false)).toBe(true);
  });

  it('exports expected FONT_SCALE_MULTIPLIER values', () => {
    expect(FONT_SCALE_MULTIPLIER).toEqual({
      default: 1,
      large: 1.15,
      extra_large: 1.3,
    });
  });

  it('adds semantic tokens to useAppPreferences colors without removing palette keys', async () => {
    const probe: { colors: Record<string, string> | null } = { colors: null };
    function ColorsProbe() {
      const { colors } = useAppPreferences();
      probe.colors = colors as unknown as Record<string, string>;
      return null;
    }
    await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'dark' }}>
        <ColorsProbe />
      </AppPreferencesProvider>
    );

    await waitFor(() => {
      expect(probe.colors).not.toBeNull();
    });
    expect(probe.colors?.primaryActionBg).toBe(
      CCS_CREST_DARK_COLORS.circuitBlue
    );
    expect(probe.colors?.onPrimaryAction).toBe(
      CCS_CREST_DARK_COLORS.crestCanvas
    );
    expect(
      Object.keys(CCS_CREST_COLORS).every(
        (key) => key in (probe.colors as Record<string, string>)
      )
    ).toBe(true);
  });
});

describe('auth service password reset and update helpers', () => {
  it('requestPasswordReset normalizes and sends reset email for valid address', async () => {
    const resetPasswordForEmail = jest
      .fn()
      .mockResolvedValue({ data: {}, error: null });
    const client = createMockAuthClient({ resetPasswordForEmail });

    await requestPasswordReset(client, '  Student@LpuNetwork.edu.ph  ');

    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      'student@lpunetwork.edu.ph'
    );
  });

  it('requestPasswordReset rejects invalid email before calling client', async () => {
    const resetPasswordForEmail = jest.fn();
    const client = createMockAuthClient({ resetPasswordForEmail });

    await expect(
      requestPasswordReset(client, 'not-an-email')
    ).rejects.toThrow();
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('requestPasswordReset propagates Supabase errors and handles missing method', async () => {
    const clientWithoutMethod = createMockAuthClient();
    await expect(
      requestPasswordReset(clientWithoutMethod, 'student@lpunetwork.edu.ph')
    ).rejects.toThrow('Password reset is not available on this auth client.');

    const resetPasswordForEmail = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'Rate limit exceeded.' },
    });
    const client = createMockAuthClient({ resetPasswordForEmail });
    await expect(
      requestPasswordReset(client, 'student@lpunetwork.edu.ph')
    ).rejects.toThrow('Rate limit exceeded.');
  });

  it('updateAccountPassword updates password when at least 8 characters', async () => {
    const updateUser = jest.fn().mockResolvedValue({ data: {}, error: null });
    const client = createMockAuthClient({ updateUser });

    await updateAccountPassword(client, 'MyCcs2026!');

    expect(updateUser).toHaveBeenCalledWith({ password: 'MyCcs2026!' });
  });

  it('updateAccountPassword rejects passwords shorter than 8 characters', async () => {
    const updateUser = jest.fn();
    const client = createMockAuthClient({ updateUser });

    await expect(updateAccountPassword(client, 'short7')).rejects.toThrow();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('updateAccountPassword propagates Supabase errors and handles missing method', async () => {
    const clientWithoutMethod = createMockAuthClient();
    await expect(
      updateAccountPassword(clientWithoutMethod, 'ValidPass123')
    ).rejects.toThrow('Password update is not available on this auth client.');

    const updateUser = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'Session expired.' },
    });
    const client = createMockAuthClient({ updateUser });
    await expect(
      updateAccountPassword(client, 'ValidPass123')
    ).rejects.toThrow('Session expired.');
  });
});

describe('SettingsView component with AppPreferencesProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetMemoryPreferencesForTesting();
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    (SecureStore.setItemAsync as jest.Mock).mockResolvedValue(undefined);
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(false);
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<
        typeof AccessibilityInfo.addEventListener
      >);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('switches theme mode via System | Light | Dark selector immediately', async () => {
    const onBack = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <PreferencesProbe />
        <SettingsView profile={MOCK_PROFILE} onBack={onBack} />
      </AppPreferencesProvider>
    );

    expect(queryByTestId('settings-dark-mode-switch')).toBeNull();

    await waitFor(() => {
      expect(JSON.parse(getByTestId('prefs-probe').props.children)).toMatchObject(
        {
          themeMode: 'light',
          isDark: false,
        }
      );
    });

    const initialStyle = StyleSheet.flatten(
      getByTestId('settings-view').props.style
    );
    expect(initialStyle.backgroundColor).toBe(CCS_CREST_COLORS.crestCanvas);

    await fireEvent.press(getByTestId('settings-theme-dark'));

    await waitFor(() => {
      expect(JSON.parse(getByTestId('prefs-probe').props.children)).toMatchObject(
        {
          themeMode: 'dark',
          isDark: true,
        }
      );
    });

    const darkStyle = StyleSheet.flatten(
      getByTestId('settings-view').props.style
    );
    expect(darkStyle.backgroundColor).toBe(CCS_CREST_DARK_COLORS.crestCanvas);

    await fireEvent.press(getByTestId('settings-theme-system'));
    await waitFor(() => {
      expect(JSON.parse(getByTestId('prefs-probe').props.children)).toMatchObject(
        {
          themeMode: 'system',
        }
      );
    });

    await fireEvent.press(getByTestId('settings-back-button'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('toggles accessibility controls (fontScale, reduceMotion, highContrast) and persists via SecureStore', async () => {
    const { getByTestId } = await render(
      <AppPreferencesProvider>
        <PreferencesProbe />
        <SettingsView profile={MOCK_PROFILE} onBack={jest.fn()} />
      </AppPreferencesProvider>
    );

    await fireEvent.press(getByTestId('settings-font-extra_large'));
    await fireEvent(getByTestId('settings-reduce-motion-switch'), 'valueChange', true);
    await fireEvent(getByTestId('settings-high-contrast-switch'), 'valueChange', true);

    await waitFor(() => {
      expect(JSON.parse(getByTestId('prefs-probe').props.children)).toMatchObject(
        {
          fontScale: 'extra_large',
          fontMultiplier: 1.3,
          reduceMotion: true,
          highContrast: true,
        }
      );
    });

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'myccs.app_preferences.v1',
      expect.stringContaining('"highContrast":true')
    );
  });

  it('handles password reset email success and error states', async () => {
    const onRequestPasswordReset = jest
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('SMTP temporarily unavailable.'));

    const { getByTestId } = await render(
      <AppPreferencesProvider>
        <SettingsView
          profile={MOCK_PROFILE}
          onBack={jest.fn()}
          onRequestPasswordReset={onRequestPasswordReset}
        />
      </AppPreferencesProvider>
    );

    await fireEvent.press(getByTestId('settings-send-reset-email-button'));

    await waitFor(() => {
      expect(onRequestPasswordReset).toHaveBeenCalledWith(MOCK_PROFILE.email);
      expect(getByTestId('settings-reset-success')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('settings-send-reset-email-button'));

    await waitFor(() => {
      expect(getByTestId('settings-reset-error')).toBeTruthy();
    });
  });

  it('validates and submits inline change password form', async () => {
    const onUpdatePassword = jest.fn().mockResolvedValue(undefined);

    const { getByTestId, getByText } = await render(
      <AppPreferencesProvider>
        <SettingsView
          profile={MOCK_PROFILE}
          onBack={jest.fn()}
          onUpdatePassword={onUpdatePassword}
        />
      </AppPreferencesProvider>
    );

    await fireEvent.press(getByTestId('settings-toggle-change-password'));

    // Too short
    await fireEvent.changeText(getByTestId('settings-new-password-input'), 'abc123');
    await fireEvent.changeText(
      getByTestId('settings-confirm-password-input'),
      'abc123'
    );
    await fireEvent.press(getByTestId('settings-update-password-button'));
    expect(getByText('Password must be at least 8 characters.')).toBeTruthy();
    expect(onUpdatePassword).not.toHaveBeenCalled();

    // Mismatch
    await fireEvent.changeText(
      getByTestId('settings-new-password-input'),
      'MyCcs2026!'
    );
    await fireEvent.changeText(
      getByTestId('settings-confirm-password-input'),
      'Different2026!'
    );
    await fireEvent.press(getByTestId('settings-update-password-button'));
    expect(
      getByText('Passwords do not match. Re-enter both fields.')
    ).toBeTruthy();
    expect(onUpdatePassword).not.toHaveBeenCalled();

    // Valid
    await fireEvent.changeText(
      getByTestId('settings-confirm-password-input'),
      'MyCcs2026!'
    );
    await fireEvent.press(getByTestId('settings-update-password-button'));

    await waitFor(() => {
      expect(onUpdatePassword).toHaveBeenCalledWith('MyCcs2026!');
      expect(getByTestId('settings-password-success')).toBeTruthy();
    });
  });

  it('invokes Linking.openSettings() when Open System Settings is pressed and supports Sign Out', async () => {
    const openSettingsSpy = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);
    const onSignOut = jest.fn();

    const { getByTestId, getByText } = await render(
      <AppPreferencesProvider>
        <SettingsView
          profile={MOCK_PROFILE}
          onBack={jest.fn()}
          onSignOut={onSignOut}
        />
      </AppPreferencesProvider>
    );

    expect(getByText('Camera')).toBeTruthy();
    expect(getByText('Push Notifications')).toBeTruthy();
    expect(getByText('Screen Brightness')).toBeTruthy();

    await fireEvent.press(getByTestId('settings-open-system-settings-button'));
    await waitFor(() => {
      expect(openSettingsSpy).toHaveBeenCalledTimes(1);
    });

    await fireEvent.press(getByTestId('settings-sign-out-button'));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('gracefully degrades when SecureStore throws and hydrates OS reduceMotion', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValue(
      new Error('SecureStore unavailable on web')
    );
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValue(
      new Error('SecureStore unavailable on web')
    );
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);

    const { getByTestId } = await render(
      <AppPreferencesProvider>
        <PreferencesProbe />
        <SettingsView profile={MOCK_PROFILE} onBack={jest.fn()} />
      </AppPreferencesProvider>
    );

    await waitFor(() => {
      expect(JSON.parse(getByTestId('prefs-probe').props.children)).toMatchObject(
        {
          reduceMotion: true,
        }
      );
    });

    await fireEvent.press(getByTestId('settings-theme-dark'));
    await waitFor(() => {
      expect(JSON.parse(getByTestId('prefs-probe').props.children)).toMatchObject(
        {
          isDark: true,
        }
      );
    });
  });
});
