import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient } from '@tanstack/query-persist-client-core';
import { QueryClient } from '@tanstack/react-query';

export const QUERY_CACHE_STORAGE_KEY = 'MYCCS_QUERY_CACHE';
export const QUERY_CACHE_BUSTER = 'client-query-cache-v1';
export const QUERY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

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

export const asyncStoragePersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: QUERY_CACHE_STORAGE_KEY,
  throttleTime: 1_000,
  deserialize: safeDeserialize,
});

export const persistOptions = {
  persister: asyncStoragePersister,
  maxAge: QUERY_CACHE_MAX_AGE_MS,
  buster: QUERY_CACHE_BUSTER,
} as const;

export const queryClientPersistOptions = {
  queryClient,
  ...persistOptions,
} as const;
