import { Platform, Vibration } from 'react-native';
import { triggerHaptic, type HapticFeedbackKind } from '../../src/utils/haptics';

describe('triggerHaptic', () => {
  const originalEnv = process.env.NODE_ENV;
  const originalOs = Platform.OS;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalOs,
    });
    jest.restoreAllMocks();
  });

  it('no-ops on web regardless of NODE_ENV', () => {
    process.env.NODE_ENV = 'production';
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    const vibrateSpy = jest
      .spyOn(Vibration, 'vibrate')
      .mockImplementation(() => {});

    triggerHaptic('selection');
    expect(vibrateSpy).not.toHaveBeenCalled();
  });

  it('no-ops when NODE_ENV is test', () => {
    process.env.NODE_ENV = 'test';
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    const vibrateSpy = jest
      .spyOn(Vibration, 'vibrate')
      .mockImplementation(() => {});

    triggerHaptic('medium');
    expect(vibrateSpy).not.toHaveBeenCalled();
  });

  it('falls back to Vibration.vibrate on Android for every haptic kind when expo-haptics is unavailable', () => {
    process.env.NODE_ENV = 'production';
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    const vibrateSpy = jest
      .spyOn(Vibration, 'vibrate')
      .mockImplementation(() => {});

    const kinds: HapticFeedbackKind[] = [
      'selection',
      'light',
      'medium',
      'success',
      'warning',
      'error',
    ];
    for (const kind of kinds) {
      triggerHaptic(kind);
    }

    expect(vibrateSpy).toHaveBeenCalledTimes(6);
    expect(vibrateSpy).toHaveBeenNthCalledWith(1, 8);
    expect(vibrateSpy).toHaveBeenNthCalledWith(6, [0, 22, 40, 22, 40, 22]);
  });

  it('swallows Vibration.vibrate errors on Android and safely no-ops on iOS without expo-haptics', () => {
    process.env.NODE_ENV = 'production';
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
    jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {
      throw new Error('vibration permission denied');
    });

    expect(() => triggerHaptic('error')).not.toThrow();

    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    expect(() => triggerHaptic('success')).not.toThrow();
  });
});
