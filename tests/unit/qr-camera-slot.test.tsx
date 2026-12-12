import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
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

  it('pauses after a read until Scan Next is tapped', async () => {
    mockPermission = { granted: true, canAskAgain: true };
    const onScanned = jest.fn();
    await render(
      <QrCameraSlot onScanned={onScanned} />
    );
    await act(async () => {
      mockScanHandler?.({ data: 'v1.a.b' });
    });
    expect(onScanned).toHaveBeenCalledWith('v1.a.b');
    expect(mockScanHandler).toBeUndefined();
    await act(async () => {
      fireEvent.press(screen.getByTestId('qr-camera-rearm-button'));
    });
    expect(typeof mockScanHandler).toBe('function');
    expect(screen.queryByTestId('qr-camera-rearm-button')).toBeNull();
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
});
