import React from 'react';
import { Animated, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import {
  FloatingBottomNav,
  type FloatingNavTabConfig,
} from '../../src/components/FloatingBottomNav';

type TabId = 'home' | 'events' | 'alerts';

const TABS: ReadonlyArray<FloatingNavTabConfig<TabId>> = [
  { id: 'home', label: 'Home' },
  { id: 'events', label: 'Events' },
  { id: 'alerts', label: 'Alerts' },
];

describe('FloatingBottomNav', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('positions the active indicator on layout, animates tab switches, and handles unread badges', async () => {
    const timingSpy = jest
      .spyOn(Animated, 'timing')
      .mockImplementation(() => ({
        start: (cb?: (result: { finished: boolean }) => void) =>
          cb?.({ finished: true }),
        stop: jest.fn(),
        reset: jest.fn(),
      }));
    const onSelect = jest.fn();

    const baseProps = {
      items: TABS,
      onSelect,
      renderIcon: (id: TabId, color: string) => (
        <Text testID={`icon-${id}`}>{color}</Text>
      ),
      bottomInset: 16,
      barBackgroundColor: '#0B2E59',
      barBorderColor: '#1E3A5F',
      activeContentColor: '#0B2E59',
      reduceMotion: false,
      unreadBadgeTabId: 'alerts' as TabId,
      unreadCount: 5,
    };

    const view = await render(
      <FloatingBottomNav<TabId> {...baseProps} activeId="home" />
    );

    expect(view.getByTestId('tab-alerts-unread-badge')).toBeTruthy();
    expect(view.getByText('5')).toBeTruthy();

    // Lay out each tab and re-fire an identical layout to exercise the no-op guard
    await fireEvent(view.getByTestId('tab-home'), 'layout', {
      nativeEvent: { layout: { x: 6, width: 100 } },
    });
    await fireEvent(view.getByTestId('tab-home'), 'layout', {
      nativeEvent: { layout: { x: 6, width: 100 } },
    });
    await fireEvent(view.getByTestId('tab-events'), 'layout', {
      nativeEvent: { layout: { x: 110, width: 100 } },
    });
    await fireEvent(view.getByTestId('tab-alerts'), 'layout', {
      nativeEvent: { layout: { x: 214, width: 100 } },
    });

    expect(view.getByTestId('tab-home-indicator')).toBeTruthy();

    // Switch active tab with motion enabled -> Animated.timing
    await view.rerender(
      <FloatingBottomNav<TabId>
        {...baseProps}
        activeId="events"
        unreadCount={120}
      />
    );
    expect(view.getByTestId('tab-events-indicator')).toBeTruthy();
    expect(view.getByText('99+')).toBeTruthy();
    expect(timingSpy).toHaveBeenCalled();

    // Resize active tab while motion enabled -> animated relayout branch
    await fireEvent(view.getByTestId('tab-events'), 'layout', {
      nativeEvent: { layout: { x: 112, width: 104 } },
    });

    // Press tab triggers onSelect
    await fireEvent.press(view.getByTestId('tab-alerts'));
    expect(onSelect).toHaveBeenCalledWith('alerts');

    // Switch with reduceMotion = true -> immediate setValue (no extra timing)
    timingSpy.mockClear();
    await view.rerender(
      <FloatingBottomNav<TabId>
        {...baseProps}
        activeId="alerts"
        reduceMotion
        unreadCount={0}
      />
    );
    expect(view.queryByTestId('tab-alerts-unread-badge')).toBeNull();
    expect(timingSpy).not.toHaveBeenCalled();

    // activeId = null clears indicator
    await view.rerender(
      <FloatingBottomNav<TabId> {...baseProps} activeId={null} />
    );
    expect(view.queryByTestId('tab-alerts-indicator')).toBeNull();
  });
});
