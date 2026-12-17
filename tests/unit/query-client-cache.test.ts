import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/query-persist-client-core';
import { QueryClient } from '@tanstack/react-query';

import {
  QUERY_CACHE_OWNER_KEY,
  QUERY_CACHE_STORAGE_KEY,
  QUERY_CACHE_WIPED_AT_KEY,
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_MAX_AGE_MS,
  SENSITIVE_QUERY_GC_TIME_MS,
  asyncStoragePersister,
  clearPersistedQueryCache,
  createAppQueryClient,
  ensureQueryCacheForAccount,
  isPersistableQueryKey,
  persistOptions,
  queryClient,
  setupReactNativeQueryManagers,
} from '../../src/lib/queryClient';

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

const QUERY_KEY = ['dept-info'] as const;

// Queries hold a live gcTime timer (24h); untracked clients keep jest alive forever.
const trackedClients: QueryClient[] = [];

function trackedClient(): QueryClient {
  const client = createAppQueryClient();
  trackedClients.push(client);
  return client;
}

async function seedPersistedCache(): Promise<QueryClient> {
  const source = trackedClient();
  source.setQueryData(QUERY_KEY, { title: 'CCS Department' });
  await persistQueryClientSave({
    queryClient: source,
    persister: asyncStoragePersister,
    buster: QUERY_CACHE_BUSTER,
  });
  return source;
}

describe('client query cache persistence', () => {
  afterEach(async () => {
    jest.restoreAllMocks();
    queryClient.clear();
    trackedClients.forEach((client) => client.clear());
    trackedClients.length = 0;
    await AsyncStorage.clear();
  });

  it('rehydrates a persisted payload into a fresh client', async () => {
    await seedPersistedCache();

    const restored = trackedClient();
    await persistQueryClientRestore({
      queryClient: restored,
      persister: asyncStoragePersister,
      maxAge: QUERY_CACHE_MAX_AGE_MS,
      buster: QUERY_CACHE_BUSTER,
    });

    expect(restored.getQueryData(QUERY_KEY)).toEqual({
      title: 'CCS Department',
    });
  });

  it('discards the persisted cache when the buster does not match', async () => {
    await seedPersistedCache();

    const restored = trackedClient();
    await persistQueryClientRestore({
      queryClient: restored,
      persister: asyncStoragePersister,
      maxAge: QUERY_CACHE_MAX_AGE_MS,
      buster: 'client-query-cache-v999',
    });

    expect(restored.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)).resolves.toBeNull();
  });

  it('discards the persisted cache when older than the retention window', async () => {
    await seedPersistedCache();

    const restored = trackedClient();
    await persistQueryClientRestore({
      queryClient: restored,
      persister: asyncStoragePersister,
      maxAge: -1,
      buster: QUERY_CACHE_BUSTER,
    });

    expect(restored.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)).resolves.toBeNull();
  });

  it('degrades a corrupt persisted payload to a cold fetch without throwing', async () => {
    await AsyncStorage.setItem(QUERY_CACHE_STORAGE_KEY, '{not-valid-json');

    const restored = trackedClient();
    await expect(
      persistQueryClientRestore({
        queryClient: restored,
        persister: asyncStoragePersister,
        maxAge: QUERY_CACHE_MAX_AGE_MS,
        buster: QUERY_CACHE_BUSTER,
      }),
    ).resolves.toBeUndefined();

    expect(restored.getQueryData(QUERY_KEY)).toBeUndefined();
  });

  it('keeps the SWR defaults needed for cached-first rendering', () => {
    const client = trackedClient();
    const defaults = client.getDefaultOptions().queries;

    expect(defaults?.networkMode).toBe('offlineFirst');
    expect(defaults?.retry).toBe(2);
  });

  it('excludes decrypted cert-keys queries from unencrypted AsyncStorage persistence', async () => {
    const source = trackedClient();
    source.setQueryData(QUERY_KEY, { title: 'CCS Department' });
    source.setQueryData(['cert-keys', 'profile-a'], [
      { id: 'k1', key_code: 'GMX-SECRET-9999' },
    ]);

    await persistQueryClientSave({
      queryClient: source,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
      dehydrateOptions: persistOptions.dehydrateOptions,
    });

    const raw = await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(raw).not.toContain('GMX-SECRET-9999');
    expect(raw).not.toContain('cert-keys');
    expect(raw).toContain('CCS Department');
  });

  it('excludes evaluation-metrics containing free-text answers from AsyncStorage persistence', async () => {
    const source = trackedClient();
    source.setQueryData(QUERY_KEY, { title: 'CCS Department' });
    source.setQueryData(['evaluation-metrics', 'event-1'], {
      event_id: 'event-1',
      fields: [
        {
          id: 'q1',
          type: 'short_text',
          responses: ['Juan Dela Cruz - private feedback'],
        },
      ],
    });

    await persistQueryClientSave({
      queryClient: source,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
      dehydrateOptions: persistOptions.dehydrateOptions,
    });

    const raw = await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(raw).not.toContain('Juan Dela Cruz');
    expect(raw).not.toContain('evaluation-metrics');
    expect(raw).toContain('CCS Department');
  });

  it('persists only allow-listed families and keeps every other family (including future ones) in memory', async () => {
    const source = trackedClient();
    source.setQueryData(['dept-info'], { title: 'CCS Department' });
    source.setQueryData(['hub-snapshot', 'p1', 'c1'], { orgs: 'Org Snapshot' });
    source.setQueryData(['org-posts', 'p1', 'o1', 'c1'], { posts: 'Org Post' });
    source.setQueryData(['events', 'p1'], [{ title: 'Cached Event' }]);
    source.setQueryData(['notifications', 'p1'], [{ body: 'Private Alert' }]);
    source.setQueryData(['membership-applications', 'o1', 'p1'], 'Pending Applicant');
    source.setQueryData(['form-submission', 'o1', 'p1'], 'Form Answer Secret');
    source.setQueryData(['evaluation-submission', 'e1'], 'Eval Answer Secret');
    source.setQueryData(['brand-new-family', 'x'], 'Unlisted Value');

    await persistQueryClientSave({
      queryClient: source,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
      dehydrateOptions: persistOptions.dehydrateOptions,
    });

    const raw = (await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)) ?? '';
    for (const kept of [
      'CCS Department',
      'Org Snapshot',
      'Org Post',
      'Cached Event',
    ]) {
      expect(raw).toContain(kept);
    }
    for (const dropped of [
      'Private Alert',
      'Pending Applicant',
      'Form Answer Secret',
      'Eval Answer Secret',
      'Unlisted Value',
    ]) {
      expect(raw).not.toContain(dropped);
    }
    expect(isPersistableQueryKey(['cert-keys', 'p1'])).toBe(false);
    expect(isPersistableQueryKey([])).toBe(false);
  });

  it('exposes a short gcTime for sensitive queries', () => {
    expect(SENSITIVE_QUERY_GC_TIME_MS).toBe(60_000);
    expect(SENSITIVE_QUERY_GC_TIME_MS).toBeLessThan(QUERY_CACHE_MAX_AGE_MS);
  });

  it('wires focus/online managers without throwing and returns a cleanup', () => {
    const cleanup = setupReactNativeQueryManagers();
    expect(typeof cleanup).toBe('function');
    expect(() => cleanup()).not.toThrow();
  });

  it('rejects a persisted snapshot when a wipe marker exists even with a future timestamp', async () => {
    await seedPersistedCache();
    const raw = await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!) as { timestamp: number };
    parsed.timestamp = Date.now() + 365 * 24 * 60 * 60 * 1000;
    await AsyncStorage.setItem(QUERY_CACHE_STORAGE_KEY, JSON.stringify(parsed));
    await AsyncStorage.setItem(QUERY_CACHE_WIPED_AT_KEY, '1');

    const restored = trackedClient();
    await persistQueryClientRestore({
      queryClient: restored,
      persister: asyncStoragePersister,
      maxAge: QUERY_CACHE_MAX_AGE_MS,
      buster: QUERY_CACHE_BUSTER,
    });

    expect(restored.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_WIPED_AT_KEY)
    ).resolves.toBeNull();
  });

  it('fails closed and rejects restoration when reading the wipe marker rejects', async () => {
    await seedPersistedCache();
    const originalGetItem = AsyncStorage.getItem;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
      if (key === QUERY_CACHE_WIPED_AT_KEY) {
        throw new Error('AsyncStorage read failure');
      }
      return originalGetItem(key);
    });

    const restored = trackedClient();
    await expect(
      persistQueryClientRestore({
        queryClient: restored,
        persister: asyncStoragePersister,
        maxAge: QUERY_CACHE_MAX_AGE_MS,
        buster: QUERY_CACHE_BUSTER,
      })
    ).resolves.toBeUndefined();

    expect(restored.getQueryData(QUERY_KEY)).toBeUndefined();
  });

  it('restores normally when the wipe marker is null', async () => {
    await seedPersistedCache();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_WIPED_AT_KEY)
    ).resolves.toBeNull();

    const restored = trackedClient();
    await persistQueryClientRestore({
      queryClient: restored,
      persister: asyncStoragePersister,
      maxAge: QUERY_CACHE_MAX_AGE_MS,
      buster: QUERY_CACHE_BUSTER,
    });

    expect(restored.getQueryData(QUERY_KEY)).toEqual({
      title: 'CCS Department',
    });
  });

  it('prevents setQueryData + persistClient racing during removeClient from resurrecting cache', async () => {
    queryClient.setQueryData(QUERY_KEY, { title: 'User A Dept' });
    await persistQueryClientSave({
      queryClient,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
    });
    expect(await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)).not.toBeNull();

    let releaseRemove!: () => void;
    let removeStartedResolve!: () => void;
    const removeStarted = new Promise<void>((resolve) => {
      removeStartedResolve = resolve;
    });
    const originalRemoveItem = AsyncStorage.removeItem;
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation(async (key: string) => {
      if (key === QUERY_CACHE_STORAGE_KEY) {
        removeStartedResolve();
        await new Promise<void>((resolve) => {
          releaseRemove = resolve;
        });
      }
      return originalRemoveItem(key);
    });

    const wipePromise = clearPersistedQueryCache();
    await removeStarted;

    // Simulate an in-flight hook callback writing and trying to persist while removeClient() is pending.
    queryClient.setQueryData(QUERY_KEY, { title: 'Resurrected User A Dept' });
    await persistQueryClientSave({
      queryClient,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
    });

    releaseRemove();
    await wipePromise;

    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('clears a query written during the unowned-cache storage read before assigning a new owner', async () => {
    let releaseGet!: () => void;
    let getStartedResolve!: () => void;
    const getStarted = new Promise<void>((resolve) => {
      getStartedResolve = resolve;
    });
    const originalGetItem = AsyncStorage.getItem;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
      if (key === QUERY_CACHE_STORAGE_KEY) {
        getStartedResolve();
        await new Promise<void>((resolve) => {
          releaseGet = resolve;
        });
        return null;
      }
      return originalGetItem(key);
    });

    const ensurePromise = ensureQueryCacheForAccount('user-b-id', {
      clearIfUnowned: true,
    });
    await getStarted;

    // Simulate a late query write while AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY) is in flight.
    queryClient.setQueryData(QUERY_KEY, { title: 'Unowned Late Query' });

    releaseGet();
    await ensurePromise;

    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    await expect(AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY)).resolves.toBe(
      'user-b-id'
    );
  });

  it('serializes overlapping A/B account transitions so a stale A restore cannot overwrite B ownership', async () => {
    await clearPersistedQueryCache();

    let releaseOwnerRead!: () => void;
    let ownerReadStartedResolve!: () => void;
    const ownerReadStarted = new Promise<void>((resolve) => {
      ownerReadStartedResolve = resolve;
    });
    const originalGetItem = AsyncStorage.getItem;
    let interceptedOnce = false;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
      if (key === QUERY_CACHE_OWNER_KEY && !interceptedOnce) {
        interceptedOnce = true;
        ownerReadStartedResolve();
        await new Promise<void>((resolve) => {
          releaseOwnerRead = resolve;
        });
      }
      return originalGetItem(key);
    });

    const restoreA = ensureQueryCacheForAccount('user-a-id', {
      clearIfUnowned: true,
    });
    await ownerReadStarted;

    // Overlap a newer B transition while A is suspended inside storage lookup.
    const transitionB = ensureQueryCacheForAccount('user-b-id', {
      clearIfUnowned: true,
    });

    releaseOwnerRead();
    const [ownedA, ownedB] = await Promise.all([restoreA, transitionB]);

    expect(ownedA).toBe(false);
    expect(ownedB).toBe(true);
    await expect(AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY)).resolves.toBe(
      'user-b-id'
    );
  });

  it('rejects a stale transition if a newer transition arrives during isStillCurrent before cache clear', async () => {
    await clearPersistedQueryCache();
    await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, 'prior-user-id');

    let releaseVerify!: () => void;
    let verifyStartedResolve!: () => void;
    const verifyStarted = new Promise<void>((resolve) => {
      verifyStartedResolve = resolve;
    });

    const transitionA = ensureQueryCacheForAccount('user-a-id', {
      clearIfUnowned: true,
      isStillCurrent: async () => {
        verifyStartedResolve();
        await new Promise<void>((resolve) => {
          releaseVerify = resolve;
        });
        return true;
      },
    });

    await verifyStarted;

    // B queues while A is awaiting verification right before clearing/writing ownership.
    const transitionB = ensureQueryCacheForAccount('user-b-id', {
      clearIfUnowned: true,
    });

    releaseVerify();
    const [ownedA, ownedB] = await Promise.all([transitionA, transitionB]);

    expect(ownedA).toBe(false);
    expect(ownedB).toBe(true);
    await expect(AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY)).resolves.toBe(
      'user-b-id'
    );
  });
});
