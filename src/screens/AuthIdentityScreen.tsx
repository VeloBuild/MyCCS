import { useEffect, useState, type ReactElement } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { PublicProfileDto } from '../../shared/auth';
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
import { IdentityCard } from '../components/IdentityCard';
import { AnimatedPressable } from '../components/MotionPrimitives';
import { CurvedHeroHeader, SegmentedControl } from '../components/UiPrimitives';
import { OtpVerificationScreen } from './OtpVerificationScreen';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  type AuthSupabaseClient,
  provisionCurrentUserProfile,
  restoreAuthenticatedSession,
  signInWithInstitutionalEmail,
  signOutCurrentSession,
  signUpWithInstitutionalEmail,
  verifySignupOtpAndProvisionProfile,
} from '../services/auth';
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

type AuthStep = 'signup' | 'signin' | 'otp';

export interface AuthenticatedRenderContext {
  profile: PublicProfileDto;
  busy: boolean;
  errorMessage: string | null;
  onSignOut: () => void;
}

export interface AuthIdentityScreenProps {
  client?: AuthSupabaseClient;
  renderAuthenticated?: (context: AuthenticatedRenderContext) => ReactElement;
}

export function AuthIdentityScreen({
  client,
  renderAuthenticated,
}: AuthIdentityScreenProps) {
  const [step, setStep] = useState<AuthStep>('signup');
  const [otpOrigin, setOtpOrigin] = useState<'signup' | 'recovery'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [otpCode, setOtpCode] = useState('');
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
    setFullName('');
  };

  useEffect(() => {
    if (!client && !isSupabaseConfigured()) {
      return;
    }

    let active = true;
    (async () => {
      try {
        const restored = await restoreAuthenticatedSession(
          client ?? getSupabaseClient()
        );
        if (!active || !restored.session) {
          return;
        }
        setProfile(restored.profile);
        setSignedInEmail(
          restored.profile?.email ??
            restored.session.user?.email ??
            'Verified institutional session'
        );
      } catch (err) {
        if (active) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Session restore failed.'
          );
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [client]);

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
      setErrorMessage(err instanceof Error ? err.message : 'Signup failed.');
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
        err instanceof Error ? err.message : 'Could not resend OTP.'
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
        err instanceof Error ? err.message : 'OTP verification failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const { user, profile: loadedProfile } =
        await signInWithInstitutionalEmail(resolveClient(), {
          email,
          password,
        });
      setProfile(loadedProfile);
      setSignedInEmail(
        loadedProfile?.email ?? user.email ?? email.trim().toLowerCase()
      );
      clearSensitiveFields();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteProfile = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const provisioned = await provisionCurrentUserProfile(resolveClient(), {
        fullName,
        studentId,
      });
      setProfile(provisioned);
      setSignedInEmail(provisioned.email);
      clearSensitiveFields();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Profile provisioning failed.'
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
      clearSensitiveFields();
      setStep('signin');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setBusy(false);
    }
  };

  if (profile) {
    if (renderAuthenticated) {
      return renderAuthenticated({
        profile,
        busy,
        errorMessage,
        onSignOut: handleSignOut,
      });
    }

    return (
      <IdentityCard
        profile={profile}
        busy={busy}
        errorMessage={errorMessage}
        onSignOut={handleSignOut}
      />
    );
  }

  if (signedInEmail) {
    return (
      <View style={styles.screen}>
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
              <View style={styles.card}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Full Name</Text>
                  <View style={styles.inputRow}>
                    <UserIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                    <TextInput
                      style={styles.input}
                      placeholder="Juan Dela Cruz"
                      placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                      autoComplete="name"
                      textContentType="name"
                      value={fullName}
                      onChangeText={setFullName}
                      testID="complete-fullname-input"
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Private Student ID</Text>
                  <View style={styles.inputRow}>
                    <IdCardIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. 2024-1-00123"
                      placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                      autoCapitalize="characters"
                      value={studentId}
                      onChangeText={setStudentId}
                      testID="complete-student-id-input"
                    />
                  </View>
                  <Text style={styles.helperText}>
                    Encrypted at rest under RA 10173 and never shown to other users.
                  </Text>
                </View>

                {errorMessage ? (
                  <View
                    style={styles.errorBanner}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                  >
                    <Text style={styles.error} testID="error-text">
                      {errorMessage}
                    </Text>
                  </View>
                ) : null}

                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.primaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleCompleteProfile}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="complete-profile-button"
                >
                  <Text style={styles.primaryButtonText}>
                    {busy ? 'Provisioning...' : 'Complete Profile & Provision QR'}
                  </Text>
                </AnimatedPressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    pressed && styles.secondaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleSignOut}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="signout-button"
                >
                  <Text style={styles.secondaryButtonText}>Sign Out</Text>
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
    <View style={styles.screen}>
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
            <View style={styles.card}>
              <SegmentedControl
                value={step === 'signin' ? 'signin' : 'signup'}
                onChange={handleSwitchStep}
                options={[
                  { id: 'signup', label: 'Sign Up', testID: 'switch-signup-tab' },
                  { id: 'signin', label: 'Sign In', testID: 'switch-signin-tab' },
                ]}
              />

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Institutional Email</Text>
                <View style={styles.inputRow}>
                  <MailIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                  <TextInput
                    style={styles.input}
                    placeholder="name@lpunetwork.edu.ph"
                    placeholderTextColor={CCS_CREST_COLORS.inkMuted}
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
                <Text style={styles.fieldLabel}>Password</Text>
                <View style={styles.inputRow}>
                  <LockIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                  <TextInput
                    style={styles.input}
                    placeholder="Minimum 8 characters"
                    placeholderTextColor={CCS_CREST_COLORS.inkMuted}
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
                      <EyeOffIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                    ) : (
                      <EyeIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                    )}
                  </Pressable>
                </View>
              </View>

              {step === 'signup' ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Full Name</Text>
                    <View style={styles.inputRow}>
                      <UserIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                      <TextInput
                        style={styles.input}
                        placeholder="Juan Dela Cruz"
                        placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                        autoComplete="name"
                        textContentType="name"
                        value={fullName}
                        onChangeText={setFullName}
                        testID="fullname-input"
                      />
                    </View>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Private Student ID</Text>
                    <View style={styles.inputRow}>
                      <IdCardIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                      <TextInput
                        style={styles.input}
                        placeholder="e.g. 2024-1-00123"
                        placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                        autoCapitalize="characters"
                        value={studentId}
                        onChangeText={setStudentId}
                        testID="student-id-input"
                      />
                    </View>
                    <Text style={styles.helperText}>
                      Encrypted at rest (RA 10173). Never encoded in QR codes.
                    </Text>
                  </View>

                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.primaryButton,
                      pressed && styles.primaryButtonPressed,
                      busy && styles.buttonDisabled,
                    ]}
                    onPress={handleSignUp}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    testID="signup-button"
                  >
                    <Text style={styles.primaryButtonText}>
                      {busy ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                    </Text>
                  </AnimatedPressable>

                  <View style={styles.dividerRow}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerLabel}>or</Text>
                    <View style={styles.dividerLine} />
                  </View>

                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      pressed && styles.secondaryButtonPressed,
                      busy && styles.buttonDisabled,
                    ]}
                    onPress={handleEnterOtpStep}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    testID="enter-otp-link"
                  >
                    <Text style={styles.secondaryButtonText}>
                      Already have a 6-digit OTP?
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {step === 'signin' ? (
                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.primaryButtonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleSignIn}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="signin-button"
                >
                  <Text style={styles.primaryButtonText}>
                    {busy ? 'Signing in...' : 'Sign In'}
                  </Text>
                </AnimatedPressable>
              ) : null}

              {errorMessage ? (
                <View
                  style={styles.errorBanner}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  <Text style={styles.error} testID="error-text">
                    {errorMessage}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.privacyFooter}>
              <ShieldIcon size={14} color={CCS_CREST_COLORS.inkMuted} />
              <Text style={styles.privacyFooterText}>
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
    backgroundColor: CCS_CREST_COLORS.slateWell,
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
