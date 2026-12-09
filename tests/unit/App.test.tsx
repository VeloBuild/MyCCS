import { createElement } from 'react';
import { render, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import App from '../../App';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve()),
}));

describe('<App />', () => {
  it('renders the institutional auth screen behind the animated splash', async () => {
    const tree = await render(createElement(App));
    await waitFor(() => {
      expect(tree.getByText('MyCCS Institutional Auth')).toBeTruthy();
    });
    expect(SplashScreen.preventAutoHideAsync).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });
  });
});
