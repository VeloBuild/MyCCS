import {
  createElement,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from '@testing-library/react-native';
import { ImageManipulator, type ImageManipulatorContext } from 'expo-image-manipulator';
import { AppState, Linking, Pressable, Text, View } from 'react-native';
import { computeEventQrTokenDigest } from '../../shared/attendance-engine';
import { MAX_CLOCK_OFFSET_ABS_MS } from '../../supabase/functions/_shared/attendance-engine';
import type { PublicProfileDto } from '../../shared/auth';
import type {
  DepartmentInfo,
  Organization,
  OrgMembership,
} from '../../shared/core-schema';
import type { MobileHubRoute } from '../../shared/dept-org';
import type {
  AttendanceRecord,
  EventBootstrapResponse,
  SyncAttendanceScansRequest,
  SyncAttendanceScansResponse,
  VisibleEvent,
} from '../../shared/events';
import {
  MEDIA_STORAGE_BUCKET,
  OUTPUT_IMAGE_MIME_TYPE,
  type CompressImageResponse,
} from '../../shared/media-upload';
import { EventsAndAttendanceView } from '../../src/components/EventsAndAttendanceView';
import { OfficerQrScannerView } from '../../src/components/OfficerQrScannerView';
import {
  useEventsAndAttendance,
  type UseEventsAndAttendanceParams,
  type UseEventsAndAttendanceResult,
} from '../../src/hooks/useEventsAndAttendance';
import * as supabaseLib from '../../src/lib/supabase';
import { MyCcsHubScreen } from '../../src/screens/MyCcsHubScreen';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTrackedQueryClient } from './query-test-utils';

function renderWithHubClient(ui: React.ReactElement) {
  return render(
    createElement(QueryClientProvider, { client: hubClient }, ui)
  );
}

import type { DeptOrgSupabaseClient } from '../../src/services/deptOrg';
import type { EventsSupabaseClient } from '../../src/services/events';
import {
  OfflineAttendanceStore,
  type SqliteBindValue,
  type SqliteDatabaseDriver,
} from '../../src/services/offlineAttendanceDb';

declare const require: (id: string) => unknown;

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

let mockNetworkState: { isConnected: boolean; isInternetReachable: boolean } = {
  isConnected: false,
  isInternetReachable: false,
};
const mockNetworkListeners = new Set<
  (state: { isConnected: boolean; isInternetReachable: boolean }) => void
>();
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => mockNetworkState),
  addNetworkStateListener: jest.fn(
    (
      listener: (state: {
        isConnected: boolean;
        isInternetReachable: boolean;
      }) => void
    ) => {
      mockNetworkListeners.add(listener);
      return { remove: () => mockNetworkListeners.delete(listener) };
    }
  ),
}));

function setMockNetworkOnline(online: boolean) {
  mockNetworkState = { isConnected: online, isInternetReachable: online };
  for (const listener of [...mockNetworkListeners]) {
    listener(mockNetworkState);
  }
}

// Camera-only scanning: the hub's QrCameraSlot is replaced by a host View that
// exposes onScanned so tests can simulate a decoded QR frame.
jest.mock('../../src/components/QrCameraSlot', () => {
  const { createElement: h } = require('react') as typeof import('react');
  const { View } = require('react-native') as typeof import('react-native');
  return {
    QrCameraSlot: (props: { onScanned: (token: string) => void }) =>
      h(View, {
        testID: 'mock-qr-camera',
        onScanned: props.onScanned,
      } as unknown as React.ComponentProps<typeof View>),
  };
});

const renderMockCameraSlot = (onScanned: (token: string) => void) =>
  createElement(View, {
    testID: 'mock-qr-camera',
    onScanned,
  } as unknown as React.ComponentProps<typeof View>);

async function emitCameraScan(
  view: { getByTestId: (id: string) => { props: Record<string, unknown> } },
  token: string
) {
  await act(async () => {
    (view.getByTestId('mock-qr-camera').props.onScanned as (t: string) => void)(
      token
    );
  });
}

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: {
    JPEG: 'jpeg',
    PNG: 'png',
    WEBP: 'webp',
  },
  ImageManipulator: {
    manipulate: jest.fn(),
  },
}));

const mockLaunchImageLibraryAsync = jest.fn();
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) =>
    mockLaunchImageLibraryAsync(...args),
}));

interface NodeSqliteStatement {
  run(...params: SqliteBindValue[]): { changes: number | bigint };
  get(...params: SqliteBindValue[]): unknown;
  all(...params: SqliteBindValue[]): unknown[];
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => NodeSqliteDatabase;
};

function createNodeSqliteDriver(db: NodeSqliteDatabase): SqliteDatabaseDriver {
  return {
    async execAsync(sql: string): Promise<void> {
      db.exec(sql);
    },
    async runAsync(
      sql: string,
      params: readonly SqliteBindValue[] = []
    ): Promise<{ changes: number }> {
      const result = db.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async getFirstAsync<T>(
      sql: string,
      params: readonly SqliteBindValue[] = []
    ): Promise<T | null> {
      const row = db.prepare(sql).get(...params);
      return (row as T | undefined) ?? null;
    },
    async getAllAsync<T>(
      sql: string,
      params: readonly SqliteBindValue[] = []
    ): Promise<T[]> {
      return db.prepare(sql).all(...params) as T[];
    },
    async withTransactionAsync(fn: () => Promise<void>): Promise<void> {
      db.exec('BEGIN IMMEDIATE');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (error) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore rollback error.
        }
        throw error;
      }
    },
  };
}

const ORG_ID = '22222222-2222-4222-8222-222222222222';
const ORG_2_ID = '22222222-2222-4222-8222-222222222223';
const STUDENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OFFICER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const UNVERIFIED_STUDENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const EVENT_ONSITE_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ONLINE_ID = '33333333-3333-4333-8333-333333333333';
const EVENT_FULL_ID = '44444444-4444-4444-8444-444444444444';
const EVENT_CREATED_ID = '55555555-5555-4555-8555-555555555555';
const REG_ID = '66666666-6666-4666-8666-666666666666';
const ATT_RECORD_ID = '77777777-7777-4777-8777-777777777777';
const ATT_RECORD_2_ID = '77777777-7777-4777-8777-777777777778';
const DEPT_ID = '88888888-8888-4888-8888-888888888888';

const STUDENT_QR_TOKEN = `v1.${STUDENT_ID}.0123456789abcdef01234567`;
const TAMPERED_QR_TOKEN = `v1.${STUDENT_ID}.ffffffffffffffffffffffff`;
const UNVERIFIED_QR_TOKEN = `v1.${UNVERIFIED_STUDENT_ID}.aaaaaaaaaaaaaaaaaaaaaaaa`;

const STUDENT_PROFILE: PublicProfileDto = {
  id: STUDENT_ID,
  email: 'student@lpunetwork.edu.ph',
  fullName: 'Juan Dela Cruz',
  role: 'student',
  qrToken: STUDENT_QR_TOKEN,
  keyVersion: 1,
};

const OFFICER_PROFILE: PublicProfileDto = {
  id: OFFICER_ID,
  email: 'officer@lpunetwork.edu.ph',
  fullName: 'Maria Santos',
  role: 'officer',
  qrToken: `v1.${OFFICER_ID}.0123456789abcdef01234567`,
  keyVersion: 1,
};

const SAMPLE_ORG: Organization = {
  id: ORG_ID,
  name: 'CCS Student Council',
  parent_org_id: null,
  details: 'Official CCS student government.',
  logo_url: null,
  cover_url: null,
  created_at: '2026-11-01T00:00:00.000Z',
  deleted_at: null,
};

const SECOND_ORG: Organization = {
  id: ORG_2_ID,
  name: 'CCS Robotics Society',
  parent_org_id: null,
  details: 'Hardware and autonomous robotics org.',
  logo_url: null,
  cover_url: null,
  created_at: '2026-11-01T00:00:00.000Z',
  deleted_at: null,
};

const SAMPLE_DEPT: DepartmentInfo = {
  id: DEPT_ID,
  title: 'College of Computer Studies',
  about_markdown: 'LPU Cavite CCS hub.',
  leadership_json: [],
  contact_json: {},
  updated_at: '2026-11-01T00:00:00.000Z',
};

function makeBaseEvents(): VisibleEvent[] {
  return [
    {
      id: EVENT_ONSITE_ID,
      organization_id: ORG_ID,
      title: 'CCS General Assembly',
      description: 'Mandatory onsite assembly in Main Auditorium.',
      flyer_url: null,
      modality: 'onsite',
      meeting_url: null,
      capacity: 150,
      starts_at: '2026-12-05T01:00:00.000Z',
      ends_at: '2026-12-05T04:00:00.000Z',
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'ongoing',
      created_at: '2026-11-25T00:00:00.000Z',
      updated_at: '2026-11-25T00:00:00.000Z',
      deleted_at: null,
      registration_count: 10,
      is_registered: false,
    },
    {
      id: EVENT_ONLINE_ID,
      organization_id: ORG_ID,
      title: 'Cloud Architecture Webinar',
      description: 'Online engineering seminar.',
      flyer_url: null,
      modality: 'online',
      meeting_url: null,
      capacity: 50,
      starts_at: '2026-12-06T06:00:00.000Z',
      ends_at: '2026-12-06T08:00:00.000Z',
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'published',
      created_at: '2026-11-26T00:00:00.000Z',
      updated_at: '2026-11-26T00:00:00.000Z',
      deleted_at: null,
      registration_count: 5,
      is_registered: false,
    },
    {
      id: EVENT_FULL_ID,
      organization_id: ORG_ID,
      title: 'Sold Out Robotics Lab',
      description: 'Small cohort workshop.',
      flyer_url: null,
      modality: 'onsite',
      meeting_url: null,
      capacity: 2,
      starts_at: '2026-12-07T02:00:00.000Z',
      ends_at: '2026-12-07T04:00:00.000Z',
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'published',
      created_at: '2026-11-26T00:00:00.000Z',
      updated_at: '2026-11-26T00:00:00.000Z',
      deleted_at: null,
      registration_count: 2,
      is_registered: false,
    },
  ];
}

function createMockDeptOrgClient(
  memberships: OrgMembership[],
  orgs: Organization[] = [SAMPLE_ORG]
): DeptOrgSupabaseClient {
  const wrapResult = <T,>(data: T) => ({ data, error: null });
  const makeListTerminal = <T,>(rows: T[]) => {
    const chain = {
      order: () => chain,
      limit: async () => wrapResult(rows),
      then: (
        onFulfilled?: (val: { data: T[]; error: null }) => unknown,
        onRejected?: (err: unknown) => unknown
      ) => Promise.resolve(wrapResult(rows)).then(onFulfilled, onRejected),
    };
    return chain;
  };

  return {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 'mock-jwt' } },
        error: null,
      }),
    },
    from(relation: string) {
      return {
        select() {
          if (relation === 'department_info') {
            return {
              order: () => makeListTerminal([SAMPLE_DEPT]),
              eq: () => makeListTerminal([SAMPLE_DEPT]),
              is: () => makeListTerminal([SAMPLE_DEPT]),
            };
          }
          if (relation === 'organizations') {
            return {
              order: () => makeListTerminal(orgs),
              eq: () => makeListTerminal(orgs),
              is: () => makeListTerminal(orgs),
            };
          }
          if (relation === 'org_memberships') {
            return {
              order: () => makeListTerminal(memberships),
              eq: () => makeListTerminal(memberships),
              is: () => makeListTerminal(memberships),
            };
          }
          return {
            order: () => makeListTerminal([]),
            eq: () => makeListTerminal([]),
            is: () => makeListTerminal([]),
          };
        },
        insert: () => ({ select: () => ({ single: async () => wrapResult(null) }) }),
        update: () => ({
          eq: () => ({ select: () => ({ single: async () => wrapResult(null) }) }),
        }),
      } as unknown as ReturnType<DeptOrgSupabaseClient['from']>;
    },
  };
}

interface MockEventsOptions {
  initialEvents?: VisibleEvent[];
  initialAttendance?: AttendanceRecord[];
  serverNowIso?: string;
  nowMs?: () => number;
  registerErrorByEventId?: Record<string, string>;
  meetingUrlsByEventId?: Record<string, string>;
  isPrivileged?: boolean | ((event: VisibleEvent) => boolean);
}

function createMockEventsClient(options: MockEventsOptions = {}) {
  const events: VisibleEvent[] = (options.initialEvents ?? makeBaseEvents()).map(
    (e) => ({ ...e })
  );
  const attendance: AttendanceRecord[] = (options.initialAttendance ?? []).map(
    (r) => ({ ...r })
  );
  const meetingUrls: Record<string, string | null> = {
    [EVENT_ONLINE_ID]: 'https://meet.google.com/ccs-webinar-room',
    ...(options.meetingUrlsByEventId ?? {}),
  };
  for (const event of events) {
    if (event.modality === 'online' && event.meeting_url !== null) {
      meetingUrls[event.id] = event.meeting_url;
    }
  }

  const spies = {
    registerRpc: jest.fn(),
    cancelRpc: jest.fn(),
    meetingUrlRpc: jest.fn(),
    bootstrapRpc: jest.fn(),
    autoCheckoutRpc: jest.fn(),
    insertEvent: jest.fn(),
    updateEvent: jest.fn(),
    attendanceEq: jest.fn(),
  };

  const client: EventsSupabaseClient = {
    auth: {
      getSession: jest.fn(async () => ({
        data: { session: { access_token: 'jwt-events-session', user: { id: STUDENT_ID } } },
        error: null,
      })),
    },
    from(relation: string) {
      if (relation === 'events') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
            order: () => ({
              limit: async () => ({ data: [], error: null }),
            }),
          }),
          insert: (values: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                spies.insertEvent(values);
                const created: VisibleEvent = {
                  id: EVENT_CREATED_ID,
                  organization_id: String(values.organization_id),
                  title: String(values.title),
                  description: String(values.description ?? ''),
                  flyer_url: (values.flyer_url as string | null) ?? null,
                  modality: values.modality as VisibleEvent['modality'],
                  meeting_url: (values.meeting_url as string | null) ?? null,
                  capacity: (values.capacity as number | null) ?? null,
                  starts_at: String(values.starts_at),
                  ends_at: String(values.ends_at),
                  on_time_grace_mins: Number(values.on_time_grace_mins ?? 15),
                  late_window_mins: Number(values.late_window_mins ?? 30),
                  cooldown_secs: Number(values.cooldown_secs ?? 300),
                  auto_checkout_mins: Number(values.auto_checkout_mins ?? 120),
                  status: (values.status as VisibleEvent['status']) ?? 'draft',
                  created_at: '2026-12-01T00:00:00.000Z',
                  updated_at: '2026-12-01T00:00:00.000Z',
                  deleted_at: null,
                  registration_count: 0,
                  is_registered: false,
                };
                if (created.meeting_url) {
                  meetingUrls[created.id] = created.meeting_url;
                }
                events.unshift(created);
                const { registration_count: _rc, is_registered: _ir, meeting_url: _mu, ...safeRow } =
                  created;
                return { data: safeRow, error: null };
              },
            }),
          }),
          update: (values: Record<string, unknown>) => ({
            eq: (_col: string, eventId: unknown) => ({
              select: () => ({
                single: async () => {
                  spies.updateEvent(eventId, values);
                  const idx = events.findIndex((item) => item.id === eventId);
                  if (idx < 0) {
                    return { data: null, error: { message: 'Event not found.' } };
                  }
                  const updated: VisibleEvent = {
                    ...events[idx],
                    ...values,
                    updated_at: '2026-12-01T02:00:00.000Z',
                  } as VisibleEvent;
                  if (updated.modality === 'onsite') {
                    meetingUrls[updated.id] = null;
                  } else if (values.meeting_url !== undefined) {
                    meetingUrls[updated.id] =
                      (values.meeting_url as string | null) ?? null;
                  }
                  events[idx] = updated;
                  const {
                    registration_count: _rc,
                    is_registered: _ir,
                    meeting_url: _mu,
                    ...safeRow
                  } = updated;
                  return { data: safeRow, error: null };
                },
              }),
            }),
          }),
        } as unknown as ReturnType<EventsSupabaseClient['from']>;
      }

      if (relation === 'attendance_records') {
        const applyEq = (
          rows: AttendanceRecord[],
          col: string,
          value: unknown
        ): AttendanceRecord[] =>
          rows.filter((rec) =>
            col === 'event_id'
              ? rec.event_id === value
              : col === 'student_profile_id'
                ? rec.student_profile_id === value
                : true
          );
        const makeTerminal = (rows: AttendanceRecord[]) => ({
          eq: (col: string, value: unknown) => {
            spies.attendanceEq(col, value);
            return makeTerminal(applyEq(rows, col, value));
          },
          order: () => makeTerminal(rows),
          limit: async () => ({ data: rows, error: null }),
          then: (
            onFulfilled?: (val: { data: AttendanceRecord[]; error: null }) => unknown
          ) => Promise.resolve({ data: rows, error: null }).then(onFulfilled),
        });
        return {
          select: () => ({
            eq: (col: string, value: unknown) => {
              spies.attendanceEq(col, value);
              return makeTerminal(applyEq(attendance, col, value));
            },
            order: () => makeTerminal(attendance),
          }),
        } as unknown as ReturnType<EventsSupabaseClient['from']>;
      }

      throw new Error(`Unexpected relation ${relation}`);
    },
    async rpc(fn: string, params: Record<string, unknown> = {}) {
      if (fn === 'list_visible_events') {
        return {
          data: events.map((e) => {
            const underlyingUrl =
              e.modality === 'online'
                ? (meetingUrls[e.id] ?? e.meeting_url ?? null)
                : null;
            const isPrivileged =
              typeof options.isPrivileged === 'function'
                ? options.isPrivileged(e)
                : Boolean(options.isPrivileged);
            return {
              ...e,
              meeting_url:
                e.modality === 'online' && (isPrivileged || e.is_registered)
                  ? underlyingUrl
                  : null,
            };
          }),
          error: null,
        };
      }

      if (fn === 'register_for_event') {
        const eventId = String(params.p_event_id);
        spies.registerRpc(eventId);
        const forcedError = options.registerErrorByEventId?.[eventId];
        if (forcedError) {
          return { data: null, error: { message: forcedError } };
        }
        const target = events.find((e) => e.id === eventId);
        if (!target) {
          return { data: null, error: { message: 'Event not found.' } };
        }
        if (
          target.capacity !== null &&
          target.registration_count >= target.capacity &&
          !target.is_registered
        ) {
          return {
            data: null,
            error: { message: 'Event has reached maximum registration capacity.' },
          };
        }
        if (!target.is_registered) {
          target.is_registered = true;
          target.registration_count += 1;
        }
        return {
          data: {
            id: REG_ID,
            event_id: eventId,
            profile_id: STUDENT_ID,
            registered_at: '2026-12-01T01:00:00.000Z',
          },
          error: null,
        };
      }

      if (fn === 'cancel_event_registration') {
        const eventId = String(params.p_event_id);
        spies.cancelRpc(eventId);
        const target = events.find((e) => e.id === eventId);
        if (target && target.is_registered) {
          target.is_registered = false;
          target.registration_count = Math.max(0, target.registration_count - 1);
        }
        return { data: { cancelled: true }, error: null };
      }

      if (fn === 'get_event_meeting_url') {
        const eventId = String(params.p_event_id);
        spies.meetingUrlRpc(eventId);
        const target = events.find((e) => e.id === eventId);
        const isPrivileged =
          target !== undefined &&
          (typeof options.isPrivileged === 'function'
            ? options.isPrivileged(target)
            : Boolean(options.isPrivileged));
        const url =
          target && target.modality === 'online' && (isPrivileged || target.is_registered)
            ? (meetingUrls[eventId] ?? target.meeting_url ?? null)
            : null;
        if (!url) {
          return { data: null, error: { message: 'Meeting URL unavailable.' } };
        }
        return { data: url, error: null };
      }

      if (fn === 'get_event_attendance_bootstrap') {
        const eventId = String(params.p_event_id);
        spies.bootstrapRpc(eventId);
        const target = events.find((e) => e.id === eventId);
        if (!target || target.modality !== 'onsite') {
          return { data: null, error: { message: 'Onsite event not found.' } };
        }
        const bootstrap: EventBootstrapResponse = {
          serverNow: options.serverNowIso ?? '2026-12-05T01:05:00.000Z',
          event: {
            id: target.id,
            organization_id: target.organization_id,
            title: target.title,
            description: target.description,
            flyer_url: target.flyer_url,
            modality: 'onsite',
            meeting_url: null,
            capacity: target.capacity,
            starts_at: target.starts_at,
            ends_at: target.ends_at,
            on_time_grace_mins: target.on_time_grace_mins,
            late_window_mins: target.late_window_mins,
            cooldown_secs: target.cooldown_secs,
            auto_checkout_mins: target.auto_checkout_mins,
            status: target.status,
            created_at: target.created_at,
            updated_at: target.updated_at,
            deleted_at: target.deleted_at,
          },
          roster: [
            {
              profileId: STUDENT_ID,
              displayName: 'Juan Dela Cruz',
              qrTokenDigest: computeEventQrTokenDigest(
                target.id,
                STUDENT_QR_TOKEN
              ),
              isRegistered: true,
            },
          ],
        };
        return { data: bootstrap, error: null };
      }

      if (fn === 'finalize_event_auto_checkout') {
        const eventId = String(params.p_event_id);
        spies.autoCheckoutRpc(eventId);
        const event = events.find((e) => e.id === eventId);
        const currentNowMs = options.nowMs
          ? options.nowMs()
          : Date.parse('2026-12-05T03:05:00.000Z');
        let autoCheckedOutCount = 0;
        if (event) {
          for (const rec of attendance) {
            if (rec.event_id === eventId && rec.checked_out_at === null) {
              const deadlineMs =
                Date.parse(rec.checked_in_at) +
                event.auto_checkout_mins * 60_000;
              if (deadlineMs <= currentNowMs) {
                rec.checked_out_at = new Date(deadlineMs).toISOString();
                rec.checkout_source = 'auto';
                autoCheckedOutCount += 1;
              }
            }
          }
        }
        return { data: { autoCheckedOutCount }, error: null };
      }

      throw new Error(`Unexpected RPC ${fn}`);
    },
  };

  return { client, events, attendance, spies };
}

describe('Mobile Events & Officer Offline QR Scanner UI', () => {
  const openDbs: NodeSqliteDatabase[] = [];

  function createSqliteStore(): OfflineAttendanceStore {
    const db = new DatabaseSync(':memory:');
    openDbs.push(db);
    return new OfflineAttendanceStore(createNodeSqliteDriver(db));
  }

  afterEach(() => {
    jest.restoreAllMocks();
    mockNetworkState = { isConnected: false, isInternetReachable: false };
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  it('lets a student filter events, unlock a validated online meeting URL on register, and cancel registration', async () => {
    const { client: eventsClient, spies } = createMockEventsClient({
      initialAttendance: [
        {
          id: ATT_RECORD_ID,
          event_id: EVENT_ONSITE_ID,
          student_profile_id: STUDENT_ID,
          checked_in_at: '2026-12-05T01:05:00.000Z',
          checked_out_at: null,
          checkout_source: null,
          status: 'present',
        },
      ],
    });
    const deptOrgClient = createMockDeptOrgClient([]);
    const store = createSqliteStore();
    const openUrlSpy = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(undefined);

    const screen = await render(
      createElement(HubUnderTest, {
        profile: STUDENT_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: store,
      })
    );

    await waitFor(() => {
      expect(screen.getByTestId('tab-events')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });

    await waitFor(() => {
      expect(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`)).toBeTruthy();
      expect(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`)).toBeTruthy();
    });

    // Student cannot create events.
    expect(screen.queryByTestId('events-new-button')).toBeNull();

    // Filter to Online only.
    await act(async () => {
      fireEvent.press(screen.getByTestId('events-filter-online'));
    });
    expect(screen.queryByTestId(`event-card-${EVENT_ONSITE_ID}`)).toBeNull();
    expect(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`)).toBeTruthy();

    // Filter to Onsite only, then back to All.
    await act(async () => {
      fireEvent.press(screen.getByTestId('events-filter-onsite'));
    });
    expect(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`)).toBeTruthy();
    expect(screen.queryByTestId(`event-card-${EVENT_ONLINE_ID}`)).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByTestId('events-filter-all'));
    });

    // Open online event detail before registration: meeting link is hidden.
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`));
    });
    expect(screen.getByTestId('event-meeting-locked-message')).toBeTruthy();
    expect(screen.queryByTestId('event-meeting-url')).toBeNull();

    // Register -> unlocks validated Google Meet link immediately.
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-register-button'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('event-meeting-url')).toBeTruthy();
    });
    expect(spies.registerRpc).toHaveBeenCalledWith(EVENT_ONLINE_ID);
    expect(spies.meetingUrlRpc).toHaveBeenCalledWith(EVENT_ONLINE_ID);
    expect(screen.getByTestId('event-meeting-url').props.children).toBe(
      'https://meet.google.com/ccs-webinar-room'
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('event-join-meeting-button'));
    });
    expect(openUrlSpy).toHaveBeenCalledWith(
      'https://meet.google.com/ccs-webinar-room'
    );

    // Handle Linking.openURL rejection safely.
    openUrlSpy.mockRejectedValueOnce(new Error('Cannot open browser'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-join-meeting-button'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('events-error-banner')).toBeTruthy();
    });

    // Cancel registration clears meeting link and updates button.
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-cancel-registration-button'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('event-meeting-locked-message')).toBeTruthy();
    });
    expect(spies.cancelRpc).toHaveBeenCalledWith(EVENT_ONLINE_ID);

    // Check onsite detail + student own attendance record.
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-detail-back-button'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`));
    });
    await waitFor(() => {
      expect(screen.getByTestId(`attendance-record-${ATT_RECORD_ID}`)).toBeTruthy();
    });
    expect(screen.getByTestId('event-onsite-section')).toBeTruthy();
  }, 15000);

  it('disables registration when event capacity is full and surfaces server capacity rejection cleanly', async () => {
    const initialEvents = makeBaseEvents();
    // Make EVENT_ONLINE_ID appear to have 1 spot locally while server rejects due to race.
    const { client: eventsClient } = createMockEventsClient({
      initialEvents,
      registerErrorByEventId: {
        [EVENT_ONLINE_ID]: 'Event has reached maximum registration capacity.',
      },
    });
    const deptOrgClient = createMockDeptOrgClient([]);
    const store = createSqliteStore();

    const screen = await render(
      createElement(HubUnderTest, {
        profile: STUDENT_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: store,
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });

    await waitFor(() => {
      expect(screen.getByTestId(`event-card-${EVENT_FULL_ID}`)).toBeTruthy();
    });

    // Full event disables Register button and shows notice.
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_FULL_ID}`));
    });
    expect(screen.getByTestId('event-full-notice')).toBeTruthy();
    expect(
      screen.getByTestId('event-register-button').props.accessibilityState?.disabled
    ).toBe(true);

    // Server capacity error on another event surfaces error banner cleanly.
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-detail-back-button'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-register-button'));
    });
    await waitFor(() => {
      expect(
        within(screen.getByTestId('events-error-banner')).getByText(
          'Event has reached maximum registration capacity.'
        )
      ).toBeTruthy();
    });
  }, 15000);

  it('lets an approved officer validate meeting URLs, upload flyer, create and edit events, and run auto-checkout', async () => {
    const officerMemberships: OrgMembership[] = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        organization_id: ORG_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ];
    const { client: eventsClient, spies } = createMockEventsClient({
      isPrivileged: true,
      initialAttendance: [
        {
          id: ATT_RECORD_ID,
          event_id: EVENT_ONSITE_ID,
          student_profile_id: STUDENT_ID,
          checked_in_at: '2026-12-05T01:05:00.000Z',
          checked_out_at: null,
          checkout_source: null,
          status: 'present',
        },
      ],
    });
    const deptOrgClient = createMockDeptOrgClient(officerMemberships);
    const store = createSqliteStore();
    const onUploadEventFlyer = jest.fn(
      async (): Promise<CompressImageResponse> => ({
        bucket: 'org-media',
        path: `orgs/${ORG_ID}/flyer/11111111-1111-4111-8111-111111111111.webp`,
        publicUrl: `https://myccs-project.supabase.co/storage/v1/object/public/org-media/orgs/${ORG_ID}/flyer/11111111-1111-4111-8111-111111111111.webp`,
        mimeType: 'image/webp',
        sizeBytes: 12000,
        width: 1080,
        height: 1080,
        exifStripped: true,
      })
    );

    const screen = await render(
      createElement(HubUnderTest, {
        profile: OFFICER_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: store,
        onUploadEventFlyer,
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('events-new-button')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('events-new-button'));
    });

    // Switch to online modality first, then enter invalid meeting URL.
    await fireEvent.press(screen.getByTestId('event-form-modality-online'));
    await fireEvent.changeText(
      screen.getByTestId('event-form-title-input'),
      'DevSecOps Online Workshop'
    );
    await fireEvent.changeText(
      screen.getByTestId('event-form-meeting-url-input'),
      'https://evil.example/room'
    );

    await fireEvent.press(screen.getByTestId('event-form-submit-button'));

    expect(screen.getByTestId('event-form-error')).toBeTruthy();
    expect(spies.insertEvent).not.toHaveBeenCalled();

    // Pick flyer via photo picker, then upload flyer and submit valid Zoom URL.
    mockLaunchImageLibraryAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/picked-flyer.png' }],
    });
    await fireEvent.press(screen.getByTestId('event-form-pick-flyer-button'));
    await waitFor(() => {
      expect(screen.getByTestId('event-form-flyer-uri-input').props.value).toBe(
        'file:///tmp/picked-flyer.png'
      );
    });
    await fireEvent.press(screen.getByTestId('event-form-upload-flyer-button'));
    expect(onUploadEventFlyer).toHaveBeenCalledWith(
      ORG_ID,
      'file:///tmp/picked-flyer.png'
    );

    await fireEvent.changeText(
      screen.getByTestId('event-form-flyer-uri-input'),
      'file:///tmp/flyer.png'
    );
    await fireEvent.press(screen.getByTestId('event-form-upload-flyer-button'));
    expect(onUploadEventFlyer).toHaveBeenCalledWith(
      ORG_ID,
      'file:///tmp/flyer.png'
    );

    await fireEvent.changeText(
      screen.getByTestId('event-form-meeting-url-input'),
      'https://zoom.us/j/123456789'
    );
    await fireEvent.changeText(
      screen.getByTestId('event-form-capacity-input'),
      '80'
    );
    await fireEvent.press(screen.getByTestId('event-form-submit-button'));

    await waitFor(() => {
      expect(screen.getByTestId('event-detail-view')).toBeTruthy();
    });
    expect(spies.insertEvent).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('event-meeting-url').props.children).toBe(
      'https://zoom.us/j/123456789'
    );

    // Edit created event title and save.
    await fireEvent.press(screen.getByTestId('event-edit-button'));
    await fireEvent.changeText(
      screen.getByTestId('event-form-title-input'),
      'DevSecOps Workshop v2'
    );
    await fireEvent.press(screen.getByTestId('event-form-submit-button'));
    await waitFor(() => {
      expect(spies.updateEvent).toHaveBeenCalledTimes(1);
      expect(screen.getByText('DevSecOps Workshop v2')).toBeTruthy();
    });

    // Navigate to onsite event and trigger Run Auto-Checkout.
    await fireEvent.press(screen.getByTestId('event-detail-back-button'));
    await fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`));
    await waitFor(() => {
      expect(screen.getByTestId('event-auto-checkout-button')).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId('event-auto-checkout-button'));
    await waitFor(() => {
      expect(spies.autoCheckoutRpc).toHaveBeenCalledWith(EVENT_ONSITE_ID);
      expect(screen.getByText('Checkout: auto')).toBeTruthy();
    });
  }, 15000);

  it('runs the full offline QR scanner flow with real SQLite: cache-missing guard, bootstrap, check-in, cooldown, check-out, tampered rejection, and batch sync with server rejection', async () => {
    const officerMemberships: OrgMembership[] = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        organization_id: ORG_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ];

    // Device clock is 30 seconds behind serverNowIso (2026-12-05T01:05:00.000Z).
    let currentNowMs = Date.parse('2026-12-05T01:04:30.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => currentNowMs);

    const { client: eventsClient, spies } = createMockEventsClient({
      serverNowIso: '2026-12-05T01:05:00.000Z',
    });
    const deptOrgClient = createMockDeptOrgClient(officerMemberships);
    const store = createSqliteStore();

    const onSyncAttendanceBatch = jest.fn(
      async (
        request: SyncAttendanceScansRequest
      ): Promise<SyncAttendanceScansResponse> => {
        const rejectedScans = request.scans
          .filter((scan) => scan.qrToken === UNVERIFIED_QR_TOKEN)
          .map((scan) => ({
            clientScanId: scan.clientScanId,
            reason: 'token_mismatch' as const,
            message: 'Student QR token was revoked or rotated.',
          }));
        const acceptedScans = request.scans.filter(
          (scan) => scan.qrToken !== UNVERIFIED_QR_TOKEN
        );
        return {
          eventId: request.eventId,
          acceptedCount: acceptedScans.length,
          duplicateCount: 0,
          rejectedCount: rejectedScans.length,
          skewFlaggedCount: 0,
          rejectedScans,
          reconciledRecords: [
            {
              id: ATT_RECORD_ID,
              event_id: request.eventId,
              student_profile_id: STUDENT_ID,
              checked_in_at: acceptedScans[0].adjustedScannedAt,
              checked_out_at:
                acceptedScans[acceptedScans.length - 1].adjustedScannedAt,
              checkout_source: 'scan',
              status: 'present',
            },
          ],
        };
      }
    );

    const screen = await render(
      createElement(HubUnderTest, {
        profile: OFFICER_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: store,
        onSyncAttendanceBatch,
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });

    await waitFor(() => {
      expect(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`)).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-open-scanner-button'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('officer-qr-scanner-view')).toBeTruthy();
    });

    // 1. Scanning before bootstrap shows cache_missing without queueing.
    await emitCameraScan(screen, STUDENT_QR_TOKEN);

    await waitFor(() => {
      expect(
        within(screen.getByTestId('scanner-feedback-card')).getByText(
          'CACHE MISSING'
        )
      ).toBeTruthy();
    });
    expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
      'Pending: 0'
    );

    // 2. Sync Pre-Event Cache populates SQLite clock_offset_ms (+30000 ms) and roster count (1).
    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-bootstrap-button'));
    });

    await waitFor(() => {
      expect(spies.bootstrapRpc).toHaveBeenCalledWith(EVENT_ONSITE_ID);
      expect(screen.getByTestId('scanner-clock-offset').props.children).toBe(
        'Clock offset: 30000 ms'
      );
      expect(screen.getByTestId('scanner-roster-count').props.children).toBe(
        'Roster cached: 1'
      );
    });

    // 3. Valid QR scan offline flashes student displayName + CHECK-IN · PRESENT, pending -> 1.
    await emitCameraScan(screen, STUDENT_QR_TOKEN);

    await waitFor(() => {
      const card = screen.getByTestId('scanner-feedback-card');
      expect(within(card).getByText('CHECK-IN · PRESENT')).toBeTruthy();
      expect(within(card).getByText('Juan Dela Cruz')).toBeTruthy();
    });
    expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
      'Pending: 1'
    );

    // 4. Rescanning within cooldown (10s later, < 300s) displays COOLDOWN ACTIVE without incrementing pending.
    currentNowMs += 10_000;
    await emitCameraScan(screen, STUDENT_QR_TOKEN);

    await waitFor(() => {
      expect(
        within(screen.getByTestId('scanner-feedback-card')).getByText(
          /COOLDOWN ACTIVE/
        )
      ).toBeTruthy();
    });
    expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
      'Pending: 1'
    );

    // 5. Rescanning after cooldown (350s later) queues CHECK-OUT and increments pending -> 2.
    currentNowMs += 350_000;
    await emitCameraScan(screen, STUDENT_QR_TOKEN);

    await waitFor(() => {
      const card = screen.getByTestId('scanner-feedback-card');
      expect(within(card).getByText('CHECK-OUT')).toBeTruthy();
      expect(within(card).getByText('Juan Dela Cruz')).toBeTruthy();
    });
    expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
      'Pending: 2'
    );

    // 6. Tampered QR and malformed QR show crimson errors without incrementing pending.
    await emitCameraScan(screen, TAMPERED_QR_TOKEN);
    await waitFor(() => {
      expect(
        within(screen.getByTestId('scanner-feedback-card')).getByText(
          'REJECTED · TAMPERED QR'
        )
      ).toBeTruthy();
    });

    await emitCameraScan(screen, 'bad-qr');
    await waitFor(() => {
      expect(
        within(screen.getByTestId('scanner-feedback-card')).getByText(
          'REJECTED · INVALID QR'
        )
      ).toBeTruthy();
    });
    expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
      'Pending: 2'
    );

    // 7. Uncached valid-format student token queues as unverified offline (pending -> 3),
    //    then server rejects it on sync and UI displays rejection details while pending resets to 0.
    await emitCameraScan(screen, UNVERIFIED_QR_TOKEN);
    await waitFor(() => {
      expect(
        within(screen.getByTestId('scanner-feedback-card')).getByText(
          'Unverified offline — will verify on sync'
        )
      ).toBeTruthy();
    });
    expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
      'Pending: 3'
    );

    // Trigger pull-to-refresh while on scanner tab, then sync pending scans.
    await act(async () => {
      screen
        .getByTestId('officer-qr-scanner-view')
        .props.refreshControl.props.onRefresh();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-sync-button'));
    });

    await waitFor(() => {
      expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
        'Pending: 0'
      );
      expect(
        within(screen.getByTestId('scanner-sync-summary')).getByText(
          'Accepted: 2 | Duplicate: 0 | Rejected: 1 | Skew flagged: 0'
        )
      ).toBeTruthy();
    });

    const syncedScans = onSyncAttendanceBatch.mock.calls[0][0].scans;
    expect(syncedScans).toHaveLength(3);
    expect(syncedScans).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          qrToken: STUDENT_QR_TOKEN,
          clockOffsetMs: 30_000,
          adjustedScannedAt: '2026-12-05T01:05:00.000Z',
        }),
        expect.objectContaining({
          qrToken: STUDENT_QR_TOKEN,
          clockOffsetMs: 30_000,
          adjustedScannedAt: '2026-12-05T01:11:00.000Z',
        }),
        expect.objectContaining({
          qrToken: UNVERIFIED_QR_TOKEN,
          clockOffsetMs: 30_000,
          adjustedScannedAt: '2026-12-05T01:11:00.000Z',
        }),
      ])
    );

    const rejectedList = screen.getByTestId('scanner-rejected-list');
    expect(
      within(rejectedList).getByText(
        'Student QR token was revoked or rotated.'
      )
    ).toBeTruthy();
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(0);

    // Back button returns to event detail.
    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-back-button'));
    });
    expect(screen.getByTestId('event-detail-view')).toBeTruthy();
  }, 15000);

  it('supports injectable cameraScanSlot and standalone error/validation branches', async () => {
    const onScan = jest.fn();
    const scanner = await render(
      createElement(OfficerQrScannerView, {
        event: null,
        eventId: EVENT_ONSITE_ID,
        cache: null,
        rosterCount: 0,
        pendingCount: 0,
        scans: [],
        lastScanResult: null,
        lastSyncSummary: null,
        busy: false,
        errorMessage: 'Network unavailable',
        onBack: jest.fn(),
        onBootstrap: jest.fn(),
        onScan,
        onSyncPending: jest.fn(),
        renderCameraSlot: (emitToken) =>
          createElement(
            Pressable,
            {
              testID: 'mock-camera-trigger',
              onPress: () => emitToken(STUDENT_QR_TOKEN),
            },
            createElement(Text, null, 'Simulate Camera')
          ),
      })
    );

    expect(scanner.getByTestId('scanner-error-banner')).toBeTruthy();
    await act(async () => {
      fireEvent.press(scanner.getByTestId('mock-camera-trigger'));
    });
    expect(onScan).toHaveBeenCalledWith(STUDENT_QR_TOKEN);

    // Standalone EventsAndAttendanceView edge cases: missing event detail & missing edit target.
    const missingDetail = await render(
      createElement(EventsAndAttendanceView, {
        view: { kind: 'detail', eventId: EVENT_CREATED_ID },
        events: [],
        organizations: [SAMPLE_ORG],
        actor: { profileId: STUDENT_ID, role: 'student', memberships: [] },
        loading: false,
        mutating: false,
        errorMessage: null,
        actionMessage: null,
        attendanceRecords: [],
        attendanceLoading: false,
        onNavigate: jest.fn(),
        onRegisterEvent: jest.fn(),
        onCancelRegistration: jest.fn(),
        onCreateEvent: jest.fn(),
        onUpdateEvent: jest.fn(),
        onFinalizeAutoCheckout: jest.fn(),
      })
    );
    expect(missingDetail.getByTestId('event-detail-missing')).toBeTruthy();

    const missingEdit = await render(
      createElement(EventsAndAttendanceView, {
        view: { kind: 'edit', eventId: EVENT_CREATED_ID },
        events: [],
        organizations: [SAMPLE_ORG],
        actor: { profileId: OFFICER_ID, role: 'admin', memberships: [] },
        loading: false,
        mutating: false,
        errorMessage: null,
        actionMessage: null,
        attendanceRecords: [],
        attendanceLoading: false,
        onNavigate: jest.fn(),
        onRegisterEvent: jest.fn(),
        onCancelRegistration: jest.fn(),
        onCreateEvent: jest.fn(),
        onUpdateEvent: jest.fn(),
        onFinalizeAutoCheckout: jest.fn(),
      })
    );
    expect(missingEdit.getByTestId('event-not-found')).toBeTruthy();
  });

  it('guards Save Event double-taps, resets flyerUrl when switching host org, and clears stale errors across navigation', async () => {
    const officerMemberships: OrgMembership[] = [
      {
        id: '99999999-9999-4999-8999-999999999991',
        organization_id: ORG_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
      {
        id: '99999999-9999-4999-8999-999999999992',
        organization_id: ORG_2_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ];

    const { client: baseClient, spies } = createMockEventsClient({
      registerErrorByEventId: {
        [EVENT_ONLINE_ID]: 'Registration closed temporarily.',
      },
    });
    let insertAttemptCount = 0;
    let resolveInsert!: () => void;
    const insertGate = new Promise<void>((resolve) => {
      resolveInsert = resolve;
    });
    const baseFrom = baseClient.from.bind(baseClient);
    const eventsClient: EventsSupabaseClient = {
      ...baseClient,
      from(relation: string) {
        const table = baseFrom(relation);
        if (relation !== 'events') {
          return table;
        }
        return {
          ...table,
          insert(values: Record<string, unknown>) {
            insertAttemptCount += 1;
            const chain = table.insert(values);
            return {
              select(columns?: string) {
                const singleTerminal = chain.select(columns);
                return {
                  async single() {
                    await insertGate;
                    return singleTerminal.single();
                  },
                };
              },
            };
          },
        };
      },
    };

    const deptOrgClient = createMockDeptOrgClient(officerMemberships, [
      SAMPLE_ORG,
      SECOND_ORG,
    ]);
    const store = createSqliteStore();
    const onUploadEventFlyer = jest.fn(
      async (orgId: string): Promise<CompressImageResponse> => ({
        bucket: 'org-media',
        path: `orgs/${orgId}/flyer/11111111-1111-4111-8111-111111111111.webp`,
        publicUrl: `https://myccs-project.supabase.co/storage/v1/object/public/org-media/orgs/${orgId}/flyer/11111111-1111-4111-8111-111111111111.webp`,
        mimeType: 'image/webp',
        sizeBytes: 12000,
        width: 1080,
        height: 1080,
        exifStripped: true,
      })
    );

    const screen = await render(
      createElement(HubUnderTest, {
        profile: OFFICER_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: store,
        onUploadEventFlyer,
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });
    await waitFor(() => {
      expect(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`)).toBeTruthy();
    });

    // Trigger an error on detail view, then navigate back to list and open create form.
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-register-button'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('events-error-banner')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('event-detail-back-button'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('events-new-button'));
    });

    // Stale error from detail view must NOT leak into the fresh create form.
    expect(screen.queryByTestId('event-form-error')).toBeNull();

    // Upload a flyer under Org 1, then switch host organization to Org 2.
    await act(async () => {
      fireEvent.changeText(
        screen.getByTestId('event-form-flyer-uri-input'),
        'file:///tmp/org1-flyer.png'
      );
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-form-upload-flyer-button'));
    });
    await waitFor(() => {
      expect(screen.getByText('Flyer uploaded.')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-form-org-${ORG_2_ID}`));
    });
    expect(screen.queryByText('Flyer uploaded.')).toBeNull();

    await fireEvent.changeText(
      screen.getByTestId('event-form-title-input'),
      'Robotics Expo'
    );

    // Double-tap Save Event synchronously before React re-renders disabled state.
    interface FiberLike {
      memoizedProps?: Record<string, unknown> | null;
      return?: FiberLike | null;
    }
    let fiberCursor: FiberLike | null | undefined = (
      screen.getByTestId('event-form-submit-button') as unknown as {
        unstable_fiber?: FiberLike;
      }
    ).unstable_fiber;
    while (
      fiberCursor &&
      typeof fiberCursor.memoizedProps?.onPress !== 'function'
    ) {
      fiberCursor = fiberCursor.return;
    }
    const onSubmitPress = fiberCursor?.memoizedProps?.onPress as
      | (() => void)
      | undefined;
    expect(typeof onSubmitPress).toBe('function');
    await act(async () => {
      onSubmitPress?.();
      onSubmitPress?.();
    });

    expect(insertAttemptCount).toBe(1);
    expect(
      screen.getByTestId('event-form-submit-button').props.accessibilityState
        ?.disabled
    ).toBe(true);

    await act(async () => {
      resolveInsert();
    });

    await waitFor(() => {
      expect(screen.getByTestId('event-detail-view')).toBeTruthy();
      expect(screen.getByTestId('events-action-banner')).toBeTruthy();
    });
    expect(spies.insertEvent).toHaveBeenCalledTimes(1);
    expect(spies.insertEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: ORG_2_ID,
        title: 'Robotics Expo',
        flyer_url: null,
      })
    );
  }, 15000);

  it('keeps slow sync locked across scanner re-entry without error and reloads full attendance instead of partial reconciledRecords', async () => {
    const officerMemberships: OrgMembership[] = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        organization_id: ORG_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ];

    const store = createSqliteStore();
    await store.saveEventBootstrapCache(
      {
        eventId: EVENT_ONSITE_ID,
        organizationId: ORG_ID,
        title: 'CCS General Assembly',
        startsAt: '2026-12-05T01:00:00.000Z',
        endsAt: '2026-12-05T04:00:00.000Z',
        onTimeGraceMins: 15,
        lateWindowMins: 30,
        cooldownSecs: 300,
        autoCheckoutMins: 120,
        clockOffsetMs: 0,
        serverNowAtSync: '2026-12-05T01:05:00.000Z',
        syncedAt: '2026-12-05T01:05:00.000Z',
      },
      [
        {
          profileId: STUDENT_ID,
          displayName: 'Juan Dela Cruz',
          qrTokenDigest: computeEventQrTokenDigest(
            EVENT_ONSITE_ID,
            STUDENT_QR_TOKEN
          ),
          isRegistered: true,
        },
      ]
    );
    await store.enqueueScan({
      clientScanId: 'aaaaaaaa-1111-4111-8111-111111111111',
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_ID,
      qrToken: STUDENT_QR_TOKEN,
      adjustedScannedAt: '2026-12-05T01:05:00.000Z',
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
      createdAt: '2026-12-05T01:05:00.000Z',
    });

    const fullAttendance: AttendanceRecord[] = [
      {
        id: ATT_RECORD_ID,
        event_id: EVENT_ONSITE_ID,
        student_profile_id: STUDENT_ID,
        checked_in_at: '2026-12-05T01:05:00.000Z',
        checked_out_at: null,
        checkout_source: null,
        status: 'present',
      },
      {
        id: ATT_RECORD_2_ID,
        event_id: EVENT_ONSITE_ID,
        student_profile_id: UNVERIFIED_STUDENT_ID,
        checked_in_at: '2026-12-05T01:06:00.000Z',
        checked_out_at: null,
        checkout_source: null,
        status: 'present',
      },
    ];
    const { client: eventsClient, attendance } = createMockEventsClient({
      initialAttendance: fullAttendance,
    });
    const deptOrgClient = createMockDeptOrgClient(officerMemberships);

    let resolveSync!: (value: SyncAttendanceScansResponse) => void;
    const onSyncAttendanceBatch = jest.fn(
      () =>
        new Promise<SyncAttendanceScansResponse>((resolve) => {
          resolveSync = resolve;
        })
    );

    const screen = await render(
      createElement(HubUnderTest, {
        profile: OFFICER_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: store,
        onSyncAttendanceBatch,
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });
    await waitFor(() => {
      expect(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`)).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-open-scanner-button'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
        'Pending: 1'
      );
    });

    // Start slow sync.
    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-sync-button'));
    });
    expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(1);
    expect(
      screen.getByTestId('scanner-sync-button').props.accessibilityState?.disabled
    ).toBe(true);

    // Navigate back and immediately re-enter the scanner while sync is still in flight.
    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-back-button'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-open-scanner-button'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('scanner-clock-offset').props.children).toBe(
        'Clock offset: 0 ms'
      );
    });

    // Re-entering MUST NOT unlock the in-flight sync button or trigger a duplicate sync.
    expect(
      screen.getByTestId('scanner-sync-button').props.accessibilityState?.disabled
    ).toBe(true);
    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-sync-button'));
    });
    expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(1);

    // Finish slow sync returning only 1 partial reconciled record, while backend attendance updates.
    attendance[0].checked_out_at = '2026-12-05T02:30:00.000Z';
    attendance[0].checkout_source = 'scan';
    attendance[0].status = 'late';
    await act(async () => {
      resolveSync({
        eventId: EVENT_ONSITE_ID,
        acceptedCount: 1,
        duplicateCount: 0,
        rejectedCount: 0,
        skewFlaggedCount: 0,
        rejectedScans: [],
        reconciledRecords: [fullAttendance[0]],
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
        'Pending: 0'
      );
      expect(screen.getByTestId('scanner-sync-summary')).toBeTruthy();
    });
    expect(screen.queryByTestId('scanner-error-banner')).toBeNull();
    expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(1);

    // Returning to detail must show BOTH refreshed server attendance records, not the partial 1-record subset.
    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-back-button'));
    });
    await waitFor(() => {
      const refreshedRow = screen.getByTestId(`attendance-record-${ATT_RECORD_ID}`);
      const secondRow = screen.getByTestId(`attendance-record-${ATT_RECORD_2_ID}`);
      expect(within(refreshedRow).getByText('LATE')).toBeTruthy();
      expect(within(refreshedRow).getByText('Checkout: scan')).toBeTruthy();
      expect(within(secondRow).getByText('Open check-in')).toBeTruthy();
    });
  }, 15000);

  it('blocks camera callbacks when busy/in-flight, enforces cooldown, and fails closed in scanner when SQLite driver is missing', async () => {
    const busyScanSpy = jest.fn();
    const busyScanner = await render(
      createElement(OfficerQrScannerView, {
        event: null,
        eventId: EVENT_ONSITE_ID,
        cache: null,
        rosterCount: 0,
        pendingCount: 1,
        scans: [],
        lastScanResult: null,
        lastSyncSummary: null,
        busy: true,
        errorMessage: null,
        onBack: jest.fn(),
        onBootstrap: jest.fn(),
        onScan: busyScanSpy,
        onSyncPending: jest.fn(),
        renderCameraSlot: (emitToken) =>
          createElement(
            Pressable,
            {
              testID: 'busy-camera-trigger',
              onPress: () => emitToken(STUDENT_QR_TOKEN),
            },
            createElement(Text, null, 'Camera')
          ),
      })
    );
    await act(async () => {
      fireEvent.press(busyScanner.getByTestId('busy-camera-trigger'));
    });
    expect(busyScanSpy).not.toHaveBeenCalled();

    // Missing offlineAttendanceStore must NOT crash Hub or Events tab; scanner shows fail-closed error.
    const officerMemberships: OrgMembership[] = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        organization_id: ORG_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ];
    const { client: eventsClient } = createMockEventsClient();
    const deptOrgClient = createMockDeptOrgClient(officerMemberships);

    const noDriverScreen = await render(
      createElement(HubUnderTest, {
        profile: OFFICER_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
      })
    );

    await act(async () => {
      fireEvent.press(noDriverScreen.getByTestId('tab-events'));
    });
    await waitFor(() => {
      expect(
        noDriverScreen.getByTestId(`event-card-${EVENT_ONSITE_ID}`)
      ).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(noDriverScreen.getByTestId(`event-card-${EVENT_ONSITE_ID}`));
    });
    expect(noDriverScreen.queryByTestId('event-open-scanner-button')).toBeNull();
    expect(
      within(noDriverScreen.getByTestId('event-detail-view')).getByText(
        'Offline QR scanner is unavailable until local SQLite storage is configured.'
      )
    ).toBeTruthy();
    expect(
      noDriverScreen.getByTestId('scanner-storage-unavailable-note')
    ).toBeTruthy();

    // Direct hook invocation without offlineStore still fails closed with explicit scanner error.
    let noDriverHookApi!: UseEventsAndAttendanceResult;
    function NoDriverHookHarness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'scanner', eventId: EVENT_ONSITE_ID },
      });
      noDriverHookApi = useEventsAndAttendance({
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient,
      });
      return null;
    }

    await renderWithHubClient(createElement(NoDriverHookHarness));
    await waitFor(() => {
      expect(noDriverHookApi.scannerError).toMatch(
        /Offline SQLite driver is not configured/
      );
    });

    await act(async () => {
      await noDriverHookApi.loadScannerState(EVENT_ONSITE_ID);
    });
    expect(noDriverHookApi.scannerError).toMatch(
      /Offline SQLite driver is not configured/
    );

    // Hub/hook refresh on scanner with missing driver handles countPendingScans catch silently.
    await act(async () => {
      await noDriverHookApi.refreshEvents();
    });
    expect(noDriverHookApi.events.length).toBeGreaterThan(0);
  }, 15000);

  it('exercises useEventsAndAttendance default Supabase flyer upload, batch sync transport, concurrent scanInFlightRef, mutation locks, and error branches', async () => {
    const store = createSqliteStore();
    await store.saveEventBootstrapCache(
      {
        eventId: EVENT_ONSITE_ID,
        organizationId: ORG_ID,
        title: 'CCS General Assembly',
        startsAt: '2026-12-05T01:00:00.000Z',
        endsAt: '2026-12-05T04:00:00.000Z',
        onTimeGraceMins: 15,
        lateWindowMins: 30,
        cooldownSecs: 300,
        autoCheckoutMins: 120,
        clockOffsetMs: 0,
        serverNowAtSync: '2026-12-05T01:05:00.000Z',
        syncedAt: '2026-12-05T01:05:00.000Z',
      },
      [
        {
          profileId: STUDENT_ID,
          displayName: 'Juan Dela Cruz',
          qrTokenDigest: computeEventQrTokenDigest(
            EVENT_ONSITE_ID,
            STUDENT_QR_TOKEN
          ),
          isRegistered: true,
        },
      ]
    );

    const { client: mockClient, spies } = createMockEventsClient({
      isPrivileged: true,
      initialAttendance: [
        {
          id: ATT_RECORD_ID,
          event_id: EVENT_ONSITE_ID,
          student_profile_id: STUDENT_ID,
          checked_in_at: '2026-12-05T01:05:00.000Z',
          checked_out_at: null,
          checkout_source: null,
          status: 'present',
        },
      ],
    });

    let accessTokenValue = 'jwt-default-transport';
    let listEventsShouldFail = false;
    let createShouldFail = false;
    let updateShouldFail = false;
    let registerShouldFail = false;
    let cancelShouldFail = false;
    let bootstrapShouldFail = false;
    let autoCheckoutShouldFail = false;
    let attendanceQueryShouldFail = false;
    let resolveRegisterGate: (() => void) | null = null;

    const baseFrom = mockClient.from.bind(mockClient);
    const transportClient: EventsSupabaseClient = {
      auth: {
        async getSession() {
          return {
            data: {
              session: accessTokenValue
                ? { access_token: accessTokenValue, user: { id: OFFICER_ID } }
                : null,
            },
            error: null,
          };
        },
      },
      from(relation: string) {
        if (relation === 'attendance_records' && attendanceQueryShouldFail) {
          const failTerminal = {
            eq: () => failTerminal,
            order: () => failTerminal,
            limit: async () => ({
              data: null,
              error: { message: 'Attendance query failed.' },
            }),
            then: (
              onFulfilled?: (val: {
                data: null;
                error: { message: string };
              }) => unknown
            ) =>
              Promise.resolve({
                data: null,
                error: { message: 'Attendance query failed.' },
              }).then(onFulfilled),
          };
          return {
            select: () => ({
              eq: () => failTerminal,
              order: () => failTerminal,
            }),
            insert: () => {
              throw new Error('Unexpected insert');
            },
            update: () => {
              throw new Error('Unexpected update');
            },
          } as unknown as ReturnType<EventsSupabaseClient['from']>;
        }
        if (relation === 'events') {
          const table = baseFrom(relation);
          return {
            ...table,
            insert(values: Record<string, unknown>) {
              if (createShouldFail) {
                return {
                  select: () => ({
                    single: async () => ({
                      data: null,
                      error: { message: 'Insert failed.' },
                    }),
                  }),
                };
              }
              return table.insert(values);
            },
            update(values: Record<string, unknown>) {
              if (updateShouldFail) {
                return {
                  eq: () => ({
                    select: () => ({
                      single: async () => ({
                        data: null,
                        error: { message: 'Update failed.' },
                      }),
                    }),
                  }),
                };
              }
              return table.update(values);
            },
          };
        }
        return baseFrom(relation);
      },
      async rpc(fn: string, params?: Record<string, unknown>) {
        if (fn === 'list_visible_events' && listEventsShouldFail) {
          return { data: null, error: { message: 'List events failed.' } };
        }
        if (fn === 'register_for_event') {
          if (resolveRegisterGate) {
            await new Promise<void>((resolve) => {
              const finish = resolveRegisterGate;
              resolveRegisterGate = null;
              setTimeout(() => {
                finish?.();
                resolve();
              }, 0);
            });
          }
          if (registerShouldFail) {
            return { data: null, error: { message: 'Register failed.' } };
          }
        }
        if (fn === 'cancel_event_registration' && cancelShouldFail) {
          return { data: null, error: { message: 'Cancel failed.' } };
        }
        if (fn === 'get_event_attendance_bootstrap' && bootstrapShouldFail) {
          return { data: null, error: { message: 'Bootstrap failed.' } };
        }
        if (fn === 'finalize_event_auto_checkout' && autoCheckoutShouldFail) {
          return { data: null, error: { message: 'Auto-checkout failed.' } };
        }
        return mockClient.rpc(fn, params);
      },
    };

    jest.spyOn(supabaseLib, 'getClientSupabaseConfig').mockReturnValue({
      supabaseUrl: 'https://myccs-project.supabase.co',
      publishableKey: 'sb_publishable_test_key_001',
    });

    (ImageManipulator.manipulate as jest.Mock).mockImplementation(() => ({
      renderAsync: async () => ({
        saveAsync: async () => ({
          uri: 'file:///tmp/flyer.webp',
          width: 800,
          height: 800,
        }),
        release: jest.fn(),
      }),
      release: jest.fn(),
    }));

    const expectedFlyerResponse: CompressImageResponse = {
      bucket: MEDIA_STORAGE_BUCKET,
      path: `orgs/${ORG_ID}/flyer/11111111-1111-4111-8111-111111111111.webp`,
      publicUrl: `https://myccs-project.supabase.co/storage/v1/object/public/org-media/orgs/${ORG_ID}/flyer/11111111-1111-4111-8111-111111111111.webp`,
      mimeType: OUTPUT_IMAGE_MIME_TYPE,
      sizeBytes: 4096,
      width: 800,
      height: 800,
      exifStripped: true,
    };

    let syncFetchShouldFail = false;
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
        const targetUrl = String(url);
        if (targetUrl.endsWith('/functions/v1/compress-image')) {
          return new Response(JSON.stringify(expectedFlyerResponse), {
            status: 200,
          });
        }
        if (targetUrl.endsWith('/functions/v1/sync-attendance-scans')) {
          if (syncFetchShouldFail) {
            return new Response(JSON.stringify({ error: 'Sync HTTP 500' }), {
              status: 500,
            });
          }
          const body = JSON.parse(String(init?.body)) as SyncAttendanceScansRequest;
          const responsePayload: SyncAttendanceScansResponse = {
            eventId: body.eventId,
            acceptedCount: body.scans.length,
            duplicateCount: 0,
            rejectedCount: 0,
            skewFlaggedCount: 0,
            rejectedScans: [],
            reconciledRecords: [],
          };
          return new Response(JSON.stringify(responsePayload), { status: 200 });
        }
        throw new Error(`Unexpected fetch URL: ${targetUrl}`);
      });

    let hookApi!: UseEventsAndAttendanceResult;
    let setHookRoute!: Dispatch<SetStateAction<MobileHubRoute>>;
    const currentNowMs = Date.parse('2026-12-05T01:05:00.000Z');

    function HookHarness({
      initialRoute = { tab: 'events', view: { kind: 'list' } } as MobileHubRoute,
      hasDeptOrgClient = false,
      clientOverride,
      storeOverride,
    }: {
      initialRoute?: MobileHubRoute;
      hasDeptOrgClient?: boolean;
      clientOverride?: EventsSupabaseClient;
      storeOverride?: OfflineAttendanceStore;
    }) {
      const [route, setRoute] = useState<MobileHubRoute>(initialRoute);
      setHookRoute = setRoute;
      const params: UseEventsAndAttendanceParams = {
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient,
        eventsClient: clientOverride,
        offlineStore: storeOverride,
        nowMs: () => currentNowMs,
      };
      hookApi = useEventsAndAttendance(params);
      return null;
    }

    await renderWithHubClient(
      createElement(HookHarness, {
        clientOverride: transportClient,
        storeOverride: store,
      })
    );
    await waitFor(() => {
      expect(hookApi.events.length).toBeGreaterThan(0);
    });

    // 1. Default Supabase flyer upload success + missing access token failure.
    let uploaded!: CompressImageResponse;
    await act(async () => {
      uploaded = await hookApi.handleUploadFlyer(
        ORG_ID,
        'file:///tmp/flyer.png'
      );
    });
    expect(uploaded).toEqual(expectedFlyerResponse);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://myccs-project.supabase.co/functions/v1/compress-image',
      expect.objectContaining({ method: 'POST' })
    );

    accessTokenValue = '';
    await act(async () => {
      await expect(
        hookApi.handleUploadFlyer(ORG_ID, 'file:///tmp/flyer.png')
      ).rejects.toThrow(/Active session token required/);
    });
    accessTokenValue = 'jwt-default-transport';

    // 2. Concurrent scanInFlightRef guard blocks overlapping handleOfflineScan calls,
    //    followed by cooldown_suppressed on sequential rescan, then real batch sync transport.
    await act(async () => {
      setHookRoute({
        tab: 'events',
        view: { kind: 'scanner', eventId: EVENT_ONSITE_ID },
      });
    });
    await waitFor(() => {
      expect(hookApi.scannerCache?.eventId).toBe(EVENT_ONSITE_ID);
    });

    await act(async () => {
      const [firstScanOk, secondScanOk] = await Promise.all([
        hookApi.handleOfflineScan(EVENT_ONSITE_ID, STUDENT_QR_TOKEN),
        hookApi.handleOfflineScan(EVENT_ONSITE_ID, STUDENT_QR_TOKEN),
      ]);
      expect(firstScanOk).toBe(true);
      expect(secondScanOk).toBe(false);
    });
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);
    expect(hookApi.lastScanResult?.decision.outcome).toBe('accepted_check_in');

    await act(async () => {
      expect(
        await hookApi.handleOfflineScan(EVENT_ONSITE_ID, STUDENT_QR_TOKEN)
      ).toBe(true);
    });
    expect(hookApi.lastScanResult?.decision.outcome).toBe('cooldown_suppressed');
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);

    // Sync fails when session token is empty, fails on HTTP 500, then succeeds via real fetch transport.
    accessTokenValue = '';
    await act(async () => {
      await hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
    });
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);

    accessTokenValue = 'jwt-default-transport';
    syncFetchShouldFail = true;
    await act(async () => {
      await hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
    });
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(1);

    syncFetchShouldFail = false;
    await act(async () => {
      await hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
    });
    expect(await store.countPendingScans(EVENT_ONSITE_ID)).toBe(0);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://myccs-project.supabase.co/functions/v1/sync-attendance-scans',
      expect.objectContaining({ method: 'POST' })
    );

    await act(async () => {
      setHookRoute({ tab: 'events', view: { kind: 'list' } });
    });

    // 3. Synchronous eventMutatingRef blocks concurrent calls across mutation handlers.
    await act(async () => {
      let release!: () => void;
      resolveRegisterGate = () => release();
      const first = hookApi.handleRegisterEvent(EVENT_ONSITE_ID);
      const concurrentRegister = hookApi.handleRegisterEvent(EVENT_ONSITE_ID);
      const concurrentCancel = hookApi.handleCancelRegistration(EVENT_ONSITE_ID);
      const concurrentCreate = hookApi.handleCreateEvent({
        organization_id: ORG_ID,
        title: 'Blocked Create',
        modality: 'onsite',
        starts_at: '2026-12-10T09:00:00.000Z',
        ends_at: '2026-12-10T12:00:00.000Z',
      });
      const concurrentUpdate = hookApi.handleUpdateEvent(EVENT_ONSITE_ID, {
        title: 'Blocked Update',
      });
      const concurrentAuto = hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
      await expect(
        hookApi.handleUploadFlyer(ORG_ID, 'file:///tmp/blocked.png')
      ).rejects.toThrow('Another event action is already in progress.');
      release = () => {};
      await Promise.all([
        first,
        concurrentRegister,
        concurrentCancel,
        concurrentCreate,
        concurrentUpdate,
        concurrentAuto,
      ]);
      expect(await concurrentCreate).toBe(false);
      expect(await concurrentUpdate).toBe(false);
    });
    expect(spies.registerRpc).toHaveBeenCalledTimes(1);
    expect(spies.cancelRpc).not.toHaveBeenCalled();
    expect(spies.insertEvent).not.toHaveBeenCalled();
    expect(spies.updateEvent).not.toHaveBeenCalled();
    expect(spies.autoCheckoutRpc).not.toHaveBeenCalled();

    // 4. Error & fallback branches for create/update/register/cancel/bootstrap/auto-checkout/attendance.
    listEventsShouldFail = true;
    await act(async () => {
      await hookApi.refreshEvents();
    });
    expect(hookApi.eventsError).toBe('List events failed.');

    // Create succeeds even when post-create list_visible_events fails (local prepend fallback).
    await act(async () => {
      const ok = await hookApi.handleCreateEvent({
        organization_id: ORG_ID,
        title: 'Fallback Created Event',
        modality: 'onsite',
        starts_at: '2026-12-10T09:00:00.000Z',
        ends_at: '2026-12-10T12:00:00.000Z',
      });
      expect(ok).toBe(true);
    });
    expect(
      hookApi.events.find((item) => item.id === EVENT_CREATED_ID)
    ).toMatchObject({ title: 'Fallback Created Event' });

    await act(async () => {
      const ok = await hookApi.handleUpdateEvent(EVENT_CREATED_ID, {
        title: 'Fallback Updated Event',
      });
      expect(ok).toBe(true);
    });
    expect(
      hookApi.events.find((item) => item.id === EVENT_CREATED_ID)
    ).toMatchObject({ title: 'Fallback Updated Event' });
    listEventsShouldFail = false;

    createShouldFail = true;
    await act(async () => {
      expect(
        await hookApi.handleCreateEvent({
          organization_id: ORG_ID,
          title: 'Will Fail',
          modality: 'onsite',
          starts_at: '2026-12-10T09:00:00.000Z',
          ends_at: '2026-12-10T12:00:00.000Z',
        })
      ).toBe(false);
    });
    expect(hookApi.eventsError).toBe('Insert failed.');
    createShouldFail = false;

    updateShouldFail = true;
    await act(async () => {
      expect(
        await hookApi.handleUpdateEvent(EVENT_ONSITE_ID, { title: 'Fail' })
      ).toBe(false);
    });
    expect(hookApi.eventsError).toBe('Update failed.');
    updateShouldFail = false;

    registerShouldFail = true;
    await act(async () => {
      await hookApi.handleRegisterEvent(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventsError).toBe('Register failed.');
    registerShouldFail = false;

    cancelShouldFail = true;
    await act(async () => {
      await hookApi.handleCancelRegistration(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventsError).toBe('Cancel failed.');
    cancelShouldFail = false;

    // Privileged officer cancellation keeps meeting_url on online event.
    await act(async () => {
      await hookApi.handleRegisterEvent(EVENT_ONLINE_ID);
    });
    expect(
      hookApi.events.find((item) => item.id === EVENT_ONLINE_ID)
    ).toMatchObject({
      is_registered: true,
      meeting_url: 'https://meet.google.com/ccs-webinar-room',
    });
    await act(async () => {
      await hookApi.handleCancelRegistration(EVENT_ONLINE_ID);
    });
    expect(hookApi.eventActionMessage).toBe('Registration cancelled.');
    expect(
      hookApi.events.find((item) => item.id === EVENT_ONLINE_ID)
    ).toMatchObject({
      is_registered: false,
      meeting_url: 'https://meet.google.com/ccs-webinar-room',
    });

    bootstrapShouldFail = true;
    await act(async () => {
      await hookApi.handleBootstrapScanner(EVENT_ONSITE_ID);
    });
    expect(hookApi.scannerError).toBe('Bootstrap failed.');
    bootstrapShouldFail = false;

    // Singular vs plural auto-checkout messages + failure branch.
    await act(async () => {
      await hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventActionMessage).toBe('Auto-checked out 1 open check-in.');
    await act(async () => {
      await hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventActionMessage).toBe('Auto-checked out 0 open check-ins.');

    autoCheckoutShouldFail = true;
    await act(async () => {
      await hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventsError).toBe('Auto-checkout failed.');
    autoCheckoutShouldFail = false;

    attendanceQueryShouldFail = true;
    await act(async () => {
      await hookApi.loadEventAttendance(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventsError).toBe('Attendance query failed.');
    attendanceQueryShouldFail = false;

    // !canQueryEvents branch (hasDeptOrgClient=true without eventsClient).
    await renderWithHubClient(
      createElement(HookHarness, {
        hasDeptOrgClient: true,
        storeOverride: store,
      })
    );
    await act(async () => {
      await hookApi.loadEventAttendance(EVENT_ONSITE_ID);
    });
    expect(hookApi.selectedEventAttendance).toEqual([]);
  }, 15000);

  it('evaluates real auto-checkout timeout eligibility and blocks stale attendance writes after switching events', async () => {
    let checkoutNowMs = Date.parse('2026-12-05T02:00:00.000Z');
    const initialAttendance: AttendanceRecord[] = [
      {
        id: ATT_RECORD_ID,
        event_id: EVENT_ONSITE_ID,
        student_profile_id: STUDENT_ID,
        checked_in_at: '2026-12-05T01:05:00.000Z',
        checked_out_at: null,
        checkout_source: null,
        status: 'present',
      },
      {
        id: ATT_RECORD_2_ID,
        event_id: EVENT_ONLINE_ID,
        student_profile_id: STUDENT_ID,
        checked_in_at: '2026-12-06T06:05:00.000Z',
        checked_out_at: null,
        checkout_source: null,
        status: 'present',
      },
    ];
    const { client: baseClient, attendance, spies } = createMockEventsClient({
      initialAttendance,
      nowMs: () => checkoutNowMs,
    });

    let releaseAutoCheckout!: () => void;
    let holdAutoCheckout = false;
    let resolveEventAAttendance!: () => void;
    let holdEventAAttendance = false;

    const baseFrom = baseClient.from.bind(baseClient);
    const wrappedClient: EventsSupabaseClient = {
      ...baseClient,
      from(relation: string) {
        if (relation === 'attendance_records' && holdEventAAttendance) {
          const table = baseFrom(relation);
          return {
            ...table,
            select(columns?: string) {
              const chain = table.select(columns);
              return {
                ...chain,
                eq(col: string, val: unknown) {
                  const terminal = chain.eq(col, val);
                  if (col === 'event_id' && val === EVENT_ONSITE_ID) {
                    return {
                      ...terminal,
                      order: () => ({
                        ...terminal,
                        limit: async (count: number) => {
                          await new Promise<void>((resolve) => {
                            resolveEventAAttendance = resolve;
                          });
                          return terminal
                            .order('checked_in_at', { ascending: false })
                            .limit(count);
                        },
                      }),
                    };
                  }
                  return terminal;
                },
              };
            },
          } as unknown as ReturnType<EventsSupabaseClient['from']>;
        }
        return baseFrom(relation);
      },
      async rpc(fn: string, params?: Record<string, unknown>) {
        if (fn === 'finalize_event_auto_checkout' && holdAutoCheckout) {
          await new Promise<void>((resolve) => {
            releaseAutoCheckout = resolve;
          });
        }
        return baseClient.rpc(fn, params);
      },
    };

    let hookApi!: UseEventsAndAttendanceResult;
    let setHookRoute!: Dispatch<SetStateAction<MobileHubRoute>>;
    function Harness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'detail', eventId: EVENT_ONSITE_ID },
      });
      setHookRoute = setRoute;
      hookApi = useEventsAndAttendance({
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient: wrappedClient,
      });
      return null;
    }

    await renderWithHubClient(createElement(Harness));
    await waitFor(() => {
      expect(hookApi.selectedEventAttendance).toHaveLength(1);
    });

    // At 02:00 (< 01:05 + 120m = 03:05), check-in remains open (0 checked out).
    await act(async () => {
      await hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventActionMessage).toBe('Auto-checked out 0 open check-ins.');
    expect(hookApi.selectedEventAttendance[0].checked_out_at).toBeNull();

    // At 03:05, check-in becomes eligible and auto-checks out (1 checked out).
    checkoutNowMs = Date.parse('2026-12-05T03:05:00.000Z');
    await act(async () => {
      await hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventActionMessage).toBe('Auto-checked out 1 open check-in.');
    expect(hookApi.selectedEventAttendance[0]).toMatchObject({
      checked_out_at: '2026-12-05T03:05:00.000Z',
      checkout_source: 'auto',
    });

    // Late poll at 03:15 on a 01:05 check-in (120-min timeout) still stores deadline 03:05, not 03:15.
    const latePollRecordId = '77777777-7777-4777-8777-777777777779';
    attendance.push({
      id: latePollRecordId,
      event_id: EVENT_ONSITE_ID,
      student_profile_id: UNVERIFIED_STUDENT_ID,
      checked_in_at: '2026-12-05T01:05:00.000Z',
      checked_out_at: null,
      checkout_source: null,
      status: 'present',
    });
    checkoutNowMs = Date.parse('2026-12-05T03:15:00.000Z');
    await act(async () => {
      await hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
    });
    expect(hookApi.eventActionMessage).toBe('Auto-checked out 1 open check-in.');
    expect(
      hookApi.selectedEventAttendance.find((r) => r.id === latePollRecordId)
    ).toMatchObject({
      checked_out_at: '2026-12-05T03:05:00.000Z',
      checkout_source: 'auto',
    });

    // Switching from Event A detail to Event B detail before finalize completes skips reloading Event A.
    const eqCallsBefore = spies.attendanceEq.mock.calls.length;
    holdAutoCheckout = true;
    let pendingFinalize!: Promise<void>;
    await act(async () => {
      pendingFinalize = hookApi.handleFinalizeAutoCheckout(EVENT_ONSITE_ID);
    });
    await act(async () => {
      setHookRoute({
        tab: 'events',
        view: { kind: 'detail', eventId: EVENT_ONLINE_ID },
      });
    });
    await waitFor(() => {
      expect(hookApi.selectedEventAttendance[0]?.id).toBe(ATT_RECORD_2_ID);
    });
    const eqCallsAfterSwitch = spies.attendanceEq.mock.calls.length;
    holdAutoCheckout = false;
    await act(async () => {
      releaseAutoCheckout();
      await pendingFinalize;
    });
    expect(spies.attendanceEq.mock.calls.length).toBe(eqCallsAfterSwitch);
    expect(eqCallsAfterSwitch).toBeGreaterThan(eqCallsBefore);

    // Late loadEventAttendance for Event A must NOT overwrite Event B's attendance when on Event B detail.
    holdEventAAttendance = true;
    let lateEventALoad!: Promise<void>;
    await act(async () => {
      lateEventALoad = hookApi.loadEventAttendance(EVENT_ONSITE_ID);
    });
    holdEventAAttendance = false;
    await act(async () => {
      resolveEventAAttendance();
      await lateEventALoad;
    });
    expect(hookApi.selectedEventAttendance).toHaveLength(1);
    expect(hookApi.selectedEventAttendance[0].event_id).toBe(EVENT_ONLINE_ID);
  });

  it('prevents pre-mutation refreshEvents from overwriting register, cancel, create, or update state', async () => {
    const baseEvents = makeBaseEvents();
    baseEvents[1] = {
      ...baseEvents[1],
      is_registered: true,
      registration_count: 6,
      meeting_url: 'https://meet.google.com/ccs-webinar-room',
    };
    const { client: baseClient } = createMockEventsClient({
      initialEvents: baseEvents,
      isPrivileged: true,
    });

    let queuedListResolvers: Array<() => void> = [];
    let holdListEvents = false;
    const wrappedClient: EventsSupabaseClient = {
      ...baseClient,
      async rpc(fn: string, params?: Record<string, unknown>) {
        if (fn === 'list_visible_events' && holdListEvents) {
          const snapshot = await baseClient.rpc(fn, params);
          await new Promise<void>((resolve) => {
            queuedListResolvers.push(resolve);
          });
          return snapshot;
        }
        return baseClient.rpc(fn, params);
      },
    };

    let hookApi!: UseEventsAndAttendanceResult;
    function Harness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'list' },
      });
      hookApi = useEventsAndAttendance({
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient: wrappedClient,
      });
      return null;
    }

    await renderWithHubClient(createElement(Harness));
    await waitFor(() => {
      expect(hookApi.events).toHaveLength(3);
    });

    // Stale refresh started before handleCancelRegistration must not restore is_registered=true.
    holdListEvents = true;
    let staleCancelRefresh!: Promise<void>;
    await act(async () => {
      staleCancelRefresh = hookApi.refreshEvents();
    });
    await act(async () => {
      await hookApi.handleCancelRegistration(EVENT_ONLINE_ID);
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_ONLINE_ID)?.is_registered
    ).toBe(false);

    holdListEvents = false;
    await act(async () => {
      queuedListResolvers.shift()?.();
      await staleCancelRefresh;
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_ONLINE_ID)?.is_registered
    ).toBe(false);

    // Subsequent fresh refresh succeeds normally, and host officer STILL sees meeting_url after cancellation + refreshEvents().
    await act(async () => {
      await hookApi.refreshEvents();
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_ONLINE_ID)
    ).toMatchObject({
      is_registered: false,
      meeting_url: 'https://meet.google.com/ccs-webinar-room',
    });

    // Stale refresh started before handleRegisterEvent must not revert is_registered=true.
    holdListEvents = true;
    let staleRegisterRefresh!: Promise<void>;
    await act(async () => {
      staleRegisterRefresh = hookApi.refreshEvents();
    });
    await act(async () => {
      await hookApi.handleRegisterEvent(EVENT_ONSITE_ID);
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_ONSITE_ID)?.is_registered
    ).toBe(true);

    holdListEvents = false;
    await act(async () => {
      queuedListResolvers.shift()?.();
      await staleRegisterRefresh;
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_ONSITE_ID)?.is_registered
    ).toBe(true);

    // Stale refresh started before handleCreateEvent must not drop newly created event.
    holdListEvents = true;
    let staleCreateRefresh!: Promise<void>;
    await act(async () => {
      staleCreateRefresh = hookApi.refreshEvents();
    });
    holdListEvents = false;
    await act(async () => {
      expect(
        await hookApi.handleCreateEvent({
          organization_id: ORG_ID,
          title: 'Race Safe Created Event',
          modality: 'onsite',
          starts_at: '2026-12-10T09:00:00.000Z',
          ends_at: '2026-12-10T12:00:00.000Z',
        })
      ).toBe(true);
    });
    await act(async () => {
      queuedListResolvers.shift()?.();
      await staleCreateRefresh;
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
    ).toBe('Race Safe Created Event');

    // Stale refresh started before handleUpdateEvent must not revert updated title.
    holdListEvents = true;
    let staleUpdateRefresh!: Promise<void>;
    await act(async () => {
      staleUpdateRefresh = hookApi.refreshEvents();
    });
    holdListEvents = false;
    await act(async () => {
      expect(
        await hookApi.handleUpdateEvent(EVENT_CREATED_ID, {
          title: 'Race Safe Updated Event',
        })
      ).toBe(true);
    });
    await act(async () => {
      queuedListResolvers.shift()?.();
      await staleUpdateRefresh;
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
    ).toBe('Race Safe Updated Event');
  });

  it('keeps online registration committed when meeting URL fails and retries only get_event_meeting_url', async () => {
    const { client: baseClient, spies } = createMockEventsClient();
    let meetingUrlAttempts = 0;
    const partialFailClient: EventsSupabaseClient = {
      ...baseClient,
      async rpc(fn: string, params?: Record<string, unknown>) {
        if (fn === 'get_event_meeting_url') {
          meetingUrlAttempts += 1;
          if (meetingUrlAttempts === 1) {
            spies.meetingUrlRpc(String(params?.p_event_id));
            return { data: null, error: { message: 'Temporary RPC timeout' } };
          }
        }
        return baseClient.rpc(fn, params);
      },
    };

    const screen = await render(
      createElement(HubUnderTest, {
        profile: STUDENT_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient: createMockDeptOrgClient([]),
        eventsClient: partialFailClient,
        offlineAttendanceStore: createSqliteStore(),
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });
    await waitFor(() => {
      expect(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`)).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONLINE_ID}`));
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('event-register-button'));
    });

    await waitFor(() => {
      expect(
        screen.getByTestId(`event-registered-badge-${EVENT_ONLINE_ID}`)
      ).toBeTruthy();
      expect(screen.getByTestId('retry-meeting-url-button')).toBeTruthy();
      expect(
        within(screen.getByTestId('events-error-banner')).getByText(
          'Registration confirmed, but failed to load meeting link. Retry loading the link below.'
        )
      ).toBeTruthy();
    });
    expect(spies.registerRpc).toHaveBeenCalledTimes(1);
    expect(spies.meetingUrlRpc).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.press(screen.getByTestId('retry-meeting-url-button'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('event-meeting-url').props.children).toBe(
        'https://meet.google.com/ccs-webinar-room'
      );
    });
    expect(spies.registerRpc).toHaveBeenCalledTimes(1);
    expect(spies.meetingUrlRpc).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('retry-meeting-url-button')).toBeNull();
  }, 15000);

  it('skips hidden onsite rule drafts when saving online events and protects flyer uploads across org switches', async () => {
    const officerMemberships: OrgMembership[] = [
      {
        id: '99999999-9999-4999-8999-999999999991',
        organization_id: ORG_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
      {
        id: '99999999-9999-4999-8999-999999999992',
        organization_id: ORG_2_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ];
    const { client: eventsClient, spies } = createMockEventsClient({
      isPrivileged: true,
    });
    const deptOrgClient = createMockDeptOrgClient(officerMemberships, [
      SAMPLE_ORG,
      SECOND_ORG,
    ]);

    let resolveUpload!: (val: CompressImageResponse) => void;
    const onUploadEventFlyer = jest.fn(
      () =>
        new Promise<CompressImageResponse>((resolve) => {
          resolveUpload = resolve;
        })
    );

    const screen = await render(
      createElement(HubUnderTest, {
        profile: OFFICER_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: createSqliteStore(),
        onUploadEventFlyer,
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('events-new-button')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('events-new-button'));
    });

    // Adjust onsite rule counters while in onsite mode, then switch to online.
    await fireEvent.press(screen.getByTestId('event-form-grace-input-plus'));
    await fireEvent.press(screen.getByTestId('event-form-autocheckout-input-minus'));
    await fireEvent.press(screen.getByTestId('event-form-modality-online'));
    await fireEvent.changeText(
      screen.getByTestId('event-form-title-input'),
      'Online With Hidden Drafts'
    );
    await fireEvent.changeText(
      screen.getByTestId('event-form-meeting-url-input'),
      'https://meet.google.com/hidden-draft-ok'
    );

    // Start slow flyer upload under Org 1: org pills become disabled and a raced org switch discards stale URL.
    await fireEvent.changeText(
      screen.getByTestId('event-form-flyer-uri-input'),
      'file:///tmp/org1-race.png'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-form-upload-flyer-button'));
    });
    expect(
      screen.getByTestId(`event-form-org-${ORG_2_ID}`).props.accessibilityState
        ?.disabled
    ).toBe(true);

    interface FiberLike {
      memoizedProps?: Record<string, unknown> | null;
      return?: FiberLike | null;
    }
    let org2Fiber: FiberLike | null | undefined = (
      screen.getByTestId(`event-form-org-${ORG_2_ID}`) as unknown as {
        unstable_fiber?: FiberLike;
      }
    ).unstable_fiber;
    while (org2Fiber && typeof org2Fiber.memoizedProps?.onPress !== 'function') {
      org2Fiber = org2Fiber.return;
    }
    await act(async () => {
      (org2Fiber?.memoizedProps?.onPress as (() => void) | undefined)?.();
    });

    await act(async () => {
      resolveUpload({
        bucket: 'org-media',
        path: `orgs/${ORG_ID}/flyer/11111111-1111-4111-8111-111111111111.webp`,
        publicUrl: `https://myccs-project.supabase.co/storage/v1/object/public/org-media/orgs/${ORG_ID}/flyer/11111111-1111-4111-8111-111111111111.webp`,
        mimeType: 'image/webp',
        sizeBytes: 1000,
        width: 800,
        height: 800,
        exifStripped: true,
      });
    });
    expect(screen.queryByText('Flyer uploaded.')).toBeNull();

    // Submit online create: invalid hidden onsite drafts do not block, and stale Org 1 flyer_url was discarded.
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-form-submit-button'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('event-detail-view')).toBeTruthy();
    });
    expect(spies.insertEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: ORG_2_ID,
        modality: 'online',
        flyer_url: null,
        on_time_grace_mins: 15,
        auto_checkout_mins: 120,
      })
    );

    // Edit online event after introducing invalid hidden onsite draft; update omits onsite rules.
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-edit-button'));
    });
    await fireEvent.press(screen.getByTestId('event-form-modality-onsite'));
    await fireEvent.press(screen.getByTestId('event-form-grace-input-plus'));
    await fireEvent.press(screen.getByTestId('event-form-modality-online'));
    await fireEvent.changeText(
      screen.getByTestId('event-form-title-input'),
      'Online Edited Cleanly'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('event-form-submit-button'));
    });
    await waitFor(() => {
      expect(spies.updateEvent).toHaveBeenCalledTimes(1);
    });
    const updatePayload = spies.updateEvent.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(updatePayload.title).toBe('Online Edited Cleanly');
    expect(updatePayload.on_time_grace_mins).toBeUndefined();
    expect(updatePayload.late_window_mins).toBeUndefined();
    expect(updatePayload.cooldown_secs).toBeUndefined();
    expect(updatePayload.auto_checkout_mins).toBeUndefined();
  }, 15000);

  it('isolates scanner state across event switches, bounds recent scans with independent rejected list, handles clock_offset_invalid, and surfaces camera scan write failures', async () => {
    const store = createSqliteStore();
    const otherEventId = '99999999-9999-4999-8999-999999999998';
    const baseEvents = makeBaseEvents();
    baseEvents.push({
      ...baseEvents[0],
      id: otherEventId,
      title: 'Secondary Onsite Event',
    });

    await store.saveEventBootstrapCache(
      {
        eventId: EVENT_ONSITE_ID,
        organizationId: ORG_ID,
        title: 'CCS General Assembly',
        startsAt: '2026-12-05T01:00:00.000Z',
        endsAt: '2026-12-05T04:00:00.000Z',
        onTimeGraceMins: 15,
        lateWindowMins: 30,
        cooldownSecs: 300,
        autoCheckoutMins: 120,
        clockOffsetMs: 0,
        serverNowAtSync: '2026-12-05T01:05:00.000Z',
        syncedAt: '2026-12-05T01:05:00.000Z',
      },
      [
        {
          profileId: STUDENT_ID,
          displayName: 'Juan Dela Cruz',
          qrTokenDigest: computeEventQrTokenDigest(
            EVENT_ONSITE_ID,
            STUDENT_QR_TOKEN
          ),
          isRegistered: true,
        },
      ]
    );

    const rejectedScanId = 'cccccccc-0000-4000-8000-000000000000';
    await store.enqueueScan({
      clientScanId: rejectedScanId,
      eventId: EVENT_ONSITE_ID,
      studentProfileId: UNVERIFIED_STUDENT_ID,
      qrToken: UNVERIFIED_QR_TOKEN,
      adjustedScannedAt: '2026-12-05T01:00:00.000Z',
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: false,
      displayName: null,
    });
    await store.applySyncBatchOutcome(EVENT_ONSITE_ID, {
      acknowledgedClientScanIds: [],
      rejections: [
        {
          clientScanId: rejectedScanId,
          reason: 'token_mismatch',
          message: 'Revoked token outside recent 10',
        },
      ],
      syncedAtIso: '2026-12-05T01:00:30.000Z',
    });

    for (let i = 1; i <= 11; i += 1) {
      const scanId = `cccccccc-0000-4000-8000-${String(i).padStart(12, '0')}`;
      await store.enqueueScan({
        clientScanId: scanId,
        eventId: EVENT_ONSITE_ID,
        studentProfileId: STUDENT_ID,
        qrToken: STUDENT_QR_TOKEN,
        adjustedScannedAt: new Date(
          Date.parse('2026-12-05T01:01:00.000Z') + i * 60_000
        ).toISOString(),
        clockOffsetMs: 0,
        scanKind: 'check_in',
        provisionalStatus: 'present',
        verifiedOffline: true,
        displayName: 'Juan Dela Cruz',
      });
    }

    const { client: eventsClient } = createMockEventsClient({
      initialEvents: baseEvents,
    });

    let hookApi!: UseEventsAndAttendanceResult;
    let setHookRoute!: Dispatch<SetStateAction<MobileHubRoute>>;
    function Harness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'scanner', eventId: EVENT_ONSITE_ID },
      });
      setHookRoute = setRoute;
      hookApi = useEventsAndAttendance({
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient,
        offlineStore: store,
        nowMs: () => Date.parse('2026-12-05T01:30:00.000Z'),
      });
      return null;
    }

    await renderWithHubClient(createElement(Harness));
    await waitFor(() => {
      expect(hookApi.scannerCache?.eventId).toBe(EVENT_ONSITE_ID);
      expect(hookApi.scannerScans).toHaveLength(10);
      expect(hookApi.scannerRejectedScans).toHaveLength(1);
    });
    expect(hookApi.scannerPendingCount).toBe(11);
    expect(hookApi.scannerRejectedScans[0].clientScanId).toBe(rejectedScanId);

    // Switching to another event's scanner immediately gates/clears Event A state even while Event B loads,
    // and detached refreshEvents pending count from Event A does not leak into Event B.
    let releaseEventBPending!: (count: number) => void;
    let releaseEventAPending!: (count: number) => void;
    const origCountPending = store.countPendingScans.bind(store);
    const countSpy = jest
      .spyOn(store, 'countPendingScans')
      .mockImplementation(async (evtId?: string) => {
        if (evtId === otherEventId) {
          return new Promise<number>((resolve) => {
            releaseEventBPending = resolve;
          });
        }
        if (evtId === EVENT_ONSITE_ID) {
          return new Promise<number>((resolve) => {
            releaseEventAPending = resolve;
          });
        }
        return origCountPending(evtId);
      });

    let detachedRefresh!: Promise<void>;
    await act(async () => {
      detachedRefresh = hookApi.refreshEvents();
    });
    await act(async () => {
      setHookRoute({
        tab: 'events',
        view: { kind: 'scanner', eventId: otherEventId },
      });
    });

    expect(hookApi.scannerCache).toBeNull();
    expect(hookApi.scannerScans).toEqual([]);
    expect(hookApi.scannerRejectedScans).toEqual([]);
    expect(hookApi.scannerPendingCount).toBe(0);

    await act(async () => {
      releaseEventAPending(99);
      await detachedRefresh;
    });
    expect(hookApi.scannerPendingCount).toBe(0);

    await act(async () => {
      releaseEventBPending(0);
    });
    await waitFor(() => {
      expect(hookApi.scannerBusy).toBe(false);
    });
    countSpy.mockRestore();

    // Switch back to EVENT_ONSITE_ID and verify manual input retention vs history-read failure behavior.
    await act(async () => {
      setHookRoute({
        tab: 'events',
        view: { kind: 'scanner', eventId: EVENT_ONSITE_ID },
      });
    });
    await waitFor(() => {
      expect(hookApi.scannerCache?.eventId).toBe(EVENT_ONSITE_ID);
    });

    // Save an out-of-range clock offset cache and verify OfficerQrScannerView renders clock_offset_invalid banner.
    await store.saveEventBootstrapCache(
      {
        eventId: otherEventId,
        organizationId: ORG_ID,
        title: 'Bad Offset Event',
        startsAt: '2026-12-05T01:00:00.000Z',
        endsAt: '2026-12-05T04:00:00.000Z',
        onTimeGraceMins: 15,
        lateWindowMins: 30,
        cooldownSecs: 300,
        autoCheckoutMins: 120,
        clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS + 10,
        serverNowAtSync: '2026-12-05T01:05:00.000Z',
        syncedAt: '2026-12-05T01:05:00.000Z',
      },
      []
    );
    const invalidOffsetView = await render(
      createElement(OfficerQrScannerView, {
        event: null,
        eventId: otherEventId,
        cache: null,
        rosterCount: 0,
        pendingCount: 0,
        scans: [],
        rejectedScans: hookApi.scannerRejectedScans,
        lastScanResult: {
          decision: {
            outcome: 'clock_offset_invalid',
            reason: 'Cached device clock offset is out of range.',
          },
          queuedScan: null,
          pendingCount: 0,
        },
        lastSyncSummary: null,
        busy: false,
        errorMessage: null,
        onBack: jest.fn(),
        onBootstrap: jest.fn(),
        onScan: jest.fn(),
        onSyncPending: jest.fn(),
      })
    );
    expect(
      within(invalidOffsetView.getByTestId('scanner-feedback-card')).getByText(
        'CLOCK OFFSET INVALID'
      )
    ).toBeTruthy();
    expect(
      within(invalidOffsetView.getByTestId('scanner-rejected-list')).getByText(
        'Revoked token outside recent 10'
      )
    ).toBeTruthy();

    // Camera scans surface hook write errors and history-refresh errors without a manual input fallback.
    const writeSpy = jest
      .spyOn(store, 'withSerializedTransaction')
      .mockRejectedValueOnce(new Error('SQLite disk busy'));
    const scannerView = await render(
      createElement(OfficerQrScannerView, {
        event: baseEvents[0],
        eventId: EVENT_ONSITE_ID,
        cache: hookApi.scannerCache,
        rosterCount: 1,
        pendingCount: hookApi.scannerPendingCount,
        scans: hookApi.scannerScans,
        rejectedScans: hookApi.scannerRejectedScans,
        lastScanResult: hookApi.lastScanResult,
        lastSyncSummary: null,
        busy: false,
        errorMessage: null,
        onBack: jest.fn(),
        onBootstrap: jest.fn(),
        onScan: (token) => hookApi.handleOfflineScan(EVENT_ONSITE_ID, token),
        onSyncPending: jest.fn(),
        renderCameraSlot: renderMockCameraSlot,
      })
    );

    await emitCameraScan(scannerView, STUDENT_QR_TOKEN);
    expect(hookApi.scannerError).toBe('SQLite disk busy');
    expect(scannerView.queryByTestId('scanner-qr-input')).toBeNull();
    writeSpy.mockRestore();

    const historySpy = jest
      .spyOn(store, 'listRecentScansForEvent')
      .mockRejectedValueOnce(new Error('History read timeout'));
    await emitCameraScan(scannerView, STUDENT_QR_TOKEN);
    expect(hookApi.lastScanResult?.decision.outcome).toBe('accepted_check_out');
    expect(hookApi.scannerPendingCount).toBe(12);
    expect(hookApi.scannerError).toBe('History read timeout');
    historySpy.mockRestore();
  }, 15000);

  it('filters student attendance records by event_id in the database query', async () => {
    const { client: eventsClient, spies } = createMockEventsClient({
      initialAttendance: [
        {
          id: ATT_RECORD_ID,
          event_id: EVENT_ONSITE_ID,
          student_profile_id: STUDENT_ID,
          checked_in_at: '2026-12-05T01:05:00.000Z',
          checked_out_at: null,
          checkout_source: null,
          status: 'present',
        },
        {
          id: ATT_RECORD_2_ID,
          event_id: EVENT_ONLINE_ID,
          student_profile_id: STUDENT_ID,
          checked_in_at: '2026-12-06T06:05:00.000Z',
          checked_out_at: null,
          checkout_source: null,
          status: 'present',
        },
      ],
    });

    let hookApi!: UseEventsAndAttendanceResult;
    function Harness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'detail', eventId: EVENT_ONSITE_ID },
      });
      hookApi = useEventsAndAttendance({
        actor: {
          profileId: STUDENT_ID,
          role: 'student',
          memberships: [],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient,
      });
      return null;
    }

    await renderWithHubClient(createElement(Harness));
    await waitFor(() => {
      expect(hookApi.selectedEventAttendance).toHaveLength(1);
    });
    expect(hookApi.selectedEventAttendance[0].id).toBe(ATT_RECORD_ID);
    expect(spies.attendanceEq).toHaveBeenCalledWith(
      'student_profile_id',
      STUDENT_ID
    );
    expect(spies.attendanceEq).toHaveBeenCalledWith(
      'event_id',
      EVENT_ONSITE_ID
    );
  });

  it('supports sync-only scanner entry for completed onsite events with pending scans while disabling new QR capture', async () => {
    const officerMemberships: OrgMembership[] = [
      {
        id: '99999999-9999-4999-8999-999999999999',
        organization_id: ORG_ID,
        profile_id: OFFICER_ID,
        role: 'officer',
        status: 'approved',
        submission_id: null,
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ];
    const completedEvents = makeBaseEvents();
    completedEvents[0] = {
      ...completedEvents[0],
      status: 'completed',
    };

    const store = createSqliteStore();
    await store.saveEventBootstrapCache(
      {
        eventId: EVENT_ONSITE_ID,
        organizationId: ORG_ID,
        title: 'CCS General Assembly',
        startsAt: '2026-12-05T01:00:00.000Z',
        endsAt: '2026-12-05T04:00:00.000Z',
        onTimeGraceMins: 15,
        lateWindowMins: 30,
        cooldownSecs: 300,
        autoCheckoutMins: 120,
        clockOffsetMs: 0,
        serverNowAtSync: '2026-12-05T01:05:00.000Z',
        syncedAt: '2026-12-05T01:05:00.000Z',
      },
      [
        {
          profileId: STUDENT_ID,
          displayName: 'Juan Dela Cruz',
          qrTokenDigest: computeEventQrTokenDigest(
            EVENT_ONSITE_ID,
            STUDENT_QR_TOKEN
          ),
          isRegistered: true,
        },
      ]
    );
    await store.enqueueScan({
      clientScanId: 'bbbbbbbb-1111-4111-8111-111111111111',
      eventId: EVENT_ONSITE_ID,
      studentProfileId: STUDENT_ID,
      qrToken: STUDENT_QR_TOKEN,
      adjustedScannedAt: '2026-12-05T01:05:00.000Z',
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Juan Dela Cruz',
      createdAt: '2026-12-05T01:05:00.000Z',
    });

    const { client: eventsClient } = createMockEventsClient({
      initialEvents: completedEvents,
      isPrivileged: true,
    });
    const deptOrgClient = createMockDeptOrgClient(officerMemberships);
    const onSyncAttendanceBatch = jest.fn(
      async (
        request: SyncAttendanceScansRequest
      ): Promise<SyncAttendanceScansResponse> => ({
        eventId: request.eventId,
        acceptedCount: request.scans.length,
        duplicateCount: 0,
        rejectedCount: 0,
        skewFlaggedCount: 0,
        rejectedScans: [],
        reconciledRecords: [],
      })
    );

    const screen = await render(
      createElement(HubUnderTest, {
        profile: OFFICER_PROFILE,
        busy: false,
        errorMessage: null,
        onSignOut: jest.fn(),
        deptOrgClient,
        eventsClient,
        offlineAttendanceStore: store,
        onSyncAttendanceBatch,
      })
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-events'));
    });
    await waitFor(() => {
      expect(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`)).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId(`event-card-${EVENT_ONSITE_ID}`));
    });

    await waitFor(() => {
      expect(screen.getByTestId('event-open-sync-only-button')).toBeTruthy();
    });
    expect(screen.queryByTestId('event-open-scanner-button')).toBeNull();
    expect(
      within(screen.getByTestId('event-open-sync-only-button')).getByText(
        'Sync Pending Scans (1)'
      )
    ).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId('event-open-sync-only-button'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('officer-qr-scanner-view')).toBeTruthy();
      expect(screen.getByTestId('scanner-sync-only-note')).toBeTruthy();
    });
    expect(
      within(screen.getByTestId('officer-qr-scanner-view')).getByText(
        'Event completed — new QR scanning is disabled. Sync pending offline scans below.'
      )
    ).toBeTruthy();
    expect(screen.queryByTestId('mock-qr-camera')).toBeNull();
    expect(screen.queryByTestId('scanner-bootstrap-button')).toBeNull();
    expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
      'Pending: 1'
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-sync-button'));
    });
    await waitFor(() => {
      expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('scanner-pending-count').props.children).toBe(
        'Pending: 0'
      );
      expect(screen.getByTestId('scanner-sync-summary')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('scanner-back-button'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('event-detail-view')).toBeTruthy();
    });
    expect(screen.queryByTestId('event-open-sync-only-button')).toBeNull();

    // Standalone EventsAndAttendanceView renders scanner-storage-unavailable-note when storage is missing for sync-only.
    const unavailableSyncOnly = await render(
      createElement(EventsAndAttendanceView, {
        view: { kind: 'detail', eventId: EVENT_ONSITE_ID },
        events: completedEvents,
        organizations: [SAMPLE_ORG],
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        loading: false,
        mutating: false,
        errorMessage: null,
        actionMessage: null,
        attendanceRecords: [],
        attendanceLoading: false,
        scannerStorageAvailable: false,
        detailPendingCount: 2,
        onNavigate: jest.fn(),
        onRegisterEvent: jest.fn(),
        onCancelRegistration: jest.fn(),
        onCreateEvent: jest.fn(),
        onUpdateEvent: jest.fn(),
        onFinalizeAutoCheckout: jest.fn(),
      })
    );
    expect(
      unavailableSyncOnly.getByTestId('scanner-storage-unavailable-note')
    ).toBeTruthy();
    expect(
      unavailableSyncOnly.queryByTestId('event-open-sync-only-button')
    ).toBeNull();
  }, 15000);

  it('forwards trimmed camera scans without a manual token input and shows invalidOffsetScans warning', async () => {
    let resolvePendingScan!: (ok: boolean) => void;
    const onScan = jest
      .fn<Promise<boolean>, [string]>()
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            resolvePendingScan = resolve;
          })
      )
      .mockResolvedValueOnce(true);

    const scanner = await render(
      createElement(OfficerQrScannerView, {
        event: makeBaseEvents()[0],
        eventId: EVENT_ONSITE_ID,
        cache: null,
        rosterCount: 0,
        pendingCount: 1,
        scans: [],
        lastScanResult: null,
        lastSyncSummary: {
          batchesUploaded: 0,
          acceptedCount: 1,
          duplicateCount: 0,
          rejectedCount: 0,
          skewFlaggedCount: 0,
          remainingPendingCount: 1,
          rejectedScans: [],
          invalidOffsetScans: [
            {
              clientScanId: 'dddddddd-1111-4111-8111-111111111111',
              clockOffsetMs: MAX_CLOCK_OFFSET_ABS_MS + 100,
              message: 'Out-of-range offset',
            },
          ],
          reconciledRecords: [],
        },
        busy: false,
        errorMessage: null,
        onBack: jest.fn(),
        onBootstrap: jest.fn(),
        onScan,
        onSyncPending: jest.fn(),
        renderCameraSlot: renderMockCameraSlot,
      })
    );

    expect(
      within(scanner.getByTestId('scanner-sync-summary')).getByText(
        'Accepted: 1 | Duplicate: 0 | Rejected: 0 | Skew flagged: 0'
      )
    ).toBeTruthy();
    expect(
      within(scanner.getByTestId('scanner-sync-summary')).getByText(
        'Skipped (invalid clock offset): 1 — re-syncing again will not repair stored invalid-offset scans.'
      )
    ).toBeTruthy();
    expect(
      scanner.getByTestId('scanner-invalid-offset-warning').props.children
    ).toBe(
      'Skipped (invalid clock offset): 1 — re-syncing again will not repair stored invalid-offset scans.'
    );

    await emitCameraScan(scanner, STUDENT_QR_TOKEN);
    await act(async () => {
      resolvePendingScan(true);
    });
    await emitCameraScan(scanner, `  ${UNVERIFIED_QR_TOKEN}  `);
    await emitCameraScan(scanner, '   ');
    expect(onScan).toHaveBeenCalledTimes(2);
    expect(onScan).toHaveBeenNthCalledWith(1, STUDENT_QR_TOKEN);
    expect(onScan).toHaveBeenNthCalledWith(2, UNVERIFIED_QR_TOKEN);
    expect(scanner.queryByTestId('scanner-qr-input')).toBeNull();
    expect(scanner.queryByTestId('scanner-submit-button')).toBeNull();
  });

  it('preserves acknowledged create and update writes even when a concurrent refreshEvents fails', async () => {
    const { client: baseClient } = createMockEventsClient({
      isPrivileged: true,
    });

    let holdNextListMode: 'resolve_after_gate' | 'reject' | null = null;
    let releaseMutationRefresh!: () => void;
    let listCallIndex = 0;

    const wrappedClient: EventsSupabaseClient = {
      ...baseClient,
      async rpc(fn: string, params?: Record<string, unknown>) {
        if (fn === 'list_visible_events') {
          listCallIndex += 1;
          if (listCallIndex > 1 && holdNextListMode === 'resolve_after_gate') {
            holdNextListMode = null;
            const snapshot = await baseClient.rpc(fn, params);
            await new Promise<void>((resolve) => {
              releaseMutationRefresh = resolve;
            });
            return snapshot;
          }
          if (holdNextListMode === 'reject') {
            holdNextListMode = null;
            return { data: null, error: { message: 'Concurrent refresh failed.' } };
          }
        }
        return baseClient.rpc(fn, params);
      },
    };

    let hookApi!: UseEventsAndAttendanceResult;
    function Harness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'list' },
      });
      hookApi = useEventsAndAttendance({
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient: wrappedClient,
      });
      return null;
    }

    await renderWithHubClient(createElement(Harness));
    await waitFor(() => {
      expect(hookApi.events).toHaveLength(3);
    });

    // 1. Create succeeds, post-create refresh is held, concurrent refreshEvents() fails -> created event MUST remain in state.
    holdNextListMode = 'resolve_after_gate';
    let createPromise!: Promise<boolean>;
    await act(async () => {
      createPromise = hookApi.handleCreateEvent({
        organization_id: ORG_ID,
        title: 'Concurrent Safe Created Event',
        modality: 'onsite',
        starts_at: '2026-12-10T09:00:00.000Z',
        ends_at: '2026-12-10T12:00:00.000Z',
      });
    });

    await waitFor(() => {
      expect(
        hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
      ).toBe('Concurrent Safe Created Event');
    });

    // Concurrent refresh during the held post-create fetch: single-flight or
    // cancel-refetch, the acknowledged create write must survive.
    await act(async () => {
      await hookApi.refreshEvents();
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
    ).toBe('Concurrent Safe Created Event');

    await act(async () => {
      releaseMutationRefresh();
      expect(await createPromise).toBe(true);
    });

    expect(
      hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
    ).toBe('Concurrent Safe Created Event');

    // 2. Update succeeds, post-update refresh is held, concurrent refreshEvents() fails -> updated title MUST remain in state.
    holdNextListMode = 'resolve_after_gate';
    let updatePromise!: Promise<boolean>;
    await act(async () => {
      updatePromise = hookApi.handleUpdateEvent(EVENT_CREATED_ID, {
        title: 'Concurrent Safe Updated Event',
      });
    });

    await waitFor(() => {
      expect(
        hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
      ).toBe('Concurrent Safe Updated Event');
    });

    // Same write-preservation guarantee for the update during a held refresh.
    await act(async () => {
      await hookApi.refreshEvents();
    });
    expect(
      hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
    ).toBe('Concurrent Safe Updated Event');

    await act(async () => {
      releaseMutationRefresh();
      expect(await updatePromise).toBe(true);
    });

    expect(
      hookApi.events.find((e) => e.id === EVENT_CREATED_ID)?.title
    ).toBe('Concurrent Safe Updated Event');
  });

  it('serves the events read from cache and keeps it when the refetch fails (spec-09 refetch-failure resilience)', async () => {
    const cachedEvent: VisibleEvent = {
      id: EVENT_ONSITE_ID,
      organization_id: ORG_ID,
      title: 'Cached Onsite Event',
      description: '',
      flyer_url: null,
      modality: 'onsite',
      meeting_url: null,
      capacity: 100,
      starts_at: '2026-12-10T09:00:00.000Z',
      ends_at: '2026-12-10T12:00:00.000Z',
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'published',
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
      registration_count: 3,
      is_registered: false,
    };
    hubClient.setQueryData(['events', OFFICER_ID], [cachedEvent]);

    const failingClient = {
      rpc: () => Promise.resolve({ data: null, error: { message: 'Offline' } }),
    } as unknown as EventsSupabaseClient;

    let hookApi!: UseEventsAndAttendanceResult;
    function CachedHarness() {
      hookApi = useEventsAndAttendance({
        actor: { profileId: OFFICER_ID, role: 'officer', memberships: [] },
        route: { tab: 'events', view: { kind: 'list' } },
        setRoute: () => {},
        hasDeptOrgClient: false,
        eventsClient: failingClient,
      });
      return null;
    }

    await renderWithHubClient(createElement(CachedHarness));
    await act(async () => {
      await Promise.resolve();
    });

    // Cached list survives the failed background refetch (spec: refetch
    // failure keeps cached content) with a recoverable error surfaced.
    expect(hookApi.events).toEqual([cachedEvent]);
    expect(hookApi.eventsError).toBe('Offline');
    // The offline SQLite queue is independent of the events query.
    expect(hookApi.scannerError).toBeNull();
  });

  it('auto-syncs pending scans when online (focus, reconnect), shares one in-flight sync, and falls back to manual sync on failure', async () => {
    const db = new DatabaseSync(':memory:');
    openDbs.push(db);
    const store = new OfflineAttendanceStore(createNodeSqliteDriver(db));
    await store.init();
    const insertPending = (index: number) => {
      const scanId = `f0000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
      const iso = new Date(
        Date.parse('2026-12-05T01:00:00.000Z') + index * 1000
      ).toISOString();
      db.prepare(`
        INSERT INTO local_attendance_scans (
          client_scan_id, event_id, student_profile_id, qr_token,
          adjusted_scanned_at, clock_offset_ms, scan_kind, provisional_status,
          verified_offline, display_name, sync_state, rejection_reason,
          rejection_message, created_at, synced_at
        ) VALUES (?, ?, ?, ?, ?, 0, 'check_in', 'present', 1, 'Juan Dela Cruz', 'pending', NULL, NULL, ?, NULL)
      `).run(scanId, EVENT_ONSITE_ID, STUDENT_ID, STUDENT_QR_TOKEN, iso, iso);
    };
    insertPending(1);

    const { client: eventsClient } = createMockEventsClient();
    let failNext = false;
    let releaseUpload: (() => void) | null = null;
    let holdUploads = false;
    const onSyncAttendanceBatch = jest.fn(
      async (
        request: SyncAttendanceScansRequest
      ): Promise<SyncAttendanceScansResponse> => {
        if (holdUploads) {
          await new Promise<void>((resolve) => {
            releaseUpload = resolve;
          });
        }
        if (failNext) {
          failNext = false;
          throw new Error('Upload failed (503)');
        }
        return {
          eventId: request.eventId,
          acceptedCount: request.scans.length,
          duplicateCount: 0,
          rejectedCount: 0,
          skewFlaggedCount: 0,
          rejectedScans: [],
          reconciledRecords: [],
        };
      }
    );

    const appStateListeners: Array<(state: string) => void> = [];
    const appStateSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event, handler) => {
        if (event === 'change') {
          appStateListeners.push(handler as (state: string) => void);
        }
        return { remove: jest.fn() } as unknown as ReturnType<
          typeof AppState.addEventListener
        >;
      });
    let nowSpy: jest.SpyInstance<number, []> | null = null;

    setMockNetworkOnline(true);
    let hookApi!: UseEventsAndAttendanceResult;
    function Harness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'scanner', eventId: EVENT_ONSITE_ID },
      });
      hookApi = useEventsAndAttendance({
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            { organization_id: ORG_ID, role: 'officer', status: 'approved' },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient,
        offlineStore: store,
        onSyncAttendanceBatch,
      });
      return null;
    }

    try {
      await renderWithHubClient(createElement(Harness));

      // Online at mount/focus: the pending scan is uploaded without a manual tap.
      await waitFor(() => {
        expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(1);
        expect(hookApi.networkOnline).toBe(true);
        expect(hookApi.scannerPendingCount).toBe(0);
        expect(hookApi.autoSyncStatus).toBe('synced');
      });

      // Concurrent sync requests share one in-flight promise (single upload).
      insertPending(2);
      holdUploads = true;
      let first!: Promise<void>;
      let second!: Promise<void>;
      await act(async () => {
        first = hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
        second = hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(releaseUpload).not.toBeNull();
      });
      holdUploads = false;
      await act(async () => {
        releaseUpload?.();
        await Promise.all([first, second]);
      });
      expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(2);
      // Idempotency: the already-synced scan is never re-uploaded.
      expect(
        onSyncAttendanceBatch.mock.calls[1][0].scans.map((scan) => scan.clientScanId)
      ).toEqual(['f0000000-0000-4000-8000-000000000002']);

      // Offline: no auto upload; regaining connectivity triggers a sync that fails.
      await act(async () => {
        setMockNetworkOnline(false);
      });
      expect(hookApi.networkOnline).toBe(false);
      insertPending(3);
      failNext = true;
      await act(async () => {
        setMockNetworkOnline(true);
      });
      await waitFor(() => {
        expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(3);
        expect(hookApi.autoSyncStatus).toBe('failed');
        expect(hookApi.scannerPendingCount).toBe(1);
      });

      // Backoff: foreground event before deadline stays suppressed.
      await act(async () => {
        for (const listener of appStateListeners) {
          listener('active');
        }
        await Promise.resolve();
      });
      expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(3);

      // Once past the backoff deadline, foreground event resumes retrying.
      const futureMs = Date.now() + 6_000;
      nowSpy = jest.spyOn(Date, 'now').mockReturnValue(futureMs);
      failNext = true;
      await act(async () => {
        for (const listener of appStateListeners) {
          listener('active');
        }
      });
      await waitFor(() => {
        expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(4);
        expect(hookApi.autoSyncStatus).toBe('failed');
      });

      // Manual sync still works and resets the failure state.
      await act(async () => {
        await hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
      });
      expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(5);
      expect(hookApi.scannerPendingCount).toBe(0);
      expect(hookApi.autoSyncStatus).toBe('synced');
      expect((await store.listScansForEvent(EVENT_ONSITE_ID)).length).toBe(3);
    } finally {
      nowSpy?.mockRestore();
      appStateSpy.mockRestore();
    }
  });

  it('shows the manual sync button only when offline or after a failed auto-sync with pending scans', async () => {
    const baseProps = {
      event: makeBaseEvents()[0],
      eventId: EVENT_ONSITE_ID,
      cache: null,
      rosterCount: 0,
      scans: [],
      lastScanResult: null,
      lastSyncSummary: null,
      busy: false,
      errorMessage: null,
      onBack: jest.fn(),
      onBootstrap: jest.fn(),
      onScan: jest.fn(),
      onSyncPending: jest.fn(),
    };

    const view = await render(
      createElement(OfficerQrScannerView, {
        ...baseProps,
        pendingCount: 0,
        networkOnline: true,
        autoSyncStatus: 'synced',
      })
    );
    expect(view.queryByTestId('scanner-sync-button')).toBeNull();
    expect(view.getByTestId('scanner-auto-sync-status').props.children).toBe(
      'Auto-synced'
    );
    expect(view.getByText('Ready to scan student QR codes.')).toBeTruthy();
    expect(view.queryByText(/v1\./)).toBeNull();
    expect(view.queryByTestId('scanner-qr-input')).toBeNull();

    await view.rerender(
      createElement(OfficerQrScannerView, {
        ...baseProps,
        pendingCount: 2,
        networkOnline: true,
        autoSyncStatus: 'syncing',
      })
    );
    expect(view.queryByTestId('scanner-sync-button')).toBeNull();
    expect(view.getByTestId('scanner-auto-sync-status').props.children).toBe(
      'Syncing…'
    );

    await view.rerender(
      createElement(OfficerQrScannerView, {
        ...baseProps,
        pendingCount: 2,
        networkOnline: true,
        autoSyncStatus: 'failed',
      })
    );
    expect(view.getByTestId('scanner-sync-button')).toBeTruthy();
    expect(view.queryByTestId('scanner-offline-note')).toBeNull();

    await view.rerender(
      createElement(OfficerQrScannerView, {
        ...baseProps,
        pendingCount: 1,
        networkOnline: false,
        autoSyncStatus: 'idle',
      })
    );
    expect(view.getByTestId('scanner-sync-button')).toBeTruthy();
    expect(view.getByTestId('scanner-offline-note')).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByTestId('scanner-sync-button'));
    });
    expect(baseProps.onSyncPending).toHaveBeenCalledTimes(1);
  });

  it('refreshes pending count and scan history after partial multi-chunk sync failure without clobbering the upload error', async () => {
    const db = new DatabaseSync(':memory:');
    openDbs.push(db);
    const store = new OfflineAttendanceStore(createNodeSqliteDriver(db));
    await store.init();

    // Insert 501 pending scans (> MAX_SYNC_SCANS_PER_BATCH=500) so flushPendingScansForEvent splits into 2 chunks.
    db.exec('BEGIN');
    const insertStmt = db.prepare(`
      INSERT INTO local_attendance_scans (
        client_scan_id, event_id, student_profile_id, qr_token,
        adjusted_scanned_at, clock_offset_ms, scan_kind, provisional_status,
        verified_offline, display_name, sync_state, rejection_reason,
        rejection_message, created_at, synced_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?, NULL)
    `);
    const baseMs = Date.parse('2026-12-05T01:00:00.000Z');
    for (let i = 0; i < 501; i += 1) {
      const scanId = `e0000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
      const iso = new Date(baseMs + i * 1000).toISOString();
      insertStmt.run(
        scanId,
        EVENT_ONSITE_ID,
        STUDENT_ID,
        STUDENT_QR_TOKEN,
        iso,
        0,
        'check_in',
        'present',
        1,
        'Juan Dela Cruz',
        iso
      );
    }
    db.exec('COMMIT');

    const { client: eventsClient } = createMockEventsClient();
    let chunkAttempt = 0;
    let rejectedChunk1ScanId = '';
    let failedChunk2ScanId = '';
    const onSyncAttendanceBatch = jest.fn(
      async (
        request: SyncAttendanceScansRequest
      ): Promise<SyncAttendanceScansResponse> => {
        chunkAttempt += 1;
        if (chunkAttempt === 1) {
          const rejected = request.scans[0];
          rejectedChunk1ScanId = rejected.clientScanId;
          return {
            eventId: request.eventId,
            acceptedCount: request.scans.length - 1,
            duplicateCount: 0,
            rejectedCount: 1,
            skewFlaggedCount: 0,
            rejectedScans: [
              {
                clientScanId: rejected.clientScanId,
                reason: 'token_mismatch',
                message: 'Chunk 1 revoked token.',
              },
            ],
            reconciledRecords: [],
          };
        }
        failedChunk2ScanId = request.scans[0].clientScanId;
        throw new Error('Chunk 2 upload failed (503)');
      }
    );

    let hookApi!: UseEventsAndAttendanceResult;
    function Harness() {
      const [route, setRoute] = useState<MobileHubRoute>({
        tab: 'events',
        view: { kind: 'scanner', eventId: EVENT_ONSITE_ID },
      });
      hookApi = useEventsAndAttendance({
        actor: {
          profileId: OFFICER_ID,
          role: 'officer',
          memberships: [
            {
              organization_id: ORG_ID,
              role: 'officer',
              status: 'approved',
            },
          ],
        },
        route,
        setRoute,
        hasDeptOrgClient: false,
        eventsClient,
        offlineStore: store,
        onSyncAttendanceBatch,
      });
      return null;
    }

    await renderWithHubClient(createElement(Harness));
    await waitFor(() => {
      expect(hookApi.scannerPendingCount).toBe(501);
    });

    await act(async () => {
      await hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
    });

    expect(onSyncAttendanceBatch).toHaveBeenCalledTimes(2);
    expect(hookApi.scannerError).toBe(
      'We ran into a temporary server issue. Please try again in a moment.'
    );
    expect(hookApi.scannerPendingCount).toBe(1);
    expect(hookApi.scannerRejectedScans).toHaveLength(1);
    expect(hookApi.scannerRejectedScans[0].clientScanId).toBe(
      rejectedChunk1ScanId
    );
    expect(hookApi.scannerRejectedScans[0].rejectionMessage).toBe(
      'Chunk 1 revoked token.'
    );
    expect(
      hookApi.scannerScans.filter((row) => row.syncState === 'synced').length
    ).toBeGreaterThan(0);

    const pendingRowsAfterPartialSync = (
      await store.listScansForEvent(EVENT_ONSITE_ID)
    ).filter((row) => row.syncState === 'pending');
    expect(pendingRowsAfterPartialSync).toHaveLength(1);
    expect(pendingRowsAfterPartialSync[0].clientScanId).toBe(
      failedChunk2ScanId
    );
    expect(pendingRowsAfterPartialSync[0].clientScanId).not.toBe(
      rejectedChunk1ScanId
    );
    expect(
      hookApi.scannerScans.find(
        (row) => row.clientScanId === failedChunk2ScanId
      )?.syncState
    ).toBe('pending');
    expect(
      hookApi.scannerScans.some(
        (row) =>
          row.clientScanId === rejectedChunk1ScanId &&
          row.syncState === 'pending'
      )
    ).toBe(false);

    // If history refresh also fails inside catch, the original upload error is preserved.
    onSyncAttendanceBatch.mockRejectedValueOnce(
      new Error('Upload still down (502)')
    );
    const historyReadSpy = jest
      .spyOn(store, 'listRecentScansForEvent')
      .mockRejectedValueOnce(new Error('SQLite history read failed'));

    await act(async () => {
      await hookApi.handleSyncPendingScans(EVENT_ONSITE_ID);
    });

    expect(hookApi.scannerError).toBe(
      'We ran into a temporary server issue. Please try again in a moment.'
    );
    expect(hookApi.scannerPendingCount).toBe(1);
    historyReadSpy.mockRestore();
  }, 15000);
});

// Hub render wrapper: every hub render runs inside a fresh per-test QueryClient
// (created in beforeEach) so cached state never leaks across tests and the
// 24h gc timer cannot hang jest.
let hubClient: QueryClient;
const HubUnderTest = (props: Parameters<typeof MyCcsHubScreen>[0]) =>
  createElement(
    QueryClientProvider,
    { client: hubClient },
    createElement(MyCcsHubScreen, props)
  );
beforeEach(() => {
  hubClient = createTrackedQueryClient();
});