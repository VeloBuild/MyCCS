import { useRef } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AnimatedPressable } from './MotionPrimitives';
import {
  CCS_CREST_COLORS,
  CCS_CREST_RADII,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

const RESCAN_GUARD_MS = 1500;

export interface QrCameraSlotProps {
  onScanned: (token: string) => void;
}

/** Native device camera QR reader; permission is requested only on user tap. */
export function QrCameraSlot({ onScanned }: QrCameraSlotProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const lastRef = useRef<{ data: string; at: number } | null>(null);

  if (!permission) {
    return (
      <Text style={styles.muted} testID="qr-camera-loading">
        Checking camera access...
      </Text>
    );
  }

  if (!permission.granted) {
    const canAsk = permission.canAskAgain;
    return (
      <View style={styles.box} testID="qr-camera-permission">
        <Text style={styles.muted}>
          {canAsk
            ? 'Camera access is needed to scan student QR passes. Nothing is recorded or saved.'
            : 'Camera access is blocked. Enable it in system settings to scan QR passes.'}
        </Text>
        <AnimatedPressable
          style={styles.button}
          onPress={() =>
            canAsk ? void requestPermission() : void Linking.openSettings()
          }
          accessibilityRole="button"
          accessibilityLabel={canAsk ? 'Allow camera' : 'Open settings'}
          testID="qr-camera-allow-button"
        >
          <Text style={styles.buttonText}>
            {canAsk ? 'Allow Camera' : 'Open Settings'}
          </Text>
        </AnimatedPressable>
      </View>
    );
  }

  return (
    <View style={styles.cameraWrap} testID="qr-camera-view">
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          const now = Date.now();
          const last = lastRef.current;
          if (last && last.data === data && now - last.at < RESCAN_GUARD_MS) {
            return;
          }
          lastRef.current = { data, at: now };
          onScanned(data);
        }}
      />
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
