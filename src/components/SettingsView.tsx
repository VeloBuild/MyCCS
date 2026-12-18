import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { PublicProfileDto } from '../../shared/auth';
import {
  type AuthSupabaseClient,
  requestPasswordReset,
  updateAccountPassword,
} from '../services/auth';
import {
  type FontScaleOption,
  type ThemePreference,
  useAppPreferences,
} from '../theme/appPreferences';
import { formatUserFacingError } from '../utils/userFacingError';
import {
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';
import { AccountSecuritySection } from './AccountSecuritySection';
import { PrivacyPolicyView } from './PrivacyPolicyView';
import {
  ACCOUNT_DELETION_WEB_URL,
  PERMISSION_DISCLOSURES,
  PRIVACY_POLICY_DPO_EMAIL,
  PRIVACY_POLICY_LAST_UPDATED,
  PRIVACY_POLICY_VERSION,
} from '../legal/privacyPolicyContent';
import { ErrorShakeView, FadeSlideView } from './MotionPrimitives';
import { SegmentedControl } from './UiPrimitives';
import {
  BackIcon,
  BellIcon,
  CheckCircleIcon,
  KeyIcon,
  LockIcon,
  LogOutIcon,
  MailIcon,
  OrgsIcon,
  ScanIcon,
  ShieldIcon,
  SunIcon,
} from './AppIcons';

export interface SettingsViewProps {
  profile: PublicProfileDto;
  onBack: () => void;
  onSignOut?: () => void;
  authClient?: AuthSupabaseClient;
  onRequestPasswordReset?: (email: string) => Promise<void>;
  onUpdatePassword?: (newPassword: string) => Promise<void>;
  onOpenSystemSettings?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
}

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const FONT_SCALE_OPTIONS: ReadonlyArray<{
  value: FontScaleOption;
  label: string;
}> = [
  { value: 'default', label: 'Standard' },
  { value: 'large', label: 'Large' },
  { value: 'extra_large', label: 'Extra Large' },
];

const PERMISSION_ITEMS = PERMISSION_DISCLOSURES;

export function SettingsView({
  profile,
  onBack,
  onSignOut,
  authClient,
  onRequestPasswordReset,
  onUpdatePassword,
  onOpenSystemSettings,
  onDeleteAccount,
}: SettingsViewProps) {
  const {
    themeMode,
    isDark,
    fontScale,
    fontMultiplier,
    highContrast,
    reduceMotion,
    colors,
    setThemeMode,
    setFontScale,
    setHighContrast,
    setReduceMotion,
  } = useAppPreferences();

  const [resetLoading, setResetLoading] = useState(false);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] =
    useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteAccountLoading, setDeleteAccountLoading] = useState(false);
  const [deleteAccountNotice, setDeleteAccountNotice] = useState<string | null>(
    null
  );
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(
    null
  );

  const scaled = useMemo(
    () => ({
      display: Math.round(CCS_CREST_TYPOGRAPHY.display.fontSize * fontMultiplier),
      headline: Math.round(
        CCS_CREST_TYPOGRAPHY.headline.fontSize * fontMultiplier
      ),
      title: Math.round(CCS_CREST_TYPOGRAPHY.title.fontSize * fontMultiplier),
      body: Math.round(CCS_CREST_TYPOGRAPHY.body.fontSize * fontMultiplier),
      label: Math.round(CCS_CREST_TYPOGRAPHY.label.fontSize * fontMultiplier),
      micro: Math.round(
        CCS_CREST_TYPOGRAPHY.microLabel.fontSize * fontMultiplier
      ),
      input: Math.max(16, Math.round(16 * fontMultiplier)),
    }),
    [fontMultiplier]
  );

  const borderWidth = highContrast ? 2 : 0;
  const primaryActionBg = colors.circuitBlue;
  const primaryActionInk = isDark ? '#081426' : '#FFFFFF';
  const switchTrackColor = {
    false: colors.inkMuted,
    true: colors.presentEmerald,
  };
  const switchThumbColor = isDark ? '#F4F8FD' : '#FFFFFF';

  const handleSendResetEmail = async () => {
    setResetError(null);
    setResetSuccess(null);
    setResetLoading(true);
    try {
      if (onRequestPasswordReset) {
        await onRequestPasswordReset(profile.email);
      } else if (authClient) {
        await requestPasswordReset(authClient, profile.email);
      } else {
        throw new Error(
          'Password reset is unavailable right now. Please try again after signing in.'
        );
      }
      setResetSuccess(
        `Password reset link sent to ${profile.email}. Check your institutional inbox.`
      );
    } catch (error) {
      setResetError(
        formatUserFacingError(
          error,
          'Could not send password reset email. Check your connection and try again.'
        )
      );
    } finally {
      setResetLoading(false);
    }
  };

  const handleUpdatePassword = async () => {
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match. Re-enter both fields.');
      return;
    }

    setPasswordLoading(true);
    try {
      if (onUpdatePassword) {
        await onUpdatePassword(newPassword);
      } else if (authClient) {
        await updateAccountPassword(authClient, newPassword);
      } else {
        throw new Error(
          'Password update is unavailable right now. Please try again after signing in.'
        );
      }
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Your account password has been updated.');
    } catch (error) {
      setPasswordError(
        formatUserFacingError(
          error,
          'Could not update your password. Please try again.'
        )
      );
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleOpenSystemSettings = async () => {
    setPermissionsError(null);
    try {
      if (onOpenSystemSettings) {
        await onOpenSystemSettings();
      } else {
        await Linking.openSettings();
      }
    } catch (error) {
      setPermissionsError(
        formatUserFacingError(
          error,
          'Unable to open device settings. Open your OS Settings app manually.'
        )
      );
    }
  };

  const renderPermissionIcon = (id: (typeof PERMISSION_ITEMS)[number]['id']) => {
    if (id === 'camera') {
      return <ScanIcon size={18} color={colors.circuitBlue} />;
    }
    if (id === 'notifications') {
      return <BellIcon size={18} color={colors.circuitBlue} />;
    }
    if (id === 'photos') {
      return <OrgsIcon size={18} color={colors.circuitBlue} />;
    }
    return <SunIcon size={18} color={colors.circuitBlue} />;
  };

  const isDeleteConfirmMatched =
    deleteConfirmText.trim().toUpperCase() === 'DELETE';

  const handleConfirmDeleteAccount = async () => {
    if (!isDeleteConfirmMatched) {
      setDeleteAccountError('Type DELETE to confirm permanent account deletion.');
      return;
    }
    setDeleteAccountError(null);
    setDeleteAccountNotice(null);
    setDeleteAccountLoading(true);
    try {
      if (onDeleteAccount) {
        await onDeleteAccount();
        setShowDeleteAccountConfirm(false);
        setDeleteConfirmText('');
        return;
      }
      // Fallback when no onDeleteAccount handler is wired: open a DPO request in the
      // user's own mail client. The raw email is deliberately not pre-filled; the user
      // sends from their institutional inbox.
      const subject = encodeURIComponent('MyCCS Account Deletion Request');
      const body = encodeURIComponent(
        'Please permanently delete my MyCCS account and associated personal data under RA 10173. I am sending this from my @lpunetwork.edu.ph institutional email address.'
      );
      const mailtoUrl = `mailto:${PRIVACY_POLICY_DPO_EMAIL}?subject=${subject}&body=${body}`;
      try {
        await Linking.openURL(mailtoUrl);
      } catch {
        // Fallback notice below displays both DPO email and web deletion URL.
      }
      setDeleteAccountNotice(
        `Deletion request prepared for ${PRIVACY_POLICY_DPO_EMAIL}. You can also submit a web deletion request anytime at ${ACCOUNT_DELETION_WEB_URL}.`
      );
      setShowDeleteAccountConfirm(false);
      setDeleteConfirmText('');
    } catch (error) {
      setDeleteAccountError(
        formatUserFacingError(
          error,
          'Could not initiate account deletion right now. Please try again or contact the DPO.'
        )
      );
    } finally {
      setDeleteAccountLoading(false);
    }
  };

  if (showPrivacyPolicy) {
    return (
      <PrivacyPolicyView
        embeddedInHub
        onBack={() => setShowPrivacyPolicy(false)}
      />
    );
  }

  return (
    <View
      style={[styles.root, { backgroundColor: colors.crestCanvas }]}
      testID="settings-view"
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.paperWhite,
            borderBottomColor: colors.crestRule,
            borderBottomWidth: borderWidth,
          },
        ]}
      >
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back from settings"
          testID="settings-back-button"
          style={({ pressed }) => [
            styles.backButton,
            {
              backgroundColor: colors.slateWell,
              borderColor: colors.crestRule,
              borderWidth,
              opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
            },
          ]}
        >
          <BackIcon size={20} color={colors.inkPrimary} />
        </Pressable>
        <View style={styles.headerTextWrap}>
          <Text
            style={[
              styles.headerTitle,
              { color: colors.inkPrimary, fontSize: scaled.headline },
            ]}
          >
            Settings
          </Text>
          <Text
            style={[
              styles.headerSubtitle,
              { color: colors.inkSecondary, fontSize: scaled.label },
            ]}
            numberOfLines={1}
          >
            {profile.fullName}
          </Text>
          <Text
            style={[
              styles.headerSubtitle,
              { color: colors.inkMuted, fontSize: scaled.label },
            ]}
            numberOfLines={1}
            ellipsizeMode="middle"
          >
            {profile.email}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.contentColumn}>
          {/* Appearance Section */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.paperWhite,
                borderColor: colors.crestRule,
                borderWidth,
              },
            ]}
          >
            <Text
              style={[
                styles.sectionKicker,
                { color: colors.circuitBlue, fontSize: scaled.micro },
              ]}
            >
              Appearance
            </Text>

            <Text
              style={[
                styles.controlLabel,
                { color: colors.inkPrimary, fontSize: scaled.label },
              ]}
            >
              Theme Mode
            </Text>
            <SegmentedControl
              options={THEME_OPTIONS.map((option) => ({
                id: option.value,
                label: option.label,
                testID: `settings-theme-${option.value}`,
              }))}
              value={themeMode}
              onChange={setThemeMode}
            />
          </View>

          {/* Accessibility Section */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.paperWhite,
                borderColor: colors.crestRule,
                borderWidth,
              },
            ]}
          >
            <Text
              style={[
                styles.sectionKicker,
                { color: colors.circuitBlue, fontSize: scaled.micro },
              ]}
            >
              Accessibility
            </Text>

            <Text
              style={[
                styles.controlLabel,
                { color: colors.inkPrimary, fontSize: scaled.label },
              ]}
            >
              Text Size
            </Text>
            <SegmentedControl
              options={FONT_SCALE_OPTIONS.map((option) => ({
                id: option.value,
                label: option.label,
                testID: `settings-font-${option.value}`,
              }))}
              value={fontScale}
              onChange={setFontScale}
            />

            <View
              style={[styles.divider, { backgroundColor: colors.crestRule }]}
            />

            <View style={styles.toggleRow}>
              <View style={styles.toggleCopy}>
                <Text
                  style={[
                    styles.rowTitle,
                    { color: colors.inkPrimary, fontSize: scaled.title },
                  ]}
                >
                  Reduce Motion
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: colors.inkSecondary, fontSize: scaled.body },
                  ]}
                >
                  Minimize card flips and screen transitions.
                </Text>
              </View>
              <Switch
                value={reduceMotion}
                onValueChange={setReduceMotion}
                accessibilityLabel="Toggle reduce motion"
                testID="settings-reduce-motion-switch"
                trackColor={switchTrackColor}
                thumbColor={switchThumbColor}
              />
            </View>

            <View
              style={[styles.divider, { backgroundColor: colors.crestRule }]}
            />

            <View style={styles.toggleRow}>
              <View style={styles.toggleCopy}>
                <Text
                  style={[
                    styles.rowTitle,
                    { color: colors.inkPrimary, fontSize: scaled.title },
                  ]}
                >
                  High Contrast
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: colors.inkSecondary, fontSize: scaled.body },
                  ]}
                >
                  Increase border weight and text contrast across screens.
                </Text>
              </View>
              <Switch
                value={highContrast}
                onValueChange={setHighContrast}
                accessibilityLabel="Toggle high contrast"
                testID="settings-high-contrast-switch"
                trackColor={switchTrackColor}
                thumbColor={switchThumbColor}
              />
            </View>
          </View>

          {/* Security & Password Reset Section */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.paperWhite,
                borderColor: colors.crestRule,
                borderWidth,
              },
            ]}
          >
            <View style={styles.sectionHeaderRow}>
              <ShieldIcon size={16} color={colors.circuitBlue} />
              <Text
                style={[
                  styles.sectionKicker,
                  { color: colors.circuitBlue, fontSize: scaled.micro },
                ]}
              >
                Security &amp; Password Reset
              </Text>
            </View>

            <View
              style={[
                styles.emailPill,
                {
                  backgroundColor: colors.slateWell,
                  borderColor: colors.crestRule,
                  borderWidth,
                },
              ]}
            >
              <MailIcon size={16} color={colors.inkSecondary} />
              <Text
                style={[
                  styles.emailText,
                  { color: colors.inkPrimary, fontSize: scaled.body },
                ]}
              >
                {profile.email}
              </Text>
            </View>

            <Pressable
              onPress={() => void handleSendResetEmail()}
              disabled={resetLoading}
              accessibilityRole="button"
              accessibilityLabel="Send password reset email"
              testID="settings-send-reset-email-button"
              style={({ pressed }) => [
                styles.outlinedButton,
                {
                  backgroundColor: colors.circuitTint,
                  borderColor: colors.circuitBlue,
                  borderWidth,
                  opacity: resetLoading
                    ? CCS_CREST_INTERACTION.disabledOpacity
                    : pressed
                      ? CCS_CREST_INTERACTION.pressedOpacity
                      : 1,
                },
              ]}
            >
              {resetLoading ? (
                <ActivityIndicator size="small" color={colors.circuitBlue} />
              ) : (
                <MailIcon size={16} color={colors.circuitBlue} />
              )}
              <Text
                style={[
                  styles.outlinedButtonText,
                  { color: colors.circuitBlue, fontSize: scaled.title },
                ]}
              >
                {resetLoading ? 'Sending Reset Email…' : 'Send Reset Email'}
              </Text>
            </Pressable>

            {resetSuccess ? (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor: colors.presentEmeraldSoft,
                    borderColor: colors.presentEmeraldBorder,
                    borderWidth,
                  },
                ]}
                accessibilityLiveRegion="polite"
                testID="settings-reset-success"
              >
                <CheckCircleIcon size={16} color={colors.presentEmerald} />
                <Text
                  style={[
                    styles.feedbackText,
                    { color: colors.presentEmerald, fontSize: scaled.label },
                  ]}
                >
                  {resetSuccess}
                </Text>
              </View>
            ) : null}

            {resetError ? (
              <ErrorShakeView triggerKey={resetError}>
                <View
                  style={[
                    styles.feedbackBox,
                    {
                      backgroundColor: colors.absentCrimsonSoft,
                      borderColor: colors.absentCrimsonBorder,
                      borderWidth,
                    },
                  ]}
                  accessibilityLiveRegion="assertive"
                  testID="settings-reset-error"
                >
                  <Text
                    style={[
                      styles.feedbackText,
                      { color: colors.absentCrimson, fontSize: scaled.label },
                    ]}
                  >
                    {resetError}
                  </Text>
                </View>
              </ErrorShakeView>
            ) : null}

            <View
              style={[styles.divider, { backgroundColor: colors.crestRule }]}
            />

            <Pressable
              onPress={() => {
                setShowChangePassword((prev) => !prev);
                setPasswordError(null);
                setPasswordSuccess(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Toggle change password form"
              accessibilityState={{ expanded: showChangePassword }}
              testID="settings-toggle-change-password"
              style={({ pressed }) => [
                styles.outlinedButton,
                {
                  backgroundColor: colors.slateWell,
                  borderColor: colors.crestRule,
                  borderWidth,
                  opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
                },
              ]}
            >
              <KeyIcon size={16} color={colors.inkPrimary} />
              <Text
                style={[
                  styles.outlinedButtonText,
                  { color: colors.inkPrimary, fontSize: scaled.title },
                ]}
              >
                {showChangePassword ? 'Hide Change Password' : 'Change Password'}
              </Text>
            </Pressable>

            {showChangePassword ? (
              <FadeSlideView style={styles.passwordForm}>
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.controlLabel,
                      { color: colors.inkPrimary, fontSize: scaled.label },
                    ]}
                  >
                    New Password
                  </Text>
                  <TextInput
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    placeholder="At least 8 characters"
                    placeholderTextColor={colors.inkMuted}
                    accessibilityLabel="New password"
                    testID="settings-new-password-input"
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.crestRuleStrong,
                        borderWidth,
                        color: colors.inkPrimary,
                        fontSize: scaled.input,
                      },
                    ]}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.controlLabel,
                      { color: colors.inkPrimary, fontSize: scaled.label },
                    ]}
                  >
                    Confirm Password
                  </Text>
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    placeholder="Re-enter new password"
                    placeholderTextColor={colors.inkMuted}
                    accessibilityLabel="Confirm new password"
                    testID="settings-confirm-password-input"
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.crestRuleStrong,
                        borderWidth,
                        color: colors.inkPrimary,
                        fontSize: scaled.input,
                      },
                    ]}
                  />
                </View>

                {passwordError ? (
                  <View
                    style={[
                      styles.feedbackBox,
                      {
                        backgroundColor: colors.absentCrimsonSoft,
                        borderColor: colors.absentCrimsonBorder,
                        borderWidth,
                      },
                    ]}
                    accessibilityLiveRegion="assertive"
                    testID="settings-password-error"
                  >
                    <Text
                      style={[
                        styles.feedbackText,
                        { color: colors.absentCrimson, fontSize: scaled.label },
                      ]}
                    >
                      {passwordError}
                    </Text>
                  </View>
                ) : null}

                {passwordSuccess ? (
                  <View
                    style={[
                      styles.feedbackBox,
                      {
                        backgroundColor: colors.presentEmeraldSoft,
                        borderColor: colors.presentEmeraldBorder,
                        borderWidth,
                      },
                    ]}
                    accessibilityLiveRegion="polite"
                    testID="settings-password-success"
                  >
                    <CheckCircleIcon size={16} color={colors.presentEmerald} />
                    <Text
                      style={[
                        styles.feedbackText,
                        {
                          color: colors.presentEmerald,
                          fontSize: scaled.label,
                        },
                      ]}
                    >
                      {passwordSuccess}
                    </Text>
                  </View>
                ) : null}

                <Pressable
                  onPress={() => void handleUpdatePassword()}
                  disabled={passwordLoading}
                  accessibilityRole="button"
                  accessibilityLabel="Update account password"
                  testID="settings-update-password-button"
                  style={({ pressed }) => [
                    styles.primaryButton,
                    {
                      backgroundColor: primaryActionBg,
                      opacity: passwordLoading
                        ? CCS_CREST_INTERACTION.disabledOpacity
                        : pressed
                          ? CCS_CREST_INTERACTION.pressedOpacity
                          : 1,
                    },
                  ]}
                >
                  {passwordLoading ? (
                    <ActivityIndicator size="small" color={primaryActionInk} />
                  ) : (
                    <LockIcon size={16} color={primaryActionInk} />
                  )}
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: primaryActionInk, fontSize: scaled.title },
                    ]}
                  >
                    {passwordLoading ? 'Updating Password…' : 'Update Password'}
                  </Text>
                </Pressable>
              </FadeSlideView>
            ) : null}
          </View>

          <AccountSecuritySection authClient={authClient} />

          {/* App Permissions Section */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.paperWhite,
                borderColor: colors.crestRule,
                borderWidth,
              },
            ]}
          >
            <Text
              style={[
                styles.sectionKicker,
                { color: colors.circuitBlue, fontSize: scaled.micro },
              ]}
            >
              App Permissions
            </Text>

            {PERMISSION_ITEMS.map((item, index) => (
              <View key={item.id} style={styles.permissionItemBlock}>
                {index > 0 ? (
                  <View
                    style={[
                      styles.divider,
                      { backgroundColor: colors.crestRule },
                    ]}
                  />
                ) : null}
                <View style={styles.permissionRow}>
                  <View
                    style={[
                      styles.permissionIconWrap,
                      {
                        backgroundColor: colors.circuitTint,
                        borderColor: colors.circuitBorder,
                        borderWidth,
                      },
                    ]}
                  >
                    {renderPermissionIcon(item.id)}
                  </View>
                  <View style={styles.permissionCopy}>
                    <View style={styles.permissionHeaderRow}>
                      <Text
                        style={[
                          styles.rowTitle,
                          { color: colors.inkPrimary, fontSize: scaled.title },
                        ]}
                      >
                        {item.title}
                      </Text>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: colors.slateWell,
                            borderColor: colors.crestRule,
                            borderWidth,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            { color: colors.inkSecondary, fontSize: scaled.micro },
                          ]}
                        >
                          {item.status}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.rowSubtitle,
                        { color: colors.inkSecondary, fontSize: scaled.body },
                      ]}
                    >
                      {item.description}
                    </Text>
                    <Text
                      style={[
                        styles.disclosureMeta,
                        { color: colors.inkMuted, fontSize: scaled.label },
                      ]}
                    >
                      Accesses: {item.whatIsAccessed}
                    </Text>
                  </View>
                </View>
              </View>
            ))}

            {permissionsError ? (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor: colors.absentCrimsonSoft,
                    borderColor: colors.absentCrimsonBorder,
                    borderWidth,
                  },
                ]}
                accessibilityLiveRegion="assertive"
                testID="settings-permissions-error"
              >
                <Text
                  style={[
                    styles.feedbackText,
                    { color: colors.absentCrimson, fontSize: scaled.label },
                  ]}
                >
                  {permissionsError}
                </Text>
              </View>
            ) : null}

            <Pressable
              onPress={() => void handleOpenSystemSettings()}
              accessibilityRole="button"
              accessibilityLabel="Open system settings"
              testID="settings-open-system-settings-button"
              style={({ pressed }) => [
                styles.outlinedButton,
                {
                  backgroundColor: colors.circuitTint,
                  borderColor: colors.circuitBorder,
                  borderWidth,
                  opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.outlinedButtonText,
                  { color: colors.circuitBlue, fontSize: scaled.title },
                ]}
              >
                Open System Settings
              </Text>
            </Pressable>
          </View>

          {/* Privacy, Legal & Account Deletion Section */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.paperWhite,
                borderColor: colors.crestRule,
                borderWidth,
              },
            ]}
            testID="settings-privacy-legal-section"
          >
            <View style={styles.sectionHeaderRow}>
              <ShieldIcon size={16} color={colors.circuitBlue} />
              <Text
                style={[
                  styles.sectionKicker,
                  { color: colors.circuitBlue, fontSize: scaled.micro },
                ]}
              >
                Privacy, Legal &amp; Account Deletion
              </Text>
            </View>

            <Text
              style={[
                styles.rowSubtitle,
                { color: colors.inkSecondary, fontSize: scaled.body },
              ]}
            >
              Read how MyCCS protects your personal data under the Philippine
              Data Privacy Act of 2012 (RA 10173). Available offline.
            </Text>

            <Pressable
              onPress={() => setShowPrivacyPolicy(true)}
              accessibilityRole="button"
              accessibilityLabel="View Privacy Policy"
              testID="settings-privacy-policy-button"
              style={({ pressed }) => [
                styles.outlinedButton,
                {
                  backgroundColor: colors.circuitTint,
                  borderColor: colors.circuitBorder,
                  borderWidth,
                  opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
                },
              ]}
            >
              <ShieldIcon size={16} color={colors.circuitBlue} />
              <Text
                style={[
                  styles.outlinedButtonText,
                  { color: colors.circuitBlue, fontSize: scaled.title },
                ]}
              >
                Privacy Policy (v{PRIVACY_POLICY_VERSION})
              </Text>
            </Pressable>

            <Text
              style={[
                styles.disclosureMeta,
                { color: colors.inkMuted, fontSize: scaled.label },
              ]}
            >
              Last Updated: {PRIVACY_POLICY_LAST_UPDATED} · DPO:{' '}
              {PRIVACY_POLICY_DPO_EMAIL}
            </Text>

            <View
              style={[styles.divider, { backgroundColor: colors.crestRule }]}
            />

            <View style={styles.toggleCopy}>
              <Text
                style={[
                  styles.rowTitle,
                  { color: colors.inkPrimary, fontSize: scaled.title },
                ]}
              >
                Delete Account
              </Text>
              <Text
                style={[
                  styles.rowSubtitle,
                  { color: colors.inkSecondary, fontSize: scaled.body },
                ]}
              >
                Permanently remove your MyCCS account, encrypted profile,
                Student ID, QR pass, sessions, push tokens, org memberships, and
                certification keys.
              </Text>
            </View>

            {deleteAccountNotice ? (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor: colors.presentEmeraldSoft,
                    borderColor: colors.presentEmeraldBorder,
                    borderWidth,
                  },
                ]}
                accessibilityLiveRegion="polite"
                testID="settings-delete-account-notice"
              >
                <CheckCircleIcon size={16} color={colors.presentEmerald} />
                <Text
                  style={[
                    styles.feedbackText,
                    { color: colors.presentEmerald, fontSize: scaled.label },
                  ]}
                >
                  {deleteAccountNotice}
                </Text>
              </View>
            ) : null}

            {deleteAccountError ? (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor: colors.absentCrimsonSoft,
                    borderColor: colors.absentCrimsonBorder,
                    borderWidth,
                  },
                ]}
                accessibilityLiveRegion="assertive"
                testID="settings-delete-account-error"
              >
                <Text
                  style={[
                    styles.feedbackText,
                    { color: colors.absentCrimson, fontSize: scaled.label },
                  ]}
                >
                  {deleteAccountError}
                </Text>
              </View>
            ) : null}

            {!showDeleteAccountConfirm ? (
              <Pressable
                onPress={() => {
                  setDeleteAccountError(null);
                  setDeleteConfirmText('');
                  setShowDeleteAccountConfirm(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Initiate permanent account deletion"
                testID="settings-delete-account-button"
                style={({ pressed }) => [
                  styles.outlinedButton,
                  {
                    backgroundColor: colors.absentCrimsonSoft,
                    borderColor: colors.absentCrimsonBorder,
                    borderWidth: highContrast ? 2 : 1,
                    opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.outlinedButtonText,
                    { color: colors.absentCrimson, fontSize: scaled.title },
                  ]}
                >
                  Delete Account
                </Text>
              </Pressable>
            ) : (
              <View
                style={[
                  styles.deleteConfirmBox,
                  {
                    backgroundColor: colors.absentCrimsonSoft,
                    borderColor: colors.absentCrimsonBorder,
                    borderWidth: highContrast ? 2 : 1,
                  },
                ]}
                testID="settings-delete-account-panel"
              >
                <Text
                  style={[
                    styles.rowTitle,
                    { color: colors.absentCrimson, fontSize: scaled.title },
                  ]}
                >
                  Confirm Permanent Account Deletion
                </Text>
                <Text
                  style={[
                    styles.rowSubtitle,
                    { color: colors.inkPrimary, fontSize: scaled.label },
                  ]}
                >
                  Deleted immediately/upon processing: login credentials,
                  encrypted name/email/Student ID, QR pass, push tokens, org
                  memberships, event registrations, and form submissions.
                  Historical attendance audit records required by institutional
                  policy may be anonymized.
                </Text>
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.controlLabel,
                      { color: colors.absentCrimson, fontSize: scaled.label },
                    ]}
                  >
                    Type DELETE to confirm
                  </Text>
                  <TextInput
                    value={deleteConfirmText}
                    onChangeText={setDeleteConfirmText}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    placeholder="DELETE"
                    placeholderTextColor={colors.inkMuted}
                    accessibilityLabel="Type DELETE to confirm permanent account deletion"
                    testID="settings-delete-confirm-input"
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.paperWhite,
                        borderColor: colors.absentCrimsonBorder,
                        borderWidth: highContrast ? 2 : 1,
                        color: colors.inkPrimary,
                        fontSize: scaled.input,
                      },
                    ]}
                  />
                </View>
                <View style={styles.deleteConfirmActions}>
                  <Pressable
                    onPress={() => void handleConfirmDeleteAccount()}
                    disabled={deleteAccountLoading || !isDeleteConfirmMatched}
                    accessibilityRole="button"
                    accessibilityLabel="Confirm permanent account deletion"
                    accessibilityState={{
                      disabled: deleteAccountLoading || !isDeleteConfirmMatched,
                      busy: deleteAccountLoading,
                    }}
                    testID="settings-confirm-delete-account-button"
                    style={({ pressed }) => [
                      styles.outlinedButton,
                      styles.deleteConfirmActionBtn,
                      {
                        backgroundColor: colors.absentCrimson,
                        opacity:
                          deleteAccountLoading || !isDeleteConfirmMatched
                            ? CCS_CREST_INTERACTION.disabledOpacity
                            : pressed
                              ? CCS_CREST_INTERACTION.pressedOpacity
                              : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.outlinedButtonText,
                        { color: '#FFFFFF', fontSize: scaled.label },
                      ]}
                    >
                      {deleteAccountLoading
                        ? 'Processing…'
                        : 'Confirm Deletion'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setShowDeleteAccountConfirm(false);
                      setDeleteConfirmText('');
                    }}
                    disabled={deleteAccountLoading}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel account deletion"
                    testID="settings-cancel-delete-account-button"
                    style={({ pressed }) => [
                      styles.outlinedButton,
                      styles.deleteConfirmActionBtn,
                      {
                        backgroundColor: colors.paperWhite,
                        borderColor: colors.crestRuleStrong,
                        borderWidth: 1,
                        opacity: pressed
                          ? CCS_CREST_INTERACTION.pressedOpacity
                          : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.outlinedButtonText,
                        { color: colors.inkPrimary, fontSize: scaled.label },
                      ]}
                    >
                      Cancel
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {/* Optional Sign Out */}
          {onSignOut ? (
            <Pressable
              onPress={onSignOut}
              accessibilityRole="button"
              accessibilityLabel="Sign out of MyCCS"
              testID="settings-sign-out-button"
              style={({ pressed }) => [
                styles.outlinedButton,
                {
                  backgroundColor: colors.absentCrimsonSoft,
                  borderColor: colors.absentCrimsonBorder,
                  borderWidth,
                  opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
                },
              ]}
            >
              <LogOutIcon size={18} color={colors.absentCrimson} />
              <Text
                style={[
                  styles.outlinedButtonText,
                  { color: colors.absentCrimson, fontSize: scaled.title },
                ]}
              >
                Sign Out
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
  },
  backButton: {
    width: CCS_CREST_SIZES.minTouchHeight,
    height: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: Math.round(CCS_CREST_SIZES.minTouchHeight / 2),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontWeight: '500',
  },
  scrollContent: {
    padding: CCS_CREST_SPACING.lg,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom + CCS_CREST_SIZES.floatingNavClearance,
    alignItems: 'center',
  },
  contentColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    gap: CCS_CREST_SPACING.lg,
  },
  card: {
    borderRadius: 24,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  sectionKicker: {
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.md,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
  },
  toggleCopy: {
    flex: 1,
    gap: CCS_CREST_SPACING.xs,
  },
  rowTitle: {
    fontWeight: '700',
  },
  rowSubtitle: {
    fontWeight: '400',
  },
  controlLabel: {
    fontWeight: '600',
  },
  divider: {
    height: 1,
    width: '100%',
  },
  segmentedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  segmentButton: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 88,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.sm,
    paddingVertical: CCS_CREST_SPACING.sm,
    paddingHorizontal: CCS_CREST_SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentLabel: {
    fontWeight: '700',
    textAlign: 'center',
  },
  emailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    borderRadius: CCS_CREST_RADII.sm,
    paddingVertical: CCS_CREST_SPACING.sm,
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  emailText: {
    flex: 1,
    fontWeight: '600',
  },
  passwordForm: {
    gap: CCS_CREST_SPACING.md,
  },
  fieldGroup: {
    gap: CCS_CREST_SPACING.xs,
  },
  input: {
    minHeight: CCS_CREST_SIZES.inputHeight,
    borderRadius: CCS_CREST_RADII.sm,
    paddingVertical: CCS_CREST_SPACING.sm,
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CCS_CREST_SPACING.sm,
    minHeight: CCS_CREST_SIZES.primaryButtonHeight,
    borderRadius: CCS_CREST_RADII.md,
    paddingVertical: CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  primaryButtonText: {
    fontWeight: '700',
    textAlign: 'center',
  },
  outlinedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CCS_CREST_SPACING.sm,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.md,
    paddingVertical: CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
  },
  outlinedButtonText: {
    fontWeight: '700',
    textAlign: 'center',
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    borderRadius: CCS_CREST_RADII.sm,
    paddingVertical: CCS_CREST_SPACING.sm,
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  feedbackText: {
    flex: 1,
    fontWeight: '600',
  },
  permissionItemBlock: {
    gap: CCS_CREST_SPACING.md,
  },
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  permissionIconWrap: {
    width: 38,
    height: 38,
    borderRadius: CCS_CREST_RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  permissionCopy: {
    flex: 1,
    gap: CCS_CREST_SPACING.xs,
  },
  permissionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  statusBadge: {
    borderRadius: CCS_CREST_RADII.pill,
    paddingVertical: 3,
    paddingHorizontal: CCS_CREST_SPACING.sm,
  },
  statusBadgeText: {
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  disclosureMeta: {
    lineHeight: 18,
  },
  deleteConfirmBox: {
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.sm,
  },
  deleteConfirmActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
    paddingTop: CCS_CREST_SPACING.xs,
  },
  deleteConfirmActionBtn: {
    flexGrow: 1,
    flexBasis: 120,
  },
});
