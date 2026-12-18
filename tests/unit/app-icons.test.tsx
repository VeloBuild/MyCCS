import React from 'react';
import { render } from '@testing-library/react-native';
import * as AppIcons from '../../src/components/AppIcons';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';

describe('AppIcons', () => {
  it('renders every exported SVG icon with default and explicit props', async () => {
    const iconEntries = Object.entries(AppIcons).filter(
      ([name, value]) =>
        value !== null &&
        typeof value === 'object' &&
        (name.endsWith('Icon') || name.endsWith('Mark'))
    ) as unknown as Array<[string, React.ComponentType<AppIcons.IconProps>]>;

    expect(iconEntries.length).toBeGreaterThan(10);

    await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <>
          {iconEntries.map(([name, Icon]) => (
            <React.Fragment key={name}>
              <Icon />
              <Icon size={24} color="#0B2E59" strokeWidth={2} />
            </React.Fragment>
          ))}
        </>
      </AppPreferencesProvider>
    );
  });
});
