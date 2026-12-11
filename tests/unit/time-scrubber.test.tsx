import { fireEvent, render } from '@testing-library/react-native';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';
import { TimeScrubber, TimeScrubberSheet } from '../../src/components/TimeScrubber';

describe('TimeScrubber & TimeScrubberSheet', () => {
  it('renders initial time and steps by 15 minutes with decrement/increment buttons', async () => {
    const onChange = jest.fn();
    const { getByTestId } = await render(
      <AppPreferencesProvider initialPreferences={{ reduceMotion: true }}>
        <TimeScrubber start={570} step={15} format="12h" onChange={onChange} />
      </AppPreferencesProvider>
    );

    expect(getByTestId('time-scrubber-ruler').props.accessibilityValue).toEqual(
      expect.objectContaining({ now: 570, text: '9:30 AM' })
    );

    await fireEvent.press(getByTestId('time-scrubber-increment'));
    expect(onChange).toHaveBeenCalledWith(585);
    expect(getByTestId('time-scrubber-ruler').props.accessibilityValue).toEqual(
      expect.objectContaining({ now: 585, text: '9:45 AM' })
    );

    await fireEvent.press(getByTestId('time-scrubber-decrement'));
    expect(onChange).toHaveBeenCalledWith(570);
  });

  it('presents iPhone HIG sheet, confirms updated time via Done, and dismisses via Cancel', async () => {
    const onConfirm = jest.fn();
    const onDismiss = jest.fn();
    const { getByTestId } = await render(
      <AppPreferencesProvider
        initialPreferences={{ themeMode: 'dark', reduceMotion: true }}
      >
        <TimeScrubberSheet
          visible
          title="Start Time"
          initialMinutes={540}
          step={15}
          onConfirm={onConfirm}
          onDismiss={onDismiss}
        />
      </AppPreferencesProvider>
    );

    expect(getByTestId('time-scrubber-sheet')).toBeTruthy();
    expect(getByTestId('time-scrubber-sheet-drag-handle')).toBeTruthy();

    await fireEvent.press(getByTestId('time-scrubber-sheet-scrubber-increment'));
    await fireEvent.press(getByTestId('time-scrubber-sheet-done'));
    expect(onConfirm).toHaveBeenCalledWith(555);

    await fireEvent.press(getByTestId('time-scrubber-sheet-cancel'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('unmounts cleanly after visible transitions from true to false', async () => {
    const { queryByTestId, rerender } = await render(
      <AppPreferencesProvider initialPreferences={{ reduceMotion: true }}>
        <TimeScrubberSheet
          visible
          title="End Time"
          initialMinutes={600}
          onConfirm={jest.fn()}
          onDismiss={jest.fn()}
        />
      </AppPreferencesProvider>
    );

    expect(queryByTestId('time-scrubber-sheet')).toBeTruthy();

    await rerender(
      <AppPreferencesProvider initialPreferences={{ reduceMotion: true }}>
        <TimeScrubberSheet
          visible={false}
          title="End Time"
          initialMinutes={600}
          onConfirm={jest.fn()}
          onDismiss={jest.fn()}
        />
      </AppPreferencesProvider>
    );

    expect(queryByTestId('time-scrubber-sheet')).toBeNull();
  });
});
