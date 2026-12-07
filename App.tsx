import { StatusBar } from 'expo-status-bar';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { AuthIdentityScreen } from './src/screens/AuthIdentityScreen';
import { MyCcsHubScreen } from './src/screens/MyCcsHubScreen';
import { AppPreferencesProvider } from './src/theme/appPreferences';
import {
  onQueryCacheHydrated,
  persistOptions,
  queryClient,
} from './src/lib/queryClient';

export default function App() {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      onSuccess={onQueryCacheHydrated}
    >
      <AppPreferencesProvider>
      <AuthIdentityScreen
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
      </AppPreferencesProvider>
    </PersistQueryClientProvider>
  );
}
