import { Platform } from 'react-native';
import { registerRootComponent } from 'expo';

import App from './App';
import { installNativeCryptoShim } from './src/lib/cryptoShim';

installNativeCryptoShim(Platform.OS);

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
