import { createElement } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { RollingCounter } from '../../src/components/RollingCounter';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';

function renderCounter(props: Parameters<typeof RollingCounter>[0]) {
  return render(
    createElement(
      AppPreferencesProvider,
      null,
      createElement(RollingCounter, props)
    )
  );
}

describe('RollingCounter (mobile)', () => {
  it('increments, decrements, and clamps within [min, max]', async () => {
    const onChange = jest.fn();
    const screen = await renderCounter({
      start: 9,
      min: 8,
      max: 11,
      step: 1,
      label: 'Grace minutes',
      onChange,
      testID: 'grace-counter',
    });

    const valueNode = screen.getByTestId('grace-counter-value');
    expect(valueNode.props.accessibilityValue).toEqual({
      min: 8,
      max: 11,
      now: 9,
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('grace-counter-plus'));
    });
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(screen.getByTestId('grace-counter-value').props.accessibilityValue.now).toBe(10);

    await act(async () => {
      fireEvent.press(screen.getByTestId('grace-counter-plus'));
      fireEvent.press(screen.getByTestId('grace-counter-plus'));
    });
    expect(screen.getByTestId('grace-counter-value').props.accessibilityValue.now).toBe(11);

    await act(async () => {
      fireEvent.press(screen.getByTestId('grace-counter-minus'));
      fireEvent.press(screen.getByTestId('grace-counter-minus'));
      fireEvent.press(screen.getByTestId('grace-counter-minus'));
      fireEvent.press(screen.getByTestId('grace-counter-minus'));
    });
    expect(screen.getByTestId('grace-counter-value').props.accessibilityValue.now).toBe(8);
  });

  it('supports VoiceOver adjustable increment/decrement accessibility actions', async () => {
    const onChange = jest.fn();
    const screen = await renderCounter({
      start: 30,
      min: 0,
      max: 720,
      step: 5,
      label: 'Auto-checkout minutes',
      onChange,
      testID: 'checkout-counter',
    });

    const valueNode = screen.getByTestId('checkout-counter-value');
    await act(async () => {
      fireEvent(valueNode, 'accessibilityAction', {
        nativeEvent: { actionName: 'increment' },
      });
    });
    expect(onChange).toHaveBeenLastCalledWith(35);

    await act(async () => {
      fireEvent(valueNode, 'accessibilityAction', {
        nativeEvent: { actionName: 'decrement' },
      });
    });
    expect(onChange).toHaveBeenLastCalledWith(30);
  });
});
