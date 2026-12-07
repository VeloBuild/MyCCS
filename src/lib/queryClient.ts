import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient } from '@tanstack/query-persist-client-core';
import { defaultShouldDehydrateQuery, QueryClient } from '@tanstack/react-query';

export const QUERY_CACHE_STORAGE_KEY = 'MYCCS_QUERY_CACHE';
export const QUERY_CACHE_WIPED_AT_KEY = 'MYCCS_QUERY_CACHE_WIPED_AT';
export const QUERY_CACHE_OWNER_KEY = 'MYCCS_QUERY_CACHE_OWNER';
export const QUERY_CACHE_BUSTER = 'client-query-cache-v1';
export const QUERY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Sensitive or free-text PII query families remain in-memory only and must
// never be persisted to unencrypted AsyncStorage.
const SENSITIVE_QUERY_KEY_PREFIXES = new Set([
  'cert-keys',
  'membership-applications',
  'form-submission',
  'evaluation-submission',
  'evaluation-metrics',
]);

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

export function getQueryCacheGeneration(): number {
  return sessionCacheGeneration;
}

export function isClearingQueryCache(): boolean {
  return clearingPersistedCache;
}

// Monotonic generation barrier prevents a throttled or in-flight AsyncStorage
// write (or an overlapping startup restore/hydrate) from resurrecting a
// previous account's cache after sign-out.
let persistGeneration = 0;
let sessionCacheGeneration = 0;
let clearingPersistedCacheDepth = 0;
let clearingPersistedCache = false;
let clearingCache = false;
let clearFailed = false;
let activeCacheOwnerId: string | null = null;
let activeRestoreGeneration: number | null = null;
let activeRestorePromise: Promise<unknown> | null = null;
const payloadGeneration = new WeakMap<PersistedClient, number>();
let activeWriteGeneration = 0;

const guardedStorage = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: async (key: string, value: string) => {
    if (!value) {
      return;
    }
    const gen = activeWriteGeneration;
    if (gen !== persistGeneration || clearingPersistedCache) {
      return;
    }
    await AsyncStorage.setItem(key, value);
    if (gen !== persistGeneration || clearingPersistedCache) {
      await AsyncStorage.removeItem(key).catch(() => {
        clearFailed = true;
      });
      return;
    }
    try {
      await AsyncStorage.removeItem(QUERY_CACHE_WIPED_AT_KEY);
      if (gen === persistGeneration && !clearingPersistedCache) {
        clearFailed = false;
      } else {
        await AsyncStorage.removeItem(key).catch(() => {
          clearFailed = true;
        });
      }
    } catch {
      // Leave the wipe marker in place if removal fails so restore stays safe.
    }
  },
  removeItem: (key: string) => AsyncStorage.removeItem(key),
};

const basePersister = createAsyncStoragePersister({
  storage: guardedStorage,
  key: QUERY_CACHE_STORAGE_KEY,
  throttleTime: 1_000,
  serialize: (client: PersistedClient) => {
    const gen = payloadGeneration.get(client) ?? persistGeneration;
    if (gen !== persistGeneration) {
      return '';
    }
    activeWriteGeneration = gen;
    return JSON.stringify(client);
  },
  deserialize: safeDeserialize,
});

export const asyncStoragePersister = {
  persistClient: (client: PersistedClient) => {
    if (clearingCache || clearingPersistedCache) {
      return;
    }
    payloadGeneration.set(client, persistGeneration);
    return basePersister.persistClient(client);
  },
  restoreClient: async () => {
    const gen = persistGeneration;
    activeRestoreGeneration = gen;
    const run = (async () => {
      if (clearFailed) {
        try {
          await basePersister.removeClient();
          await AsyncStorage.removeItem(QUERY_CACHE_WIPED_AT_KEY).catch(
            () => undefined
          );
          clearFailed = false;
        } catch {
          // Leave clearFailed set so we never hydrate a stale account snapshot.
        }
        return undefined;
      }

      let wipedMarker: string | null;
      try {
        wipedMarker = await AsyncStorage.getItem(QUERY_CACHE_WIPED_AT_KEY);
      } catch {
        // Fail closed when the wipe marker cannot be verified.
        return undefined;
      }

      if (gen !== persistGeneration || clearFailed) {
        return undefined;
      }

      if (wipedMarker !== null) {
        try {
          await basePersister.removeClient();
          await AsyncStorage.removeItem(QUERY_CACHE_WIPED_AT_KEY).catch(
            () => undefined
          );
        } catch {
          clearFailed = true;
        }
        return undefined;
      }

      const restored = await basePersister.restoreClient();

      if (gen !== persistGeneration || clearFailed) {
        return undefined;
      }

      return restored;
    })();
    activeRestorePromise = run;
    try {
      return await run;
    } finally {
      if (activeRestorePromise === run) {
        activeRestorePromise = null;
      }
    }
  },
  removeClient: async () => {
    persistGeneration += 1;
    try {
      await basePersister.removeClient();
      await AsyncStorage.removeItem(QUERY_CACHE_WIPED_AT_KEY).catch(
        () => undefined
      );
      clearFailed = false;
    } catch (err) {
      clearFailed = true;
      throw err;
    }
  },
};

export function onQueryCacheHydrated(): void {
  if (
    activeRestoreGeneration !== null &&
    activeRestoreGeneration !== persistGeneration
  ) {
    clearingCache = true;
    try {
      queryClient.clear();
    } finally {
      clearingCache = false;
    }
  }
  activeRestoreGeneration = null;
}

export async function clearPersistedQueryCache(): Promise<void> {
  persistGeneration += 1;
  sessionCacheGeneration += 1;
  activeCacheOwnerId = null;
  clearingPersistedCacheDepth += 1;
  clearingPersistedCache = true;
  try {
    await queryClient.cancelQueries().catch(() => undefined);

    clearingCache = true;
    try {
      queryClient.clear();
    } finally {
      clearingCache = false;
    }

    // If a startup disk restore is currently in flight, wait for it to settle
    // and clear memory again so a late microtask hydration cannot repopulate it.
    if (activeRestorePromise) {
      await activeRestorePromise.catch(() => undefined);
      clearingCache = true;
      try {
        queryClient.clear();
      } finally {
        clearingCache = false;
      }
    }

    try {
      await basePersister.removeClient();
      await AsyncStorage.removeItem(QUERY_CACHE_WIPED_AT_KEY).catch(
        () => undefined
      );
      await AsyncStorage.removeItem(QUERY_CACHE_OWNER_KEY).catch(
        () => undefined
      );
      clearFailed = false;
    } catch {
      clearFailed = true;
      // Persist a wipe tombstone and overwrite fallback so a failed deletion
      // still rejects the stale snapshot across an app restart.
      await AsyncStorage.setItem(QUERY_CACHE_WIPED_AT_KEY, '1').catch(
        () => undefined
      );
      await AsyncStorage.setItem(QUERY_CACHE_STORAGE_KEY, '').catch(
        () => undefined
      );
      await AsyncStorage.removeItem(QUERY_CACHE_OWNER_KEY).catch(
        () => undefined
      );
    }

    // Scrub any in-flight setQueryData that raced while removeClient() was pending.
    clearingCache = true;
    try {
      queryClient.clear();
    } finally {
      clearingCache = false;
    }
  } finally {
    clearingPersistedCacheDepth = Math.max(0, clearingPersistedCacheDepth - 1);
    clearingPersistedCache = clearingPersistedCacheDepth > 0;
  }
}

export async function ensureQueryCacheForAccount(
  accountId: string | null | undefined,
  options?: { clearIfUnowned?: boolean }
): Promise<void> {
  if (!accountId) {
    return;
  }

  let currentOwner = activeCacheOwnerId;
  if (currentOwner === null) {
    try {
      currentOwner = await AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY);
    } catch {
      await clearPersistedQueryCache();
      activeCacheOwnerId = accountId;
      await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, accountId).catch(
        () => undefined
      );
      return;
    }
  }

  if (currentOwner !== null && currentOwner !== accountId) {
    await clearPersistedQueryCache();
  } else if (options?.clearIfUnowned && currentOwner === null) {
    const hasPersistedCache =
      (await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY).catch(
        () => 'unknown'
      )) !== null;
    const hasMemoryQueries = queryClient.getQueryCache().getAll().length > 0;
    if (
      hasMemoryQueries ||
      hasPersistedCache ||
      activeRestorePromise !== null
    ) {
      await clearPersistedQueryCache();
    }
  }

  activeCacheOwnerId = accountId;
  await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, accountId).catch(
    () => undefined
  );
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
