import { useCallback, useEffect, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { BootGate } from './src/components/BootGate';
import {
  initialWindowMetrics,
  SafeAreaProvider,
} from 'react-native-safe-area-context';
import { AuthIdentityScreen } from './src/screens/AuthIdentityScreen';
import { MyCcsHubScreen } from './src/screens/MyCcsHubScreen';
import { createExpoOfflineAttendanceStore } from './src/services/expoSqliteDriver';
import {
  AppPreferencesProvider,
  useAppPreferences,
} from './src/theme/appPreferences';
import {
  onQueryCacheHydrated,
  persistOptions,
  queryClient,
  setupReactNativeQueryManagers,
} from './src/lib/queryClient';

const offlineAttendanceStore = createExpoOfflineAttendanceStore();

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function ThemedStatusBar() {
  const { isDark } = useAppPreferences();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

export default function App() {
  const [cacheRestored, setCacheRestored] = useState(false);
  const [sessionSettled, setSessionSettled] = useState(false);

  useEffect(() => setupReactNativeQueryManagers(), []);

  const handleCacheRestored = useCallback(() => {
    onQueryCacheHydrated();
    setCacheRestored(true);
  }, []);
  // A corrupt or unreadable cache must not block launch; it degrades to a cold fetch.
  const handleCacheRestoreFailed = useCallback(() => {
    setCacheRestored(true);
  }, []);
  const handleSessionSettled = useCallback(() => {
    setSessionSettled(true);
  }, []);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      onSuccess={handleCacheRestored}
      onError={handleCacheRestoreFailed}
    >
      <AppPreferencesProvider>
        <BootGate cacheRestored={cacheRestored} sessionSettled={sessionSettled}>
          <AuthIdentityScreen
            onSessionRestoreSettled={handleSessionSettled}
            renderAuthenticated={({
              profile,
              busy,
              errorMessage,
              onSignOut,
              onUpdateFullName,
              onDeleteAccount,
            }) => (
              <MyCcsHubScreen
                profile={profile}
                busy={busy}
                errorMessage={errorMessage}
                onSignOut={onSignOut}
                onUpdateProfileName={onUpdateFullName}
                onDeleteAccount={onDeleteAccount}
                offlineAttendanceStore={offlineAttendanceStore}
              />
            )}
          />
          <ThemedStatusBar />
        </BootGate>
      </AppPreferencesProvider>
    </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
