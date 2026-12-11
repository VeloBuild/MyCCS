import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import {
  AppPreferencesProvider,
  CCS_CREST_DARK_COLORS,
  getM3ColorScheme,
  getThemeColors,
} from '../../src/theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_MONO_FONT,
  CCS_CREST_SHADOWS,
  M3_ELEVATION,
  M3_MOTION,
  M3_SHAPE,
  M3_SIZES,
  M3_STATE_LAYERS,
  M3_TYPOGRAPHY,
} from '../../src/theme/ccsCrest';
import {
  M3Button,
  M3Card,
  M3Chip,
  SearchField,
  SegmentedControl,
  StatStripCard,
} from '../../src/components/UiPrimitives';
import {
  BadgePopView,
  ErrorShakeView,
  FadeSlideView,
} from '../../src/components/MotionPrimitives';

describe('Material Design 3 (M3) design system adoption', () => {
  it('preserves CCS Crest light, dark, and high-contrast color themes in M3 color roles', () => {
    const lightM3 = getM3ColorScheme(getThemeColors(false, false), false);
    expect(lightM3.primary).toBe(CCS_CREST_COLORS.crestNavy);
    expect(lightM3.secondary).toBe(CCS_CREST_COLORS.circuitBlue);
    expect(lightM3.tertiary).toBe(CCS_CREST_COLORS.laurelGold);
    expect(lightM3.error).toBe(CCS_CREST_COLORS.absentCrimson);
    expect(lightM3.surface).toBe(CCS_CREST_COLORS.crestCanvas);
    expect(lightM3.surfaceContainerLowest).toBe(CCS_CREST_COLORS.paperWhite);
    expect(lightM3.surfaceContainerHigh).toBe(CCS_CREST_COLORS.slateWell);
    expect(lightM3.surfaceContainerHighest).toBe(CCS_CREST_COLORS.studioBlue);
    expect(lightM3.onSurface).toBe(CCS_CREST_COLORS.inkPrimary);

    const darkM3 = getM3ColorScheme(getThemeColors(true, false), true);
    expect(darkM3.primary).toBe(CCS_CREST_DARK_COLORS.circuitBlue);
    expect(darkM3.primaryContainer).toBe(CCS_CREST_DARK_COLORS.crestNavy);
    expect(darkM3.secondary).toBe(CCS_CREST_DARK_COLORS.shieldCyan);
    expect(darkM3.tertiary).toBe(CCS_CREST_DARK_COLORS.laurelGold);
    expect(darkM3.surface).toBe(CCS_CREST_DARK_COLORS.crestCanvas);
    expect(darkM3.onSurface).toBe(CCS_CREST_DARK_COLORS.inkPrimary);

    const hcLightM3 = getM3ColorScheme(getThemeColors(false, true), false);
    expect(hcLightM3.surface).toBe('#FFFFFF');
    expect(hcLightM3.onSurface).toBe('#000000');
  });

  it('defines official M3 shape, elevation, state-layer, motion, and typography tokens', () => {
    expect(M3_SHAPE).toEqual({
      none: 0,
      extraSmall: 4,
      small: 8,
      medium: 12,
      large: 16,
      extraLarge: 28,
      full: 9999,
    });
    expect(M3_SIZES.navBarHeight).toBe(80);
    expect(M3_SIZES.navIndicatorWidth).toBe(64);
    expect(M3_SIZES.navIndicatorHeight).toBe(32);
    expect(M3_SIZES.searchBarHeight).toBe(56);
    expect(M3_STATE_LAYERS.pressed).toBe(0.1);
    expect(M3_STATE_LAYERS.disabledContent).toBe(0.38);
    expect(M3_ELEVATION.level0).toBeDefined();
    expect(M3_ELEVATION.level1).toEqual(M3_ELEVATION.level0);
    expect(M3_ELEVATION.level2).toEqual(M3_ELEVATION.level0);
    expect(CCS_CREST_SHADOWS.card).toEqual(M3_ELEVATION.level0);
    expect(CCS_CREST_SHADOWS.primaryButton).toEqual(M3_ELEVATION.level0);
    expect(CCS_CREST_SHADOWS.bottomNav).toEqual(M3_ELEVATION.level0);
    expect(M3_ELEVATION.level3).toBeDefined();
    expect(M3_MOTION.duration.medium1).toBe(250);
    expect(typeof M3_MOTION.easing.standard).toBe('function');
    expect(M3_TYPOGRAPHY.bodyLarge.fontSize).toBe(16);
    expect(M3_TYPOGRAPHY.labelMedium.fontSize).toBe(12);
    expect(M3_TYPOGRAPHY.dataMono.fontFamily).toBe(CCS_CREST_MONO_FONT);
  });

  it('renders M3Button variants with accessibility state and press handling', async () => {
    const onPress = jest.fn();
    const { getByTestId } = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <M3Button
          label="Register"
          variant="filled"
          onPress={onPress}
          testID="m3-btn-filled"
        />
        <M3Button
          label="Details"
          variant="tonal"
          disabled
          testID="m3-btn-disabled"
        />
      </AppPreferencesProvider>
    );

    await fireEvent.press(getByTestId('m3-btn-filled'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(getByTestId('m3-btn-disabled').props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
  });

  it('renders M3Card, M3Chip, SearchField, SegmentedControl, and StatStripCard', async () => {
    const onChipPress = jest.fn();
    const onSearchChange = jest.fn();
    const onSegmentChange = jest.fn();
    const { getByTestId, getByText } = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'dark' }}>
        <M3Card variant="outlined" testID="m3-card">
          <Text>Card Body</Text>
        </M3Card>
        <M3Chip
          label="Upcoming"
          selected
          onPress={onChipPress}
          testID="m3-chip"
        />
        <SearchField
          value="CCS"
          onChangeText={onSearchChange}
          placeholder="Search events"
          testID="m3-search"
        />
        <SegmentedControl
          options={[
            { id: 'all', label: 'All', testID: 'seg-all' },
            { id: 'mine', label: 'Mine', testID: 'seg-mine' },
          ]}
          value="all"
          onChange={onSegmentChange}
        />
        <StatStripCard
          items={[
            { value: 4, label: 'Events', testID: 'stat-events' },
            { value: 2, label: 'Orgs', testID: 'stat-orgs' },
          ]}
        />
      </AppPreferencesProvider>
    );

    expect(getByText('Card Body')).toBeTruthy();
    await fireEvent.press(getByTestId('m3-chip'));
    expect(onChipPress).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByTestId('seg-mine'));
    expect(onSegmentChange).toHaveBeenCalledWith('mine');
    expect(getByTestId('stat-events')).toBeTruthy();
    expect(getByTestId('m3-search')).toBeTruthy();
  });

  it('exercises remaining M3Button/M3Card/M3Chip/SearchField variants and MotionPrimitives branches', async () => {
    const onClear = jest.fn();
    const { getByTestId, rerender } = await render(
      <AppPreferencesProvider
        initialPreferences={{ themeMode: 'light', reduceMotion: false }}
      >
        <M3Button label="Outlined" variant="outlined" onPress={() => {}} testID="btn-out" />
        <M3Button label="Text" variant="text" onPress={() => {}} testID="btn-txt" />
        <M3Button label="Elevated" variant="elevated" loading onPress={() => {}} testID="btn-err" />
        <M3Card variant="elevated" testID="card-el">
          <Text>Elevated</Text>
        </M3Card>
        <M3Card variant="filled" testID="card-fill">
          <Text>Filled</Text>
        </M3Card>
        <M3Chip label="Inactive" selected={false} disabled testID="chip-off" />
        <SearchField
          value="abc"
          onChangeText={onClear}
          placeholder="Search"
          testID="search-clearable"
        />
        <FadeSlideView>
          <Text>FadeSlide</Text>
        </FadeSlideView>
        <BadgePopView pulseKey={1} testID="badge-pop">
          <Text>1</Text>
        </BadgePopView>
        <ErrorShakeView triggerKey="err-1">
          <Text>ErrorShake</Text>
        </ErrorShakeView>
      </AppPreferencesProvider>
    );

    expect(getByTestId('btn-err').props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });
    expect(getByTestId('card-el')).toBeTruthy();
    expect(getByTestId('card-fill')).toBeTruthy();
    expect(getByTestId('chip-off')).toBeTruthy();
    expect(getByTestId('badge-pop')).toBeTruthy();

    await rerender(
      <AppPreferencesProvider
        initialPreferences={{ themeMode: 'dark', reduceMotion: true }}
      >
        <FadeSlideView>
          <Text>FadeSlideReduced</Text>
        </FadeSlideView>
        <BadgePopView pulseKey={2} testID="badge-pop">
          <Text>2</Text>
        </BadgePopView>
        <ErrorShakeView triggerKey="err-2">
          <Text>ErrorShakeReduced</Text>
        </ErrorShakeView>
        <ErrorShakeView triggerKey={null}>
          <Text>ErrorShakeIdle</Text>
        </ErrorShakeView>
      </AppPreferencesProvider>
    );

    expect(getByTestId('badge-pop')).toBeTruthy();
  });
});
