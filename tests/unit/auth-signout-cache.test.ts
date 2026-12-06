import AsyncStorage from '@react-native-async-storage/async-storage';
import { persistQueryClientSave } from '@tanstack/query-persist-client-core';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_STORAGE_KEY,
  asyncStoragePersister,
  queryClient,
} from '../../src/lib/queryClient';
import {
  signOutCurrentSession,
  type AuthSupabaseClient,
} from '../../src/services/auth';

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

const QUERY_KEY = ['cert-keys', 'profile-a'] as const;

function clientWithSignOut(
  impl: () => Promise<unknown>
): AuthSupabaseClient {
  return {
    auth: {
      signOut: impl,
    } as unknown as SupabaseClient['auth'],
    rpc: () => Promise.resolve({ data: null, error: null }),
  };
}

async function seedCache(): Promise<void> {
  queryClient.setQueryData(QUERY_KEY, { keys: ['key-1'] });
  await persistQueryClientSave({
    queryClient,
    persister: asyncStoragePersister,
    buster: QUERY_CACHE_BUSTER,
  });
}

describe('sign-out cache invalidation', () => {
  afterEach(() => {
    queryClient.clear();
  });

  it('clears queries and the persisted store on successful sign-out', async () => {
    await seedCache();
    const client = clientWithSignOut(() => Promise.resolve({ error: null }));

    await expect(signOutCurrentSession(client)).resolves.toBeUndefined();

    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('clears queries and the persisted store even when the Supabase sign-out rejects', async () => {
    await seedCache();
    const client = clientWithSignOut(() =>
      Promise.reject(new Error('Network unreachable'))
    );

    await expect(signOutCurrentSession(client)).rejects.toThrow(
      'Network unreachable'
    );

    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('prevents an in-flight AsyncStorage write from resurrecting cached data after sign-out', async () => {
    let releaseDelayedWrite!: () => void;
    const writeStarted = new Promise<void>((resolve) => {
      const originalSetItem = AsyncStorage.setItem;
      jest.spyOn(AsyncStorage, 'setItem').mockImplementationOnce(async (key, value) => {
        resolve();
        await new Promise<void>((done) => {
          releaseDelayedWrite = done;
        });
        return originalSetItem(key, value);
      });
    });

    queryClient.setQueryData(['dept-info'], { title: 'User A Dept' });
    const pendingPersist = persistQueryClientSave({
      queryClient,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
    });

    await writeStarted;
    const client = clientWithSignOut(() => Promise.resolve({ error: null }));
    await expect(signOutCurrentSession(client)).resolves.toBeUndefined();

    releaseDelayedWrite();
    await pendingPersist;

    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });
});
