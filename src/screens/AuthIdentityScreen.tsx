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
import { IdentityCard } from '../components/IdentityCard';
import { CcsCrestMark, ShieldIcon } from '../components/AppIcons';
import { AnimatedPressable, StackedCrestDeck } from '../components/MotionPrimitives';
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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [profile, setProfile] = useState<PublicProfileDto | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const resolveClient = (): AuthSupabaseClient => client ?? getSupabaseClient();

  const clearSensitiveFields = () => {
    setPassword('');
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
    clearSensitiveFields();
    setStep(nextStep);
  };

  const handleEnterOtpStep = () => {
    setErrorMessage(null);
    setStep('otp');
  };

  const handleSignUp = async () => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await signUpWithInstitutionalEmail(resolveClient(), {
        email,
        password,
        fullName,
        studentId,
      });
      setEmail(result.email);
      setStep('otp');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Signup failed.');
    } finally {
      setBusy(false);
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
      <View style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.wrapper} testID="complete-profile-form">
              <View style={styles.brandHeader}>
                <View style={styles.crestStripeRow} accessibilityElementsHidden>
                  <View style={styles.crestNavyStrip} />
                  <View style={styles.crestCyanStrip} />
                  <View style={styles.crestGoldStrip} />
                </View>
                <Text style={styles.title}>Complete MyCCS Profile</Text>
                <Text style={styles.meta}>{signedInEmail}</Text>
              </View>

              <View style={styles.sheet}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Full Name</Text>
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

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Private Student ID</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. 2024-1-00123"
                    placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                    autoCapitalize="characters"
                    value={studentId}
                    onChangeText={setStudentId}
                    testID="complete-student-id-input"
                  />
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

                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    pressed && styles.buttonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleCompleteProfile}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="complete-profile-button"
                >
                  <Text style={styles.buttonText}>
                    {busy ? 'Provisioning...' : 'Complete Profile & Provision QR'}
                  </Text>
                </Pressable>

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

  return (
    <View style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.wrapper}>
            <StackedCrestDeck>
              <View style={styles.deckHeaderRow}>
                <CcsCrestMark size={38} />
                <View style={styles.deckTextCol}>
                  <Text style={styles.deckTitle}>MyCCS Institutional Auth</Text>
                  <Text style={styles.deckSubtitle}>
                    Use your verified @lpunetwork.edu.ph account for CCS announcements, events, and your offline QR pass.
                  </Text>
                </View>
              </View>
            </StackedCrestDeck>

            <View style={styles.sheet}>
              <View style={styles.tabRow} accessibilityRole="tablist">
                <Pressable
                  onPress={() => handleSwitchStep('signup')}
                  style={({ pressed }) => [
                    styles.tab,
                    step === 'signup' && styles.tabActive,
                    pressed && styles.tabPressed,
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: step === 'signup' }}
                  testID="switch-signup-tab"
                >
                  <Text
                    style={[
                      styles.tabText,
                      step === 'signup' && styles.tabTextActive,
                    ]}
                  >
                    Sign Up
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleSwitchStep('signin')}
                  style={({ pressed }) => [
                    styles.tab,
                    step === 'signin' && styles.tabActive,
                    pressed && styles.tabPressed,
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: step === 'signin' }}
                  testID="switch-signin-tab"
                >
                  <Text
                    style={[
                      styles.tabText,
                      step === 'signin' && styles.tabTextActive,
                    ]}
                  >
                    Sign In
                  </Text>
                </Pressable>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Institutional Email</Text>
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

              {step !== 'otp' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Password</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Minimum 8 characters"
                    placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                    secureTextEntry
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
                </View>
              ) : null}

              {step === 'signup' ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Full Name</Text>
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

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Private Student ID</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. 2024-1-00123"
                      placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                      autoCapitalize="characters"
                      value={studentId}
                      onChangeText={setStudentId}
                      testID="student-id-input"
                    />
                    <Text style={styles.helperText}>
                      Encrypted at rest (RA 10173). Never encoded in QR codes.
                    </Text>
                  </View>

                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.button,
                      pressed && styles.buttonPressed,
                      busy && styles.buttonDisabled,
                    ]}
                    onPress={handleSignUp}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    testID="signup-button"
                  >
                    <Text style={styles.buttonText}>
                      {busy ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                    </Text>
                  </AnimatedPressable>

                  <Pressable
                    style={({ pressed }) => [
                      styles.linkButton,
                      pressed && styles.linkButtonPressed,
                      busy && styles.buttonDisabled,
                    ]}
                    onPress={handleEnterOtpStep}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    testID="enter-otp-link"
                  >
                    <Text style={styles.linkText}>
                      Already have a 6-digit OTP?
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {step === 'otp' ? (
                <>
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>6-Digit Email OTP</Text>
                    <TextInput
                      style={[styles.input, styles.otpInput]}
                      placeholder="000000"
                      placeholderTextColor={CCS_CREST_COLORS.inkMuted}
                      keyboardType="number-pad"
                      autoComplete="one-time-code"
                      textContentType="oneTimeCode"
                      maxLength={6}
                      value={otpCode}
                      onChangeText={setOtpCode}
                      testID="otp-input"
                    />
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Full Name</Text>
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

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Private Student ID</Text>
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

                  <Pressable
                    style={({ pressed }) => [
                      styles.button,
                      pressed && styles.buttonPressed,
                      busy && styles.buttonDisabled,
                    ]}
                    onPress={handleVerifyOtp}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: busy }}
                    testID="verify-otp-button"
                  >
                    <Text style={styles.buttonText}>
                      {busy ? 'Verifying...' : 'Verify OTP & Provision QR'}
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {step === 'signin' ? (
                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.button,
                    pressed && styles.buttonPressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={handleSignIn}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="signin-button"
                >
                  <Text style={styles.buttonText}>
                    {busy ? 'Signing in...' : 'Sign In'}
                  </Text>
                </AnimatedPressable>
              ) : null}

              <View style={styles.privacyFooter}>
                <ShieldIcon size={14} color={CCS_CREST_COLORS.inkMuted} />
                <Text style={styles.privacyFooterText}>
                  Protected under RA 10173 (Data Privacy Act of 2012).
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
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
    paddingTop: CCS_CREST_SAFE_AREA.top,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: CCS_CREST_SPACING.xl,
    paddingBottom: CCS_CREST_SPACING.xxl,
  },
  wrapper: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    gap: CCS_CREST_SPACING.lg,
  },
  brandHeader: {
    gap: CCS_CREST_SPACING.sm,
  },
  deckHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CCS_CREST_SPACING.md,
  },
  deckTextCol: {
    flex: 1,
    gap: CCS_CREST_SPACING.xs,
  },
  deckTitle: {
    ...CCS_CREST_TYPOGRAPHY.display,
    fontSize: 21,
    lineHeight: 26,
    color: CCS_CREST_COLORS.paperWhite,
  },
  deckSubtitle: {
    ...CCS_CREST_TYPOGRAPHY.body,
    fontSize: 13,
    lineHeight: 19,
    color: CCS_CREST_COLORS.darkInkMuted,
  },
  privacyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: CCS_CREST_SPACING.xs,
  },
  privacyFooterText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '400',
    color: CCS_CREST_COLORS.inkMuted,
  },
  crestStripeRow: {
    flexDirection: 'row',
    height: 4,
    borderRadius: CCS_CREST_RADII.pill,
    overflow: 'hidden',
    width: 72,
  },
  crestNavyStrip: {
    flex: 3,
    backgroundColor: CCS_CREST_COLORS.crestNavy,
  },
  crestCyanStrip: {
    flex: 2,
    backgroundColor: CCS_CREST_COLORS.shieldCyan,
  },
  crestGoldStrip: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.laurelGold,
  },
  title: {
    ...CCS_CREST_TYPOGRAPHY.display,
    color: CCS_CREST_COLORS.crestNavy,
  },
  subtitle: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  meta: {
    ...CCS_CREST_TYPOGRAPHY.body,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
  },
  sheet: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.md,
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: CCS_CREST_COLORS.crestRule,
    marginBottom: CCS_CREST_SPACING.xs,
  },
  tab: {
    flex: 1,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: CCS_CREST_COLORS.circuitBlue,
  },
  tabPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  tabText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  tabTextActive: {
    color: CCS_CREST_COLORS.crestNavy,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: CCS_CREST_SPACING.xs,
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.crestNavy,
  },
  helperText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '400',
    color: CCS_CREST_COLORS.inkMuted,
  },
  input: {
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    fontSize: 14,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  otpInput: {
    ...CCS_CREST_TYPOGRAPHY.dataMono,
    fontSize: 18,
    letterSpacing: 6,
    fontVariant: ['tabular-nums'],
  },
  button: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: CCS_CREST_SPACING.xs,
  },
  buttonPressed: {
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  buttonText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.paperWhite,
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  secondaryButtonText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  linkButton: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  linkButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  linkText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.circuitBlue,
    fontWeight: '600',
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimson,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  error: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.absentCrimson,
  },
});
