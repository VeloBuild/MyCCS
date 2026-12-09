import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAppPreferences } from '../theme/appPreferences';
import { CcsCrestMark } from './AppIcons';

export const BOOT_LOADING_LABEL = 'Loading MyCCS';

/**
 * Initial-loading state shown while session restore is pending, in place of the sign-in form.
 */
export function BootLoadingView() {
  const { colors } = useAppPreferences();

  return (
    <View
      style={[styles.container, { backgroundColor: colors.crestCanvas }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={BOOT_LOADING_LABEL}
      accessibilityLiveRegion="polite"
      testID="boot-loading-view"
    >
      <CcsCrestMark size={64} variant="solid" />
      <ActivityIndicator
        style={styles.indicator}
        color={colors.crestNavy}
        importantForAccessibility="no"
      />
      <Text
        style={[styles.label, { color: colors.inkPrimary }]}
        importantForAccessibility="no"
      >
        {BOOT_LOADING_LABEL}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 16,
  },
  indicator: {
    marginTop: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
});
