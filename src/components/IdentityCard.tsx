import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as Brightness from 'expo-brightness';
import type { PublicProfileDto } from '../../shared/auth';
import { FlipIcon, LogOutIcon, SunIcon } from './AppIcons';
import { Lanyard, type LanyardHandle } from './Lanyard';
import { AnimatedPressable } from './MotionPrimitives';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface IdentityCardProps {
  profile: PublicProfileDto;
  busy: boolean;
  errorMessage: string | null;
  onSignOut: () => void;
}

export function IdentityCard({
  profile,
  busy,
  errorMessage,
  onSignOut,
}: IdentityCardProps) {
  const lanyardRef = useRef<LanyardHandle | null>(null);
  const previousBrightnessRef = useRef<number | null>(null);
  const wasUsingSystemBrightnessRef = useRef<boolean>(false);
  const [flipped, setFlipped] = useState(false);
  const [maxBrightness, setMaxBrightness] = useState(false);

  const restoreBrightness = async () => {
    const useSystem = wasUsingSystemBrightnessRef.current;
    const saved = previousBrightnessRef.current;
    wasUsingSystemBrightnessRef.current = false;
    previousBrightnessRef.current = null;
    try {
      if (Platform.OS === 'android' && useSystem) {
        await Brightness.restoreSystemBrightnessAsync();
      } else if (saved !== null && saved >= 0 && saved <= 1) {
        await Brightness.setBrightnessAsync(saved);
      } else if (Platform.OS === 'android') {
        await Brightness.restoreSystemBrightnessAsync();
      }
    } catch {
      // Non-fatal on simulators/web where native brightness API is unavailable.
    }
  };

  // Restore original hardware screen brightness when leaving Identity screen
  useEffect(() => {
    return () => {
      if (
        wasUsingSystemBrightnessRef.current ||
        previousBrightnessRef.current !== null
      ) {
        void restoreBrightness();
      }
    };
  }, []);

  const handleToggleBrightness = async () => {
    const next = !maxBrightness;
    setMaxBrightness(next);
    try {
      if (next) {
        if (Platform.OS === 'android') {
          const usingSystem = await Brightness.isUsingSystemBrightnessAsync();
          wasUsingSystemBrightnessRef.current = usingSystem;
          if (!usingSystem) {
            const current = await Brightness.getBrightnessAsync();
            previousBrightnessRef.current =
              current >= 0 && current <= 1 ? current : null;
          }
        } else {
          const current = await Brightness.getBrightnessAsync();
          previousBrightnessRef.current =
            current >= 0 && current <= 1 ? current : null;
        }
        await Brightness.setBrightnessAsync(1);
      } else {
        await restoreBrightness();
      }
    } catch {
      // Non-fatal on simulators/web where native brightness API is unavailable.
    }
  };

  const handleFlipPress = () => {
    setFlipped((prev) => !prev);
    lanyardRef.current?.flip();
  };

  return (
    <View style={styles.screen} testID="identity-card">
      {/* Screen-reader & test accessible QR token without cluttering the 3D QR badge */}
      <Text
        style={styles.visuallyHidden}
        numberOfLines={1}
        testID="qr-token-text"
      >
        {profile.qrToken}
      </Text>

      <View style={styles.lanyardStage}>
        <Lanyard
          ref={lanyardRef}
          fullName={profile.fullName}
          email={profile.email}
          role={profile.role}
          qrToken={profile.qrToken}
          orientation="portrait"
          finish="glossy"
          cornerRadius={0.3}
          size={0.72}
          anchor="center"
          strapLength={0.34}
          strapWidth={0.68}
          metal="gold"
          gravity={1}
          damping={0.5}
          elasticity={0.5}
          breeze={0.45}
          intro
          onFlipChange={setFlipped}
          style={styles.lanyardCanvas}
          testID="lanyard-interactive"
        />
      </View>

      <View style={styles.controlsPanel}>
        <Text style={styles.gestureHint}>
          Drag or throw to swing · Tap 3D badge to flip
        </Text>

        <View style={styles.lanyardActions}>
          <AnimatedPressable
            containerStyle={styles.actionFlex}
            style={({ pressed }) => [
              styles.utilityButton,
              pressed && styles.utilityButtonPressed,
            ]}
            onPress={handleFlipPress}
            accessibilityRole="button"
            accessibilityState={{ expanded: flipped }}
            testID="lanyard-flip-button"
          >
            <FlipIcon size={15} color={CCS_CREST_COLORS.crestNavy} />
            <Text style={styles.utilityButtonText}>
              {flipped ? 'Show QR' : 'Flip card'}
            </Text>
          </AnimatedPressable>

          <AnimatedPressable
            containerStyle={styles.actionFlex}
            style={({ pressed }) => [
              styles.utilityButton,
              maxBrightness && styles.utilityButtonActive,
              pressed && styles.utilityButtonPressed,
            ]}
            onPress={() => void handleToggleBrightness()}
            accessibilityRole="button"
            accessibilityState={{ selected: maxBrightness }}
            testID="lanyard-brightness-button"
          >
            <SunIcon
              size={15}
              color={
                maxBrightness
                  ? CCS_CREST_COLORS.paperWhite
                  : CCS_CREST_COLORS.crestNavy
              }
            />
            <Text
              style={[
                styles.utilityButtonText,
                maxBrightness && styles.utilityButtonTextActive,
              ]}
            >
              {maxBrightness ? 'Max brightness on' : 'Max brightness'}
            </Text>
          </AnimatedPressable>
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
          containerStyle={styles.fullWidth}
          style={({ pressed }) => [
            styles.signOutButton,
            pressed && styles.signOutButtonPressed,
            busy && styles.buttonDisabled,
          ]}
          onPress={onSignOut}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          testID="signout-button"
        >
          <LogOutIcon size={16} color={CCS_CREST_COLORS.absentCrimson} />
          <Text style={styles.signOutButtonText}>
            {busy ? 'Signing out...' : 'Sign Out'}
          </Text>
        </AnimatedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
    paddingTop: CCS_CREST_SAFE_AREA.top,
    paddingBottom: CCS_CREST_SPACING.lg,
  },
  visuallyHidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    left: -9999,
  },
  lanyardStage: {
    flex: 1,
    width: '100%',
    minHeight: 360,
  },
  lanyardCanvas: {
    flex: 1,
    height: '100%',
  },
  controlsPanel: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: CCS_CREST_SPACING.xl,
    alignItems: 'center',
  },
  gestureHint: {
    ...CCS_CREST_TYPOGRAPHY.label,
    fontWeight: '400',
    color: CCS_CREST_COLORS.inkMuted,
    marginBottom: CCS_CREST_SPACING.sm,
  },
  lanyardActions: {
    width: '100%',
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  actionFlex: {
    flex: 1,
  },
  utilityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  utilityButtonActive: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderColor: CCS_CREST_COLORS.crestNavy,
  },
  utilityButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  utilityButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.crestNavy,
  },
  utilityButtonTextActive: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  errorBanner: {
    width: '100%',
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimson,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
    marginTop: CCS_CREST_SPACING.md,
  },
  error: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.absentCrimson,
  },
  fullWidth: {
    width: '100%',
  },
  signOutButton: {
    width: '100%',
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.absentCrimson,
    borderWidth: 1,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: CCS_CREST_SPACING.lg,
    marginTop: CCS_CREST_SPACING.md,
  },
  signOutButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  signOutButtonText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.absentCrimson,
  },
});
