import { StatusBar } from 'expo-status-bar';
import { AuthIdentityScreen } from './src/screens/AuthIdentityScreen';
import { MyCcsHubScreen } from './src/screens/MyCcsHubScreen';
import { AppPreferencesProvider } from './src/theme/appPreferences';

export default function App() {
  return (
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
  );
}
