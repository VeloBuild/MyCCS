import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient } from '@tanstack/query-persist-client-core';
import { defaultShouldDehydrateQuery, QueryClient } from '@tanstack/react-query';

export const QUERY_CACHE_STORAGE_KEY = 'MYCCS_QUERY_CACHE';
export const QUERY_CACHE_BUSTER = 'client-query-cache-v1';
export const QUERY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Decrypted GMetrix certification keys must never be persisted to unencrypted AsyncStorage.
const SENSITIVE_QUERY_KEY_PREFIXES = new Set(['cert-keys']);

// shortcut: corrupt persisted JSON degrades to a cold fetch; no repair attempted, replace when payload shapes grow
const safeDeserialize = (cachedString: string): PersistedClient => {
  try {
    return JSON.parse(cachedString) as PersistedClient;
  } catch {
    // Persister.restoreClient treats a falsy result as "nothing persisted".
    return undefined as unknown as PersistedClient;
  }
};

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: QUERY_CACHE_MAX_AGE_MS,
        retry: 2,
        refetchOnWindowFocus: true,
        networkMode: 'offlineFirst',
      },
    },
  });
}

// Module-level client so non-React callers (sign-out) can clear the cache imperatively.
export const queryClient = createAppQueryClient();

// Monotonic generation barrier prevents a throttled or in-flight AsyncStorage
// write from resurrecting the previous account's cache after sign-out removal.
let persistGeneration = 0;
let pendingPersistGeneration = 0;
let clearingCache = false;

const guardedStorage = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: async (key: string, value: string) => {
    const gen = pendingPersistGeneration;
    if (gen !== persistGeneration) {
      return;
    }
    await AsyncStorage.setItem(key, value);
    if (gen !== persistGeneration) {
      await AsyncStorage.removeItem(key).catch(() => undefined);
    }
  },
  removeItem: (key: string) => AsyncStorage.removeItem(key),
};

const basePersister = createAsyncStoragePersister({
  storage: guardedStorage,
  key: QUERY_CACHE_STORAGE_KEY,
  throttleTime: 1_000,
  deserialize: safeDeserialize,
});

export const asyncStoragePersister = {
  persistClient: (client: PersistedClient) => {
    if (clearingCache) {
      return;
    }
    pendingPersistGeneration = persistGeneration;
    return basePersister.persistClient(client);
  },
  restoreClient: () => basePersister.restoreClient(),
  removeClient: () => {
    persistGeneration += 1;
    return basePersister.removeClient();
  },
};

export function clearPersistedQueryCache(): Promise<void> {
  persistGeneration += 1;
  clearingCache = true;
  try {
    queryClient.clear();
  } finally {
    clearingCache = false;
  }
  return Promise.resolve(basePersister.removeClient()).catch(() => undefined);
}

export const persistOptions = {
  persister: asyncStoragePersister,
  maxAge: QUERY_CACHE_MAX_AGE_MS,
  buster: QUERY_CACHE_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (
      query: Parameters<typeof defaultShouldDehydrateQuery>[0]
    ) =>
      defaultShouldDehydrateQuery(query) &&
      !SENSITIVE_QUERY_KEY_PREFIXES.has(String(query.queryKey[0] ?? '')),
  },
} as const;

export const queryClientPersistOptions = {
  queryClient,
  ...persistOptions,
} as const;
