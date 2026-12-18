import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import { QrCameraSlot } from '../../src/components/QrCameraSlot';

const mockGet = jest.fn();
const mockRequest = jest.fn();
let mockPermission: { granted: boolean; canAskAgain: boolean } | null;
let mockScanHandler: ((e: { data: string }) => void) | undefined;

jest.mock('expo-camera', () => {
  const { View } = require('react-native');
  return {
    useCameraPermissions: () => [mockPermission, mockRequest, mockGet],
    CameraView: (props: { onBarcodeScanned?: (e: { data: string }) => void }) => {
      mockScanHandler = props.onBarcodeScanned;
      return <View testID="mock-camera" />;
    },
  };
});

describe('QrCameraSlot', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockScanHandler = undefined;
  });

  it('pauses after a read by unmounting the camera until Scan Next is tapped', async () => {
    mockPermission = { granted: true, canAskAgain: true };
    const onScanned = jest.fn();
    await render(
      <QrCameraSlot onScanned={onScanned} />
    );
    expect(screen.getByTestId('mock-camera')).toBeTruthy();
    await act(async () => {
      mockScanHandler?.({ data: 'v1.a.b' });
    });
    expect(onScanned).toHaveBeenCalledWith('v1.a.b');
    // Paused: CameraView unmounts so the sensor stops streaming between scans.
    expect(screen.queryByTestId('mock-camera')).toBeNull();
    expect(screen.queryByTestId('qr-camera-live-badge')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByTestId('qr-camera-rearm-button'));
    });
    expect(screen.getByTestId('mock-camera')).toBeTruthy();
    expect(typeof mockScanHandler).toBe('function');
    expect(screen.queryByTestId('qr-camera-rearm-button')).toBeNull();
    expect(screen.getByTestId('qr-camera-live-badge')).toBeTruthy();
  });

  it('shows the polite "Camera live" live-region indicator only while capturing', async () => {
    mockPermission = { granted: true, canAskAgain: true };
    await render(<QrCameraSlot onScanned={jest.fn()} />);
    const badge = screen.getByTestId('qr-camera-live-badge');
    expect(badge.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('Camera live')).toBeTruthy();
  });

  it('requests permission on tap and refreshes it when the app returns active', async () => {
    mockPermission = { granted: false, canAskAgain: true };
    let listener: ((s: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _t: string,
      cb: (s: string) => void
    ) => {
      listener = cb;
      return { remove: jest.fn() };
    }) as never);
    await render(<QrCameraSlot onScanned={jest.fn()} />);
    fireEvent.press(screen.getByTestId('qr-camera-allow-button'));
    expect(mockRequest).toHaveBeenCalled();
    listener?.('active');
    expect(mockGet).toHaveBeenCalled();
  });

  it('opens system settings instead of re-prompting when permission is permanently blocked', async () => {
    const openSettingsSpy = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);
    mockPermission = { granted: false, canAskAgain: false };
    await render(<QrCameraSlot onScanned={jest.fn()} />);
    expect(
      screen.getByTestId('qr-camera-allow-button').props.accessibilityLabel
    ).toBe('Open settings');
    fireEvent.press(screen.getByTestId('qr-camera-allow-button'));
    expect(openSettingsSpy).toHaveBeenCalledTimes(1);
    expect(mockRequest).not.toHaveBeenCalled();
    openSettingsSpy.mockRestore();
  });
});
