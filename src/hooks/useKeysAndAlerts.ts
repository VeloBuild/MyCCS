import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SENSITIVE_QUERY_GC_TIME_MS } from '../lib/queryClient';
import type { MobileHubRoute } from '../../shared/dept-org';
import type {
  Certification,
  DecryptedCertificationKey,
  Notification,
} from '../../shared/gmetrix';
import {
  getClientSupabaseConfig,
  getSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabase';
import {
  adaptCertificationsSupabaseClient,
  fetchActiveCertifications,
  fetchMyDecryptedCertificationKeys,
  fetchMyNotifications,
  markAllNotificationsRead,
  markCertificationKeyViewed,
  markNotificationRead,
  type CertificationsSupabaseClient,
} from '../services/certifications';
import {
  adaptPushTokensRpcClient,
  resolveDeepLinkToHubRoute,
  subscribeToNotificationDeepLinks,
  syncDevicePushToken,
  unregisterDevicePushToken,
  type PushTokenDriver,
  type PushTokensRpcClient,
} from '../services/pushNotifications';
import { formatUserFacingError } from '../utils/userFacingError';

export interface UseKeysAndAlertsParams {
  profileId: string;
  route: MobileHubRoute;
  setRoute: Dispatch<SetStateAction<MobileHubRoute>>;
  hasDeptOrgClient: boolean;
  certificationsClient?: CertificationsSupabaseClient;
  onFetchMyCertificationKeys?: () => Promise<DecryptedCertificationKey[]>;
  pushTokenDriver?: PushTokenDriver;
  pushTokensClient?: PushTokensRpcClient;
  initialDeepLinkUrl?: string | null;
  onSignOut: () => void;
}

export interface UseKeysAndAlertsResult {
  certifications: Certification[];
  decryptedKeys: DecryptedCertificationKey[];
  notifications: Notification[];
  keysLoading: boolean;
  certificationsLoading: boolean;
  notificationsLoading: boolean;
  keysError: string | null;
  certificationsError: string | null;
  notificationsError: string | null;
  unreadAlertsCount: number;
  loadKeysHubData: () => Promise<void>;
  refreshNotificationsBadge: () => Promise<void>;
  handleMarkKeyViewed: (keyId: string) => Promise<void>;
  handleOpenNotification: (notification: Notification) => Promise<void>;
  handleMarkAllNotificationsRead: () => Promise<void>;
  handleSignOutWithPushCleanup: () => Promise<void>;
}

function isKeysRoute(ref: { current: MobileHubRoute }): boolean {
  return ref.current.tab === 'keys';
}

function mergeViewedKeyOverrides(
  fetched: DecryptedCertificationKey[],
  overrides: ReadonlyMap<string, string>
): DecryptedCertificationKey[] {
  if (overrides.size === 0) {
    return fetched;
  }
  return fetched.map((item) => {
    const overrideViewedAt = overrides.get(item.id);
    if (!overrideViewedAt || item.viewedAt !== null) {
      return item;
    }
    return { ...item, viewedAt: overrideViewedAt };
  });
}

function mergeReadNotificationOverrides(
  fetched: Notification[],
  overrides: ReadonlyMap<string, string>
): Notification[] {
  if (overrides.size === 0) {
    return fetched;
  }
  return fetched.map((item) => {
    const overrideReadAt = overrides.get(item.id);
    if (!overrideReadAt || item.read_at !== null) {
      return item;
    }
    return { ...item, read_at: overrideReadAt };
  });
}

function errorText(error: unknown, fallback: string): string | null {
  if (error === null || error === undefined) {
    return null;
  }
  return formatUserFacingError(error, fallback, 'keys-alerts');
}

export function useKeysAndAlerts({
  profileId,
  route,
  setRoute,
  hasDeptOrgClient,
  certificationsClient,
  onFetchMyCertificationKeys,
  pushTokenDriver,
  pushTokensClient,
  initialDeepLinkUrl,
  onSignOut,
}: UseKeysAndAlertsParams): UseKeysAndAlertsResult {
  // Optimistic override maps (viewed keys / read alerts) bridge the gap until
  // the next server fetch contains the mutation; display merges them on top.
  const [viewedKeyOverrides, setViewedKeyOverrides] = useState<
    ReadonlyMap<string, string>
  >(new Map());
  const [readNotifOverrides, setReadNotifOverrides] = useState<
    ReadonlyMap<string, string>
  >(new Map());
  const [notificationsActionError, setNotificationsActionError] = useState<
    string | null
  >(null);

  const mountedRef = useRef(true);
  const routeRef = useRef(route);
  routeRef.current = route;
  const syncedPushTokenRef = useRef<string | null>(null);
  const signingOutPushRef = useRef(false);
  const prevInitialDeepLinkRef = useRef<string | null | undefined>(
    initialDeepLinkUrl
  );

  const queryClientInstance = useQueryClient();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resolveCertificationsClient =
    useCallback((): CertificationsSupabaseClient => {
      return (
        certificationsClient ??
        adaptCertificationsSupabaseClient(getSupabaseClient())
      );
    }, [certificationsClient]);

  const resolvePushTokensClient =
    useCallback((): PushTokensRpcClient | null => {
      if (pushTokensClient) {
        return pushTokensClient;
      }
      if (isSupabaseConfigured()) {
        return adaptPushTokensRpcClient(getSupabaseClient());
      }
      return null;
    }, [pushTokensClient]);

  const isKeysTab = route.tab === 'keys';
  const canQueryCertTables =
    Boolean(certificationsClient) || isSupabaseConfigured();
  const canFetchKeys =
    Boolean(onFetchMyCertificationKeys) || isSupabaseConfigured();

  const certificationsQuery = useQuery({
    queryKey: ['certifications'],
    queryFn: () => fetchActiveCertifications(resolveCertificationsClient()),
    enabled: isKeysTab && canQueryCertTables,
  });

  const notificationsQuery = useQuery({
    queryKey: ['notifications', profileId],
    queryFn: () => fetchMyNotifications(resolveCertificationsClient(), profileId),
    enabled: canQueryCertTables,
  });

  const prevIsKeysTabRef = useRef(isKeysTab);
  useEffect(() => {
    const wasKeysTab = prevIsKeysTabRef.current;
    prevIsKeysTabRef.current = isKeysTab;
    if (!wasKeysTab && isKeysTab && canQueryCertTables) {
      void queryClientInstance
        .refetchQueries(
          { queryKey: ['notifications', profileId], stale: true },
          { cancelRefetch: false }
        )
        .catch(() => undefined);
    }
  }, [canQueryCertTables, isKeysTab, profileId, queryClientInstance]);

  const decryptedKeysQuery = useQuery({
    queryKey: ['cert-keys', profileId],
    gcTime: SENSITIVE_QUERY_GC_TIME_MS,
    queryFn: async (): Promise<DecryptedCertificationKey[]> => {
      if (onFetchMyCertificationKeys) {
        return onFetchMyCertificationKeys();
      }
      const client = resolveCertificationsClient();
      const sessionResult = await client.auth?.getSession();
      const accessToken = sessionResult?.data.session?.access_token ?? '';
      if (!accessToken) {
        throw new Error(
          'Active session token required before viewing certification keys.'
        );
      }
      const { supabaseUrl, publishableKey } = getClientSupabaseConfig();
      return fetchMyDecryptedCertificationKeys({
        accessToken,
        supabaseUrl,
        publishableKey,
      });
    },
    enabled: isKeysTab && canFetchKeys,
  });

  const loadKeysHubData = useCallback(async () => {
    setNotificationsActionError(null);
    await Promise.all([
      queryClientInstance
        .refetchQueries({ queryKey: ['certifications'] })
        .catch(() => undefined),
      queryClientInstance
        .refetchQueries({ queryKey: ['notifications', profileId] })
        .catch(() => undefined),
      queryClientInstance
        .refetchQueries({ queryKey: ['cert-keys', profileId] })
        .catch(() => undefined),
    ]);
  }, [profileId, queryClientInstance]);

  const loadKeysHubDataRef = useRef(loadKeysHubData);
  loadKeysHubDataRef.current = loadKeysHubData;

  const canQueryNotificationsOffKeys =
    Boolean(certificationsClient) ||
    (!hasDeptOrgClient && isSupabaseConfigured());

  const refreshNotificationsBadge = useCallback(async () => {
    if (isKeysRoute(routeRef) || !canQueryNotificationsOffKeys) {
      return;
    }
    await queryClientInstance
      .refetchQueries({ queryKey: ['notifications', profileId] })
      .catch(() => undefined);
  }, [canQueryNotificationsOffKeys, profileId, queryClientInstance]);

  useEffect(() => {
    if (prevInitialDeepLinkRef.current === initialDeepLinkUrl) {
      return;
    }
    prevInitialDeepLinkRef.current = initialDeepLinkUrl;
    const resolved = resolveDeepLinkToHubRoute(initialDeepLinkUrl);
    if (!resolved) {
      return;
    }
    const alreadyOnKeys = isKeysRoute(routeRef);
    setRoute(resolved);
    if (alreadyOnKeys) {
      void loadKeysHubDataRef.current();
    }
  }, [initialDeepLinkUrl, setRoute]);

  useEffect(() => {
    return subscribeToNotificationDeepLinks((nextRoute) => {
      if (!mountedRef.current) {
        return;
      }
      const alreadyOnKeys = isKeysRoute(routeRef);
      setRoute(nextRoute);
      if (alreadyOnKeys) {
        void loadKeysHubDataRef.current();
      }
    });
  }, [setRoute]);

  useEffect(() => {
    const client = resolvePushTokensClient();
    syncedPushTokenRef.current = null;
    if (!pushTokenDriver || !client) {
      return;
    }
    let cancelled = false;
    void syncDevicePushToken(client, pushTokenDriver)
      .then((registered) => {
        if (!cancelled && mountedRef.current) {
          syncedPushTokenRef.current = registered?.expoPushToken ?? null;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profileId, pushTokenDriver, resolvePushTokensClient]);

  useEffect(() => {
    if (isKeysRoute(routeRef)) {
      return;
    }
    void refreshNotificationsBadge();
  }, [refreshNotificationsBadge]);

  const handleMarkKeyViewed = useCallback(
    async (keyId: string) => {
      let nextViewedAt = new Date().toISOString();
      if (certificationsClient || isSupabaseConfigured()) {
        const updated = await markCertificationKeyViewed(
          resolveCertificationsClient(),
          keyId
        );
        if (updated) {
          nextViewedAt = updated.viewedAt;
        }
      }
      void queryClientInstance.cancelQueries({
        queryKey: ['cert-keys', profileId],
      });
      queryClientInstance.setQueryData<DecryptedCertificationKey[]>(
        ['cert-keys', profileId],
        (current) =>
          current
            ? current.map((item) =>
                item.id === keyId && item.viewedAt === null
                  ? { ...item, viewedAt: nextViewedAt }
                  : item
              )
            : current
      );
      if (mountedRef.current) {
        setViewedKeyOverrides((current) => {
          const next = new Map(current);
          next.set(keyId, nextViewedAt);
          return next;
        });
      }
    },
    [
      certificationsClient,
      profileId,
      queryClientInstance,
      resolveCertificationsClient,
    ]
  );

  const handleOpenNotification = useCallback(
    async (notification: Notification) => {
      const deepRoute = resolveDeepLinkToHubRoute(notification.deep_link);
      if (deepRoute && mountedRef.current) {
        const alreadyOnKeys = isKeysRoute(routeRef);
        setRoute(deepRoute);
        if (alreadyOnKeys && deepRoute.tab === 'keys') {
          void loadKeysHubDataRef.current();
        }
      }
      if (notification.read_at !== null) {
        return;
      }
      let nextReadAt = new Date().toISOString();
      try {
        let updatedRow: Notification | null = null;
        if (certificationsClient || isSupabaseConfigured()) {
          updatedRow = await markNotificationRead(
            resolveCertificationsClient(),
            notification.id
          );
          if (updatedRow?.read_at) {
            nextReadAt = updatedRow.read_at;
          }
        }
        setReadNotifOverrides((current) => {
          const next = new Map(current);
          next.set(notification.id, nextReadAt);
          return next;
        });
        if (mountedRef.current) {
          setNotificationsActionError(null);
          queryClientInstance.setQueryData<Notification[]>(
            ['notifications', profileId],
            (current) =>
              (current ?? []).map((item) =>
                item.id === notification.id
                  ? { ...item, read_at: nextReadAt }
                  : item
              )
          );
        }
      } catch (err) {
        if (mountedRef.current) {
          setNotificationsActionError(
            formatUserFacingError(
              err,
              'We could not mark that notification as read. Please try again.'
            )
          );
        }
      }
    },
    [
      certificationsClient,
      profileId,
      queryClientInstance,
      resolveCertificationsClient,
      setRoute,
    ]
  );

  const notifications = mergeReadNotificationOverrides(
    notificationsQuery.data ?? [],
    readNotifOverrides
  );
  const decryptedKeys = mergeViewedKeyOverrides(
    decryptedKeysQuery.data ?? [],
    viewedKeyOverrides
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    const unreadIds = notifications
      .filter((item) => item.read_at === null)
      .map((item) => item.id);
    if (unreadIds.length === 0) {
      return;
    }
    const readAt = new Date().toISOString();
    try {
      const readMap = new Map<string, string>();
      if (certificationsClient || isSupabaseConfigured()) {
        const updatedRows = await markAllNotificationsRead(
          resolveCertificationsClient(),
          profileId,
          readAt
        );
        for (const row of updatedRows) {
          if (row.read_at) {
            readMap.set(row.id, row.read_at);
          }
        }
      } else {
        for (const id of unreadIds) {
          readMap.set(id, readAt);
        }
      }
      setReadNotifOverrides((current) => {
        const next = new Map(current);
        for (const [id, ackReadAt] of readMap.entries()) {
          next.set(id, ackReadAt);
        }
        return next;
      });
      if (mountedRef.current) {
        setNotificationsActionError(null);
        void queryClientInstance.cancelQueries({
          queryKey: ['notifications', profileId],
        });
        queryClientInstance.setQueryData<Notification[]>(
          ['notifications', profileId],
          (current) =>
            (current ?? []).map((item) => {
              const ackReadAt = readMap.get(item.id);
              return ackReadAt && item.read_at === null
                ? { ...item, read_at: ackReadAt }
                : item;
            })
        );
      }
    } catch (err) {
      if (mountedRef.current) {
        setNotificationsActionError(
          formatUserFacingError(
            err,
            'We could not mark all notifications as read. Please try again.'
          )
        );
      }
    }
  }, [certificationsClient, notifications, profileId, queryClientInstance, resolveCertificationsClient]);

  const handleSignOutWithPushCleanup = useCallback(async () => {
    if (signingOutPushRef.current) {
      return;
    }
    const token = syncedPushTokenRef.current;
    const client = resolvePushTokensClient();
    if (token && client) {
      signingOutPushRef.current = true;
      syncedPushTokenRef.current = null;
      try {
        await unregisterDevicePushToken(client, token).catch(() => {});
      } finally {
        signingOutPushRef.current = false;
      }
    }
    onSignOut();
  }, [onSignOut, resolvePushTokensClient]);

  return {
    certifications: certificationsQuery.data ?? [],
    decryptedKeys,
    notifications,
    // Cached-first: each section's initial-load spinner only covers its very
    // first fetch; revisits render cached data and revalidate in the background.
    keysLoading:
      decryptedKeysQuery.isPending && decryptedKeysQuery.fetchStatus === 'fetching',
    certificationsLoading:
      certificationsQuery.isPending &&
      certificationsQuery.fetchStatus === 'fetching',
    notificationsLoading:
      notificationsQuery.isPending && notificationsQuery.fetchStatus === 'fetching',
    keysError: errorText(
      decryptedKeysQuery.error,
      'Failed to load certification keys.'
    ),
    certificationsError: errorText(
      certificationsQuery.error,
      'Failed to load certification directory.'
    ),
    notificationsError:
      notificationsActionError ??
      errorText(notificationsQuery.error, 'Failed to load alerts.'),
    unreadAlertsCount: notifications.filter((item) => item.read_at === null)
      .length,
    loadKeysHubData,
    refreshNotificationsBadge,
    handleMarkKeyViewed,
    handleOpenNotification,
    handleMarkAllNotificationsRead,
    handleSignOutWithPushCleanup,
  };
}
