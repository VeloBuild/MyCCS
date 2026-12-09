import React from 'react';
import { act, render } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';
import { AsyncActionContent } from '../../src/components/AsyncActionContent';

const H = { includeHiddenElements: true };

async function renderContent(status: 'idle' | 'pending' | 'success' | 'error') {
  const ui = (s: typeof status) => (
    <AppPreferencesProvider>
      <AsyncActionContent
        status={s}
        idleLabel="Sign In"
        pendingLabel="Signing in…"
        errorLabel="Try again"
        color="#fff"
      />
    </AppPreferencesProvider>
  );
  const view = await render(ui(status));
  return { ...view, rerenderWith: async (s: typeof status) => await view.rerender(ui(s)) };
}

describe('AsyncActionContent lifecycle', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("walks idle, pending and recoverable error", async () => {
    const { rerenderWith, queryByText } = await renderContent("idle");
    expect(queryByText('Sign In', H)).toBeTruthy();

    await rerenderWith('pending');
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(queryByText('Signing in…', H)).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Signing in…'
    );

    await rerenderWith('error');
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(queryByText('Try again', H)).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Failed. Try again'
    );
  });
});
