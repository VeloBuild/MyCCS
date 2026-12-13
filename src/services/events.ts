import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  AnnouncementSchema,
  IsoTimestampSchema,
  SafeHttpUrlSchema,
  type Announcement,
} from '../../shared/core-schema';
import {
  ArchiveEventResponseSchema,
  ArchivedEventSchema,
  DeleteEventResponseSchema,
  UnarchiveEventResponseSchema,
  type ArchiveEventResponse,
  type ArchivedEvent,
  type DeleteEventResponse,
  type UnarchiveEventResponse,
  AttendanceRecordSchema,
  EventBootstrapResponseSchema,
  EventCreateInputSchema,
  EventModalitySchema,
  EventRegistrationSchema,
  EventSchema,
  EventStatusSchema,
  EventUpdateInputSchema,
  OnlineMeetingUrlSchema,
  SyncAttendanceScansRequestSchema,
  SyncAttendanceScansResponseSchema,
  VisibleEventSchema,
  type AttendanceRecord,
  type Event,
  type EventBootstrapResponse,
  type EventCreateInput,
  type EventRegistration,
  type EventUpdateInput,
  type SyncAttendanceScansRequest,
  type SyncAttendanceScansResponse,
  type VisibleEvent,
} from '../../shared/events';
import type { CompressImageResponse } from '../../shared/media-upload';
import { assertPublishableClientKey } from '../../shared/supabase-key-guard';
import {
  uploadCompressedOrgMedia,
  type UploadCompressedOrgMediaParams,
} from './mediaUpload';

const UuidSchema = z.string().uuid();

export const DEFAULT_ATTENDANCE_RECORDS_LIMIT = 1000;
export const MAX_ATTENDANCE_RECORDS_LIMIT = 1000;

const EVENT_COLUMNS_WITHOUT_MEETING_URL =
  'id, organization_id, title, description, flyer_url, modality, capacity, starts_at, ends_at, on_time_grace_mins, late_window_mins, cooldown_secs, auto_checkout_mins, status, created_at, updated_at, deleted_at';
const ATTENDANCE_RECORD_COLUMNS =
  'id, event_id, student_profile_id, checked_in_at, checked_out_at, checkout_source, status';

const SafeEventRowSchema = z
  .object({
    id: UuidSchema,
    organization_id: UuidSchema,
    title: z.string().trim().min(1).max(200),
    description: z.string(),
    flyer_url: SafeHttpUrlSchema.nullable(),
    modality: EventModalitySchema,
    capacity: z.number().int().min(1).nullable(),
    starts_at: IsoTimestampSchema,
    ends_at: IsoTimestampSchema,
    on_time_grace_mins: z.number().int().min(0).max(720),
    late_window_mins: z.number().int().min(0).max(720),
    cooldown_secs: z.number().int().min(1).max(86400),
    auto_checkout_mins: z.number().int().min(1).max(1440),
    status: EventStatusSchema,
    created_at: IsoTimestampSchema,
    updated_at: IsoTimestampSchema,
    deleted_at: IsoTimestampSchema.nullable(),
  })
  .strict()
  .refine((row) => Date.parse(row.ends_at) > Date.parse(row.starts_at), {
    message: 'ends_at must be later than starts_at.',
    path: ['ends_at'],
  });

export type SafeEventRow = z.infer<typeof SafeEventRowSchema>;
export type UpdatedEvent = SafeEventRow & { meeting_url?: string | null };

const VisibleEventsArraySchema = z.array(VisibleEventSchema);

const CancelEventRegistrationResponseSchema = z
  .object({
    cancelled: z.boolean(),
  })
  .strict();

const FinalizeEventAutoCheckoutResponseSchema = z
  .object({
    autoCheckedOutCount: z.number().int().min(0),
  })
  .strict();

export type FetchLike = typeof fetch;

export interface EventsQueryResult<T> {
  data: T | null;
  error: { message: string } | null;
}

export interface EventsSingleTerminal {
  single(): PromiseLike<EventsQueryResult<unknown>>;
}

export interface EventsListTerminal
  extends PromiseLike<EventsQueryResult<unknown[]>> {
  eq(column: string, value: unknown): EventsListTerminal;
  order(
    column: string,
    options?: { ascending?: boolean }
  ): EventsListTerminal;
  limit(count: number): PromiseLike<EventsQueryResult<unknown[]>>;
}

export interface EventsSelectChain {
  eq(column: string, value: unknown): EventsListTerminal;
  order(
    column: string,
    options?: { ascending?: boolean }
  ): EventsListTerminal;
}

export interface EventsTableBuilder {
  select(columns?: string): EventsSelectChain;
  insert(values: Record<string, unknown>): {
    select(columns?: string): EventsSingleTerminal;
  };
  update(values: Record<string, unknown>): {
    eq(
      column: string,
      value: unknown
    ): {
      select(columns?: string): EventsSingleTerminal;
    };
  };
}

export interface EventsSupabaseClient {
  from(relation: string): EventsTableBuilder;
  rpc(
    fn: string,
    params?: Record<string, unknown>
  ): PromiseLike<EventsQueryResult<unknown>>;
  auth?: {
    getSession(): Promise<{
      data: {
        session: {
          access_token?: string;
          user?: { id?: string } | null;
        } | null;
      };
      error: { message: string } | null;
    }>;
  };
}

export type UploadCompressedEventFlyerParams = Omit<
  UploadCompressedOrgMediaParams,
  'kind'
>;

export interface SyncAttendanceScansBatchParams {
  supabaseUrl: string;
  publishableKey: string;
  accessToken: string;
  request: SyncAttendanceScansRequest;
  fetchFn?: FetchLike;
}

export function adaptEventsSupabaseClient(
  client: SupabaseClient
): EventsSupabaseClient {
  return client as unknown as EventsSupabaseClient;
}

function assertHttpBaseUrl(rawUrl: string): string {
  const normalized = rawUrl.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Supabase URL must use http or https protocol.');
    }
  } catch {
    throw new Error('Supabase URL must use http or https protocol.');
  }
  return normalized;
}

function resolveRecordsLimit(limit: number): number {
  return Number.isInteger(limit) && limit > 0
    ? Math.min(limit, MAX_ATTENDANCE_RECORDS_LIMIT)
    : DEFAULT_ATTENDANCE_RECORDS_LIMIT;
}

export async function fetchVisibleEvents(
  client: EventsSupabaseClient,
  organizationId?: string | null
): Promise<VisibleEvent[]> {
  const parsedOrgId =
    organizationId !== undefined && organizationId !== null
      ? UuidSchema.parse(organizationId)
      : null;

  const { data, error } = await client.rpc('list_visible_events', {
    p_organization_id: parsedOrgId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return VisibleEventsArraySchema.parse(data ?? []);
}

export async function fetchEventMeetingUrl(
  client: EventsSupabaseClient,
  eventId: string
): Promise<string> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('get_event_meeting_url', {
    p_event_id: parsedEventId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return OnlineMeetingUrlSchema.parse(data);
}

export async function createEvent(
  client: EventsSupabaseClient,
  input: EventCreateInput
): Promise<Event> {
  const parsedInput = EventCreateInputSchema.parse(input);

  const { data, error } = await client
    .from('events')
    .insert(parsedInput)
    .select(EVENT_COLUMNS_WITHOUT_MEETING_URL)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to create event.');
  }

  const safeRow = SafeEventRowSchema.parse(data);
  return EventSchema.parse({
    ...safeRow,
    meeting_url:
      parsedInput.modality === 'online' ? parsedInput.meeting_url : null,
  });
}

export async function updateEvent(
  client: EventsSupabaseClient,
  eventId: string,
  input: EventUpdateInput
): Promise<UpdatedEvent> {
  const parsedEventId = UuidSchema.parse(eventId);
  const parsedInput = EventUpdateInputSchema.parse(input);

  const { data, error } = await client
    .from('events')
    .update(parsedInput)
    .eq('id', parsedEventId)
    .select(EVENT_COLUMNS_WITHOUT_MEETING_URL)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to update event.');
  }

  const safeRow = SafeEventRowSchema.parse(data);
  if (parsedInput.meeting_url !== undefined) {
    return {
      ...safeRow,
      meeting_url: parsedInput.meeting_url,
    };
  }
  if (safeRow.modality === 'onsite') {
    return {
      ...safeRow,
      meeting_url: null,
    };
  }
  return safeRow;
}

export async function uploadCompressedEventFlyer(
  params: UploadCompressedEventFlyerParams
): Promise<CompressImageResponse> {
  return uploadCompressedOrgMedia({
    ...params,
    kind: 'flyer',
  });
}

export async function registerForEvent(
  client: EventsSupabaseClient,
  eventId: string
): Promise<EventRegistration> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('register_for_event', {
    p_event_id: parsedEventId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return EventRegistrationSchema.parse(data);
}

export async function cancelEventRegistration(
  client: EventsSupabaseClient,
  eventId: string
): Promise<{ cancelled: boolean }> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('cancel_event_registration', {
    p_event_id: parsedEventId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return CancelEventRegistrationResponseSchema.parse(data);
}

export async function fetchEventAttendanceBootstrap(
  client: EventsSupabaseClient,
  eventId: string
): Promise<EventBootstrapResponse> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('get_event_attendance_bootstrap', {
    p_event_id: parsedEventId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return EventBootstrapResponseSchema.parse(data);
}

export async function fetchEventAttendanceRecords(
  client: EventsSupabaseClient,
  eventId: string,
  limit = DEFAULT_ATTENDANCE_RECORDS_LIMIT
): Promise<AttendanceRecord[]> {
  const parsedEventId = UuidSchema.parse(eventId);
  const effectiveLimit = resolveRecordsLimit(limit);

  const { data, error } = await client
    .from('attendance_records')
    .select(ATTENDANCE_RECORD_COLUMNS)
    .eq('event_id', parsedEventId)
    .order('checked_in_at', { ascending: true })
    .limit(effectiveLimit);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => AttendanceRecordSchema.parse(row));
}

export async function fetchMyAttendanceRecords(
  client: EventsSupabaseClient,
  profileId?: string,
  limit = DEFAULT_ATTENDANCE_RECORDS_LIMIT,
  eventId?: string
): Promise<AttendanceRecord[]> {
  const effectiveLimit = resolveRecordsLimit(limit);
  let resolvedProfileId =
    profileId !== undefined ? UuidSchema.parse(profileId) : undefined;
  const parsedEventId =
    eventId !== undefined ? UuidSchema.parse(eventId) : undefined;

  if (
    resolvedProfileId === undefined &&
    typeof client.auth?.getSession === 'function'
  ) {
    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();
    if (sessionError) {
      throw new Error(sessionError.message);
    }
    const sessionUserId = sessionData.session?.user?.id;
    if (sessionUserId) {
      resolvedProfileId = UuidSchema.parse(sessionUserId);
    }
  }

  let query: EventsSelectChain | EventsListTerminal = client
    .from('attendance_records')
    .select(ATTENDANCE_RECORD_COLUMNS);
  if (resolvedProfileId !== undefined) {
    query = query.eq('student_profile_id', resolvedProfileId);
  }
  if (parsedEventId !== undefined) {
    query = query.eq('event_id', parsedEventId);
  }

  const { data, error } = await query
    .order('checked_in_at', { ascending: false })
    .limit(effectiveLimit);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => AttendanceRecordSchema.parse(row));
}

export async function syncAttendanceScansBatch(
  params: SyncAttendanceScansBatchParams
): Promise<SyncAttendanceScansResponse> {
  const accessToken = params.accessToken.trim();
  if (accessToken.length === 0) {
    throw new Error('Authenticated session access token is required.');
  }

  const normalizedBaseUrl = assertHttpBaseUrl(params.supabaseUrl);

  const publishableKey = params.publishableKey.trim();
  if (publishableKey.length === 0) {
    throw new Error('Supabase publishable key is required.');
  }
  assertPublishableClientKey(publishableKey, 'SUPABASE_PUBLISHABLE_KEY');

  const parsedRequest = SyncAttendanceScansRequestSchema.parse(params.request);
  const fetchFn = params.fetchFn ?? globalThis.fetch;

  const response = await fetchFn(
    `${normalizedBaseUrl}/functions/v1/sync-attendance-scans`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: publishableKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(parsedRequest),
    }
  );

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverError =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Failed to sync attendance scans (${response.status}).`;
    throw new Error(serverError);
  }

  const parsedResponse = SyncAttendanceScansResponseSchema.parse(payload);
  if (
    parsedResponse.eventId.toLowerCase() !==
    parsedRequest.eventId.toLowerCase()
  ) {
    throw new Error(
      'Attendance sync response eventId disagreed with request eventId.'
    );
  }

  return parsedResponse;
}

export async function finalizeEventAutoCheckout(
  client: EventsSupabaseClient,
  eventId: string
): Promise<{ autoCheckedOutCount: number }> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('finalize_event_auto_checkout', {
    p_event_id: parsedEventId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return FinalizeEventAutoCheckoutResponseSchema.parse(data);
}

const ArchivedEventsArraySchema = z.array(ArchivedEventSchema);
const ArchivedAnnouncementsArraySchema = z.array(AnnouncementSchema);

export async function fetchArchivedEvents(
  client: EventsSupabaseClient
): Promise<ArchivedEvent[]> {
  const { data, error } = await client.rpc('list_archived_events');
  if (error) {
    throw new Error(error.message);
  }
  return ArchivedEventsArraySchema.parse(data ?? []);
}

export async function archiveEvent(
  client: EventsSupabaseClient,
  eventId: string
): Promise<ArchiveEventResponse> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('archive_event', {
    p_event_id: parsedEventId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return ArchiveEventResponseSchema.parse(data);
}

export async function unarchiveEvent(
  client: EventsSupabaseClient,
  eventId: string
): Promise<UnarchiveEventResponse> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('unarchive_event', {
    p_event_id: parsedEventId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return UnarchiveEventResponseSchema.parse(data);
}

export async function deleteEvent(
  client: EventsSupabaseClient,
  eventId: string
): Promise<DeleteEventResponse> {
  const parsedEventId = UuidSchema.parse(eventId);
  const { data, error } = await client.rpc('delete_event', {
    p_event_id: parsedEventId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return DeleteEventResponseSchema.parse(data);
}

export async function fetchArchivedAnnouncements(
  client: EventsSupabaseClient
): Promise<Announcement[]> {
  const { data, error } = await client.rpc('list_archived_announcements');
  if (error) {
    throw new Error(error.message);
  }
  return ArchivedAnnouncementsArraySchema.parse(data ?? []);
}
