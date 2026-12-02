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
  eventsLoading: boolean;
  eventsError: string | null;
  eventMutating: boolean;
  eventActionMessage: string | null;
  selectedEventAttendance: AttendanceRecord[];
  attendanceLoading: boolean;
  scannerCache: CachedEventAttendanceConfig | null;
  scannerRosterCount: number;
  scannerPendingCount: number;
  scannerScans: LocalAttendanceScanRow[];
  lastScanResult: ScanStudentQrOfflineResult | null;
  scannerBusy: boolean;
  scannerError: string | null;
  lastSyncSummary: FlushPendingScansResult | null;
  refreshEvents: () => Promise<void>;
  handleRegisterEvent: (eventId: string) => Promise<void>;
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
  handleOfflineScan: (eventId: string, rawQrToken: string) => Promise<void>;
  handleSyncPendingScans: (eventId: string) => Promise<void>;
  handleFinalizeAutoCheckout: (eventId: string) => Promise<void>;
  loadEventAttendance: (eventId: string) => Promise<void>;
}

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message.trim().length > 0
    ? err.message
    : fallback;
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
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventMutating, setEventMutating] = useState(false);
  const [eventActionMessage, setEventActionMessage] = useState<string | null>(
    null
  );
  const [selectedEventAttendance, setSelectedEventAttendance] = useState<
    AttendanceRecord[]
  >([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);

  const [scannerCache, setScannerCache] =
    useState<CachedEventAttendanceConfig | null>(null);
  const [scannerRosterCount, setScannerRosterCount] = useState(0);
  const [scannerPendingCount, setScannerPendingCount] = useState(0);
  const [scannerScans, setScannerScans] = useState<LocalAttendanceScanRow[]>(
    []
  );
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
  const eventsReqIdRef = useRef(0);
  const attendanceReqIdRef = useRef(0);
  const scannerReqIdRef = useRef(0);
  const activeScannerEventIdRef = useRef<string | null>(null);
  const eventMutatingRef = useRef(false);
  const scanInFlightRef = useRef(false);
  const syncInFlightEventsRef = useRef<Set<string>>(new Set());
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

  const runEventMutation = useCallback(
    async <T,>(
      work: () => Promise<T>
    ): Promise<{ acquired: true; value: T } | { acquired: false }> => {
      if (eventMutatingRef.current) {
        return { acquired: false };
      }
      eventMutatingRef.current = true;
      if (mountedRef.current) {
        setEventMutating(true);
        setEventsError(null);
      }
      try {
        return { acquired: true, value: await work() };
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
      const store = await resolveOfflineStore();
      const [cache, rosterMap, pendingCount, scans] = await Promise.all([
        store.getEventCache(eventId),
        store.getEventRosterMap(eventId),
        store.countPendingScans(eventId),
        store.listScansForEvent(eventId),
      ]);
      if (!mountedRef.current || scannerReqIdRef.current !== requestId) {
        return;
      }
      setScannerCache(cache);
      setScannerRosterCount(rosterMap.size);
      setScannerPendingCount(pendingCount);
      setScannerScans(scans);
    },
    [resolveOfflineStore]
  );

  const loadScannerState = useCallback(
    async (eventId: string): Promise<void> => {
      const requestId = ++scannerReqIdRef.current;
      const normalized = eventId.toLowerCase();
      const switchedEvent = activeScannerEventIdRef.current !== normalized;
      activeScannerEventIdRef.current = normalized;

      if (mountedRef.current) {
        setScannerBusy(true);
        setScannerError(null);
        if (switchedEvent) {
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
          : (await fetchMyAttendanceRecords(client, currentActor.profileId)).filter(
              (record) => record.event_id === eventId
            );

        if (!mountedRef.current || attendanceReqIdRef.current !== requestId) {
          return;
        }
        setSelectedEventAttendance(records);
      } catch (err) {
        if (mountedRef.current && attendanceReqIdRef.current === requestId) {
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

  const refreshEvents = useCallback(async (): Promise<void> => {
    const currentRoute = routeRef.current;
    if (
      currentRoute.tab === 'events' &&
      currentRoute.view.kind === 'scanner'
    ) {
      const scannerEventId = currentRoute.view.eventId;
      void resolveOfflineStore()
        .then((store) => store.countPendingScans(scannerEventId))
        .then((count) => {
          if (mountedRef.current) {
            setScannerPendingCount(count);
          }
        })
        .catch(() => {});
    }

    if (!canQueryEvents) {
      if (mountedRef.current) {
        setEventsLoading(false);
      }
      return;
    }

    const requestId = ++eventsReqIdRef.current;
    if (mountedRef.current) {
      setEventsLoading(true);
      setEventsError(null);
    }

    try {
      const fetched = await fetchVisibleEvents(resolveEventsClient());
      if (!mountedRef.current || eventsReqIdRef.current !== requestId) {
        return;
      }
      setEvents(fetched);
    } catch (err) {
      if (mountedRef.current && eventsReqIdRef.current === requestId) {
        setEventsError(getErrorMessage(err, 'Failed to load events.'));
      }
    } finally {
      if (mountedRef.current && eventsReqIdRef.current === requestId) {
        setEventsLoading(false);
      }
    }
  }, [canQueryEvents, resolveEventsClient, resolveOfflineStore]);

  const isEventsTab = route.tab === 'events';
  const activeDetailEventId =
    route.tab === 'events' && route.view.kind === 'detail'
      ? route.view.eventId
      : null;
  const activeScannerEventId =
    route.tab === 'events' && route.view.kind === 'scanner'
      ? route.view.eventId
      : null;

  useEffect(() => {
    if (!isEventsTab) {
      return;
    }
    void refreshEvents();
    return () => {
      eventsReqIdRef.current += 1;
      if (mountedRef.current) {
        setEventsLoading(false);
      }
    };
  }, [isEventsTab, refreshEvents]);

  useEffect(() => {
    if (prevEventsViewKeyRef.current === eventsViewKey) {
      return;
    }
    prevEventsViewKeyRef.current = eventsViewKey;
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
    if (!activeScannerEventId) {
      return;
    }
    void loadScannerState(activeScannerEventId);
  }, [activeScannerEventId, loadScannerState]);

  const handleRegisterEvent = useCallback(
    async (eventId: string): Promise<void> => {
      await runEventMutation(async () => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          await registerForEvent(client, eventId);
          const target = eventsRef.current.find((item) => item.id === eventId);
          let unlockedMeetingUrl: string | null = target?.meeting_url ?? null;
          if (target?.modality === 'online') {
            unlockedMeetingUrl = await fetchEventMeetingUrl(client, eventId);
          }

          if (mountedRef.current) {
            setEvents((current) =>
              current.map((item) =>
                item.id === eventId
                  ? {
                      ...item,
                      is_registered: true,
                      registration_count: item.is_registered
                        ? item.registration_count
                        : item.registration_count + 1,
                      meeting_url:
                        item.modality === 'online'
                          ? unlockedMeetingUrl
                          : item.meeting_url,
                    }
                  : item
              )
            );
            setEventActionMessage('Registration confirmed.');
          }
        } catch (err) {
          if (mountedRef.current) {
            setEventsError(
              getErrorMessage(err, 'Failed to register for event.')
            );
          }
        }
      });
    },
    [resolveEventsClient, runEventMutation]
  );

  const handleCancelRegistration = useCallback(
    async (eventId: string): Promise<void> => {
      await runEventMutation(async () => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const result = await cancelEventRegistration(client, eventId);
          const currentActor = actorRef.current;

          if (mountedRef.current) {
            setEvents((current) =>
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
              })
            );
            setEventActionMessage('Registration cancelled.');
          }
        } catch (err) {
          if (mountedRef.current) {
            setEventsError(
              getErrorMessage(err, 'Failed to cancel event registration.')
            );
          }
        }
      });
    },
    [resolveEventsClient, runEventMutation]
  );

  const handleCreateEvent = useCallback(
    async (input: EventCreateInput): Promise<boolean> => {
      const result = await runEventMutation(async () => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const created = await createEvent(client, input);
          let refreshed: VisibleEvent[] | null = null;
          try {
            refreshed = await fetchVisibleEvents(client);
          } catch {
            refreshed = null;
          }

          if (mountedRef.current) {
            if (refreshed) {
              setEvents(refreshed);
            } else {
              setEvents((current) => [
                {
                  ...created,
                  registration_count: 0,
                  is_registered: false,
                },
                ...current.filter((item) => item.id !== created.id),
              ]);
            }
            preserveActionMessageTargetKeyRef.current = `detail:${created.id}`;
            setEventActionMessage('Event created.');
            setRoute({
              tab: 'events',
              view: { kind: 'detail', eventId: created.id },
            });
          }
          return true;
        } catch (err) {
          if (mountedRef.current) {
            setEventsError(getErrorMessage(err, 'Failed to create event.'));
          }
          return false;
        }
      });
      return result.acquired ? result.value : false;
    },
    [resolveEventsClient, runEventMutation, setRoute]
  );

  const handleUpdateEvent = useCallback(
    async (eventId: string, input: EventUpdateInput): Promise<boolean> => {
      const result = await runEventMutation(async () => {
        if (mountedRef.current) {
          setEventActionMessage(null);
        }

        try {
          const client = resolveEventsClient();
          const updated = await updateEvent(client, eventId, input);
          let refreshed: VisibleEvent[] | null = null;
          try {
            refreshed = await fetchVisibleEvents(client);
          } catch {
            refreshed = null;
          }

          if (mountedRef.current) {
            if (refreshed) {
              setEvents(refreshed);
            } else {
              setEvents((current) =>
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
                )
              );
            }
            preserveActionMessageTargetKeyRef.current = `detail:${eventId}`;
            setEventActionMessage('Event updated.');
            setRoute({
              tab: 'events',
              view: { kind: 'detail', eventId },
            });
          }
          return true;
        } catch (err) {
          if (mountedRef.current) {
            setEventsError(getErrorMessage(err, 'Failed to update event.'));
          }
          return false;
        }
      });
      return result.acquired ? result.value : false;
    },
    [resolveEventsClient, runEventMutation, setRoute]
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
        const [pendingCount, scans] = await Promise.all([
          store.countPendingScans(eventId),
          store.listScansForEvent(eventId),
        ]);
        if (!mountedRef.current || scannerReqIdRef.current !== requestId) {
          return;
        }
        setScannerCache(result.cache);
        setScannerRosterCount(result.rosterCount);
        setScannerPendingCount(pendingCount);
        setScannerScans(scans);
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
    async (eventId: string, rawQrToken: string): Promise<void> => {
      if (scanInFlightRef.current) {
        return;
      }
      scanInFlightRef.current = true;
      const requestId = ++scannerReqIdRef.current;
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
        const scans = await store.listScansForEvent(eventId);
        if (!mountedRef.current || scannerReqIdRef.current !== requestId) {
          return;
        }
        setLastScanResult(scanResult);
        setScannerPendingCount(scanResult.pendingCount);
        setScannerScans(scans);
      } catch (err) {
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerError(
            getErrorMessage(err, 'Failed to process offline QR scan.')
          );
        }
      } finally {
        scanInFlightRef.current = false;
        if (mountedRef.current && scannerReqIdRef.current === requestId) {
          setScannerBusy(false);
        }
      }
    },
    [nowMs, resolveOfflineStore]
  );

  const handleSyncPendingScans = useCallback(
    async (eventId: string): Promise<void> => {
      const normalizedEventId = eventId.toLowerCase();
      if (syncInFlightEventsRef.current.has(normalizedEventId)) {
        return;
      }
      syncInFlightEventsRef.current.add(normalizedEventId);
      if (mountedRef.current) {
        setSyncingScanner(true);
        setScannerError(null);
      }

      try {
        const store = await resolveOfflineStore();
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
        const scans = await store.listScansForEvent(eventId);
        if (!mountedRef.current) {
          return;
        }
        if (activeScannerEventIdRef.current === normalizedEventId) {
          setLastSyncSummary(summary);
          setScannerPendingCount(summary.remainingPendingCount);
          setScannerScans(scans);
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
          setScannerError(
            getErrorMessage(err, 'Failed to sync pending attendance scans.')
          );
        }
      } finally {
        syncInFlightEventsRef.current.delete(normalizedEventId);
        if (mountedRef.current) {
          setSyncingScanner(syncInFlightEventsRef.current.size > 0);
        }
      }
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
          await loadEventAttendance(eventId);
        } catch (err) {
          if (mountedRef.current) {
            setEventsError(
              getErrorMessage(err, 'Failed to finalize auto-checkout.')
            );
          }
        }
      });
    },
    [loadEventAttendance, resolveEventsClient, runEventMutation]
  );

  return {
    events,
    eventsLoading,
    eventsError,
    eventMutating,
    eventActionMessage,
    selectedEventAttendance,
    attendanceLoading,
    scannerCache,
    scannerRosterCount,
    scannerPendingCount,
    scannerScans,
    lastScanResult,
    scannerBusy: scannerBusy || syncingScanner,
    scannerError,
    lastSyncSummary,
    refreshEvents,
    handleRegisterEvent,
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
