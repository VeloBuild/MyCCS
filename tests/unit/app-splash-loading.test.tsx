import { createElement } from 'react';
import { Animated, Text } from 'react-native';
import { render, renderHook, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import { BootGate } from '../../src/components/BootGate';
import { BootLoadingView, BOOT_LOADING_LABEL } from '../../src/components/BootLoadingView';
import { LaunchFadeView } from '../../src/components/MotionPrimitives';
import { BOOT_GATE_TIMEOUT_MS, useBootGate } from '../../src/hooks/useBootGate';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve()),
}));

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

describe('BootGate (native splash hide)', () => {
  beforeEach(() => {
    jest.mocked(SplashScreen.hideAsync).mockClear();
  });

  it('hides the splash exactly once, only after every gate settles', async () => {
    const tree = (cacheRestored: boolean, sessionSettled: boolean) =>
      createElement(
        AppPreferencesProvider,
        null,
        createElement(
          BootGate,
          {
            cacheRestored,
            sessionSettled,
            children: createElement(Text, null, 'app root'),
          }
        )
      );

    const view = await render(tree(false, false));
    await waitFor(() => {
      expect(view.getByText('app root')).toBeTruthy();
    });
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

    await view.rerender(tree(true, false));
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

    await view.rerender(tree(true, true));
    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });

    await view.rerender(tree(true, true));
    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });
  });
});
