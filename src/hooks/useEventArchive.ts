import { useCallback, useEffect, useRef, useState } from 'react';
import type { Announcement } from '../../shared/core-schema';
import type { ArchivedEvent } from '../../shared/events';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  adaptEventsSupabaseClient,
  archiveEvent,
  deleteEvent,
  fetchArchivedAnnouncements,
  fetchArchivedEvents,
  unarchiveEvent,
  type EventsSupabaseClient,
} from '../services/events';
import { formatUserFacingError } from '../utils/userFacingError';

export interface UseEventArchiveParams {
  profileId: string;
  eventsClient?: EventsSupabaseClient;
  enabled: boolean;
  onEventsChanged?: () => Promise<void> | void;
}

export interface UseEventArchiveResult {
  archivedEvents: ArchivedEvent[];
  archivedAnnouncements: Announcement[];
  loading: boolean;
  mutating: boolean;
  errorMessage: string | null;
  actionMessage: string | null;
  refresh: () => Promise<void>;
  archive: (eventId: string) => Promise<boolean>;
  unarchive: (eventId: string) => Promise<boolean>;
  remove: (eventId: string) => Promise<boolean>;
  clearMessages: () => void;
}

export function useEventArchive({
  profileId,
  eventsClient,
  enabled,
  onEventsChanged,
}: UseEventArchiveParams): UseEventArchiveResult {
  const [archivedEvents, setArchivedEvents] = useState<ArchivedEvent[]>([]);
  const [archivedAnnouncements, setArchivedAnnouncements] = useState<
    Announcement[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const errorMessage = mutationError ?? listError;
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const mutatingRef = useRef(false);
  const reqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const canQuery = Boolean(eventsClient) || isSupabaseConfigured();

  const resolveClient = useCallback(
    (): EventsSupabaseClient =>
      eventsClient ?? adaptEventsSupabaseClient(getSupabaseClient()),
    [eventsClient]
  );

  const refresh = useCallback(async (): Promise<void> => {
    if (!canQuery) {
      return;
    }
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const client = resolveClient();
      const [events, announcements] = await Promise.all([
        fetchArchivedEvents(client),
        fetchArchivedAnnouncements(client),
      ]);
      if (mountedRef.current && reqIdRef.current === reqId) {
        setArchivedEvents(events);
        setArchivedAnnouncements(announcements);
        setListError(null);
      }
    } catch (err) {
      if (mountedRef.current && reqIdRef.current === reqId) {
        setListError(
          formatUserFacingError(
            err,
            'We could not load archived items. Pull down to try again.',
            'events-archive'
          )
        );
      }
    } finally {
      if (mountedRef.current && reqIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [canQuery, resolveClient]);

  useEffect(() => {
    reqIdRef.current += 1;
    setArchivedEvents([]);
    setArchivedAnnouncements([]);
    setListError(null);
    setMutationError(null);
    setActionMessage(null);
  }, [profileId]);

  useEffect(() => {
    if (enabled) {
      void refresh();
    }
  }, [enabled, refresh, profileId]);

  const runMutation = useCallback(
    async (
      work: (client: EventsSupabaseClient) => Promise<unknown>,
      successMessage: string,
      fallbackError: string
    ): Promise<boolean> => {
      if (mutatingRef.current || !canQuery) {
        return false;
      }
      mutatingRef.current = true;
      setMutating(true);
      setMutationError(null);
      setActionMessage(null);
      try {
        await work(resolveClient());
        if (mountedRef.current) {
          setActionMessage(successMessage);
        }
        await Promise.all([
          refresh(),
          Promise.resolve(onEventsChanged?.()).catch(() => undefined),
        ]);
        return true;
      } catch (err) {
        if (mountedRef.current) {
          setMutationError(formatUserFacingError(err, fallbackError, 'events-archive'));
        }
        return false;
      } finally {
        mutatingRef.current = false;
        if (mountedRef.current) {
          setMutating(false);
        }
      }
    },
    [canQuery, onEventsChanged, refresh, resolveClient]
  );

  const archive = useCallback(
    (eventId: string) =>
      runMutation(
        (client) => archiveEvent(client, eventId),
        'Event archived. Find it under Archived.',
        'We could not archive that event. Please try again.'
      ),
    [runMutation]
  );

  const unarchive = useCallback(
    (eventId: string) =>
      runMutation(
        (client) => unarchiveEvent(client, eventId),
        'Event restored.',
        'We could not restore that event. Please try again.'
      ),
    [runMutation]
  );

  const remove = useCallback(
    (eventId: string) =>
      runMutation(
        (client) => deleteEvent(client, eventId),
        'Event deleted.',
        'We could not delete that event. Please try again.'
      ),
    [runMutation]
  );

  const clearMessages = useCallback(() => {
    setMutationError(null);
    setActionMessage(null);
  }, []);

  return {
    archivedEvents,
    archivedAnnouncements,
    loading,
    mutating,
    errorMessage,
    actionMessage,
    refresh,
    archive,
    unarchive,
    remove,
    clearMessages,
  };
}
