import { getRandomValues, randomUUID } from 'expo-crypto';

type CryptoHolder = { crypto?: Record<string, unknown> };

/**
 * Hermes has no global WebCrypto; offline scans need a CSPRNG for client_scan_id
 * UUIDs. Native only: on web, expo-crypto delegates back to globalThis.crypto
 * (installing it there would recurse). Existing functions are preserved.
 */
export function installNativeCryptoShim(
  platformOs: string,
  target: object = globalThis
): void {
  if (platformOs === 'web') {
    return;
  }
  const g = target as CryptoHolder;
  if (!g.crypto) {
    g.crypto = {};
  }
  if (typeof g.crypto.getRandomValues !== 'function') {
    g.crypto.getRandomValues = getRandomValues;
  }
  if (typeof g.crypto.randomUUID !== 'function') {
    g.crypto.randomUUID = randomUUID;
  }
}
