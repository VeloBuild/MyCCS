import { useEffect, useState, type ReactElement } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { isInstitutionalEmail, type PublicProfileDto } from '../../shared/auth';
import { IdentityCard } from '../components/IdentityCard';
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
  CCS_CREST_RADII,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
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

  const errorBlock = errorMessage ? (
    <Text style={styles.error} testID="error-text">
      {errorMessage}
    </Text>
  ) : null;

  if (signedInEmail) {
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.container}
        testID="complete-profile-form"
      >
        <BrandHeader />
        <Text style={styles.title}>Complete your profile</Text>
        <Text style={styles.subtitle}>
          Signed in as <Text style={styles.strong}>{signedInEmail}</Text>
        </Text>
        <Field
          label="Full name"
          value={fullName}
          onChangeText={setFullName}
          testID="complete-fullname-input"
        />
        <Field
          label="Student ID (private)"
          value={studentId}
          onChangeText={setStudentId}
          testID="complete-student-id-input"
        />
        <Pressable
          style={styles.button}
          onPress={handleCompleteProfile}
          disabled={busy}
          accessibilityRole="button"
          testID="complete-profile-button"
        >
          <Text style={styles.buttonText}>Complete profile</Text>
        </Pressable>
        {errorBlock}
        <Pressable
          style={styles.secondaryButton}
          onPress={handleSignOut}
          disabled={busy}
          accessibilityRole="button"
          testID="signout-button"
        >
          <Text style={styles.secondaryButtonText}>Sign out</Text>
        </Pressable>
        <PrivacyNote />
      </ScrollView>
    );
  }

  const emailValid = isInstitutionalEmail(email);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      {step === 'otp' ? (
        <Pressable
          style={styles.backButton}
          onPress={() => handleSwitchStep('signup')}
          accessibilityRole="button"
          accessibilityLabel="Back to sign up"
          testID="otp-back-button"
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>
      ) : (
        <BrandHeader />
      )}

      <Text style={styles.title}>{STEP_COPY[step].title}</Text>
      <Text style={styles.subtitle}>{STEP_COPY[step].subtitle}</Text>

      <Field
        label="Institutional email"
        placeholder="name@lpunetwork.edu.ph"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        testID="email-input"
      />
      <Text
        style={[
          styles.hint,
          emailValid && styles.hintValid,
          !emailValid && email.trim() !== '' && styles.hintInvalid,
        ]}
      >
        {emailValid ? '✓ ' : ''}Only @lpunetwork.edu.ph addresses can sign up.
      </Text>

      {step !== 'otp' ? (
        <Field
          label="Password"
          placeholder="At least 8 characters"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          testID="password-input"
        />
      ) : null}

      {step === 'otp' ? (
        <Field
          label="Verification code"
          placeholder="6-digit code"
          keyboardType="number-pad"
          maxLength={6}
          value={otpCode}
          onChangeText={setOtpCode}
          inputStyle={styles.otpInput}
          testID="otp-input"
        />
      ) : null}

      {step !== 'signin' ? (
        <>
          <Field
            label="Full name"
            value={fullName}
            onChangeText={setFullName}
            testID="fullname-input"
          />
          <Field
            label="Student ID (private)"
            value={studentId}
            onChangeText={setStudentId}
            testID="student-id-input"
          />
        </>
      ) : null}

      {step === 'signup' ? (
        <>
          <Pressable
            style={styles.button}
            onPress={handleSignUp}
            disabled={busy}
            accessibilityRole="button"
            testID="signup-button"
          >
            <Text style={styles.buttonText}>Send verification code</Text>
          </Pressable>
          <Pressable
            style={styles.linkButton}
            onPress={handleEnterOtpStep}
            disabled={busy}
            testID="enter-otp-link"
          >
            <Text style={styles.linkText}>Already have a 6-digit code?</Text>
          </Pressable>
        </>
      ) : null}

      {step === 'otp' ? (
        <Pressable
          style={styles.button}
          onPress={handleVerifyOtp}
          disabled={busy}
          accessibilityRole="button"
          testID="verify-otp-button"
        >
          <Text style={styles.buttonText}>Verify and continue</Text>
        </Pressable>
      ) : null}

      {step === 'signin' ? (
        <Pressable
          style={styles.button}
          onPress={handleSignIn}
          disabled={busy}
          accessibilityRole="button"
          testID="signin-button"
        >
          <Text style={styles.buttonText}>Log in</Text>
        </Pressable>
      ) : null}

      {errorBlock}

      {step === 'signup' ? (
        <Pressable
          style={styles.linkButton}
          onPress={() => handleSwitchStep('signin')}
          testID="switch-signin-tab"
        >
          <Text style={styles.footerText}>
            Already have an account? <Text style={styles.linkText}>Log in</Text>
          </Text>
        </Pressable>
      ) : null}

      {step === 'signin' ? (
        <Pressable
          style={styles.linkButton}
          onPress={() => handleSwitchStep('signup')}
          testID="switch-signup-tab"
        >
          <Text style={styles.footerText}>
            New to MyCCS?{' '}
            <Text style={styles.linkText}>Create an account</Text>
          </Text>
        </Pressable>
      ) : null}

      {step === 'otp' ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>After you verify</Text>
          {AFTER_VERIFY_STEPS.map((text, index) => (
            <View key={text} style={styles.cardRow}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>{index + 1}</Text>
              </View>
              <Text style={styles.cardText}>{text}</Text>
            </View>
          ))}
        </View>
      ) : (
        <PrivacyNote />
      )}
    </ScrollView>
  );
}

const STEP_COPY: Record<AuthStep, { title: string; subtitle: string }> = {
  signup: {
    title: 'Create your account',
    subtitle:
      "Sign up with your LPU Network email. We'll send a 6-digit code to confirm it's you.",
  },
  signin: {
    title: 'Welcome back',
    subtitle: 'Log in with your verified LPU Network email.',
  },
  otp: {
    title: 'Check your email',
    subtitle:
      "Enter the 6-digit code we sent to your inbox. Didn't get it? Check Junk or Other.",
  },
};

const AFTER_VERIFY_STEPS = [
  'Your profile is created with the Student role.',
  'You get a permanent personal QR for event attendance.',
  'Certification keys assigned to your email show up in My Keys.',
] as const;

function BrandHeader() {
  return (
    <View style={styles.brandRow}>
      <View style={styles.brandMark}>
        <Text style={styles.brandMarkText}>CCS</Text>
      </View>
      <View>
        <Text style={styles.brandTitle}>MyCCS</Text>
        <Text style={styles.brandSubtitle}>College of Computing Studies</Text>
      </View>
    </View>
  );
}

function PrivacyNote() {
  return (
    <View style={styles.privacyNote}>
      <Text style={styles.privacyText}>
        Your name, email and student ID are encrypted (Data Privacy Act, RA
        10173). Your student ID is never shown to other users.
      </Text>
    </View>
  );
}

type FieldProps = TextInputProps & {
  label: string;
  inputStyle?: TextInputProps['style'];
};

function Field({ label, inputStyle, ...inputProps }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, inputStyle]}
        placeholderTextColor={CCS_CREST_COLORS.inkMuted}
        accessibilityLabel={label}
        {...inputProps}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
  },
  container: {
    flexGrow: 1,
    padding: CCS_CREST_SPACING.xxl,
    paddingTop: 48,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    marginBottom: CCS_CREST_SPACING.xxl,
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontWeight: '800',
    fontSize: 14,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  brandSubtitle: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  backButton: {
    width: CCS_CREST_SIZES.minTouchHeight,
    height: CCS_CREST_SIZES.minTouchHeight,
    justifyContent: 'center',
    marginBottom: CCS_CREST_SPACING.lg,
  },
  backButtonText: {
    fontSize: 32,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: CCS_CREST_COLORS.inkPrimary,
    marginBottom: CCS_CREST_SPACING.sm,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: CCS_CREST_COLORS.inkSecondary,
    marginBottom: CCS_CREST_SPACING.xxl,
  },
  strong: {
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  field: {
    marginBottom: CCS_CREST_SPACING.lg,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkPrimary,
    marginBottom: CCS_CREST_SPACING.sm,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    fontSize: 16,
    color: CCS_CREST_COLORS.inkPrimary,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
  },
  otpInput: {
    fontSize: 24,
    letterSpacing: 12,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkMuted,
    marginTop: -CCS_CREST_SPACING.sm,
    marginBottom: CCS_CREST_SPACING.lg,
  },
  hintValid: {
    color: CCS_CREST_COLORS.presentEmerald,
  },
  hintInvalid: {
    color: CCS_CREST_COLORS.absentCrimson,
  },
  button: {
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
    minHeight: 52,
    borderRadius: CCS_CREST_RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: CCS_CREST_SPACING.sm,
  },
  buttonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    minHeight: 52,
    borderRadius: CCS_CREST_RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: CCS_CREST_SPACING.md,
  },
  secondaryButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  linkButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    marginTop: CCS_CREST_SPACING.sm,
  },
  linkText: {
    color: CCS_CREST_COLORS.circuitBlue,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  footerText: {
    fontSize: 15,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  error: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontWeight: '600',
    marginTop: CCS_CREST_SPACING.md,
  },
  privacyNote: {
    marginTop: 'auto',
    padding: CCS_CREST_SPACING.lg,
    borderRadius: CCS_CREST_RADII.lg,
    backgroundColor: CCS_CREST_COLORS.slateWell,
  },
  privacyText: {
    fontSize: 13,
    lineHeight: 19,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  card: {
    marginTop: CCS_CREST_SPACING.xxl,
    padding: CCS_CREST_SPACING.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderRadius: CCS_CREST_RADII.lg,
    gap: CCS_CREST_SPACING.md,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CCS_CREST_SPACING.md,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: CCS_CREST_COLORS.circuitBlue,
  },
  cardText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: CCS_CREST_COLORS.inkSecondary,
  },
});
