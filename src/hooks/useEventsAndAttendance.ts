import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { RbacActor } from '../../shared/core-schema';
import type { MobileHubRoute } from '../../shared/dept-org';
import {
  canManageEvent,
  type AttendanceRecord,
  type EventCreateInput,
  type EventUpdateInput,
  type VisibleEvent,
} from '../../shared/events';
import type { CompressImageResponse } from '../../shared/media-upload';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getQueryCacheGeneration,
  isClearingQueryCache,
} from '../lib/queryClient';
import {
  getClientSupabaseConfig,
  getSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabase';
import {
  adaptEventsSupabaseClient,
  cancelEventRegistration,
  createEvent,
  fetchEventAttendanceRecords,
  fetchEventMeetingUrl,
  fetchMyAttendanceRecords,
  fetchVisibleEvents,
  finalizeEventAutoCheckout,
  registerForEvent,
  syncAttendanceScansBatch,
  updateEvent,
  uploadCompressedEventFlyer,
  type EventsSupabaseClient,
} from '../services/events';
import {
  OfflineAttendanceStore,
  openDefaultOfflineAttendanceDriver,
  type CachedEventAttendanceConfig,
  type LocalAttendanceScanRow,
} from '../services/offlineAttendanceDb';
import {
  flushPendingScansForEvent,
  scanStudentQrOffline,
  syncEventBootstrapToOfflineCache,
  type FlushPendingScansResult,
  type ScanStudentQrOfflineResult,
  type UploadAttendanceScanBatchFn,
} from '../services/offlineAttendanceSync';
import { formatUserFacingError } from '../utils/userFacingError';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import {
  useRealtimeRefresh,
  type RealtimeBinding,
  type RealtimeClientLike,
} from './useRealtimeRefresh';

const EVENTS_REALTIME_BINDINGS: ReadonlyArray<RealtimeBinding> = [
  { type: 'postgres_changes', table: 'events' },
  { type: 'postgres_changes', table: 'event_registrations' },
  { type: 'postgres_changes', table: 'attendance_records' },
];

export interface UseEventsAndAttendanceParams {
  actor: RbacActor;
  route: MobileHubRoute;
  setRoute: Dispatch<SetStateAction<MobileHubRoute>>;
  hasDeptOrgClient: boolean;
  eventsClient?: EventsSupabaseClient;
  offlineStore?: OfflineAttendanceStore;
  onUploadEventFlyer?: (
    organizationId: string,
    localUri: string
  ) => Promise<CompressImageResponse>;
  onSyncAttendanceBatch?: UploadAttendanceScanBatchFn;
  nowMs?: () => number;
}

export interface UseEventsAndAttendanceResult {
  events: VisibleEvent[];
  realtimeEventsTick: number;
  eventsLoading: boolean;
  eventsError: string | null;
  eventMutating: boolean;
  eventActionMessage: string | null;
  selectedEventAttendance: AttendanceRecord[];
  attendanceLoading: boolean;
  detailPendingCount: number;
  scannerCache: CachedEventAttendanceConfig | null;
  scannerRosterCount: number;
  scannerPendingCount: number;
  scannerScans: LocalAttendanceScanRow[];
  scannerRejectedScans: LocalAttendanceScanRow[];
  lastScanResult: ScanStudentQrOfflineResult | null;
  scannerBusy: boolean;
  scannerError: string | null;
  lastSyncSummary: FlushPendingScansResult | null;
  networkOnline: boolean;
  autoSyncStatus: AutoSyncStatus;
  refreshEvents: () => Promise<void>;
  handleRegisterEvent: (eventId: string) => Promise<void>;
  handleRetryMeetingUrl: (eventId: string) => Promise<void>;
  handleCancelRegistration: (eventId: string) => Promise<void>;
  handleCreateEvent: (input: EventCreateInput) => Promise<boolean>;
  handleUpdateEvent: (
    eventId: string,
    input: EventUpdateInput
  ) => Promise<boolean>;
  handleUploadFlyer: (
    organizationId: string,
    localUri: string
  ) => Promise<CompressImageResponse>;
  loadScannerState: (eventId: string) => Promise<void>;
  handleBootstrapScanner: (eventId: string) => Promise<void>;
  handleOfflineScan: (eventId: string, rawQrToken: string) => Promise<boolean>;
  handleSyncPendingScans: (eventId: string) => Promise<void>;
  handleFinalizeAutoCheckout: (eventId: string) => Promise<void>;
  loadEventAttendance: (eventId: string) => Promise<void>;
}

const EMPTY_SCANNER_SCANS: LocalAttendanceScanRow[] = [];

export type AutoSyncStatus = 'idle' | 'syncing' | 'synced' | 'failed';
const AUTO_SYNC_BACKOFF_BASE_MS = 5_000;
const AUTO_SYNC_BACKOFF_MAX_MS = 5 * 60_000;
// Upper bound for one scanner sync run (several batches); releases wedged in-flight state.
const SCANNER_SYNC_WATCHDOG_MS = 3 * 60_000;

function isNetworkStateOnline(state: {
  isConnected?: boolean;
  isInternetReachable?: boolean;
}): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

async function readScannerHistory(
  store: OfflineAttendanceStore,
  eventId: string
): Promise<[LocalAttendanceScanRow[], LocalAttendanceScanRow[]]> {
  return Promise.all([
    store.listRecentScansForEvent(eventId, 10),
    store.listRejectedScansForEvent(eventId, 50),
  ]);
}

function getErrorMessage(err: unknown, fallback: string): string {
  return formatUserFacingError(err, fallback, 'events');
}

export function useEventsAndAttendance({
  actor,
  route,
  setRoute,
  hasDeptOrgClient,
  eventsClient,
  offlineStore,
  onUploadEventFlyer,
  onSyncAttendanceBatch,
  nowMs,
}: UseEventsAndAttendanceParams): UseEventsAndAttendanceResult {
  const [events, setEvents] = useState<VisibleEvent[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventMutating, setEventMutating] = useState(false);
  const [eventActionMessage, setEventActionMessage] = useState<string | null>(
    null
  );
  const [selectedEventAttendance, setSelectedEventAttendance] = useState<
    AttendanceRecord[]
  >([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [detailPendingCount, setDetailPendingCount] = useState(0);

  const [scannerCache, setScannerCache] =
    useState<CachedEventAttendanceConfig | null>(null);
  const [scannerRosterCount, setScannerRosterCount] = useState(0);
  const [scannerPendingCount, setScannerPendingCount] = useState(0);
  const [scannerScans, setScannerScans] = useState<LocalAttendanceScanRow[]>(
    []
  );
  const [scannerRejectedScans, setScannerRejectedScans] = useState<
    LocalAttendanceScanRow[]
  >([]);
  const [scannerSnapshotEventId, setScannerSnapshotEventId] = useState<
    string | null
  >(null);
  const [lastScanResult, setLastScanResult] =
    useState<ScanStudentQrOfflineResult | null>(null);
  const [scannerBusy, setScannerBusy] = useState(false);
  const [syncingScanner, setSyncingScanner] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [lastSyncSummary, setLastSyncSummary] =
    useState<FlushPendingScansResult | null>(null);

  const mountedRef = useRef(true);
  const routeRef = useRef(route);
  routeRef.current = route;
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const actorRef = useRef(actor);
  actorRef.current = actor;
  // Mutation sequence guard: a snapshot fetch only overwrites events state when
  // no mutation committed after the fetch started (its data predates it).
  const lastMutationSeqRef = useRef(0);
  const eventsFetchBaselineRef = useRef(0);
  const eventsErrorSourceRef = useRef<'fetch' | 'action' | 'attendance' | null>(
    null
  );
  const attendanceReqIdRef = useRef(0);
  const detailPendingReqIdRef = useRef(0);
  const prevDetailPendingEventIdRef = useRef<string | null>(null);
  const scannerReqIdRef = useRef(0);
  const activeScannerEventIdRef = useRef<string | null>(null);
  const scannerSnapshotEventIdRef = useRef<string | null>(null);
  const prevActiveScannerEventIdRef = useRef<string | null>(null);
  const eventMutatingRef = useRef(false);
  const scanInFlightRef = useRef(false);
  const syncInFlightEventsRef = useRef<Set<string>>(new Set());
  const syncPromisesRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const [networkOnline, setNetworkOnline] = useState(true);
  const networkOnlineRef = useRef(true);
  const [autoSyncStatusByEvent, setAutoSyncStatusByEvent] = useState<
    Record<string, AutoSyncStatus>
  >({});
  const setAutoSyncStatusFor = useCallback(
    (key: string, status: AutoSyncStatus) => {
      setAutoSyncStatusByEvent((prev) =>
        prev[key] === status ? prev : { ...prev, [key]: status }
      );
    },
    []
  );
  const autoSyncFailuresRef = useRef<Map<string, number>>(new Map());
  const autoSyncBlockedUntilRef = useRef<Map<string, number>>(new Map());
  const autoSyncRetryTimersRef = useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map());
  // Event ids whose scans failed to upload; retried on reconnect/foreground
  // regardless of which screen is open.
  const autoSyncPendingEventsRef = useRef<Set<string>>(new Set());
  const syncRerunRef = useRef<Set<string>>(new Set());
  const syncErrorMessageRef = useRef<string | null>(null);
  const triggerAutoSyncRef = useRef<(eventId?: string) => Promise<void>>(
    async () => {}
  );
  const storePromiseRef = useRef<Promise<OfflineAttendanceStore> | null>(null);
  const eventsViewKey =
    route.tab === 'events'
      ? route.view.kind === 'detail' ||
        route.view.kind === 'edit' ||
        route.view.kind === 'scanner'
        ? `${route.view.kind}:${route.view.eventId}`
        : route.view.kind
      : null;
  const prevEventsViewKeyRef = useRef<string | null>(eventsViewKey);
  const preserveActionMessageTargetKeyRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const canQueryEvents =
    Boolean(eventsClient) || (!hasDeptOrgClient && isSupabaseConfigured());

  const resolveEventsClient = useCallback((): EventsSupabaseClient => {
    return eventsClient ?? adaptEventsSupabaseClient(getSupabaseClient());
  }, [eventsClient]);

  const queryClientInstance = useQueryClient();
  const isEventsTab = route.tab === 'events';

  const eventsQuery = useQuery({
    queryKey: ['events', actor.profileId],
    queryFn: async () => {
      eventsFetchBaselineRef.current = lastMutationSeqRef.current;
      return fetchVisibleEvents(resolveEventsClient());
    },
    enabled: isEventsTab && canQueryEvents,
  });

  // SCRUM-19: live refresh on event/registration/attendance changes. Only the
  // shared app client subscribes (injected test clients opt out).
  const realtimeDetailEventIdRef = useRef<string | null>(null);
  const loadEventAttendanceRef = useRef<
    ((eventId: string) => Promise<void>) | null
  >(null);
  const [realtimeEventsTick, setRealtimeEventsTick] = useState(0);
  useRealtimeRefresh({
    getClient: () =>
      eventsClient || !isSupabaseConfigured()
        ? null
        : (getSupabaseClient() as unknown as RealtimeClientLike),
    enabled: isEventsTab && canQueryEvents && !eventsClient,
    channelName: `events-refresh:${actor.profileId}`,
    bindings: EVENTS_REALTIME_BINDINGS,
    onChange: () => {
      if (mountedRef.current) {
        setRealtimeEventsTick((n) => n + 1);
      }
      void queryClientInstance
        .refetchQueries({ queryKey: ['events', actor.profileId] })
        .catch(() => undefined);
      const detailId = realtimeDetailEventIdRef.current;
      if (detailId) {
        void loadEventAttendanceRef.current?.(detailId);
      }
    },
  });

  const prevActorProfileIdRef = useRef(actor.profileId);

  useEffect(() => {
    if (prevActorProfileIdRef.current !== actor.profileId) {
      prevActorProfileIdRef.current = actor.profileId;
      lastMutationSeqRef.current = 0;
      eventsFetchBaselineRef.current = 0;
      eventsErrorSourceRef.current = null;
      setEvents([]);
      setEventsError(null);
      setEventActionMessage(null);
    }
  }, [actor.profileId]);

  const eventsData = eventsQuery.data;
  useEffect(() => {
    if (!mountedRef.current || !eventsData) {
      return;
    }
    // A fetch that started before a committed mutation predates it; keep the
    // optimistic state until that mutation's own refetch converges.
    if (lastMutationSeqRef.current > eventsFetchBaselineRef.current) {
      return;
    }
    setEvents(eventsData);
  }, [eventsData, actor.profileId]);

  useEffect(() => {
    if (!mountedRef.current) {
      return;
    }
    if (eventsQuery.error) {
      eventsErrorSourceRef.current = 'fetch';
      setEventsError(
        getErrorMessage(eventsQuery.error, 'Failed to load events.')
      );
      return;
    }
    if (
      eventsData !== undefined &&
      eventsErrorSourceRef.current === 'fetch'
    ) {
      eventsErrorSourceRef.current = null;
      setEventsError(null);
    }
  }, [
    actor.profileId,
    eventsData,
    eventsQuery.dataUpdatedAt,
    eventsQuery.error,
    eventsQuery.errorUpdatedAt,
  ]);

  const resolveOfflineStore =
    useCallback(async (): Promise<OfflineAttendanceStore> => {
      if (offlineStore) {
        return offlineStore;
      }
      if (!storePromiseRef.current) {
        storePromiseRef.current = openDefaultOfflineAttendanceDriver()
          .then((driver) => new OfflineAttendanceStore(driver))
          .catch((err) => {
            storePromiseRef.current = null;
            throw err;
          });
      }
      return storePromiseRef.current;
    }, [offlineStore]);

  const commitEventsUpdate = useCallback(
    (
      updater: (current: VisibleEvent[]) => VisibleEvent[],
      expectedCacheGen?: number
    ): boolean => {
      const currentGen = getQueryCacheGeneration();
      if (
        actorRef.current.profileId !== actor.profileId ||
        isClearingQueryCache() ||
        (expectedCacheGen !== undefined && currentGen !== expectedCacheGen)
      ) {
        return false;
      }
      const queryKey = ['events', actor.profileId] as const;
      const cached = queryClientInstance.getQueryData<VisibleEvent[]>(queryKey);
      const next = updater(cached ?? eventsRef.current);
      lastMutationSeqRef.current += 1;
      void queryClientInstance.cancelQueries({ queryKey });
      eventsRef.current = next;
      if (cached !== undefined) {
        queryClientInstance.setQueryData<VisibleEvent[]>(queryKey, next);
      }
      setEvents(next);
      return true;
    },
    [actor.profileId, queryClientInstance]
  );

  const runEventMutation = useCallback(
    async <T,>(
      work: (startCacheGen: number) => Promise<T>
    ): Promise<{ acquired: true; value: T } | { acquired: false }> => {
      if (eventMutatingRef.current) {
        return { acquired: false };
      }
      eventMutatingRef.current = true;
      const startCacheGen = getQueryCacheGeneration();
      if (mountedRef.current) {
        setEventMutating(true);
        eventsErrorSourceRef.current = null;
        setEventsError(null);
      }
      try {
        return { acquired: true, value: await work(startCacheGen) };
      } finally {
        eventMutatingRef.current = false;
        if (mountedRef.current) {
          setEventMutating(false);
        }
      }
    },
    []
  );

  const applyScannerSnapshot = useCallback(
    async (eventId: string, requestId: number): Promise<void> => {
      const normalizedEventId = eventId.toLowerCase();
      const store = await resolveOfflineStore();
      const [cache, rosterMap, pendingCount, [scans, rejectedScans]] =
        await Promise.all([
          store.getEventCache(eventId),
          store.getEventRosterMap(eventId),
          store.countPendingScans(eventId),
          readScannerHistory(store, eventId),
        ]);
      if (
        !mountedRef.current ||
        scannerReqIdRef.current !== requestId ||
        activeScannerEventIdRef.current !== normalizedEventId
      ) {
        return;
      }
      scannerSnapshotEventIdRef.current = normalizedEventId;
      setScannerSnapshotEventId(normalizedEventId);
      setScannerCache(cache);
      setScannerRosterCount(rosterMap.size);
      setScannerPendingCount(pendingCount);
      setScannerScans(scans);
      setScannerRejectedScans(rejectedScans);
    },
    [resolveOfflineStore]
  );

  const loadScannerState = useCallback(
    async (eventId: string): Promise<void> => {
      const requestId = ++scannerReqIdRef.current;
      const normalized = eventId.toLowerCase();
      const switchedEvent =
        (activeScannerEventIdRef.current !== null &&
          activeScannerEventIdRef.current !== normalized) ||
        (scannerSnapshotEventIdRef.current !== null &&
          scannerSnapshotEventIdRef.current !== normalized);
      activeScannerEventIdRef.current = normalized;

      if (mountedRef.current) {
        setScannerBusy(true);
        setScannerError(null);
        if (switchedEvent) {
          scannerSnapshotEventIdRef.current = null;
          setScannerSnapshotEventId(null);
          setScannerCache(null);
          setScannerRosterCount(0);
          setScannerPendingCount(0);
          setScannerScans([]);
          setScannerRejectedScans([]);
          setLastScanResult(null);
          setLastSyncSummary(null);
        }
      }

      try {
        await applyScannerSnapshot(eventId, requestId);
      } catch (err) {
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerError(
            getErrorMessage(err, 'Failed to load offline scanner cache.')
          );
        }
      } finally {
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerBusy(false);
        }
      }
    },
    [applyScannerSnapshot]
  );

  const loadEventAttendance = useCallback(
    async (eventId: string): Promise<void> => {
      if (!canQueryEvents) {
        if (mountedRef.current) {
          setSelectedEventAttendance([]);
          setAttendanceLoading(false);
        }
        return;
      }

      const requestId = ++attendanceReqIdRef.current;
      if (mountedRef.current) {
        setAttendanceLoading(true);
      }

      try {
        const client = resolveEventsClient();
        const currentActor = actorRef.current;
        const matchedEvent = eventsRef.current.find(
          (item) => item.id === eventId
        );
        const canReadAllForEvent = matchedEvent
          ? canManageEvent(currentActor, matchedEvent, 'update')
          : currentActor.role === 'admin' ||
            currentActor.memberships.some(
              (m) => m.role === 'officer' && m.status === 'approved'
            );

        const records = canReadAllForEvent
          ? await fetchEventAttendanceRecords(client, eventId)
          : await fetchMyAttendanceRecords(
              client,
              currentActor.profileId,
              undefined,
              eventId
            );

        if (!mountedRef.current || attendanceReqIdRef.current !== requestId) {
          return;
        }
        const currentRoute = routeRef.current;
        if (
          currentRoute.tab === 'events' &&
          currentRoute.view.kind === 'detail' &&
          currentRoute.view.eventId.toLowerCase() !== eventId.toLowerCase()
        ) {
          return;
        }
        setSelectedEventAttendance(records);
        if (eventsErrorSourceRef.current === 'attendance') {
          eventsErrorSourceRef.current = null;
          setEventsError(null);
        }
      } catch (err) {
        if (mountedRef.current && attendanceReqIdRef.current === requestId) {
          eventsErrorSourceRef.current = 'attendance';
          setEventsError(
            getErrorMessage(err, 'Failed to load attendance records.')
          );
        }
      } finally {
        if (mountedRef.current && attendanceReqIdRef.current === requestId) {
          setAttendanceLoading(false);
        }
      }
    },
    [canQueryEvents, resolveEventsClient]
  );
  loadEventAttendanceRef.current = loadEventAttendance;

  const refreshEvents = useCallback(async (): Promise<void> => {
    const currentRoute = routeRef.current;
    if (
      currentRoute.tab === 'events' &&
      currentRoute.view.kind === 'scanner'
    ) {
      const scannerEventId = currentRoute.view.eventId;
      const normalizedScannerEventId = scannerEventId.toLowerCase();
      void resolveOfflineStore()
        .then((store) => store.countPendingScans(scannerEventId))
        .then((count) => {
          if (
            mountedRef.current &&
            activeScannerEventIdRef.current === normalizedScannerEventId
          ) {
            setScannerPendingCount(count);
          }
        })
        .catch(() => {});
    }

    if (!canQueryEvents) {
      return;
    }

    await queryClientInstance
      .refetchQueries({ queryKey: ['events', actor.profileId] })
      .catch(() => undefined);
  }, [actor.profileId, canQueryEvents, queryClientInstance, resolveOfflineStore]);

  const activeDetailEventId =
    route.tab === 'events' && route.view.kind === 'detail'
      ? route.view.eventId
      : null;
  const activeDetailEvent = activeDetailEventId
    ? (events.find((item) => item.id === activeDetailEventId) ?? null)
    : null;
  const activeDetailModality = activeDetailEvent?.modality ?? null;
  realtimeDetailEventIdRef.current = activeDetailEventId;
  const activeScannerEventId =
    route.tab === 'events' && route.view.kind === 'scanner'
      ? route.view.eventId
      : null;

  useEffect(() => {
    if (prevEventsViewKeyRef.current === eventsViewKey) {
      return;
    }
    prevEventsViewKeyRef.current = eventsViewKey;
    eventsErrorSourceRef.current = null;
    setEventsError(null);
    if (
      preserveActionMessageTargetKeyRef.current !== null &&
      preserveActionMessageTargetKeyRef.current === eventsViewKey
    ) {
      preserveActionMessageTargetKeyRef.current = null;
    } else {
      preserveActionMessageTargetKeyRef.current = null;
      setEventActionMessage(null);
    }
  }, [eventsViewKey]);

  useEffect(() => {
    if (!activeDetailEventId) {
      attendanceReqIdRef.current += 1;
      setSelectedEventAttendance([]);
      setAttendanceLoading(false);
      return;
    }
    void loadEventAttendance(activeDetailEventId);
  }, [activeDetailEventId, loadEventAttendance]);

  useEffect(() => {
    const switchedOrLeft =
      prevDetailPendingEventIdRef.current !== activeDetailEventId;
    prevDetailPendingEventIdRef.current = activeDetailEventId;
    const requestId = ++detailPendingReqIdRef.current;

    if (
      !activeDetailEventId ||
      !offlineStore ||
      activeDetailModality === 'online'
    ) {
      setDetailPendingCount(0);
      return;
    }
    if (switchedOrLeft) {
      setDetailPendingCount(0);
    }
    if (activeDetailModality !== 'onsite') {
      return;
    }

    const targetEventId = activeDetailEventId;
    const normalizedTargetId = targetEventId.toLowerCase();
    void offlineStore
      .countPendingScans(targetEventId)
      .then((count) => {
        const currentRoute = routeRef.current;
        if (
          !mountedRef.current ||
          detailPendingReqIdRef.current !== requestId ||
          currentRoute.tab !== 'events' ||
          currentRoute.view.kind !== 'detail' ||
          currentRoute.view.eventId.toLowerCase() !== normalizedTargetId
        ) {
          return;
        }
        setDetailPendingCount(count);
      })
      .catch(() => {
        if (
          mountedRef.current &&
          detailPendingReqIdRef.current === requestId
        ) {
          setDetailPendingCount(0);
        }
      });
  }, [activeDetailEventId, activeDetailModality, offlineStore]);

  useEffect(() => {
    const prev = prevActiveScannerEventIdRef.current;
    prevActiveScannerEventIdRef.current = activeScannerEventId;
    if (!activeScannerEventId) {
      if (prev !== null) {
        activeScannerEventIdRef.current = null;
        scannerReqIdRef.current += 1;
        setScannerBusy(false);
      }
      return;
    }
    void loadScannerState(activeScannerEventId);
  }, [activeScannerEventId, loadScannerState]);

  const handleRegisterEvent = useCallback(
    async (eventId: string): Promise<void> => {
      await runEventMutation(async (startCacheGen) => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        let client: EventsSupabaseClient;
        let target: VisibleEvent | undefined;
        try {
          client = resolveEventsClient();
          await registerForEvent(client, eventId);
          target = eventsRef.current.find((item) => item.id === eventId);

          const committed = mountedRef.current
            ? commitEventsUpdate(
                (current) =>
                  current.map((item) =>
                    item.id === eventId
                      ? {
                          ...item,
                          is_registered: true,
                          registration_count: item.is_registered
                            ? item.registration_count
                            : item.registration_count + 1,
                        }
                      : item
                  ),
                startCacheGen
              )
            : false;
          if (!committed) {
            return;
          }
        } catch (err) {
          if (mountedRef.current) {
            eventsErrorSourceRef.current = 'action';
            setEventsError(
              getErrorMessage(err, 'Failed to register for event.')
            );
          }
          return;
        }

        if (target?.modality === 'online') {
          try {
            const unlockedMeetingUrl = await fetchEventMeetingUrl(
              client,
              eventId
            );
            const meetingUrlCommitted = mountedRef.current
              ? commitEventsUpdate(
                  (current) =>
                    current.map((item) =>
                      item.id === eventId && item.modality === 'online'
                        ? { ...item, meeting_url: unlockedMeetingUrl }
                        : item
                    ),
                  startCacheGen
                )
              : false;
            if (meetingUrlCommitted && mountedRef.current) {
              setEventActionMessage('Registration confirmed.');
            }
          } catch {
            if (mountedRef.current) {
              eventsErrorSourceRef.current = 'action';
              setEventsError(
                'Registration confirmed, but failed to load meeting link. Retry loading the link below.'
              );
            }
          }
          return;
        }

        if (mountedRef.current) {
          setEventActionMessage('Registration confirmed.');
        }
      });
    },
    [commitEventsUpdate, resolveEventsClient, runEventMutation]
  );

  const handleRetryMeetingUrl = useCallback(
    async (eventId: string): Promise<void> => {
      await runEventMutation(async (startCacheGen) => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const unlockedMeetingUrl = await fetchEventMeetingUrl(client, eventId);
          const committed = mountedRef.current
            ? commitEventsUpdate(
                (current) =>
                  current.map((item) =>
                    item.id === eventId && item.modality === 'online'
                      ? { ...item, meeting_url: unlockedMeetingUrl }
                      : item
                  ),
                startCacheGen
              )
            : false;
          if (committed && mountedRef.current) {
            setEventActionMessage('Meeting link loaded.');
          }
        } catch (err) {
          if (mountedRef.current) {
            eventsErrorSourceRef.current = 'action';
            setEventsError(
              getErrorMessage(
                err,
                'Failed to load meeting link. Please try again.'
              )
            );
          }
        }
      });
    },
    [commitEventsUpdate, resolveEventsClient, runEventMutation]
  );

  const handleCancelRegistration = useCallback(
    async (eventId: string): Promise<void> => {
      await runEventMutation(async (startCacheGen) => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const result = await cancelEventRegistration(client, eventId);
          const currentActor = actorRef.current;

          const committed = mountedRef.current
            ? commitEventsUpdate(
                (current) =>
                  current.map((item) => {
                    if (item.id !== eventId) {
                      return item;
                    }
                    const isPrivileged = canManageEvent(
                      currentActor,
                      item,
                      'update'
                    );
                    return {
                      ...item,
                      is_registered: false,
                      registration_count:
                        result.cancelled && item.is_registered
                          ? Math.max(0, item.registration_count - 1)
                          : item.registration_count,
                      meeting_url: isPrivileged ? item.meeting_url : null,
                    };
                  }),
                startCacheGen
              )
            : false;
          if (committed && mountedRef.current) {
            setEventActionMessage('Registration cancelled.');
          }
        } catch (err) {
          if (mountedRef.current) {
            eventsErrorSourceRef.current = 'action';
            setEventsError(
              getErrorMessage(err, 'Failed to cancel event registration.')
            );
          }
        }
      });
    },
    [commitEventsUpdate, resolveEventsClient, runEventMutation]
  );

  const handleCreateEvent = useCallback(
    async (input: EventCreateInput): Promise<boolean> => {
      const result = await runEventMutation(async (startCacheGen) => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const created = await createEvent(client, input);
          const committed = mountedRef.current
            ? commitEventsUpdate(
                (current) => [
                  {
                    ...created,
                    registration_count: 0,
                    is_registered: false,
                  },
                  ...current.filter((item) => item.id !== created.id),
                ],
                startCacheGen
              )
            : false;
          if (committed) {
            void queryClientInstance
              .refetchQueries({ queryKey: ['events', actor.profileId] })
              .catch(() => undefined);

            if (mountedRef.current) {
              preserveActionMessageTargetKeyRef.current = `detail:${created.id}`;
              setEventActionMessage('Event created.');
              setRoute({
                tab: 'events',
                view: { kind: 'detail', eventId: created.id },
              });
            }
          }
          return true;
        } catch (err) {
          if (mountedRef.current) {
            eventsErrorSourceRef.current = 'action';
            setEventsError(getErrorMessage(err, 'Failed to create event.'));
          }
          return false;
        }
      });
      return result.acquired ? result.value : false;
    },
    [
      actor.profileId,
      commitEventsUpdate,
      queryClientInstance,
      resolveEventsClient,
      runEventMutation,
      setRoute,
    ]
  );

  const handleUpdateEvent = useCallback(
    async (eventId: string, input: EventUpdateInput): Promise<boolean> => {
      const result = await runEventMutation(async (startCacheGen) => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const updated = await updateEvent(client, eventId, input);
          const committed = mountedRef.current
            ? commitEventsUpdate(
                (current) =>
                  current.map((item) =>
                    item.id === eventId
                      ? {
                          ...item,
                          ...updated,
                          meeting_url:
                            updated.meeting_url !== undefined
                              ? updated.meeting_url
                              : item.meeting_url,
                        }
                      : item
                  ),
                startCacheGen
              )
            : false;
          if (committed) {
            void queryClientInstance
              .refetchQueries({ queryKey: ['events', actor.profileId] })
              .catch(() => undefined);

            if (mountedRef.current) {
              preserveActionMessageTargetKeyRef.current = `detail:${eventId}`;
              setEventActionMessage('Event updated.');
              setRoute({
                tab: 'events',
                view: { kind: 'detail', eventId },
              });
            }
          }
          return true;
        } catch (err) {
          if (mountedRef.current) {
            eventsErrorSourceRef.current = 'action';
            setEventsError(getErrorMessage(err, 'Failed to update event.'));
          }
          return false;
        }
      });
      return result.acquired ? result.value : false;
    },
    [
      actor.profileId,
      commitEventsUpdate,
      queryClientInstance,
      resolveEventsClient,
      runEventMutation,
      setRoute,
    ]
  );

  const handleUploadFlyer = useCallback(
    async (
      organizationId: string,
      localUri: string
    ): Promise<CompressImageResponse> => {
      const result = await runEventMutation(async () => {
        try {
          if (onUploadEventFlyer) {
            return await onUploadEventFlyer(organizationId, localUri);
          }
          const client = resolveEventsClient();
          const sessionResult = await client.auth?.getSession();
          const accessToken = sessionResult?.data.session?.access_token ?? '';
          if (!accessToken) {
            throw new Error(
              'Active session token required before uploading an event flyer.'
            );
          }
          const { supabaseUrl, publishableKey } = getClientSupabaseConfig();
          return await uploadCompressedEventFlyer({
            localUri,
            organizationId,
            accessToken,
            supabaseUrl,
            publishableKey,
          });
        } catch (err) {
          if (mountedRef.current) {
            eventsErrorSourceRef.current = 'action';
            setEventsError(
              getErrorMessage(err, 'Failed to upload event flyer.')
            );
          }
          throw err;
        }
      });
      if (!result.acquired) {
        throw new Error('Another event action is already in progress.');
      }
      return result.value;
    },
    [onUploadEventFlyer, resolveEventsClient, runEventMutation]
  );

  const handleBootstrapScanner = useCallback(
    async (eventId: string): Promise<void> => {
      const requestId = ++scannerReqIdRef.current;
      const normalizedEventId = eventId.toLowerCase();
      if (mountedRef.current) {
        setScannerBusy(true);
        setScannerError(null);
      }

      try {
        const store = await resolveOfflineStore();
        const result = await syncEventBootstrapToOfflineCache({
          client: resolveEventsClient(),
          store,
          eventId,
          nowMs,
        });
        const [pendingCount, [scans, rejectedScans]] = await Promise.all([
          store.countPendingScans(eventId),
          readScannerHistory(store, eventId),
        ]);
        if (
          !mountedRef.current ||
          scannerReqIdRef.current !== requestId ||
          activeScannerEventIdRef.current !== normalizedEventId
        ) {
          return;
        }
        scannerSnapshotEventIdRef.current = normalizedEventId;
        setScannerSnapshotEventId(normalizedEventId);
        setScannerCache(result.cache);
        setScannerRosterCount(result.rosterCount);
        setScannerPendingCount(pendingCount);
        setScannerScans(scans);
        setScannerRejectedScans(rejectedScans);
      } catch (err) {
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerError(
            getErrorMessage(err, 'Failed to sync pre-event cache.')
          );
        }
      } finally {
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerBusy(false);
        }
      }
    },
    [nowMs, resolveEventsClient, resolveOfflineStore]
  );

  const handleOfflineScan = useCallback(
    async (eventId: string, rawQrToken: string): Promise<boolean> => {
      if (scanInFlightRef.current) {
        return false;
      }
      scanInFlightRef.current = true;
      const requestId = ++scannerReqIdRef.current;
      const normalizedEventId = eventId.toLowerCase();
      if (mountedRef.current) {
        setScannerBusy(true);
        setScannerError(null);
      }

      try {
        const store = await resolveOfflineStore();
        const scanResult = await scanStudentQrOffline({
          store,
          eventId,
          rawQrToken,
          nowMs,
        });
        const canPublish =
          mountedRef.current &&
          scannerReqIdRef.current === requestId &&
          activeScannerEventIdRef.current === normalizedEventId;
        if (canPublish) {
          scannerSnapshotEventIdRef.current = normalizedEventId;
          setScannerSnapshotEventId(normalizedEventId);
          setLastScanResult(scanResult);
          setScannerPendingCount(scanResult.pendingCount);
        }

        try {
          const [scans, rejectedScans] = await readScannerHistory(
            store,
            eventId
          );
          if (
            mountedRef.current &&
            scannerReqIdRef.current === requestId &&
            activeScannerEventIdRef.current === normalizedEventId
          ) {
            setScannerScans(scans);
            setScannerRejectedScans(rejectedScans);
          }
        } catch (historyErr) {
          if (
            mountedRef.current &&
            scannerReqIdRef.current === requestId &&
            activeScannerEventIdRef.current === normalizedEventId
          ) {
            setScannerError(
              getErrorMessage(
                historyErr,
                'Scan recorded, but failed to refresh recent scan history.'
              )
            );
          }
        }

        if (scanResult.queuedScan) {
          autoSyncPendingEventsRef.current.add(normalizedEventId);
          // Runs after the finally block releases scanInFlightRef.
          void Promise.resolve().then(() =>
            triggerAutoSyncRef.current(eventId)
          );
        }
        return true;
      } catch (err) {
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerError(
            getErrorMessage(err, 'Failed to process offline QR scan.')
          );
        }
        return false;
      } finally {
        scanInFlightRef.current = false;
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerBusy(false);
        }
      }
    },
    [nowMs, resolveOfflineStore]
  );

  const runScannerSync = useCallback(
    async (eventId: string, mode: 'manual' | 'auto'): Promise<boolean> => {
      const normalizedEventId = eventId.toLowerCase();
      if (mode === 'manual') {
        syncInFlightEventsRef.current.add(normalizedEventId);
        if (mountedRef.current) {
          setSyncingScanner(true);
          setScannerError(null);
        }
      } else if (mountedRef.current) {
        setAutoSyncStatusFor(normalizedEventId, 'syncing');
      }

      let succeeded = false;
      let store: OfflineAttendanceStore | null = null;
      try {
        store = await resolveOfflineStore();
        const uploadBatch: UploadAttendanceScanBatchFn =
          onSyncAttendanceBatch ??
          (async (request) => {
            const client = resolveEventsClient();
            const sessionResult = await client.auth?.getSession();
            const accessToken =
              sessionResult?.data.session?.access_token ?? '';
            if (!accessToken) {
              throw new Error(
                'Active session token required before syncing attendance scans.'
              );
            }
            const { supabaseUrl, publishableKey } = getClientSupabaseConfig();
            return syncAttendanceScansBatch({
              supabaseUrl,
              publishableKey,
              accessToken,
              request,
            });
          });

        const summary = await flushPendingScansForEvent({
          store,
          eventId,
          uploadBatch,
          nowMs,
        });
        succeeded = true;
        if (!mountedRef.current) {
          return true;
        }
        if (activeScannerEventIdRef.current === normalizedEventId) {
          scannerSnapshotEventIdRef.current = normalizedEventId;
          setScannerSnapshotEventId(normalizedEventId);
          setLastSyncSummary(summary);
          setScannerPendingCount(summary.remainingPendingCount);
          if (mode === 'auto') {
            const ownedSyncError = syncErrorMessageRef.current;
            syncErrorMessageRef.current = null;
            setScannerError((cur) =>
              cur !== null && cur === ownedSyncError ? null : cur
            );
          }
        }
        {
          const detailRoute = routeRef.current;
          if (
            detailRoute.tab === 'events' &&
            detailRoute.view.kind === 'detail' &&
            detailRoute.view.eventId.toLowerCase() === normalizedEventId
          ) {
            setDetailPendingCount(summary.remainingPendingCount);
          }
        }
        try {
          const [scans, rejectedScans] = await readScannerHistory(
            store,
            eventId
          );
          if (
            mountedRef.current &&
            activeScannerEventIdRef.current === normalizedEventId
          ) {
            setScannerScans(scans);
            setScannerRejectedScans(rejectedScans);
          }
        } catch (historyErr) {
          if (
            mountedRef.current &&
            activeScannerEventIdRef.current === normalizedEventId
          ) {
            setScannerError(
              getErrorMessage(
                historyErr,
                'Scans synced, but failed to refresh recent scan history.'
              )
            );
          }
        }
        const currentRoute = routeRef.current;
        const viewingOtherEventDetail =
          currentRoute.tab === 'events' &&
          currentRoute.view.kind === 'detail' &&
          currentRoute.view.eventId.toLowerCase() !== normalizedEventId;
        if (canQueryEvents && !viewingOtherEventDetail) {
          await loadEventAttendance(eventId);
        }
      } catch (err) {
        if (
          mountedRef.current &&
          activeScannerEventIdRef.current === normalizedEventId
        ) {
          const syncMessage = getErrorMessage(
            err,
            'Failed to sync pending attendance scans.'
          );
          syncErrorMessageRef.current = syncMessage;
          setScannerError(syncMessage);
          if (store) {
            try {
              const [pendingCount, [scans, rejectedScans]] = await Promise.all([
                store.countPendingScans(eventId),
                readScannerHistory(store, eventId),
              ]);
              if (
                mountedRef.current &&
                activeScannerEventIdRef.current === normalizedEventId
              ) {
                scannerSnapshotEventIdRef.current = normalizedEventId;
                setScannerSnapshotEventId(normalizedEventId);
                setScannerPendingCount(pendingCount);
                setScannerScans(scans);
                setScannerRejectedScans(rejectedScans);
              }
            } catch {
              // Preserve the original sync failure message.
            }
          }
        }
      } finally {
        if (mode === 'manual') {
          syncInFlightEventsRef.current.delete(normalizedEventId);
          if (mountedRef.current) {
            setSyncingScanner(syncInFlightEventsRef.current.size > 0);
          }
        }
        const existingTimer = autoSyncRetryTimersRef.current.get(
          normalizedEventId
        );
        if (existingTimer) {
          clearTimeout(existingTimer);
          autoSyncRetryTimersRef.current.delete(normalizedEventId);
        }
        if (succeeded) {
          autoSyncFailuresRef.current.delete(normalizedEventId);
          autoSyncBlockedUntilRef.current.delete(normalizedEventId);
          autoSyncPendingEventsRef.current.delete(normalizedEventId);
        } else {
          const failures =
            (autoSyncFailuresRef.current.get(normalizedEventId) ?? 0) + 1;
          autoSyncFailuresRef.current.set(normalizedEventId, failures);
          autoSyncPendingEventsRef.current.add(normalizedEventId);
          const delayMs = Math.min(
            AUTO_SYNC_BACKOFF_BASE_MS * 2 ** (failures - 1),
            AUTO_SYNC_BACKOFF_MAX_MS
          );
          autoSyncBlockedUntilRef.current.set(
            normalizedEventId,
            Date.now() + delayMs
          );
          if (mountedRef.current && networkOnlineRef.current) {
            autoSyncRetryTimersRef.current.set(
              normalizedEventId,
              setTimeout(() => {
                autoSyncRetryTimersRef.current.delete(normalizedEventId);
                void triggerAutoSyncRef.current(eventId);
              }, delayMs)
            );
          }
        }
        if (mountedRef.current) {
          setAutoSyncStatusFor(
            normalizedEventId,
            succeeded ? 'synced' : 'failed'
          );
        }
      }
      return succeeded;
    },
    [
      canQueryEvents,
      loadEventAttendance,
      nowMs,
      onSyncAttendanceBatch,
      resolveEventsClient,
      resolveOfflineStore,
    ]
  );

  // Single in-flight sync per event: concurrent callers (manual taps, auto
  // triggers) share one promise so pending scans are never uploaded twice.
  const startScannerSync = useCallback(
    (eventId: string, mode: 'manual' | 'auto'): Promise<boolean> => {
      const key = eventId.toLowerCase();
      const existing = syncPromisesRef.current.get(key);
      if (existing) {
        // A scan queued mid-upload may miss the in-flight batch; drain again.
        syncRerunRef.current.add(key);
        return existing;
      }
      const work = (async () => {
        let ok = await runScannerSync(eventId, mode);
        while (ok && syncRerunRef.current.delete(key)) {
          try {
            const store = await resolveOfflineStore();
            if ((await store.countPendingScans(eventId)) > 0) {
              ok = await runScannerSync(eventId, mode);
            } else {
              break;
            }
          } catch {
            autoSyncPendingEventsRef.current.add(key);
            const failures =
              (autoSyncFailuresRef.current.get(key) ?? 0) + 1;
            autoSyncFailuresRef.current.set(key, failures);
            const delayMs = Math.min(
              AUTO_SYNC_BACKOFF_BASE_MS * 2 ** (failures - 1),
              AUTO_SYNC_BACKOFF_MAX_MS
            );
            autoSyncBlockedUntilRef.current.set(key, Date.now() + delayMs);
            if (mountedRef.current) {
              setAutoSyncStatusFor(key, 'failed');
              if (networkOnlineRef.current) {
                const prev = autoSyncRetryTimersRef.current.get(key);
                if (prev) clearTimeout(prev);
                autoSyncRetryTimersRef.current.set(
                  key,
                  setTimeout(() => {
                    autoSyncRetryTimersRef.current.delete(key);
                    void triggerAutoSyncRef.current(eventId);
                  }, delayMs)
                );
              }
            }
            return false;
          }
        }
        return ok;
      })();
      // Watchdog: a hung upload/SQLite call must never wedge the per-event
      // in-flight maps (and the Sync button spinner) permanently.
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const guard = new Promise<boolean>((resolve) => {
        watchdog = setTimeout(() => {
          syncInFlightEventsRef.current.delete(key);
          if (mountedRef.current) {
            setSyncingScanner(syncInFlightEventsRef.current.size > 0);
          }
          resolve(false);
        }, SCANNER_SYNC_WATCHDOG_MS);
      });
      const promise = Promise.race([work, guard]).finally(() => {
        if (watchdog !== undefined) {
          clearTimeout(watchdog);
        }
        syncRerunRef.current.delete(key);
        syncPromisesRef.current.delete(key);
      });
      syncPromisesRef.current.set(key, promise);
      return promise;
    },
    [resolveOfflineStore, runScannerSync, setAutoSyncStatusFor]
  );

  const handleSyncPendingScans = useCallback(
    async (eventId: string): Promise<void> => {
      await startScannerSync(eventId, 'manual');
    },
    [startScannerSync]
  );

  const triggerAutoSync = useCallback(
    async (eventId?: string): Promise<void> => {
      const currentRoute = routeRef.current;
      const routeScannerEventId =
        currentRoute.tab === 'events' && currentRoute.view.kind === 'scanner'
          ? currentRoute.view.eventId
          : null;
      const targets = new Map<string, string>();
      if (eventId) {
        targets.set(eventId.toLowerCase(), eventId);
      } else {
        if (routeScannerEventId) {
          targets.set(routeScannerEventId.toLowerCase(), routeScannerEventId);
        }
        for (const id of autoSyncPendingEventsRef.current) {
          if (!targets.has(id)) {
            targets.set(id, id);
          }
        }
      }
      const eligible = (key: string): boolean =>
        mountedRef.current &&
        networkOnlineRef.current &&
        Date.now() >= (autoSyncBlockedUntilRef.current.get(key) ?? 0);
      for (const [key, target] of targets) {
        if (!eligible(key)) {
          continue;
        }
        try {
          const store = await resolveOfflineStore();
          if ((await store.countPendingScans(target)) === 0) {
            autoSyncPendingEventsRef.current.delete(key);
            continue;
          }
        } catch (err) {
          autoSyncPendingEventsRef.current.add(key);
          if (mountedRef.current) {
            setAutoSyncStatusFor(key, 'failed');
            if (activeScannerEventIdRef.current === key) {
              setScannerError(
                getErrorMessage(err, 'Failed to read pending attendance scans.')
              );
            }
          }
          continue;
        }
        if (!eligible(key)) {
          continue;
        }
        await startScannerSync(target, 'auto');
      }
    },
    [resolveOfflineStore, setAutoSyncStatusFor, startScannerSync]
  );
  triggerAutoSyncRef.current = triggerAutoSync;

  // Track connectivity; treat unknown state as offline until confirmed so the
  // manual sync fallback stays available.
  useEffect(() => {
    let cancelled = false;
    let listenerFired = false;
    const apply = (online: boolean) => {
      if (cancelled || !mountedRef.current) {
        return;
      }
      const wasOnline = networkOnlineRef.current;
      networkOnlineRef.current = online;
      setNetworkOnline(online);
      if (online && !wasOnline) {
        autoSyncBlockedUntilRef.current.clear();
        void triggerAutoSyncRef.current();
      }
    };
    networkOnlineRef.current = false;
    setNetworkOnline(false);
    Network.getNetworkStateAsync()
      .then((state) => {
        if (!listenerFired) {
          apply(Boolean(state) && isNetworkStateOnline(state));
        }
      })
      .catch(() => {
        if (!listenerFired) {
          apply(false);
        }
      });
    let subscription: { remove: () => void } | null = null;
    try {
      subscription = Network.addNetworkStateListener((state) => {
        listenerFired = true;
        apply(isNetworkStateOnline(state));
      });
    } catch {
      subscription = null;
    }
    return () => {
      cancelled = true;
      if (typeof subscription?.remove === 'function') {
        subscription.remove();
      }
    };
  }, []);

  // Foreground: retry pending scans when the app returns to the active state.
  useEffect(() => {
    if (typeof AppState?.addEventListener !== 'function') {
      return;
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void triggerAutoSyncRef.current();
      }
    });
    return () => {
      if (typeof sub?.remove === 'function') {
        sub.remove();
      }
    };
  }, []);

  // Screen focus: auto-sync whenever the scanner view is opened.
  useEffect(() => {
    if (activeScannerEventId) {
      void triggerAutoSyncRef.current(activeScannerEventId);
    }
  }, [activeScannerEventId]);

  useEffect(() => {
    const timers = autoSyncRetryTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const handleFinalizeAutoCheckout = useCallback(
    async (eventId: string): Promise<void> => {
      await runEventMutation(async () => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const result = await finalizeEventAutoCheckout(client, eventId);
          if (mountedRef.current) {
            setEventActionMessage(
              `Auto-checked out ${result.autoCheckedOutCount} open check-in${result.autoCheckedOutCount === 1 ? '' : 's'}.`
            );
          }
          const currentRoute = routeRef.current;
          if (
            currentRoute.tab === 'events' &&
            currentRoute.view.kind === 'detail' &&
            currentRoute.view.eventId.toLowerCase() === eventId.toLowerCase()
          ) {
            await loadEventAttendance(eventId);
          }
        } catch (err) {
          if (mountedRef.current) {
            eventsErrorSourceRef.current = 'action';
            setEventsError(
              getErrorMessage(err, 'Failed to finalize auto-checkout.')
            );
          }
        }
      });
    },
    [loadEventAttendance, resolveEventsClient, runEventMutation]
  );

  const normalizedActiveScannerEventId = activeScannerEventId
    ? activeScannerEventId.toLowerCase()
    : null;
  const hasMatchingScannerSnapshot =
    normalizedActiveScannerEventId !== null &&
    scannerSnapshotEventId === normalizedActiveScannerEventId;

  return {
    events,
    realtimeEventsTick,
    eventsLoading:
      eventsQuery.isPending && eventsQuery.fetchStatus === 'fetching',
    eventsError,
    eventMutating,
    eventActionMessage,
    selectedEventAttendance,
    attendanceLoading,
    detailPendingCount,
    scannerCache: hasMatchingScannerSnapshot ? scannerCache : null,
    scannerRosterCount: hasMatchingScannerSnapshot ? scannerRosterCount : 0,
    scannerPendingCount: hasMatchingScannerSnapshot ? scannerPendingCount : 0,
    scannerScans: hasMatchingScannerSnapshot ? scannerScans : EMPTY_SCANNER_SCANS,
    scannerRejectedScans: hasMatchingScannerSnapshot
      ? scannerRejectedScans
      : EMPTY_SCANNER_SCANS,
    lastScanResult: hasMatchingScannerSnapshot ? lastScanResult : null,
    scannerBusy: scannerBusy || syncingScanner,
    scannerError,
    lastSyncSummary: hasMatchingScannerSnapshot ? lastSyncSummary : null,
    networkOnline,
    autoSyncStatus: hasMatchingScannerSnapshot
      ? (autoSyncStatusByEvent[normalizedActiveScannerEventId] ?? 'idle')
      : 'idle',
    refreshEvents,
    handleRegisterEvent,
    handleRetryMeetingUrl,
    handleCancelRegistration,
    handleCreateEvent,
    handleUpdateEvent,
    handleUploadFlyer,
    loadScannerState,
    handleBootstrapScanner,
    handleOfflineScan,
    handleSyncPendingScans,
    handleFinalizeAutoCheckout,
    loadEventAttendance,
  };
}
