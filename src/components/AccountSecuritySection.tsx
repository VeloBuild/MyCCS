import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import QRCode from 'qrcode';
import Svg, { Path, Rect } from 'react-native-svg';
import {
  type AuthSupabaseClient,
  enrollTotpFactor,
  getMfaStatus,
  type MfaStatusSummary,
  type TotpEnrollmentChallenge,
  unenrollTotpFactor,
  verifyTotpEnrollment,
} from '../services/auth';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { useAppPreferences } from '../theme/appPreferences';
import { formatUserFacingError } from '../utils/userFacingError';
import {
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';
import { CheckCircleIcon, KeyIcon, ShieldIcon } from './AppIcons';

export interface AccountSecuritySectionProps {
  authClient?: AuthSupabaseClient;
}

function buildQrPath(value: string): { size: number; path: string } | null {
  try {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const data = qr.modules.data;
    let d = '';
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (data[y * size + x]) {
          d += `M${x},${y}h1v1h-1z`;
        }
      }
    }
    return { size, path: d };
  } catch {
    return null;
  }
}

export function AccountSecuritySection({
  authClient,
}: AccountSecuritySectionProps) {
  const { colors, isDark, fontMultiplier, highContrast } = useAppPreferences();
  const [status, setStatus] = useState<MfaStatusSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [enrollment, setEnrollment] = useState<TotpEnrollmentChallenge | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const borderWidth = highContrast ? 1.5 : 0;
  const primaryActionBg = isDark ? colors.circuitBlue : colors.crestNavy;
  // Dark primary (#60A5FA) needs dark onPrimary ink for >=4.5:1 contrast.
  const primaryActionInk = isDark ? colors.auditoriumNavy : colors.paperWhite;

  const scaled = useMemo(
    () => ({
      title: Math.round(CCS_CREST_TYPOGRAPHY.title.fontSize * fontMultiplier),
      body: Math.round(CCS_CREST_TYPOGRAPHY.body.fontSize * fontMultiplier),
      label: Math.round(CCS_CREST_TYPOGRAPHY.label.fontSize * fontMultiplier),
      micro: Math.round(CCS_CREST_TYPOGRAPHY.microLabel.fontSize * fontMultiplier),
      input: Math.max(16, Math.round(16 * fontMultiplier)),
    }),
    [fontMultiplier]
  );

  const resolveClient = useCallback((): AuthSupabaseClient | null => {
    if (authClient) {
      return authClient;
    }
    if (!isSupabaseConfigured()) {
      return null;
    }
    return getSupabaseClient();
  }, [authClient]);

  const refreshMfaStatus = useCallback(async () => {
    const client = resolveClient();
    if (!client) {
      return;
    }
    setLoading(true);
    setLoadFailed(false);
    try {
      const next = await getMfaStatus(client);
      setStatus(next);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [resolveClient]);

  useEffect(() => {
    void refreshMfaStatus();
  }, [refreshMfaStatus]);

  const verifiedFactor = useMemo(
    () => status?.totpFactors.find((f) => f.status === 'verified') ?? null,
    [status]
  );

  const enrollmentQr = useMemo(
    () => (enrollment?.totpUri ? buildQrPath(enrollment.totpUri) : null),
    [enrollment?.totpUri]
  );

  const handleStartEnrollment = async () => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage('Sign in with a live Supabase connection to enable 2FA.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const challenge = await enrollTotpFactor(client, 'MyCCS Authenticator');
      setEnrollment(challenge);
      setVerifyCode('');
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'Could not start authenticator app setup. Please try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnrollment = async () => {
    const client = resolveClient();
    if (!client || !enrollment) {
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      await verifyTotpEnrollment(client, enrollment.factorId, verifyCode, 'mobile');
      setEnrollment(null);
      setVerifyCode('');
      setSuccessMessage('Two-factor authentication (TOTP) is now enabled on your account.');
      await refreshMfaStatus();
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'Invalid 6-digit code. Check your authenticator app and try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCancelEnrollment = async () => {
    const client = resolveClient();
    const pendingId = enrollment?.factorId;
    setBusy(true);
    setEnrollment(null);
    setVerifyCode('');
    setErrorMessage(null);
    try {
      if (client && pendingId) {
        await unenrollTotpFactor(client, pendingId);
      }
    } catch {
      // Best-effort cleanup of unverified enrollment factor.
    } finally {
      setBusy(false);
    }
  };

  const handleDisableTotp = async () => {
    const client = resolveClient();
    if (!client || !verifiedFactor) {
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await unenrollTotpFactor(client, verifiedFactor.id);
      setSuccessMessage('Two-factor authentication has been disabled.');
      await refreshMfaStatus();
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'Could not disable two-factor authentication right now.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.paperWhite,
          borderColor: colors.crestRule,
          borderWidth,
        },
      ]}
      testID="account-security-section"
    >
      <View style={styles.sectionHeaderRow}>
        <ShieldIcon size={16} color={colors.circuitBlue} />
        <Text
          style={[
            styles.sectionKicker,
            { color: colors.circuitBlue, fontSize: scaled.micro },
          ]}
        >
          Session &amp; Two-Factor Security
        </Text>
      </View>

      <View
        style={[
          styles.infoBox,
          {
            backgroundColor: colors.slateWell,
            borderColor: colors.crestRule,
            borderWidth,
          },
        ]}
        testID="single-session-status-box"
      >
        <Text
          style={[styles.rowTitle, { color: colors.inkPrimary, fontSize: scaled.title }]}
        >
          Single Active Session
        </Text>
        <Text
          style={[styles.rowSubtitle, { color: colors.inkSecondary, fontSize: scaled.body }]}
        >
          Only one device can stay signed in at a time. Logging in on another device
          immediately revokes this session.
        </Text>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.crestRule }]} />

      <View style={styles.statusRow}>
        <View style={styles.statusCopy}>
          <Text
            style={[styles.rowTitle, { color: colors.inkPrimary, fontSize: scaled.title }]}
          >
            Authenticator App (2FA / TOTP)
          </Text>
          <Text
            style={[styles.rowSubtitle, { color: colors.inkSecondary, fontSize: scaled.body }]}
          >
            {verifiedFactor
              ? `Enabled (${verifiedFactor.friendlyName ?? 'Authenticator'})`
              : loadFailed && !status
                ? 'Unable to check two-factor authentication status right now. Retry when online.'
                : 'Add a 6-digit authenticator code to protect sign-in and block session takeover.'}
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: verifiedFactor
                ? colors.presentEmeraldSoft
                : loadFailed && !status
                  ? colors.absentCrimsonSoft
                  : colors.slateWell,
              borderColor: verifiedFactor
                ? colors.presentEmeraldBorder
                : loadFailed && !status
                  ? colors.absentCrimsonBorder
                  : colors.crestRule,
              borderWidth,
            },
          ]}
          testID="mfa-status-badge"
        >
          <Text
            style={[
              styles.badgeText,
              {
                color: verifiedFactor
                  ? colors.presentEmerald
                  : loadFailed && !status
                    ? colors.absentCrimson
                    : colors.inkSecondary,
                fontSize: scaled.micro,
              },
            ]}
          >
            {loading
              ? 'Checking'
              : verifiedFactor
                ? 'Enabled'
                : loadFailed && !status
                  ? 'Unavailable'
                  : 'Off'}
          </Text>
        </View>
      </View>

      {errorMessage ? (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: colors.absentCrimsonSoft,
              borderColor: colors.absentCrimsonBorder,
              borderWidth,
            },
          ]}
          accessibilityRole="alert"
          testID="mfa-error-banner"
        >
          <Text
            style={[styles.feedbackText, { color: colors.absentCrimson, fontSize: scaled.label }]}
          >
            {errorMessage}
          </Text>
        </View>
      ) : null}

      {successMessage ? (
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
          testID="mfa-success-banner"
        >
          <CheckCircleIcon size={16} color={colors.presentEmerald} />
          <Text
            style={[
              styles.feedbackText,
              { color: colors.presentEmerald, fontSize: scaled.label },
            ]}
          >
            {successMessage}
          </Text>
        </View>
      ) : null}

      {enrollment ? (
        <View style={styles.enrollmentBox} testID="mfa-enrollment-panel">
          <Text
            style={[styles.rowSubtitle, { color: colors.inkSecondary, fontSize: scaled.body }]}
          >
            Scan this QR code in Google Authenticator, Authy, or Microsoft Authenticator,
            or enter the setup key manually, then confirm with a 6-digit code.
          </Text>

          {enrollmentQr ? (
            <View style={styles.qrFrame} accessibilityLabel="Authenticator setup QR code">
              <Svg
                width={176}
                height={176}
                viewBox={`-2 -2 ${enrollmentQr.size + 4} ${enrollmentQr.size + 4}`}
              >
                <Rect
                  x={-2}
                  y={-2}
                  width={enrollmentQr.size + 4}
                  height={enrollmentQr.size + 4}
                  fill="#FFFFFF"
                />
                <Path d={enrollmentQr.path} fill="#0F172A" />
              </Svg>
            </View>
          ) : null}

          <View
            style={[
              styles.secretBox,
              {
                backgroundColor: colors.slateWell,
                borderColor: colors.crestRule,
                borderWidth,
              },
            ]}
          >
            <KeyIcon size={14} color={colors.inkSecondary} />
            <Text
              selectable
              style={[styles.secretText, { color: colors.inkPrimary, fontSize: scaled.label }]}
              testID="mfa-enroll-secret"
            >
              {enrollment.secret}
            </Text>
          </View>

          <TextInput
            value={verifyCode}
            onChangeText={(text) => setVerifyCode(text.replace(/\D+/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            placeholder="6-digit authenticator code"
            placeholderTextColor={colors.inkMuted}
            accessibilityLabel="6-digit authenticator setup verification code"
            testID="mfa-enroll-code-input"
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

          <View style={styles.buttonRow}>
            <Pressable
              onPress={handleConfirmEnrollment}
              disabled={busy || verifyCode.length !== 6}
              accessibilityRole="button"
              accessibilityLabel="Verify and enable two-factor authentication"
              testID="mfa-enroll-confirm-button"
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: primaryActionBg,
                  opacity:
                    busy || verifyCode.length !== 6
                      ? 0.5
                      : pressed
                        ? CCS_CREST_INTERACTION.pressedOpacity
                        : 1,
                },
              ]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={primaryActionInk} />
              ) : (
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: primaryActionInk, fontSize: scaled.label },
                  ]}
                >
                  Verify &amp; Enable
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={handleCancelEnrollment}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Cancel authenticator setup"
              testID="mfa-enroll-cancel-button"
              style={({ pressed }) => [
                styles.outlineButton,
                {
                  borderColor: colors.crestRuleStrong,
                  borderWidth,
                  opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.outlineButtonText,
                  { color: colors.inkPrimary, fontSize: scaled.label },
                ]}
              >
                Cancel
              </Text>
            </Pressable>
          </View>
        </View>
      ) : verifiedFactor ? (
        <Pressable
          onPress={handleDisableTotp}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Disable two-factor authentication"
          testID="mfa-disable-button"
          style={({ pressed }) => [
            styles.outlineButton,
            {
              borderColor: colors.absentCrimsonBorder,
              borderWidth,
              opacity: busy ? 0.5 : pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
            },
          ]}
        >
          <Text
            style={[
              styles.outlineButtonText,
              { color: colors.absentCrimson, fontSize: scaled.label },
            ]}
          >
            {busy ? 'Disabling 2FA…' : 'Disable 2FA'}
          </Text>
        </Pressable>
      ) : loadFailed && !status ? (
        <Pressable
          onPress={() => void refreshMfaStatus()}
          disabled={loading || busy}
          accessibilityRole="button"
          accessibilityLabel="Retry loading two-factor authentication status"
          testID="mfa-retry-button"
          style={({ pressed }) => [
            styles.outlineButton,
            {
              borderColor: colors.crestRuleStrong,
              borderWidth,
              opacity:
                loading || busy ? 0.5 : pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
            },
          ]}
        >
          <Text
            style={[
              styles.outlineButtonText,
              { color: colors.inkPrimary, fontSize: scaled.label },
            ]}
          >
            {loading ? 'Checking…' : 'Retry'}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          onPress={handleStartEnrollment}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Enable authenticator app two-factor authentication"
          testID="mfa-enable-button"
          style={({ pressed }) => [
            styles.primaryButton,
            {
              backgroundColor: primaryActionBg,
              opacity: busy ? 0.5 : pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
            },
          ]}
        >
          <Text
            style={[
              styles.primaryButtonText,
              { color: primaryActionInk, fontSize: scaled.label },
            ]}
          >
            {busy ? 'Preparing Setup…' : 'Enable Authenticator 2FA'}
          </Text>
        </Pressable>
      )}

      <Text
        style={[styles.footnote, { color: colors.inkMuted, fontSize: scaled.micro }]}
      >
        Passkey sign-in is coming in a future update.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: CCS_CREST_RADII.lg,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
  },
  sectionKicker: {
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  infoBox: {
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
    gap: 4,
  },
  divider: {
    height: 1,
    width: '100%',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  statusCopy: {
    flex: 1,
    gap: 4,
  },
  rowTitle: {
    fontWeight: '700',
  },
  rowSubtitle: {
    lineHeight: 19,
  },
  badge: {
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.sm,
  },
  feedbackText: {
    flex: 1,
    fontWeight: '600',
  },
  enrollmentBox: {
    gap: CCS_CREST_SPACING.sm,
  },
  qrFrame: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    padding: CCS_CREST_SPACING.sm,
    borderRadius: CCS_CREST_RADII.md,
  },
  secretBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.sm,
  },
  secretText: {
    flex: 1,
    fontWeight: '700',
    letterSpacing: 1,
  },
  input: {
    minHeight: 48,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.md,
    letterSpacing: 4,
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  primaryButton: {
    minHeight: 48,
    flex: 1,
    borderRadius: CCS_CREST_RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  primaryButtonText: {
    fontWeight: '700',
  },
  outlineButton: {
    minHeight: 48,
    borderRadius: CCS_CREST_RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  outlineButtonText: {
    fontWeight: '700',
  },
  footnote: {
    lineHeight: 16,
  },
});
