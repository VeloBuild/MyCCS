import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AnimatedPressable } from './MotionPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_RADII,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface QrCameraSlotProps {
  onScanned: (token: string) => void;
  busy?: boolean;
}

/**
 * Native device camera QR reader. Permission is requested only on user tap.
 * After each read the camera pauses until the officer taps "Scan Next", so one
 * QR presentation can never create both a check-in and a check-out, and a read
 * is never silently dropped while a previous scan is processing. While paused
 * the CameraView is unmounted outright (P2-HAIKU-08): the sensor stops
 * streaming between scans instead of staying live, and a "Camera live" pill
 * announces active capture to screen readers via a polite live region.
 */
export function QrCameraSlot({ onScanned, busy = false }: QrCameraSlotProps) {
  const { colors } = useAppPreferences();
  const [permission, requestPermission, getPermission] =
    useCameraPermissions();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void getPermission();
      }
    });
    return () => sub.remove();
  }, [getPermission]);

  const handleScan = useCallback(
    ({ data }: { data: string }) => {
      if (busy) {
        return;
      }
      setPaused(true);
      onScanned(data);
    },
    [onScanned, busy]
  );

  if (!permission) {
    return (
      <Text
        style={[styles.muted, { color: colors.inkSecondary }]}
        testID="qr-camera-loading"
      >
        Checking camera access...
      </Text>
    );
  }

  if (!permission.granted) {
    const canAsk = permission.canAskAgain;
    return (
      <View style={styles.box} testID="qr-camera-permission">
        <Text style={[styles.muted, { color: colors.inkSecondary }]}>
          {canAsk
            ? 'Camera access is needed to scan student QR passes. Nothing is recorded or saved.'
            : 'Camera access is blocked. Enable it in system settings to scan QR passes.'}
        </Text>
        <AnimatedPressable
          style={[styles.button, { backgroundColor: colors.primaryActionBg }]}
          onPress={() =>
            canAsk ? void requestPermission() : void Linking.openSettings()
          }
          accessibilityRole="button"
          accessibilityLabel={canAsk ? 'Allow camera' : 'Open settings'}
          testID="qr-camera-allow-button"
        >
          <Text style={[styles.buttonText, { color: colors.onPrimaryAction }]}>
            {canAsk ? 'Allow Camera' : 'Open Settings'}
          </Text>
        </AnimatedPressable>
      </View>
    );
  }

  return (
    <View style={styles.box} testID="qr-camera-view">
      <View style={styles.cameraWrap}>
        {paused ? null : (
          <>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={busy ? undefined : handleScan}
            />
            <View
              style={[
                styles.liveBadge,
                {
                  backgroundColor: colors.auditoriumNavy,
                  borderColor: colors.auditoriumBorder,
                },
              ]}
              accessibilityLiveRegion="polite"
              testID="qr-camera-live-badge"
            >
              <View
                style={[styles.liveDot, { backgroundColor: colors.presentEmerald }]}
              />
              <Text style={[styles.liveBadgeText, { color: colors.darkInk }]}>
                Camera live
              </Text>
            </View>
          </>
        )}
      </View>
      {paused ? (
        <AnimatedPressable
          style={[styles.button, { backgroundColor: colors.primaryActionBg }]}
          onPress={() => setPaused(false)}
          disabled={busy}
          accessibilityState={{ disabled: busy }}
          accessibilityRole="button"
          accessibilityLabel="Scan next QR"
          testID="qr-camera-rearm-button"
        >
          <Text style={[styles.buttonText, { color: colors.onPrimaryAction }]}>
            Scan Next
          </Text>
        </AnimatedPressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: CCS_CREST_SPACING.sm },
  cameraWrap: {
    height: 280,
    overflow: 'hidden',
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: '#000',
  },
  liveBadge: {
    position: 'absolute',
    top: CCS_CREST_SPACING.sm,
    right: CCS_CREST_SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 0,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: CCS_CREST_RADII.pill,
  },
  liveBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  muted: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.darkInkMuted,
  },
  button: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    paddingHorizontal: CCS_CREST_SPACING.lg,
  },
  buttonText: { color: CCS_CREST_COLORS.paperWhite, fontWeight: '700' },
});
