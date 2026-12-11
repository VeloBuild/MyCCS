import { installNativeCryptoShim } from '../../src/lib/cryptoShim';

jest.mock('expo-crypto', () => ({
  getRandomValues: jest.fn(),
  randomUUID: jest.fn(),
}));

describe('installNativeCryptoShim', () => {
  it('leaves web untouched', () => {
    const target: { crypto?: unknown } = {};
    installNativeCryptoShim('web', target);
    expect(target.crypto).toBeUndefined();
  });

  it('installs missing methods on native', () => {
    const target: { crypto?: Record<string, unknown> } = {};
    installNativeCryptoShim('android', target);
    expect(typeof target.crypto?.getRandomValues).toBe('function');
    expect(typeof target.crypto?.randomUUID).toBe('function');
  });

  it('preserves existing native functions', () => {
    const grv = jest.fn();
    const uuid = jest.fn();
    const target = { crypto: { getRandomValues: grv, randomUUID: uuid } };
    installNativeCryptoShim('ios', target);
    expect(target.crypto.getRandomValues).toBe(grv);
    expect(target.crypto.randomUUID).toBe(uuid);
  });
});
