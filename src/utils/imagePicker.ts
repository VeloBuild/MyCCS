export interface PickedImage {
  uri: string;
}

/**
 * Opens the system photo picker (Android PickVisualMedia / iOS PHPicker)
 * without requesting runtime storage permissions. Returns null on cancel.
 */
export async function pickSingleImageFromLibrary(): Promise<PickedImage | null> {
  let ImagePicker: typeof import('expo-image-picker');
  try {
    // Lazy require keeps the native module out of unit tests and web bundles
    // unless the user actually taps "Choose Image".
    ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
  } catch {
    throw new Error('Photo picker is unavailable on this device.');
  }

  let result: Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      quality: 1,
    });
  } catch {
    throw new Error('Could not open the photo library. Please try again.');
  }

  if (result.canceled) {
    return null;
  }
  const uri = result.assets?.[0]?.uri;
  return uri ? { uri } : null;
}
