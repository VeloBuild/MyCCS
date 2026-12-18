import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient } from '@tanstack/query-persist-client-core';
import {
  defaultShouldDehydrateQuery,
  focusManager,
  onlineManager,
  QueryClient,
} from '@tanstack/react-query';

export const QUERY_CACHE_STORAGE_KEY = 'MYCCS_QUERY_CACHE';
export const QUERY_CACHE_WIPED_AT_KEY = 'MYCCS_QUERY_CACHE_WIPED_AT';
export const QUERY_CACHE_OWNER_KEY = 'MYCCS_QUERY_CACHE_OWNER';
// v2: persistence switched from a deny-list to an allow-list; drop v1 snapshots.
export const QUERY_CACHE_BUSTER = 'client-query-cache-v2';
export const QUERY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Decrypted GMetrix keys must not linger in the JS heap for the 24h default.
export const SENSITIVE_QUERY_GC_TIME_MS = 60_000;

// Explicit allow-list of non-sensitive query families that may be persisted to
// unencrypted AsyncStorage. Anything not listed (cert-keys, notifications,
// membership-applications, form-submission, evaluation-submission/metrics, any
// future family) stays in memory only; new families are private by default.
export const PERSISTABLE_QUERY_KEY_PREFIXES: ReadonlySet<string> = new Set([
  'dept-info',
  'hub-snapshot',
  'org-posts',
  'events',
  'certifications',
  'membership-form',
  'evaluation-form',
]);

export function isPersistableQueryKey(queryKey: readonly unknown[]): boolean {
  return PERSISTABLE_QUERY_KEY_PREFIXES.has(String(queryKey[0] ?? ''));
}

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

/**
 * Wires TanStack Query's focus/online managers to React Native (AppState and
 * expo-network). Each native lookup is guarded so Jest/Node/web environments
 * without those modules degrade to the defaults instead of throwing.
 * Returns a cleanup function.
 */
export function setupReactNativeQueryManagers(): () => void {
  const cleanups: Array<() => void> = [];

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppState } = require('react-native') as typeof import('react-native');
    if (AppState && typeof AppState.addEventListener === 'function') {
      const subscription = AppState.addEventListener('change', (status) => {
        focusManager.setFocused(status === 'active');
      });
      focusManager.setFocused(AppState.currentState === 'active');
      cleanups.push(() => subscription.remove());
    }
  } catch {
    // Not a React Native runtime; keep default focus handling.
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Network = require('expo-network') as typeof import('expo-network');
    if (typeof Network.addNetworkStateListener === 'function') {
      const toOnline = (state: {
        isConnected?: boolean;
        isInternetReachable?: boolean;
      }): boolean =>
        state.isConnected !== false && state.isInternetReachable !== false;
      const subscription = Network.addNetworkStateListener((state) => {
        onlineManager.setOnline(toOnline(state));
      });
      cleanups.push(() => subscription.remove());
      void Network.getNetworkStateAsync()
        .then((state) => onlineManager.setOnline(toOnline(state)))
        .catch(() => undefined);
    }
  } catch {
    // expo-network unavailable; TanStack assumes online.
  }

  return () => {
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        // ignore
      }
    }
  };
}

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
let accountTransitionSeq = 0;
let accountTransitionQueue: Promise<unknown> = Promise.resolve();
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
  accountTransitionSeq += 1;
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
  options?: {
    clearIfUnowned?: boolean;
    isStillCurrent?: () => boolean | Promise<boolean>;
  }
): Promise<boolean> {
  if (!accountId) {
    return false;
  }

  const seq = ++accountTransitionSeq;

  const run = async (): Promise<boolean> => {
    const isSeqCurrent = (expectedSeq: number): boolean =>
      accountTransitionSeq === expectedSeq && !clearingPersistedCache;

    const verifyCurrentAccount = async (expectedSeq: number): Promise<boolean> => {
      if (!isSeqCurrent(expectedSeq)) {
        return false;
      }
      if (options?.isStillCurrent) {
        try {
          if (!(await options.isStillCurrent())) {
            return false;
          }
        } catch {
          return false;
        }
      }
      return isSeqCurrent(expectedSeq);
    };

    if (!isSeqCurrent(seq)) {
      return false;
    }

    let currentOwner = activeCacheOwnerId;
    let ownerReadFailed = false;
    if (currentOwner === null) {
      try {
        currentOwner = await AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY);
      } catch {
        ownerReadFailed = true;
      }
    }

    if (!isSeqCurrent(seq)) {
      return false;
    }

    let needsClear =
      ownerReadFailed || (currentOwner !== null && currentOwner !== accountId);
    if (!needsClear && options?.clearIfUnowned && currentOwner === null) {
      const hasPersistedCache =
        (await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY).catch(
          () => 'unknown'
        )) !== null;
      if (!isSeqCurrent(seq)) {
        return false;
      }
      const hasMemoryQueries = queryClient.getQueryCache().getAll().length > 0;
      needsClear =
        hasMemoryQueries ||
        hasPersistedCache ||
        activeRestorePromise !== null;
    }

    // Verify the session is still current once immediately before any cache
    // wipe or ownership write, then recheck this call's own sequence before
    // advancing into clear/write so a newer transition cannot be adopted.
    if (!(await verifyCurrentAccount(seq)) || !isSeqCurrent(seq)) {
      return false;
    }

    let commitSeq = seq;
    if (needsClear) {
      commitSeq = seq + 1;
      await clearPersistedQueryCache();
      if (!isSeqCurrent(commitSeq)) {
        return false;
      }
    }

    activeCacheOwnerId = accountId;
    await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, accountId).catch(
      () => undefined
    );
    if (!isSeqCurrent(commitSeq)) {
      if (activeCacheOwnerId === null) {
        await AsyncStorage.removeItem(QUERY_CACHE_OWNER_KEY).catch(
          () => undefined
        );
      }
      return false;
    }
    return true;
  };

  const resultPromise = accountTransitionQueue.then(run, run);
  accountTransitionQueue = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}

export const persistOptions = {
  persister: asyncStoragePersister,
  maxAge: QUERY_CACHE_MAX_AGE_MS,
  buster: QUERY_CACHE_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (
      query: Parameters<typeof defaultShouldDehydrateQuery>[0]
    ) =>
      defaultShouldDehydrateQuery(query) && isPersistableQueryKey(query.queryKey),
  },
} as const;

export const queryClientPersistOptions = {
  queryClient,
  ...persistOptions,
} as const;
