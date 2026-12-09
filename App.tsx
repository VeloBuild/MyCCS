import { useCallback, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { BootGate } from './src/components/BootGate';
import { AuthIdentityScreen } from './src/screens/AuthIdentityScreen';
import { MyCcsHubScreen } from './src/screens/MyCcsHubScreen';
import { AppPreferencesProvider } from './src/theme/appPreferences';
import {
  onQueryCacheHydrated,
  persistOptions,
  queryClient,
} from './src/lib/queryClient';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function App() {
  const [cacheRestored, setCacheRestored] = useState(false);
  const [sessionSettled, setSessionSettled] = useState(false);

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
            }) => (
              <MyCcsHubScreen
                profile={profile}
                busy={busy}
                errorMessage={errorMessage}
                onSignOut={onSignOut}
                onUpdateProfileName={onUpdateFullName}
              />
            )}
          />
          <StatusBar style="light" />
        </BootGate>
      </AppPreferencesProvider>
    </PersistQueryClientProvider>
  );
}
