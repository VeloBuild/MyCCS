import { gcm } from '@noble/ciphers/aes';
import { getRandomValues } from 'expo-crypto';

/**
 * Application-level encryption for student names persisted in the offline
 * SQLite cache (RA 10173). AES-256-GCM; the key lives only in the device
 * keystore (expo-secure-store), never in the database.
 */
export interface NameCipher {
  /** Loads (or creates) the key. Awaited by the store before any DB access. */
  prepare(): Promise<void>;
  encrypt(plain: string): string;
  decrypt(stored: string): string;
  /**
   * Non-throwing decrypt for read paths. Returns null when the value is
   * encrypted but cannot be authenticated (keystore key lost/rotated, or a
   * corrupted row), so one bad row never bricks listing or flushing.
   */
  tryDecrypt?(stored: string): string | null;
}

/** Shown in place of a name that can no longer be decrypted (key loss). */
export const NAME_UNAVAILABLE_PLACEHOLDER = '[name unavailable]';

const PREFIX = 'enc:v1:';
const KEY_STORE_NAME = 'myccs_offline_name_key_v1';
const NONCE_BYTES = 12;
const KEY_BYTES = 32;

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin);
}

function fromBase64(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export interface KeyStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
}

export function createNameCipher(
  storage: KeyStorage,
  randomBytes: (n: number) => Uint8Array = (n) =>
    getRandomValues(new Uint8Array(n))
): NameCipher {
  let key: Uint8Array | null = null;
  let loading: Promise<void> | null = null;

  const load = async (): Promise<void> => {
    const existing = await storage.getItemAsync(KEY_STORE_NAME);
    if (existing) {
      const bytes = fromBase64(existing);
      if (bytes.length === KEY_BYTES) {
        key = bytes;
        return;
      }
    }
    const fresh = randomBytes(KEY_BYTES);
    await storage.setItemAsync(KEY_STORE_NAME, toBase64(fresh));
    key = fresh;
  };

  const requireKey = (): Uint8Array => {
    if (!key) {
      throw new Error('Offline name cipher used before prepare().');
    }
    return key;
  };

  const decryptStrict = (stored: string): string => {
    if (!stored.startsWith(PREFIX)) {
      return stored;
    }
    const packed = fromBase64(stored.slice(PREFIX.length));
    const nonce = packed.slice(0, NONCE_BYTES);
    const ct = packed.slice(NONCE_BYTES);
    return new TextDecoder().decode(gcm(requireKey(), nonce).decrypt(ct));
  };

  return {
    prepare() {
      if (!loading) {
        loading = load().catch((err) => {
          loading = null;
          throw err;
        });
      }
      return loading;
    },
    encrypt(plain) {
      const nonce = randomBytes(NONCE_BYTES);
      const ct = gcm(requireKey(), nonce).encrypt(
        new TextEncoder().encode(plain)
      );
      const packed = new Uint8Array(nonce.length + ct.length);
      packed.set(nonce, 0);
      packed.set(ct, nonce.length);
      return `${PREFIX}${toBase64(packed)}`;
    },
    decrypt: decryptStrict,
    tryDecrypt(stored) {
      // Calling before prepare() is a programming error, not key loss: rethrow.
      requireKey();
      try {
        return decryptStrict(stored);
      } catch {
        return null;
      }
    },
  };
}
