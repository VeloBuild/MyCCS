import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  extractSessionIdFromAccessToken,
  type PublicProfileDto,
  SESSION_REVOKED_MESSAGE,
} from '../../shared/auth';
import {
  CcsCrestMark,
  EyeIcon,
  EyeOffIcon,
  IdCardIcon,
  LockIcon,
  MailIcon,
  ShieldIcon,
  UserIcon,
} from '../components/AppIcons';
import { BootLoadingView } from '../components/BootLoadingView';
import { IdentityCard } from '../components/IdentityCard';
import { AnimatedPressable } from '../components/MotionPrimitives';
import { CurvedHeroHeader, SegmentedControl } from '../components/UiPrimitives';
import { OtpVerificationScreen } from './OtpVerificationScreen';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  clearPersistedQueryCache,
  ensureQueryCacheForAccount,
} from '../lib/queryClient';
import {
  type AuthSupabaseClient,
  checkActiveSessionHealth,
  enforceSingleActiveSession,
  isRetryableAuthError,
  provisionCurrentUserProfile,
  restoreAuthenticatedSession,
  signInWithInstitutionalEmail,
  signOutCurrentSession,
  signUpWithInstitutionalEmail,
  subscribeToSessionRevocation,
  updateFullName,
  verifyMfaSignInChallenge,
  verifySignupOtpAndProvisionProfile,
} from '../services/auth';
import { useAppPreferences } from '../theme/appPreferences';
import { formatUserFacingError } from '../utils/userFacingError';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

type AuthStep = 'signup' | 'signin' | 'otp' | 'mfa';

export interface AuthenticatedRenderContext {
  profile: PublicProfileDto;
  busy: boolean;
  errorMessage: string | null;
  onSignOut: () => void;
  onUpdateFullName: (fullName: string) => Promise<PublicProfileDto>;
}

export interface AuthIdentityScreenProps {
  client?: AuthSupabaseClient;
  renderAuthenticated?: (context: AuthenticatedRenderContext) => ReactElement;
  onSessionRestoreSettled?: () => void;
}

export function AuthIdentityScreen({
  client,
  renderAuthenticated,
  onSessionRestoreSettled,
}: AuthIdentityScreenProps) {
  const { colors, isDark } = useAppPreferences();
  const [restorePending, setRestorePending] = useState(
    () => client !== undefined || isSupabaseConfigured()
  );
  const onSessionRestoreSettledRef = useRef(onSessionRestoreSettled);
  const [step, setStep] = useState<AuthStep>('signup');
  const [otpOrigin, setOtpOrigin] = useState<'signup' | 'recovery'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingMfaFactorId, setPendingMfaFactorId] = useState<string | null>(null);
  const [profile, setProfile] = useState<PublicProfileDto | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const resolveClient = (): AuthSupabaseClient => client ?? getSupabaseClient();

  const clearSensitiveFields = () => {
    setPassword('');
    setShowPassword(false);
    setStudentId('');
    setOtpCode('');
    setMfaCode('');
    setFullName('');
  };

  useEffect(() => {
    onSessionRestoreSettledRef.current = onSessionRestoreSettled;
  }, [onSessionRestoreSettled]);

  useEffect(() => {
    const settleRestore = () => {
      setRestorePending(false);
      onSessionRestoreSettledRef.current?.();
    };

    if (!client && !isSupabaseConfigured()) {
      settleRestore();
      return;
    }

    let active = true;
    (async () => {
      try {
        const restored = await restoreAuthenticatedSession(
          client ?? getSupabaseClient()
        );
        if (!active) {
          return;
        }
        if (restored.sessionRevoked) {
          settleRestore();
          setErrorMessage(SESSION_REVOKED_MESSAGE);
          setStep('signin');
          return;
        }
        if (!restored.session) {
          settleRestore();
          return;
        }
        if (restored.mfaRequired && restored.mfaFactorId) {
          settleRestore();
          setPendingMfaFactorId(restored.mfaFactorId);
          setSignedInEmail(
            restored.session.user?.email ?? 'Verified institutional session'
          );
          setStep('mfa');
          return;
        }
        settleRestore();
        setProfile(restored.profile);
        setSignedInEmail(
          restored.profile?.email ??
            restored.session.user?.email ??
            'Verified institutional session'
        );
      } catch (err) {
        if (active) {
          settleRestore();
          setErrorMessage(
            formatUserFacingError(
              err,
              'We could not restore your session. Please sign in again.'
            )
          );
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [client]);

  useEffect(() => {
    if (!profile) {
      return;
    }
    if (!client && !isSupabaseConfigured()) {
      return;
    }
    if (typeof AppState?.addEventListener !== 'function') {
      return;
    }

    let active = true;
    let checking = false;

    const handleAppStateChange = (nextState: string) => {
      if (nextState !== 'active' || checking || !active) {
        return;
      }
      checking = true;
      const activeClient = client ?? getSupabaseClient();
      void (async () => {
        try {
          const sessionRes = await activeClient.auth.getSession();
          if (!active) {
            return;
          }
          if (sessionRes?.error) {
            if (isRetryableAuthError(sessionRes.error)) {
              return;
            }
            if (!active) {
              return;
            }
            await clearPersistedQueryCache();
            if (!active) {
              return;
            }
            setProfile(null);
            setSignedInEmail(null);
            setPendingMfaFactorId(null);
            clearSensitiveFields();
            setErrorMessage(
              formatUserFacingError(
                new Error(sessionRes.error.message),
                'Your session expired. Please sign in again.'
              )
            );
            setStep('signin');
            return;
          }
          if (sessionRes && sessionRes.data?.session === null) {
            if (!active) {
              return;
            }
            await clearPersistedQueryCache();
            if (!active) {
              return;
            }
            setProfile(null);
            setSignedInEmail(null);
            setPendingMfaFactorId(null);
            clearSensitiveFields();
            setErrorMessage(SESSION_REVOKED_MESSAGE);
            setStep('signin');
            return;
          }
          if (
            !extractSessionIdFromAccessToken(
              sessionRes?.data?.session?.access_token
            )
          ) {
            return;
          }
          const health = await checkActiveSessionHealth(activeClient);
          if (!active) {
            return;
          }
          if (health.reason === 'session_revoked') {
            try {
              await activeClient.auth.signOut({ scope: 'local' });
            } catch {
              // Ignore sign-out errors while clearing displaced session locally.
            } finally {
              await clearPersistedQueryCache();
            }
            setProfile(null);
            setSignedInEmail(null);
            setPendingMfaFactorId(null);
            clearSensitiveFields();
            setErrorMessage(SESSION_REVOKED_MESSAGE);
            setStep('signin');
          }
        } catch {
          // Ignore transient offline errors on foreground resume.
        } finally {
          checking = false;
        }
      })();
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, [client, profile]);

  useEffect(() => {
    const activeClient = client ?? (isSupabaseConfigured() ? getSupabaseClient() : null);
    if (!activeClient || !profile) {
      return;
    }

    let disposed = false;
    let unsubscribe: (() => void) | null = null;
    void subscribeToSessionRevocation(activeClient, () => {
      if (disposed) {
        return;
      }
      setProfile(null);
      setSignedInEmail(null);
      setPendingMfaFactorId(null);
      clearSensitiveFields();
      setErrorMessage(SESSION_REVOKED_MESSAGE);
      setStep('signin');
    })
      .then((fn) => {
        if (disposed) {
          fn();
          return;
        }
        unsubscribe = fn;
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [client, profile]);

  const handleSwitchStep = (nextStep: 'signup' | 'signin') => {
    setErrorMessage(null);
    setResendMessage(null);
    clearSensitiveFields();
    setStep(nextStep);
  };

  const handleEnterOtpStep = () => {
    setErrorMessage(null);
    setResendMessage(null);
    setOtpOrigin('recovery');
    setStep('otp');
  };

  const handleSignUp = async () => {
    setErrorMessage(null);
    setResendMessage(null);
    setBusy(true);
    try {
      const result = await signUpWithInstitutionalEmail(resolveClient(), {
        email,
        password,
        fullName,
        studentId,
      });
      setEmail(result.email);
      setOtpOrigin('signup');
      setStep('otp');
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'We could not start your sign-up. Please check your details and try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    setErrorMessage(null);
    setResendMessage(null);
    try {
      await signUpWithInstitutionalEmail(resolveClient(), {
        email,
        password,
        fullName,
        studentId,
      });
      setResendMessage('A fresh 6-digit code was sent to your inbox.');
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'We could not resend the verification code. Please try again shortly.'
        )
      );
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const provisioned = await verifySignupOtpAndProvisionProfile(
        resolveClient(),
        {
          email,
          token: otpCode,
          fullName,
          studentId,
        }
      );
      setProfile(provisioned);
      setSignedInEmail(provisioned.email);
      clearSensitiveFields();
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'We could not verify that code. Check your 6-digit OTP and details, then try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const signInResult =
        await signInWithInstitutionalEmail(resolveClient(), {
          email,
          password,
        });
      if (signInResult.mfaRequired && signInResult.mfaFactorId) {
        setPendingMfaFactorId(signInResult.mfaFactorId);
        setSignedInEmail(
          signInResult.user.email ?? email.trim().toLowerCase()
        );
        setPassword('');
        setMfaCode('');
        setStep('mfa');
        return;
      }
      setProfile(signInResult.profile);
      setSignedInEmail(
        signInResult.profile?.email ??
          signInResult.user.email ??
          email.trim().toLowerCase()
      );
      clearSensitiveFields();
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'We could not sign you in. Check your institutional email and password, then try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteProfile = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const activeClient = resolveClient();
      const provisioned = await provisionCurrentUserProfile(activeClient, {
        fullName,
        studentId,
      });
      const sessionRes = await activeClient.auth.getSession();
      await enforceSingleActiveSession(
        activeClient,
        sessionRes?.data?.session?.access_token,
        'mobile'
      );
      const owned = await ensureQueryCacheForAccount(provisioned.id, {
        clearIfUnowned: true,
      });
      if (!owned) {
        throw new Error('Account session changed while signing in. Please try again.');
      }
      setProfile(provisioned);
      setSignedInEmail(provisioned.email);
      clearSensitiveFields();
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'We could not finish setting up your profile. Please check your details and try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyMfa = async () => {
    if (!pendingMfaFactorId) {
      return;
    }
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await verifyMfaSignInChallenge(
        resolveClient(),
        pendingMfaFactorId,
        mfaCode
      );
      setPendingMfaFactorId(null);
      setProfile(result.profile);
      setSignedInEmail(
        result.profile?.email ??
          result.session?.user?.email ??
          signedInEmail ??
          email.trim().toLowerCase()
      );
      clearSensitiveFields();
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'Invalid 6-digit authenticator code. Check your app and try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      await signOutCurrentSession(resolveClient());
      setProfile(null);
      setSignedInEmail(null);
      setPendingMfaFactorId(null);
      clearSensitiveFields();
      setStep('signin');
    } catch (err) {
      setErrorMessage(
        formatUserFacingError(
          err,
          'We could not sign you out right now. Please try again.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateFullName = async (
    nextName: string
  ): Promise<PublicProfileDto> => {
    const updated = await updateFullName(resolveClient(), nextName);
    setProfile(updated);
    return updated;
  };

  if (profile) {
    if (renderAuthenticated) {
      return renderAuthenticated({
        profile,
        busy,
        errorMessage,
        onSignOut: handleSignOut,
        onUpdateFullName: handleUpdateFullName,
      });
    }

    return (
      <IdentityCard
        profile={profile}
        busy={busy}
        errorMessage={errorMessage}
        onSignOut={handleSignOut}
        onUpdateProfileName={handleUpdateFullName}
      />
    );
  }

  if (restorePending) {
    return <BootLoadingView />;
  }

  if (step === 'mfa' && pendingMfaFactorId) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.crestCanvas }]}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <CurvedHeroHeader>
              <View style={styles.heroBadgeRow}>
                <CcsCrestMark size={44} />
              </View>
              <Text style={styles.heroTitle}>Two-Factor Verification</Text>
              <Text style={styles.heroSubtitle}>
                {signedInEmail ?? 'Enter the 6-digit code from your authenticator app.'}
              </Text>
            </CurvedHeroHeader>

            <View style={styles.cardOverlapWrap} testID="mfa-challenge-form">
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.paperWhite,
                    borderColor: colors.crestRule,
                  },
                ]}
              >
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                    Authenticator Code
                  </Text>
                  <View
                    style={[
                      styles.inputRow,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.crestRule,
                      },
                    ]}
                  >
                    <ShieldIcon size={16} color={colors.inkMuted} />
                    <TextInput
                      style={[styles.input, { color: colors.inkPrimary }]}
                      placeholder="123456"
                      placeholderTextColor={colors.inkMuted}
                      keyboardType="number-pad"
                      autoComplete="one-time-code"
                      textContentType="oneTimeCode"
                      maxLength={6}
                      value={mfaCode}
                      onChangeText={(text) =>
                        setMfaCode(text.replace(/\D+/g, '').slice(0, 6))
                      }
                      accessibilityLabel="6-digit authenticator verification code"
                      testID="mfa-code-input"
                    />
                  </View>
                </View>

                {errorMessage ? (
                  <View
                    style={[
                      styles.errorBanner,
                      {
                        backgroundColor: colors.absentCrimsonSoft,
                        borderColor: colors.absentCrimsonBorder,
                      },
                    ]}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                  >
                    <Text
                      style={[styles.error, { color: colors.absentCrimson }]}
                      testID="error-text"
                    >
                      {errorMessage}
                    </Text>
                  </View>
                ) : null}

                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    isDark && { backgroundColor: colors.circuitBlue },
                    pressed && styles.primaryButtonPressed,
                    (busy || mfaCode.length !== 6) && styles.buttonDisabled,
                  ]}
                  onPress={handleVerifyMfa}
                  disabled={busy || mfaCode.length !== 6}
                  accessibilityRole="button"
                  accessibilityLabel="Verify authenticator code and sign in"
                  testID="verify-mfa-button"
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      isDark && { color: colors.crestCanvas },
                    ]}
                  >
                    {busy ? 'Verifying…' : 'Verify & Sign In'}
                  </Text>
                </AnimatedPressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    {
                      backgroundColor: colors.slateWell,
                      borderColor: colors.crestRuleStrong,
                    },
                    pressed && styles.secondaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleSignOut}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel two-factor verification and sign out"
                  testID="cancel-mfa-button"
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    Cancel &amp; Sign Out
                  </Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  }

  if (signedInEmail) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.crestCanvas }]}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <CurvedHeroHeader>
              <View style={styles.heroBadgeRow}>
                <CcsCrestMark size={44} />
              </View>
              <Text style={styles.heroTitle}>Complete MyCCS Profile</Text>
              <Text style={styles.heroSubtitle}>{signedInEmail}</Text>
            </CurvedHeroHeader>

            <View style={styles.cardOverlapWrap} testID="complete-profile-form">
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.paperWhite,
                    borderColor: colors.crestRule,
                  },
                ]}
              >
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                    Full Name
                  </Text>
                  <View
                    style={[
                      styles.inputRow,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.crestRule,
                      },
                    ]}
                  >
                    <UserIcon size={16} color={colors.inkMuted} />
                    <TextInput
                      style={[styles.input, { color: colors.inkPrimary }]}
                      placeholder="Juan Dela Cruz"
                      placeholderTextColor={colors.inkMuted}
                      autoComplete="name"
                      textContentType="name"
                      value={fullName}
                      onChangeText={setFullName}
                      testID="complete-fullname-input"
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                    Private Student ID
                  </Text>
                  <View
                    style={[
                      styles.inputRow,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.crestRule,
                      },
                    ]}
                  >
                    <IdCardIcon size={16} color={colors.inkMuted} />
                    <TextInput
                      style={[styles.input, { color: colors.inkPrimary }]}
                      placeholder="e.g. 2024-1-00123"
                      placeholderTextColor={colors.inkMuted}
                      autoCapitalize="characters"
                      value={studentId}
                      onChangeText={setStudentId}
                      testID="complete-student-id-input"
                    />
                  </View>
                  <Text style={[styles.helperText, { color: colors.inkMuted }]}>
                    Encrypted at rest under RA 10173 and never shown to other users.
                  </Text>
                </View>

                {errorMessage ? (
                  <View
                    style={[
                      styles.errorBanner,
                      {
                        backgroundColor: colors.absentCrimsonSoft,
                        borderColor: colors.absentCrimsonBorder,
                      },
                    ]}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                  >
                    <Text
                      style={[styles.error, { color: colors.absentCrimson }]}
                      testID="error-text"
                    >
                      {errorMessage}
                    </Text>
                  </View>
                ) : null}

                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    isDark && { backgroundColor: colors.circuitBlue },
                    pressed && styles.primaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleCompleteProfile}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="complete-profile-button"
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      isDark && { color: colors.crestCanvas },
                    ]}
                  >
                    {busy ? 'Provisioning...' : 'Complete Profile & Provision QR'}
                  </Text>
                </AnimatedPressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    {
                      backgroundColor: colors.slateWell,
                      borderColor: colors.crestRule,
                    },
                    pressed && styles.secondaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleSignOut}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="signout-button"
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    Sign Out
                  </Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  }

  if (step === 'otp') {
    const canResend =
      otpOrigin === 'signup' &&
      email.trim().length > 0 &&
      password.length >= 8 &&
      fullName.trim().length > 0 &&
      studentId.trim().length > 0;
    return (
      <OtpVerificationScreen
        email={email}
        otpCode={otpCode}
        fullName={fullName}
        studentId={studentId}
        requireAccountFields={otpOrigin === 'recovery'}
        busy={busy}
        errorMessage={errorMessage}
        resendMessage={resendMessage}
        onChangeEmail={setEmail}
        onChangeOtpCode={setOtpCode}
        onChangeFullName={setFullName}
        onChangeStudentId={setStudentId}
        onVerify={() => void handleVerifyOtp()}
        onBack={() => {
          setErrorMessage(null);
          setResendMessage(null);
          setStep('signup');
        }}
        onResendCode={canResend ? handleResendOtp : undefined}
      />
    );
  }

  const heroSubtitle =
    step === 'signin'
      ? 'Welcome back — sign in to access events, announcements, and your QR pass.'
      : 'Use your @lpunetwork.edu.ph email to get your verified CCS pass.';

  return (
    <View style={[styles.screen, { backgroundColor: colors.crestCanvas }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <CurvedHeroHeader>
            <View style={styles.heroBadgeRow}>
              <CcsCrestMark size={44} />
              <View style={styles.domainPill}>
                <Text style={styles.domainPillText}>@lpunetwork.edu.ph</Text>
              </View>
            </View>
            <Text style={styles.heroTitle}>MyCCS Institutional Auth</Text>
            <Text style={styles.heroSubtitle}>{heroSubtitle}</Text>
          </CurvedHeroHeader>

          <View style={styles.cardOverlapWrap}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.paperWhite,
                  borderColor: colors.crestRule,
                },
              ]}
            >
              <SegmentedControl
                value={step === 'signin' ? 'signin' : 'signup'}
                onChange={handleSwitchStep}
                options={[
                  { id: 'signup', label: 'Sign Up', testID: 'switch-signup-tab' },
                  { id: 'signin', label: 'Sign In', testID: 'switch-signin-tab' },
                ]}
              />

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                  Institutional Email
                </Text>
                <View
                  style={[
                    styles.inputRow,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.crestRule,
                    },
                  ]}
                >
                  <MailIcon size={16} color={colors.inkMuted} />
                  <TextInput
                    style={[styles.input, { color: colors.inkPrimary }]}
                    placeholder="name@lpunetwork.edu.ph"
                    placeholderTextColor={colors.inkMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    textContentType="emailAddress"
                    keyboardType="email-address"
                    value={email}
                    onChangeText={setEmail}
                    testID="email-input"
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                  Password
                </Text>
                <View
                  style={[
                    styles.inputRow,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.crestRule,
                    },
                  ]}
                >
                  <LockIcon size={16} color={colors.inkMuted} />
                  <TextInput
                    style={[styles.input, { color: colors.inkPrimary }]}
                    placeholder="Minimum 8 characters"
                    placeholderTextColor={colors.inkMuted}
                    secureTextEntry={!showPassword}
                    autoComplete={
                      step === 'signup' ? 'new-password' : 'current-password'
                    }
                    textContentType={
                      step === 'signup' ? 'newPassword' : 'password'
                    }
                    value={password}
                    onChangeText={setPassword}
                    testID="password-input"
                  />
                  <Pressable
                    onPress={() => setShowPassword((prev) => !prev)}
                    style={styles.eyeButton}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    hitSlop={8}
                  >
                    {showPassword ? (
                      <EyeOffIcon size={16} color={colors.inkMuted} />
                    ) : (
                      <EyeIcon size={16} color={colors.inkMuted} />
                    )}
                  </Pressable>
                </View>
              </View>

              {step === 'signup' ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                      Full Name
                    </Text>
                    <View
                      style={[
                        styles.inputRow,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: colors.crestRule,
                        },
                      ]}
                    >
                      <UserIcon size={16} color={colors.inkMuted} />
                      <TextInput
                        style={[styles.input, { color: colors.inkPrimary }]}
                        placeholder="Juan Dela Cruz"
                        placeholderTextColor={colors.inkMuted}
                        autoComplete="name"
                        textContentType="name"
                        value={fullName}
                        onChangeText={setFullName}
                        testID="fullname-input"
                      />
                    </View>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                      Private Student ID
                    </Text>
                    <View
                      style={[
                        styles.inputRow,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: colors.crestRule,
                        },
                      ]}
                    >
                      <IdCardIcon size={16} color={colors.inkMuted} />
                      <TextInput
                        style={[styles.input, { color: colors.inkPrimary }]}
                        placeholder="e.g. 2024-1-00123"
                        placeholderTextColor={colors.inkMuted}
                        autoCapitalize="characters"
                        value={studentId}
                        onChangeText={setStudentId}
                        testID="student-id-input"
                      />
                    </View>
                    <Text style={[styles.helperText, { color: colors.inkMuted }]}>
                      Encrypted at rest (RA 10173). Never encoded in QR codes.
                    </Text>
                  </View>

                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.primaryButton,
                      isDark && { backgroundColor: colors.circuitBlue },
                      pressed && styles.primaryButtonPressed,
                      busy && styles.buttonDisabled,
                    ]}
                    onPress={handleSignUp}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    testID="signup-button"
                  >
                    <Text
                      style={[
                        styles.primaryButtonText,
                        isDark && { color: colors.crestCanvas },
                      ]}
                    >
                      {busy ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                    </Text>
                  </AnimatedPressable>

                  <View style={styles.dividerRow}>
                    <View
                      style={[
                        styles.dividerLine,
                        { backgroundColor: colors.crestRule },
                      ]}
                    />
                    <Text style={[styles.dividerLabel, { color: colors.inkMuted }]}>
                      or
                    </Text>
                    <View
                      style={[
                        styles.dividerLine,
                        { backgroundColor: colors.crestRule },
                      ]}
                    />
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      {
                        backgroundColor: colors.slateWell,
                        borderColor: colors.crestRule,
                      },
                      pressed && styles.secondaryButtonPressed,
                      busy && styles.buttonDisabled,
                    ]}
                    onPress={handleEnterOtpStep}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    testID="enter-otp-link"
                  >
                    <Text
                      style={[
                        styles.secondaryButtonText,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      Already have a 6-digit OTP?
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {step === 'signin' ? (
                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    isDark && { backgroundColor: colors.circuitBlue },
                    pressed && styles.primaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleSignIn}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="signin-button"
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      isDark && { color: colors.crestCanvas },
                    ]}
                  >
                    {busy ? 'Signing in...' : 'Sign In'}
                  </Text>
                </AnimatedPressable>
              ) : null}

              {errorMessage ? (
                <View
                  style={[
                    styles.errorBanner,
                    {
                      backgroundColor: colors.absentCrimsonSoft,
                      borderColor: colors.absentCrimsonBorder,
                    },
                  ]}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  <Text
                    style={[styles.error, { color: colors.absentCrimson }]}
                    testID="error-text"
                  >
                    {errorMessage}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.privacyFooter}>
              <ShieldIcon size={14} color={colors.inkMuted} />
              <Text style={[styles.privacyFooterText, { color: colors.inkMuted }]}>
                Protected under RA 10173 (Data Privacy Act of 2012).
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom + CCS_CREST_SPACING.xxxl,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: CCS_CREST_SPACING.lg,
  },
  domainPill: {
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: 5,
  },
  domainPillText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  heroTitle: {
    ...CCS_CREST_TYPOGRAPHY.display,
    color: CCS_CREST_COLORS.paperWhite,
    marginBottom: 6,
  },
  heroSubtitle: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: 'rgba(255, 255, 255, 0.86)',
    lineHeight: 20,
  },
  cardOverlapWrap: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: CCS_CREST_SPACING.xl,
    marginTop: -22,
    gap: CCS_CREST_SPACING.lg,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.lg,
    ...CCS_CREST_SHADOWS.floating,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.inkMuted,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    backgroundColor: CCS_CREST_COLORS.inputBg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: CCS_CREST_COLORS.inkPrimary,
    paddingVertical: 10,
  },
  eyeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '400',
    color: CCS_CREST_COLORS.inkMuted,
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    minHeight: CCS_CREST_SIZES.primaryButtonHeight,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: CCS_CREST_SPACING.xs,
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.paperWhite,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: CCS_CREST_COLORS.crestRule,
  },
  dividerLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    minHeight: CCS_CREST_SIZES.inputHeight,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  error: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.absentCrimson,
  },
  privacyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  privacyFooterText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '500',
    color: CCS_CREST_COLORS.inkMuted,
  },
});
