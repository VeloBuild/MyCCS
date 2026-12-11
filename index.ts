import { registerRootComponent } from 'expo';
import { getRandomValues, randomUUID } from 'expo-crypto';

import App from './App';

// Hermes has no global WebCrypto; offline scans need a CSPRNG for client_scan_id UUIDs.
const g = globalThis as unknown as { crypto?: Record<string, unknown> };
if (!g.crypto) {
  g.crypto = {};
}
if (typeof g.crypto.getRandomValues !== 'function') {
  g.crypto.getRandomValues = getRandomValues;
}
if (typeof g.crypto.randomUUID !== 'function') {
  g.crypto.randomUUID = randomUUID;
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
