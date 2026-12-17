import AsyncStorage from '@react-native-async-storage/async-storage';
import { persistQueryClientSave } from '@tanstack/query-persist-client-core';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_OWNER_KEY,
  QUERY_CACHE_STORAGE_KEY,
  asyncStoragePersister,
  clearPersistedQueryCache,
  queryClient,
} from '../../src/lib/queryClient';
import {
  deleteCurrentAccount,
  restoreAuthenticatedSession,
  signInWithInstitutionalEmail,
  signOutCurrentSession,
  verifyMfaSignInChallenge,
  verifySignupOtpAndProvisionProfile,
  type AuthSupabaseClient,
} from '../../src/services/auth';
import { registerOfflineStoreCleaner } from '../../src/services/offlineAttendanceDb';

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
const DEPT_QUERY_KEY = ['dept-info'] as const;
const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';
const MFA_FACTOR_ID = '33333333-3333-4333-8333-333333333333';

const PROFILE_A = {
  id: USER_A_ID,
  email: 'user.a@lpunetwork.edu.ph',
  fullName: 'User Alpha',
  role: 'student' as const,
  qrToken: `v1.${USER_A_ID}.0123456789abcdef01234567`,
  keyVersion: 1,
};

const PROFILE_B = {
  id: USER_B_ID,
  email: 'user.b@lpunetwork.edu.ph',
  fullName: 'User Beta',
  role: 'student' as const,
  qrToken: `v1.${USER_B_ID}.fedcba9876543210fedcba98`,
  keyVersion: 1,
};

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
  afterEach(async () => {
    jest.restoreAllMocks();
    await clearPersistedQueryCache();
    await AsyncStorage.clear();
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

  it('wipes the offline SQLite store on sign-out, even when the Supabase sign-out rejects', async () => {
    const cleaner = jest.fn(async () => undefined);
    registerOfflineStoreCleaner(cleaner);
    try {
      await signOutCurrentSession(
        clientWithSignOut(() => Promise.resolve({ error: null }))
      );
      expect(cleaner).toHaveBeenCalledTimes(1);

      await expect(
        signOutCurrentSession(
          clientWithSignOut(() => Promise.reject(new Error('offline')))
        )
      ).rejects.toThrow('offline');
      expect(cleaner).toHaveBeenCalledTimes(2);
    } finally {
      registerOfflineStoreCleaner(null);
    }
  });

  it('never blocks sign-out or the query cache wipe when the offline wipe fails or no store exists', async () => {
    await seedCache();
    registerOfflineStoreCleaner(async () => {
      throw new Error('SQLite never opened');
    });
    try {
      await expect(
        signOutCurrentSession(
          clientWithSignOut(() => Promise.resolve({ error: null }))
        )
      ).resolves.toBeUndefined();
    } finally {
      registerOfflineStoreCleaner(null);
    }
    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(
      signOutCurrentSession(
        clientWithSignOut(() => Promise.resolve({ error: null }))
      )
    ).resolves.toBeUndefined();
  });

  it('wipes the offline store and query cache after deleteCurrentAccount succeeds', async () => {
    await seedCache();
    const cleaner = jest.fn(async () => undefined);
    registerOfflineStoreCleaner(cleaner);
    const client = {
      auth: {
        getSession: async () => ({
          data: { session: { access_token: 'jwt-valid-student' } },
          error: null,
        }),
        signOut: async () => ({ error: null }),
      } as unknown as SupabaseClient['auth'],
      rpc: () => Promise.resolve({ data: null, error: null }),
    } as AuthSupabaseClient;
    const fetchFn = jest.fn(async () => ({ ok: true, json: async () => ({}) })) as unknown as typeof fetch;
    try {
      await deleteCurrentAccount(
        client,
        {
          supabaseUrl: 'https://myccs.supabase.co',
          publishableKey: 'sb_publishable_test_key_001',
        },
        fetchFn
      );
    } finally {
      registerOfflineStoreCleaner(null);
    }
    expect(cleaner).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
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

  it('awaits AsyncStorage cache removal before signOutCurrentSession resolves', async () => {
    await seedCache();

    let releaseRemove!: () => void;
    let removeStartedResolve!: () => void;
    const removeStarted = new Promise<void>((resolve) => {
      removeStartedResolve = resolve;
    });
    const originalRemoveItem = AsyncStorage.removeItem;
    const removeSpy = jest
      .spyOn(AsyncStorage, 'removeItem')
      .mockImplementation(async (key: string) => {
        if (key === QUERY_CACHE_STORAGE_KEY) {
          removeStartedResolve();
          await new Promise<void>((resolve) => {
            releaseRemove = resolve;
          });
        }
        return originalRemoveItem(key);
      });

    const client = clientWithSignOut(() => Promise.resolve({ error: null }));
    let signOutResolved = false;
    const signOutPromise = signOutCurrentSession(client).then(() => {
      signOutResolved = true;
    });

    await removeStarted;
    await Promise.resolve();
    await Promise.resolve();
    expect(signOutResolved).toBe(false);

    releaseRemove();
    await expect(signOutPromise).resolves.toBeUndefined();
    expect(signOutResolved).toBe(true);
    expect(removeSpy).toHaveBeenCalledWith(QUERY_CACHE_STORAGE_KEY);
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('clears persisted cache when restoreAuthenticatedSession finds no active session', async () => {
    await seedCache();
    const client: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: null },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: () => Promise.resolve({ data: null, error: null }),
    };

    await expect(restoreAuthenticatedSession(client)).resolves.toEqual({
      session: null,
      profile: null,
    });

    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('clears persisted cache when restoreAuthenticatedSession receives a getSession refresh error', async () => {
    await seedCache();
    const client: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: null },
          error: { message: 'Invalid Refresh Token: Refresh Token Not Found' },
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: () => Promise.resolve({ data: null, error: null }),
    };

    await expect(restoreAuthenticatedSession(client)).rejects.toThrow(
      /Invalid Refresh Token/i
    );

    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('clears persisted cache on JWT auth failure during restore, but preserves cache on transient offline errors and same-account restore', async () => {
    // Same-account restore preserves cached data.
    await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, USER_A_ID);
    queryClient.setQueryData(DEPT_QUERY_KEY, { title: 'CCS Department' });
    await persistQueryClientSave({
      queryClient,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
    });

    const sameAccountClient: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-a',
              user: { id: USER_A_ID, email: PROFILE_A.email },
            },
          },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({ data: PROFILE_A, error: null }),
    };

    const restored = await restoreAuthenticatedSession(sameAccountClient);
    expect(restored.profile?.id).toBe(USER_A_ID);
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toEqual({
      title: 'CCS Department',
    });
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.not.toBeNull();

    // Transient network error preserves cached data for an intact local session.
    const offlineClient: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-a',
              user: { id: USER_A_ID, email: PROFILE_A.email },
            },
          },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest
        .fn()
        .mockRejectedValue(new Error('Network request failed')),
    };

    await expect(restoreAuthenticatedSession(offlineClient)).rejects.toThrow(
      'Network request failed'
    );
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toEqual({
      title: 'CCS Department',
    });
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.not.toBeNull();

    // Invalid/expired JWT error clears persisted cache before rethrowing.
    const expiredJwtClient: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-a',
              user: { id: USER_A_ID, email: PROFILE_A.email },
            },
          },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'JWT expired', code: 'PGRST301', status: 401 },
      }),
    };

    await expect(restoreAuthenticatedSession(expiredJwtClient)).rejects.toThrow(
      /JWT expired/i
    );
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('wipes User A cached queries when User B authenticates via sign-in, OTP, or MFA', async () => {
    const seedUserACache = async () => {
      const clientA: AuthSupabaseClient = {
        auth: {
          signInWithPassword: jest.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'jwt-a',
                user: { id: USER_A_ID, email: PROFILE_A.email },
              },
              user: { id: USER_A_ID, email: PROFILE_A.email },
            },
            error: null,
          }),
        } as unknown as SupabaseClient['auth'],
        rpc: jest.fn().mockResolvedValue({ data: PROFILE_A, error: null }),
      };

      await signInWithInstitutionalEmail(clientA, {
        email: PROFILE_A.email,
        password: 'Password123!',
      });
      queryClient.setQueryData(QUERY_KEY, { keys: ['user-a-key'] });
      queryClient.setQueryData(DEPT_QUERY_KEY, { title: 'User A Cached Dept' });
      await persistQueryClientSave({
        queryClient,
        persister: asyncStoragePersister,
        buster: QUERY_CACHE_BUSTER,
      });
      expect(await AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)).not.toBeNull();
    };

    // 1. User A -> User B password sign-in
    await seedUserACache();
    const clientBSignIn: AuthSupabaseClient = {
      auth: {
        signInWithPassword: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-b',
              user: { id: USER_B_ID, email: PROFILE_B.email },
            },
            user: { id: USER_B_ID, email: PROFILE_B.email },
          },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({ data: PROFILE_B, error: null }),
    };

    const signInResult = await signInWithInstitutionalEmail(clientBSignIn, {
      email: PROFILE_B.email,
      password: 'Password123!',
    });
    expect(signInResult.profile?.id).toBe(USER_B_ID);
    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY)
    ).resolves.toBe(USER_B_ID);

    // 2. User A -> User B OTP signup verification
    await seedUserACache();
    const clientBOtp: AuthSupabaseClient = {
      auth: {
        verifyOtp: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-b-otp',
              user: { id: USER_B_ID, email: PROFILE_B.email },
            },
            user: { id: USER_B_ID, email: PROFILE_B.email },
          },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({ data: PROFILE_B, error: null }),
    };

    const otpProfile = await verifySignupOtpAndProvisionProfile(clientBOtp, {
      email: PROFILE_B.email,
      token: '123456',
      fullName: PROFILE_B.fullName,
      studentId: '2026-0002',
    });
    expect(otpProfile.id).toBe(USER_B_ID);
    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();

    // 3. User A -> User B MFA verification
    await seedUserACache();
    const clientBMfa: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-b-aal2',
              user: { id: USER_B_ID, email: PROFILE_B.email },
            },
          },
          error: null,
        }),
        mfa: {
          challengeAndVerify: jest
            .fn()
            .mockResolvedValue({ data: {}, error: null }),
        },
      } as unknown as AuthSupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({ data: PROFILE_B, error: null }),
    };

    const mfaResult = await verifyMfaSignInChallenge(
      clientBMfa,
      MFA_FACTOR_ID,
      '654321'
    );
    expect(mfaResult.profile?.id).toBe(USER_B_ID);
    expect(queryClient.getQueryData(QUERY_KEY)).toBeUndefined();
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
  });

  it('preserves cached data when getSession fails with a retryable offline refresh error', async () => {
    await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, USER_A_ID);
    queryClient.setQueryData(DEPT_QUERY_KEY, { title: 'Offline Dept' });
    await persistQueryClientSave({
      queryClient,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
    });

    const retryableErr = Object.assign(new Error('Network request failed'), {
      name: 'AuthRetryableFetchError',
      status: 0,
    });
    const offlineRefreshClient: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: null },
          error: retryableErr,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: () => Promise.resolve({ data: null, error: null }),
    };

    await expect(
      restoreAuthenticatedSession(offlineRefreshClient)
    ).rejects.toThrow(/Network request failed/i);

    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toEqual({
      title: 'Offline Dept',
    });
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.not.toBeNull();
  });

  it('clears an ownerless persisted snapshot during restoreAuthenticatedSession', async () => {
    queryClient.setQueryData(DEPT_QUERY_KEY, { title: 'Unowned Snapshot' });
    await persistQueryClientSave({
      queryClient,
      persister: asyncStoragePersister,
      buster: QUERY_CACHE_BUSTER,
    });
    await AsyncStorage.removeItem(QUERY_CACHE_OWNER_KEY);

    const clientA: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-a',
              user: { id: USER_A_ID, email: PROFILE_A.email },
            },
          },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({ data: PROFILE_A, error: null }),
    };

    await restoreAuthenticatedSession(clientA);

    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toBeUndefined();
    await expect(
      AsyncStorage.getItem(QUERY_CACHE_STORAGE_KEY)
    ).resolves.toBeNull();
    await expect(AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY)).resolves.toBe(
      USER_A_ID
    );
  });

  it('does not let a stale startup restore overwrite cache ownership after a newer account signs in', async () => {
    let releaseProfileFetch!: () => void;
    let profileFetchStartedResolve!: () => void;
    const profileFetchStarted = new Promise<void>((resolve) => {
      profileFetchStartedResolve = resolve;
    });

    let currentSessionUser = { id: USER_A_ID, email: PROFILE_A.email };
    const sharedClient: AuthSupabaseClient = {
      auth: {
        getSession: jest.fn().mockImplementation(async () => ({
          data: {
            session: {
              access_token:
                currentSessionUser.id === USER_A_ID ? 'jwt-a' : 'jwt-b',
              user: currentSessionUser,
            },
          },
          error: null,
        })),
        signInWithPassword: jest.fn().mockImplementation(async () => {
          currentSessionUser = { id: USER_B_ID, email: PROFILE_B.email };
          return {
            data: {
              session: {
                access_token: 'jwt-b',
                user: currentSessionUser,
              },
              user: currentSessionUser,
            },
            error: null,
          };
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockImplementation(async (fnName: string) => {
        if (fnName === 'get_my_profile' && currentSessionUser.id === USER_A_ID) {
          profileFetchStartedResolve();
          await new Promise<void>((resolve) => {
            releaseProfileFetch = resolve;
          });
          return { data: PROFILE_A, error: null };
        }
        return { data: PROFILE_B, error: null };
      }),
    };

    const staleRestorePromise = restoreAuthenticatedSession(sharedClient);
    await profileFetchStarted;

    // Newer sign-in as User B completes while User A's startup restore is still awaiting profile.
    await signInWithInstitutionalEmail(sharedClient, {
      email: PROFILE_B.email,
      password: 'Password123!',
    });
    queryClient.setQueryData(DEPT_QUERY_KEY, { title: 'User B Fresh Cache' });

    releaseProfileFetch();
    const staleResult = await staleRestorePromise;

    expect(staleResult).toEqual({ session: null, profile: null });
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toEqual({
      title: 'User B Fresh Cache',
    });
    await expect(AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY)).resolves.toBe(
      USER_B_ID
    );
  });

  it('aborts restoreAuthenticatedSession without modifying cache if post-await getSession revalidation fails', async () => {
    await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, USER_B_ID);
    queryClient.setQueryData(DEPT_QUERY_KEY, { title: 'User B Intact Cache' });

    const getSession = jest
      .fn()
      .mockResolvedValueOnce({
        data: {
          session: {
            access_token: 'jwt-a',
            user: { id: USER_A_ID, email: PROFILE_A.email },
          },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { session: null },
        error: { message: 'Temporary session lookup error' },
      });

    const client: AuthSupabaseClient = {
      auth: { getSession } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({ data: PROFILE_A, error: null }),
    };

    const result = await restoreAuthenticatedSession(client);

    expect(result).toEqual({ session: null, profile: null });
    expect(queryClient.getQueryData(DEPT_QUERY_KEY)).toEqual({
      title: 'User B Intact Cache',
    });
    await expect(AsyncStorage.getItem(QUERY_CACHE_OWNER_KEY)).resolves.toBe(
      USER_B_ID
    );
  });

  it('aborts signInWithInstitutionalEmail if cache ownership acquisition is superseded mid-sign-in', async () => {
    await clearPersistedQueryCache();
    await AsyncStorage.setItem(QUERY_CACHE_OWNER_KEY, USER_A_ID);

    let releaseOwnerRead!: () => void;
    let ownerReadStartedResolve!: () => void;
    const ownerReadStarted = new Promise<void>((resolve) => {
      ownerReadStartedResolve = resolve;
    });
    const originalGetItem = AsyncStorage.getItem;
    let intercepted = false;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
      if (key === QUERY_CACHE_OWNER_KEY && !intercepted) {
        intercepted = true;
        ownerReadStartedResolve();
        await new Promise<void>((resolve) => {
          releaseOwnerRead = resolve;
        });
      }
      return originalGetItem(key);
    });

    const clientB: AuthSupabaseClient = {
      auth: {
        signInWithPassword: jest.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'jwt-b',
              user: { id: USER_B_ID, email: PROFILE_B.email },
            },
            user: { id: USER_B_ID, email: PROFILE_B.email },
          },
          error: null,
        }),
      } as unknown as SupabaseClient['auth'],
      rpc: jest.fn().mockResolvedValue({ data: PROFILE_B, error: null }),
    };

    const signInPromise = signInWithInstitutionalEmail(clientB, {
      email: PROFILE_B.email,
      password: 'Password123!',
    });

    await ownerReadStarted;
    // Concurrent sign-out / cache wipe supersedes the in-flight sign-in ownership gate.
    const wipePromise = clearPersistedQueryCache();
    releaseOwnerRead();

    await expect(signInPromise).rejects.toThrow(
      /Account session changed while signing in/i
    );
    await wipePromise;
  });
});
