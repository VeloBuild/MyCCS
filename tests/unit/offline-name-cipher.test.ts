import { createNameCipher, type KeyStorage } from '../../src/services/offlineNameCipher';

jest.mock('expo-crypto', () => ({
  getRandomValues: (a: Uint8Array) => {
    for (let i = 0; i < a.length; i += 1) {
      a[i] = (i * 7 + 13) % 256;
    }
    return a;
  },
}));

function memoryStorage(): KeyStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => {
      data.set(k, v);
    },
  };
}

let counter = 0;
const rnd = (n: number) => {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    out[i] = (counter * 31 + i * 17 + 5) % 256;
  }
  counter += 1;
  return out;
};

describe('createNameCipher', () => {
  it('round-trips, never stores plaintext, and uses a fresh nonce each time', async () => {
    const cipher = createNameCipher(memoryStorage(), rnd);
    await cipher.prepare();
    const a = cipher.encrypt('Juan Dela Cruz');
    const b = cipher.encrypt('Juan Dela Cruz');
    expect(a.startsWith('enc:v1:')).toBe(true);
    expect(a).not.toContain('Juan');
    expect(a).not.toBe(b);
    expect(cipher.decrypt(a)).toBe('Juan Dela Cruz');
  });

  it('persists the key so a new cipher can decrypt earlier data', async () => {
    const storage = memoryStorage();
    const first = createNameCipher(storage, rnd);
    await first.prepare();
    const sealed = first.encrypt('Maria Clara');
    const second = createNameCipher(storage, rnd);
    await second.prepare();
    expect(second.decrypt(sealed)).toBe('Maria Clara');
  });

  it('passes legacy plaintext through and rejects tampered ciphertext', async () => {
    const cipher = createNameCipher(memoryStorage(), rnd);
    await cipher.prepare();
    expect(cipher.decrypt('Plain Name')).toBe('Plain Name');
    const sealed = cipher.encrypt('Pedro');
    const tampered = `${sealed.slice(0, -4)}AAAA`;
    expect(() => cipher.decrypt(tampered)).toThrow();
  });

  it('refuses use before prepare()', () => {
    const cipher = createNameCipher(memoryStorage(), rnd);
    expect(() => cipher.encrypt('x')).toThrow(/before prepare/);
  });
});
