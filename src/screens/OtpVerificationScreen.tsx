import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
import { StatusBar } from 'expo-status-bar';
import { BackIcon, IdCardIcon, MailIcon, UserIcon } from '../components/AppIcons';
import { AnimatedPressable } from '../components/MotionPrimitives';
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

export interface OtpVerificationScreenProps {
  email: string;
  otpCode: string;
  fullName: string;
  studentId: string;
  requireAccountFields: boolean;
  busy: boolean;
  errorMessage: string | null;
  resendMessage?: string | null;
  onChangeEmail: (value: string) => void;
  onChangeOtpCode: (value: string) => void;
  onChangeFullName: (value: string) => void;
  onChangeStudentId: (value: string) => void;
  onVerify: () => void;
  onBack: () => void;
  onResendCode?: () => Promise<void> | void;
}

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECS = 45;

const AFTER_VERIFY_STEPS = [
  'Your profile is created with the Student role.',
  'You get a permanent personal QR for event attendance.',
  'Certification keys assigned to your email show up in My Keys.',
] as const;

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function OtpVerificationScreen({
  email,
  otpCode,
  fullName,
  studentId,
  requireAccountFields,
  busy,
  errorMessage,
  resendMessage = null,
  onChangeEmail,
  onChangeOtpCode,
  onChangeFullName,
  onChangeStudentId,
  onVerify,
  onBack,
  onResendCode,
}: OtpVerificationScreenProps) {
  const hiddenInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const [cooldownSecs, setCooldownSecs] = useState(
    requireAccountFields ? 0 : RESEND_COOLDOWN_SECS
  );
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (cooldownSecs <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCooldownSecs((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [cooldownSecs]);

  const sanitizedDigits = otpCode.replace(/\D/g, '').slice(0, OTP_LENGTH);
  const activeBoxIndex = Math.min(sanitizedDigits.length, OTP_LENGTH - 1);

  const handleOtpTextChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, OTP_LENGTH);
    onChangeOtpCode(digitsOnly);
  };

  const handleResendPress = async () => {
    if (!onResendCode || busy || resending || cooldownSecs > 0) {
      return;
    }
    setResending(true);
    try {
      await onResendCode();
      setCooldownSecs(RESEND_COOLDOWN_SECS);
    } finally {
      setResending(false);
    }
  };

  const canResendNow =
    Boolean(onResendCode) && !busy && !resending && cooldownSecs === 0;

  return (
    <View style={styles.screen} testID="otp-verification-screen">
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.innerColumn}>
            <View style={styles.topSection}>
              <AnimatedPressable
                style={({ pressed }) => [
                  styles.backButton,
                  pressed && styles.pressed,
                ]}
                onPress={onBack}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Back to sign up"
                testID="otp-back-button"
              >
                <BackIcon size={20} color={CCS_CREST_COLORS.inkPrimary} />
              </AnimatedPressable>

              <View style={styles.mailIconTile} accessibilityElementsHidden>
                <MailIcon
                  size={24}
                  color={CCS_CREST_COLORS.circuitBlue}
                  strokeWidth={2}
                />
              </View>

              <View style={styles.headingBlock}>
                <Text style={styles.title}>Check your email</Text>
                <Text style={styles.subtitle}>
                  {requireAccountFields && email.trim().length === 0
                    ? 'Enter your institutional email and the 6-digit code we sent.'
                    : 'Enter the 6-digit code we sent to'}
                </Text>
                {email.trim().length > 0 ? (
                  <Text style={styles.emailHighlight} testID="otp-target-email">
                    {email.trim()}
                  </Text>
                ) : null}
              </View>

              <View style={styles.codeSection}>
                <Text style={styles.codeLabel}>Verification code</Text>
                <Pressable
                  style={styles.otpBoxesWrap}
                  onPress={() => hiddenInputRef.current?.focus()}
                  accessibilityRole="none"
                >
                  <View style={styles.otpRow}>
                    {Array.from({ length: OTP_LENGTH }).map((_, index) => {
                      const digit = sanitizedDigits[index] ?? '';
                      const isActive = index === activeBoxIndex;
                      return (
                        <View
                          key={`otp-box-${index}`}
                          style={[
                            styles.otpBox,
                            digit.length > 0 && styles.otpBoxFilled,
                            isActive && styles.otpBoxActive,
                          ]}
                        >
                          <Text style={styles.otpDigit}>{digit}</Text>
                        </View>
                      );
                    })}
                  </View>
                  <TextInput
                    ref={hiddenInputRef}
                    style={styles.hiddenOtpInput}
                    value={otpCode}
                    onChangeText={handleOtpTextChange}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    maxLength={OTP_LENGTH}
                    caretHidden
                    accessibilityLabel="6-digit verification code"
                    testID="otp-input"
                  />
                </Pressable>

                <View style={styles.resendRow}>
                  <Text style={styles.resendCopy}>
                    {"Didn't get it? Check Junk or Other. "}
                  </Text>
                  <Pressable
                    onPress={() => void handleResendPress()}
                    disabled={!canResendNow}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canResendNow }}
                    testID="otp-resend-button"
                  >
                    <Text
                      style={[
                        styles.resendLink,
                        !canResendNow && styles.resendLinkDisabled,
                      ]}
                    >
                      {resending ? 'Sending...' : 'Resend code'}
                    </Text>
                  </Pressable>
                  {cooldownSecs > 0 ? (
                    <Text style={styles.resendCountdown}>
                      {` in ${formatCountdown(cooldownSecs)}`}
                    </Text>
                  ) : null}
                </View>

                {resendMessage ? (
                  <Text style={styles.resendSuccess} testID="otp-resend-message">
                    {resendMessage}
                  </Text>
                ) : null}
              </View>

              {requireAccountFields ? (
                <View style={styles.recoveryCard}>
                  <Text style={styles.recoveryHeading}>Account details</Text>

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
                        onChangeText={onChangeEmail}
                        testID="email-input"
                      />
                    </View>
                  </View>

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
                        onChangeText={onChangeFullName}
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
                        onChangeText={onChangeStudentId}
                        testID="student-id-input"
                      />
                    </View>
                  </View>
                </View>
              ) : null}

              {errorMessage ? (
                <View
                  style={styles.errorBanner}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  <Text style={styles.errorText} testID="error-text">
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
                onPress={onVerify}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                testID="verify-otp-button"
              >
                <Text style={styles.primaryButtonText}>
                  {busy ? 'Verifying...' : 'Verify and continue'}
                </Text>
              </AnimatedPressable>
            </View>

            <View style={styles.afterVerifyCard}>
              <Text style={styles.afterVerifyTitle}>After you verify</Text>
              <View style={styles.stepsList}>
                {AFTER_VERIFY_STEPS.map((copy, idx) => (
                  <View key={`after-step-${idx}`} style={styles.stepRow}>
                    <View style={styles.stepBadge} accessibilityElementsHidden>
                      <Text style={styles.stepBadgeText}>{idx + 1}</Text>
                    </View>
                    <Text style={styles.stepCopy}>{copy}</Text>
                  </View>
                ))}
              </View>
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
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    paddingTop: CCS_CREST_SAFE_AREA.top,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: CCS_CREST_SPACING.xxl,
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom + CCS_CREST_SPACING.xxl,
  },
  innerColumn: {
    flex: 1,
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.xxl,
  },
  topSection: {
    gap: CCS_CREST_SPACING.xl,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -10,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  mailIconTile: {
    width: 56,
    height: 56,
    borderRadius: CCS_CREST_RADII.lg - 4,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headingBlock: {
    gap: 6,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 34,
    letterSpacing: -0.6,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  emailHighlight: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 22,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  codeSection: {
    gap: CCS_CREST_SPACING.md,
  },
  codeLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  otpBoxesWrap: {
    position: 'relative',
  },
  otpRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  otpBox: {
    flex: 1,
    height: 58,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1.5,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxFilled: {
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    backgroundColor: CCS_CREST_COLORS.inputBg,
  },
  otpBoxActive: {
    borderColor: CCS_CREST_COLORS.circuitBlue,
    borderWidth: 2,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
  },
  otpDigit: {
    fontSize: 22,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
    fontVariant: ['tabular-nums'],
  },
  hiddenOtpInput: {
    position: 'absolute',
    inset: 0,
    opacity: 0.01,
    fontSize: 20,
    color: 'transparent',
  },
  resendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  resendCopy: {
    fontSize: 13,
    lineHeight: 20,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  resendLink: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '700',
    color: CCS_CREST_COLORS.circuitBlue,
    textDecorationLine: 'underline',
  },
  resendLinkDisabled: {
    opacity: 0.65,
  },
  resendCountdown: {
    fontSize: 13,
    lineHeight: 20,
    color: CCS_CREST_COLORS.inkSecondary,
    fontVariant: ['tabular-nums'],
  },
  resendSuccess: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.presentEmerald,
  },
  recoveryCard: {
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
  },
  recoveryHeading: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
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
    backgroundColor: CCS_CREST_COLORS.paperWhite,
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
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  errorText: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.absentCrimson,
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    minHeight: CCS_CREST_SIZES.primaryButtonHeight,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  primaryButtonText: {
    fontSize: 15.5,
    fontWeight: '700',
    color: CCS_CREST_COLORS.paperWhite,
  },
  afterVerifyCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.md,
  },
  afterVerifyTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  stepsList: {
    gap: CCS_CREST_SPACING.md,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CCS_CREST_SPACING.md,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: CCS_CREST_COLORS.circuitBlue,
    fontVariant: ['tabular-nums'],
  },
  stepCopy: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 20,
    color: CCS_CREST_COLORS.inkSecondary,
  },
});
