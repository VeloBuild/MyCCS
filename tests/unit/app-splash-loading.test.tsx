import { createElement, type ReactNode } from 'react';
import { Animated, Text, useColorScheme, View } from 'react-native';
import { act, render, renderHook, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as SecureStore from 'expo-secure-store';
import splashLottieLight from '../../assets/splash/splash-light.json';
import splashLottieDark from '../../assets/splash/splash-dark.json';
import {
  BootGate,
  SPLASH_BACKGROUND_DARK,
  SPLASH_BACKGROUND_LIGHT,
  SPLASH_END_FRAME,
  SPLASH_INTRO_END_FRAME,
} from '../../src/components/BootGate';
import { BootLoadingView, BOOT_LOADING_LABEL } from '../../src/components/BootLoadingView';
import { LaunchFadeView } from '../../src/components/MotionPrimitives';
import { BOOT_GATE_TIMEOUT_MS, useBootGate } from '../../src/hooks/useBootGate';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: jest.fn(() => 'light'),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve()),
}));

type LottieMockProps = {
  source: unknown;
  autoPlay?: boolean;
  loop?: boolean;
  onAnimationFinish?: (isCancelled: boolean) => void;
};

const mockPlay = jest.fn();
const mockLottie = jest.fn((props: LottieMockProps) => createElement(View, { testID: 'lottie' }));

jest.mock('lottie-react-native', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: React.forwardRef((props: LottieMockProps, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({ play: mockPlay }));
      return mockLottie(props);
    }),
  };
});

function lastLottieProps(): LottieMockProps | undefined {
  const calls = mockLottie.mock.calls;
  return calls.length > 0 ? calls[calls.length - 1][0] : undefined;
}

type Gates = { prefsHydrated: boolean; cacheRestored: boolean; sessionSettled: boolean };

async function mountBootGate(initialProps: Gates & { timeoutMs?: number }) {
  const mounted = await renderHook(
    (props: Gates & { timeoutMs?: number }) => useBootGate(props),
    { initialProps }
  );
  await waitFor(() => {
    expect(mounted.result.current).toBeTruthy();
  });
  return mounted;
}

describe('useBootGate (spec-10 boot gate)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is ready immediately when every gate has settled', async () => {
    const mounted = await mountBootGate({
      prefsHydrated: true,
      cacheRestored: true,
      sessionSettled: true,
    });
    expect(mounted.result.current).toEqual({ ready: true, timedOut: false });
  });

  it('is not ready while any single gate is pending', async () => {
    const cases: Gates[] = [
      { prefsHydrated: false, cacheRestored: true, sessionSettled: true },
      { prefsHydrated: true, cacheRestored: false, sessionSettled: true },
      { prefsHydrated: true, cacheRestored: true, sessionSettled: false },
    ];
    for (const gates of cases) {
      const mounted = await mountBootGate({ ...gates, timeoutMs: 60_000 });
      expect(mounted.result.current).toEqual({ ready: false, timedOut: false });
    }
  });

  it('becomes ready once the last pending gate settles', async () => {
    const mounted = await mountBootGate({
      prefsHydrated: true,
      cacheRestored: true,
      sessionSettled: false,
      timeoutMs: 60_000,
    });
    expect(mounted.result.current).toEqual({ ready: false, timedOut: false });

    await mounted.rerender({
      prefsHydrated: true,
      cacheRestored: true,
      sessionSettled: true,
      timeoutMs: 60_000,
    });
    await waitFor(() => {
      expect(mounted.result.current).toEqual({ ready: true, timedOut: false });
    });
  });

  it('uses a 4000 ms default timeout', async () => {
    expect(BOOT_GATE_TIMEOUT_MS).toBe(4000);
    const setTimeoutSpy = jest.spyOn(globalThis, 'setTimeout');
    await mountBootGate({ prefsHydrated: false, cacheRestored: true, sessionSettled: true });
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 4000);
  });

  it('reports timedOut and ready when a gate is still pending at the timeout', async () => {
    const mounted = await mountBootGate({
      prefsHydrated: false,
      cacheRestored: true,
      sessionSettled: true,
      timeoutMs: 20,
    });
    expect(mounted.result.current).toEqual({ ready: false, timedOut: false });

    await waitFor(() => {
      expect(mounted.result.current).toEqual({ ready: true, timedOut: true });
    });
  });

  it('keeps ready true when a gate settles after the timeout', async () => {
    const mounted = await mountBootGate({
      prefsHydrated: true,
      cacheRestored: true,
      sessionSettled: false,
      timeoutMs: 20,
    });
    await waitFor(() => {
      expect(mounted.result.current).toEqual({ ready: true, timedOut: true });
    });

    await mounted.rerender({
      prefsHydrated: true,
      cacheRestored: true,
      sessionSettled: true,
      timeoutMs: 20,
    });
    expect(mounted.result.current).toEqual({ ready: true, timedOut: true });
  });

  it('does not report a timeout when every gate settles before the timeout', async () => {
    const mounted = await mountBootGate({
      prefsHydrated: true,
      cacheRestored: true,
      sessionSettled: false,
      timeoutMs: 30,
    });
    await mounted.rerender({
      prefsHydrated: true,
      cacheRestored: true,
      sessionSettled: true,
      timeoutMs: 30,
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(mounted.result.current).toEqual({ ready: true, timedOut: false });
  });
});

describe('BootLoadingView (spec-10 initial-loading state)', () => {
  it('renders a progressbar labelled "Loading MyCCS" with a polite live region', async () => {
    const screen = await render(createElement(AppPreferencesProvider, null, createElement(BootLoadingView)));

    await waitFor(() => {
      expect(screen.getByTestId('boot-loading-view')).toBeTruthy();
    });
    const view = screen.getByTestId('boot-loading-view');
    expect(view.props.accessibilityRole).toBe('progressbar');
    expect(view.props.accessibilityLabel).toBe(BOOT_LOADING_LABEL);
    expect(view.props.accessibilityLabel).toBe('Loading MyCCS');
    expect(view.props.accessibilityLiveRegion).toBe('polite');
  });
});

describe('LaunchFadeView (spec-10 reduce-motion-aware launch transition)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('swaps immediately without animating when reduceMotion is enabled', async () => {
    const timingSpy = jest.spyOn(Animated, 'timing');
    const screen = await render(
      createElement(
        LaunchFadeView,
        {
          revealed: true,
          reduceMotion: true,
          children: createElement(Text, null, 'app root'),
        }
      )
    );

    await waitFor(() => {
      expect(screen.getByText('app root')).toBeTruthy();
    });
    expect(timingSpy).not.toHaveBeenCalled();
  });

  it('runs a 200 ms fade once revealed when reduceMotion is disabled', async () => {
    const timingSpy = jest.spyOn(Animated, 'timing');
    const screen = await render(
      createElement(
        LaunchFadeView,
        {
          revealed: true,
          reduceMotion: false,
          children: createElement(Text, null, 'app root'),
        }
      )
    );

    await waitFor(() => {
      expect(timingSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ toValue: 1, duration: 200, useNativeDriver: true })
      );
    });
  });

  it('does not animate while still gated', async () => {
    const timingSpy = jest.spyOn(Animated, 'timing');
    const screen = await render(
      createElement(
        LaunchFadeView,
        {
          revealed: false,
          reduceMotion: false,
          children: createElement(Text, null, 'app root'),
        }
      )
    );

    await waitFor(() => {
      expect(screen.getByText('app root')).toBeTruthy();
    });
    expect(timingSpy).not.toHaveBeenCalled();
  });
});

describe('BootGate (animated splash and native hide)', () => {
  beforeEach(() => {
    jest.mocked(SplashScreen.hideAsync).mockClear();
    mockLottie.mockClear();
    mockPlay.mockClear();
  });

  const tree = (
    gates: { cacheRestored: boolean; sessionSettled: boolean },
    reduceMotion: boolean
  ) =>
    createElement(AppPreferencesProvider, {
      initialPreferences: { reduceMotion },
      children: createElement(BootGate, {
        ...gates,
        children: createElement(Text, null, 'app root'),
      }),
    });

  it('animated: plays the intro, holds on the full dot, wipes only after gates settle', async () => {
    const view = await render(tree({ cacheRestored: false, sessionSettled: false }, false));

    await waitFor(() => {
      expect(mockPlay).toHaveBeenCalledWith(0, SPLASH_INTRO_END_FRAME);
    });
    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });
    expect(lastLottieProps()?.loop).toBe(false);

    // Intro finishes but gates are not settled: hold, no wipe.
    await act(async () => {
      lastLottieProps()?.onAnimationFinish?.(false);
    });
    expect(mockPlay).toHaveBeenCalledTimes(1);

    await view.rerender(tree({ cacheRestored: true, sessionSettled: true }, false));
    await waitFor(() => {
      expect(mockPlay).toHaveBeenCalledWith(SPLASH_INTRO_END_FRAME, SPLASH_END_FRAME);
    });
    expect(view.queryByTestId('boot-splash-overlay')).toBeTruthy();

    await act(async () => {
      lastLottieProps()?.onAnimationFinish?.(false);
    });
    expect(view.queryByTestId('boot-splash-overlay')).toBeNull();
    expect(view.getByText('app root')).toBeTruthy();
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it('reduced motion: skips the Lottie and hides the native splash only once the gates settle', async () => {
    const view = await render(tree({ cacheRestored: false, sessionSettled: false }, true));

    await waitFor(() => {
      expect(view.getByText('app root')).toBeTruthy();
    });
    expect(mockLottie).not.toHaveBeenCalled();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

    await view.rerender(tree({ cacheRestored: true, sessionSettled: true }, true));
    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });
    expect(mockLottie).not.toHaveBeenCalled();
  });
});

describe('BootGate splash variant (matches the native splash by OS appearance)', () => {
  beforeEach(() => {
    jest.mocked(SplashScreen.hideAsync).mockClear();
    mockLottie.mockClear();
    mockPlay.mockClear();
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  const tree = () =>
    createElement(AppPreferencesProvider, {
      initialPreferences: { reduceMotion: false },
      children: createElement(BootGate, {
        cacheRestored: true,
        sessionSettled: true,
        children: createElement(Text, null, 'app root'),
      }),
    });

  it('light OS appearance: uses the light Lottie', async () => {
    await render(tree());

    await waitFor(() => {
      expect(lastLottieProps()).toBeDefined();
    });
    expect(lastLottieProps()?.source).toBe(splashLottieLight);
          });

  it('dark OS appearance: uses the dark Lottie', async () => {
    jest.mocked(useColorScheme).mockReturnValue('dark');
    await render(tree());

    await waitFor(() => {
      expect(lastLottieProps()).toBeDefined();
    });
    expect(lastLottieProps()?.source).toBe(splashLottieDark);
  });
});

describe('BootGate launch timing and stored theme', () => {
  const gateChildren = () =>
    createElement(BootGate, {
      cacheRestored: true,
      sessionSettled: true,
      children: createElement(Text, null, 'app root'),
    });

  beforeEach(() => {
    jest.mocked(SplashScreen.hideAsync).mockClear();
    mockLottie.mockClear();
    mockPlay.mockClear();
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  afterEach(() => {
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null);
  });

  it('stored light theme wins over a dark OS appearance', async () => {
    jest.mocked(useColorScheme).mockReturnValue('dark');
    await render(
      createElement(AppPreferencesProvider, {
        initialPreferences: { themeMode: 'light', reduceMotion: false },
        children: gateChildren(),
      })
    );

    await waitFor(() => {
      expect(lastLottieProps()).toBeDefined();
    });
    expect(lastLottieProps()?.source).toBe(splashLottieLight);
  });

  it('stored dark theme wins over a light OS appearance', async () => {
    jest.mocked(useColorScheme).mockReturnValue('light');
    await render(
      createElement(AppPreferencesProvider, {
        initialPreferences: { themeMode: 'dark', reduceMotion: false },
        children: gateChildren(),
      })
    );

    await waitFor(() => {
      expect(lastLottieProps()).toBeDefined();
    });
    expect(lastLottieProps()?.source).toBe(splashLottieDark);
  });

  it('delayed preference hydration: Lottie mounts only after prefs hydrate', async () => {
    let resolveStore: (value: string | null) => void = () => undefined;
    jest.mocked(SecureStore.getItemAsync).mockImplementation(
      () =>
        new Promise<string | null>((resolve) => {
          resolveStore = resolve;
        })
    );

    const view = await render(createElement(AppPreferencesProvider, { children: gateChildren() }));
    expect(mockLottie).not.toHaveBeenCalled();

    await act(async () => {
      resolveStore(null);
    });

    await waitFor(() => {
      expect(lastLottieProps()).toBeDefined();
    });
    expect(view.getByText('app root')).toBeTruthy();
  });

  it('boot timeout before preferences hydrate: swaps in immediately without the Lottie', async () => {
    jest.mocked(SecureStore.getItemAsync).mockImplementation(
      () => new Promise<string | null>(() => undefined)
    );

    const view = await render(createElement(AppPreferencesProvider, { children: gateChildren() }));

    await waitFor(
      () => {
        expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
      },
      { timeout: 6000 }
    );
    expect(mockLottie).not.toHaveBeenCalled();
    expect(view.getByText('app root')).toBeTruthy();
  }, 10_000);
});
