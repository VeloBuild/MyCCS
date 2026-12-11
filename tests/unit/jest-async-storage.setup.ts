if (typeof globalThis.FormData === 'function') {
  const nativeProto = globalThis.FormData.prototype;
  for (const method of ['append', 'set'] as const) {
    const nativeFn = nativeProto[method];
    if (typeof nativeFn === 'function') {
      Object.defineProperty(nativeProto, method, {
        get: () => nativeFn,
        set: () => {},
        configurable: true,
      });
    }
  }
}

// SafeAreaProvider renders nothing until native insets arrive; use the
// library's official Jest mock so App-level renders get synchronous metrics.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: async (key: string) => store.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: async (key: string) => {
        store.delete(key);
      },
      clear: async () => {
        store.clear();
      },
    },
  };
});
