const mockLaunchImageLibraryAsync = jest.fn();

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) =>
    mockLaunchImageLibraryAsync(...args),
}));

import appConfig from '../../app.json';
import { pickSingleImageFromLibrary } from '../../src/utils/imagePicker';

describe('image picker utility', () => {
  beforeEach(() => {
    mockLaunchImageLibraryAsync.mockReset();
  });

  it('returns the selected image URI from the permissionless photo picker', async () => {
    mockLaunchImageLibraryAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///cache/picked-image.jpg' }],
    });

    await expect(pickSingleImageFromLibrary()).resolves.toEqual({
      uri: 'file:///cache/picked-image.jpg',
    });
    expect(mockLaunchImageLibraryAsync).toHaveBeenCalledWith({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      quality: 1,
    });
  });

  it('returns null when the user cancels or no asset is returned', async () => {
    mockLaunchImageLibraryAsync.mockResolvedValueOnce({
      canceled: true,
      assets: null,
    });
    await expect(pickSingleImageFromLibrary()).resolves.toBeNull();

    mockLaunchImageLibraryAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [],
    });
    await expect(pickSingleImageFromLibrary()).resolves.toBeNull();
  });

  it('throws a user-facing error when the picker fails to open', async () => {
    mockLaunchImageLibraryAsync.mockRejectedValueOnce(
      new Error('ActivityNotFoundException')
    );
    await expect(pickSingleImageFromLibrary()).rejects.toThrow(
      /Could not open the photo library/
    );
  });

  it('keeps Android CAMERA permission unblocked for expo-camera in app.json', () => {
    const plugins = appConfig.expo.plugins as Array<
      string | [string, Record<string, unknown>]
    >;
    const pickerIndex = plugins.findIndex(
      (entry) => Array.isArray(entry) && entry[0] === 'expo-image-picker'
    );
    const cameraIndex = plugins.findIndex(
      (entry) => Array.isArray(entry) && entry[0] === 'expo-camera'
    );

    expect(pickerIndex).toBeGreaterThanOrEqual(0);
    expect(cameraIndex).toBeGreaterThan(pickerIndex);

    const pickerOpts = (plugins[pickerIndex] as [string, Record<string, unknown>])[1];
    expect(pickerOpts.cameraPermission).not.toBe(false);
    expect(pickerOpts.microphonePermission).toBe(false);
  });
});
