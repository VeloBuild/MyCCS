import { createElement, type ReactNode } from 'react';
import { Animated, Text, useColorScheme, View } from 'react-native';
import { act, render, renderHook, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as SecureStore from 'expo-secure-store';
import splashLogo from '../../assets/splash/splash-icon.png';
import splashLogoReversed from '../../assets/splash/splash-icon-reversed.png';
import {
  BootGate,
  SPLASH_BACKGROUND_DARK,
  SPLASH_BACKGROUND_LIGHT,
  SPLASH_LOGO_SIZE,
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

type AnimatedSplashMockProps = {
  children?: ReactNode;
  isLoaded: boolean;
  logoImage: unknown;
  backgroundColor?: string;
  logoWidth?: number;
  logoHeight?: number;
};

const mockAnimatedSplash = jest.fn((props: AnimatedSplashMockProps) =>
  createElement(View, { testID: 'animated-splash' }, props.children)
);

jest.mock('react-native-animated-splash-screen', () => ({
  __esModule: true,
  default: (props: AnimatedSplashMockProps) => mockAnimatedSplash(props),
}));

function lastAnimatedSplashProps(): AnimatedSplashMockProps | undefined {
  const calls = mockAnimatedSplash.mock.calls;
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
    mockAnimatedSplash.mockClear();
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

  it('animated: hides the native splash once the library is mounted, then reveals when gates settle', async () => {
    const view = await render(tree({ cacheRestored: false, sessionSettled: false }, false));

    await waitFor(() => {
      expect(lastAnimatedSplashProps()?.isLoaded).toBe(false);
    });
    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });

    await view.rerender(tree({ cacheRestored: true, sessionSettled: false }, false));
    expect(lastAnimatedSplashProps()?.isLoaded).toBe(false);

    await view.rerender(tree({ cacheRestored: true, sessionSettled: true }, false));
    await waitFor(() => {
      expect(lastAnimatedSplashProps()?.isLoaded).toBe(true);
    });
    expect(view.getByText('app root')).toBeTruthy();

    await view.rerender(tree({ cacheRestored: true, sessionSettled: true }, false));
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it('reduced motion: skips the library and hides the native splash only once the gates settle', async () => {
    const view = await render(tree({ cacheRestored: false, sessionSettled: false }, true));

    await waitFor(() => {
      expect(view.getByText('app root')).toBeTruthy();
    });
    expect(mockAnimatedSplash).not.toHaveBeenCalled();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

    await view.rerender(tree({ cacheRestored: true, sessionSettled: true }, true));
    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });
    expect(mockAnimatedSplash).not.toHaveBeenCalled();
  });
});

describe('BootGate splash variant (matches the native splash by OS appearance)', () => {
  beforeEach(() => {
    jest.mocked(SplashScreen.hideAsync).mockClear();
    mockAnimatedSplash.mockClear();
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

  it('light OS appearance: uses the full-colour mark on the light canvas at 100 px', async () => {
    await render(tree());

    await waitFor(() => {
      expect(lastAnimatedSplashProps()).toBeDefined();
    });
    const props = lastAnimatedSplashProps();
    expect(props?.logoImage).toBe(splashLogo);
    expect(props?.backgroundColor).toBe(SPLASH_BACKGROUND_LIGHT);
    expect(props?.logoWidth).toBe(SPLASH_LOGO_SIZE);
    expect(props?.logoHeight).toBe(SPLASH_LOGO_SIZE);
  });

  it('dark OS appearance: uses the reversed mark on the dark canvas', async () => {
    jest.mocked(useColorScheme).mockReturnValue('dark');
    await render(tree());

    await waitFor(() => {
      expect(lastAnimatedSplashProps()).toBeDefined();
    });
    const props = lastAnimatedSplashProps();
    expect(props?.logoImage).toBe(splashLogoReversed);
    expect(props?.backgroundColor).toBe(SPLASH_BACKGROUND_DARK);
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
    mockAnimatedSplash.mockClear();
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
      expect(lastAnimatedSplashProps()).toBeDefined();
    });
    expect(lastAnimatedSplashProps()?.logoImage).toBe(splashLogo);
    expect(lastAnimatedSplashProps()?.backgroundColor).toBe(SPLASH_BACKGROUND_LIGHT);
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
      expect(lastAnimatedSplashProps()).toBeDefined();
    });
    expect(lastAnimatedSplashProps()?.logoImage).toBe(splashLogoReversed);
    expect(lastAnimatedSplashProps()?.backgroundColor).toBe(SPLASH_BACKGROUND_DARK);
  });

  it('delayed preference hydration: the library mounts with isLoaded false, then reveals', async () => {
    let resolveStore: (value: string | null) => void = () => undefined;
    jest.mocked(SecureStore.getItemAsync).mockImplementation(
      () =>
        new Promise<string | null>((resolve) => {
          resolveStore = resolve;
        })
    );

    const view = await render(createElement(AppPreferencesProvider, { children: gateChildren() }));
    expect(mockAnimatedSplash).not.toHaveBeenCalled();

    await act(async () => {
      resolveStore(null);
    });

    await waitFor(() => {
      expect(lastAnimatedSplashProps()?.isLoaded).toBe(true);
    });
    const loadedFlags = mockAnimatedSplash.mock.calls.map((call) => call[0].isLoaded);
    expect(loadedFlags[0]).toBe(false);
    expect(loadedFlags).toContain(true);
    expect(view.getByText('app root')).toBeTruthy();
  });

  it('boot timeout before preferences hydrate: swaps in immediately without the library', async () => {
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
    expect(mockAnimatedSplash).not.toHaveBeenCalled();
    expect(view.getByText('app root')).toBeTruthy();
  }, 10_000);
});
