import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { Announcement, RbacActor } from '../../shared/core-schema';
import {
  ArchiveEventResponseSchema,
  ArchivedEventSchema,
  DeleteEventResponseSchema,
  UnarchiveEventResponseSchema,
  isEventHardDeleteCandidate,
  type ArchivedEvent,
  type VisibleEvent,
} from '../../shared/events';
import {
  ArchivedItemsPanel,
  EventArchiveActions,
  type ConfirmFn,
  type EventArchiveBinding,
} from '../../src/components/EventArchiveControls';
import {
  archiveEvent,
  deleteEvent,
  fetchArchivedAnnouncements,
  fetchArchivedEvents,
  unarchiveEvent,
  type EventsSupabaseClient,
} from '../../src/services/events';

declare const require: (id: string) => unknown;
declare const process: { cwd: () => string };
const fs = require('node:fs') as {
  readFileSync(p: string, e: 'utf8'): string;
};
const path = require('node:path') as { join(...p: string[]): string };

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';
const ANN_ID = '44444444-4444-4444-8444-444444444444';

const BASE_EVENT: VisibleEvent = {
  id: EVENT_ID,
  organization_id: ORG_ID,
  title: 'Hack Night',
  description: '',
  flyer_url: null,
  modality: 'onsite',
  meeting_url: null,
  capacity: null,
  starts_at: '2026-12-01T01:00:00.000Z',
  ends_at: '2026-12-01T03:00:00.000Z',
  on_time_grace_mins: 15,
  late_window_mins: 30,
  cooldown_secs: 300,
  auto_checkout_mins: 120,
  status: 'published',
  created_at: '2026-11-25T00:00:00.000Z',
  updated_at: '2026-11-25T00:00:00.000Z',
  deleted_at: null,
  registration_count: 0,
  is_registered: false,
};

const ARCHIVED_EVENT: ArchivedEvent = {
  ...BASE_EVENT,
  status: 'archived',
  archived_at: '2026-12-05T00:00:00.000Z',
};

const ARCHIVED_ANN: Announcement = {
  id: ANN_ID,
  organization_id: ORG_ID,
  title: 'Old notice',
  content: 'Past content',
  global_visibility: false,
  published_at: '2026-11-01T00:00:00.000Z',
  expires_at: '2026-11-10T00:00:00.000Z',
  deleted_at: null,
};

const officer: RbacActor = {
  profileId: '55555555-5555-4555-8555-555555555555',
  role: 'officer',
  memberships: [{ organization_id: ORG_ID, role: 'officer', status: 'approved' }],
};
const student: RbacActor = {
  profileId: '66666666-6666-4666-8666-666666666666',
  role: 'student',
  memberships: [],
};
const otherOfficer: RbacActor = {
  ...officer,
  memberships: [{ organization_id: OTHER_ORG_ID, role: 'officer', status: 'approved' }],
};

function rpcClient(result: { data: unknown; error: { message: string } | null }) {
  const rpc = jest.fn().mockResolvedValue(result);
  return { client: { rpc, from: jest.fn() } as unknown as EventsSupabaseClient, rpc };
}

function binding(overrides: Partial<EventArchiveBinding> = {}): EventArchiveBinding {
  return {
    archivedEvents: [],
    archivedAnnouncements: [],
    loading: false,
    mutating: false,
    errorMessage: null,
    actionMessage: null,
    onRefresh: jest.fn(),
    onArchive: jest.fn().mockResolvedValue(true),
    onUnarchive: jest.fn().mockResolvedValue(true),
    onDelete: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
}

const autoConfirm: ConfirmFn = (_t, _m, _l, onConfirm) => onConfirm();

describe('SCRUM-19 event archive/delete shared schemas', () => {
  it('validates archived event rows and RPC responses', () => {
    expect(ArchivedEventSchema.safeParse(ARCHIVED_EVENT).success).toBe(true);
    expect(
      ArchivedEventSchema.safeParse({ ...ARCHIVED_EVENT, status: 'published' }).success
    ).toBe(false);
    expect(
      ArchiveEventResponseSchema.safeParse({
        id: EVENT_ID,
        status: 'archived',
        archived_at: '2026-12-05T00:00:00.000Z',
      }).success
    ).toBe(true);
    expect(
      UnarchiveEventResponseSchema.safeParse({ id: EVENT_ID, status: 'archived', archived_at: null })
        .success
    ).toBe(false);
    expect(DeleteEventResponseSchema.safeParse({ id: EVENT_ID, deleted: true }).success).toBe(true);
  });

  it('only treats events with zero registrations as hard-delete candidates', () => {
    expect(isEventHardDeleteCandidate({ registration_count: 0 })).toBe(true);
    expect(isEventHardDeleteCandidate({ registration_count: 3 })).toBe(false);
  });
});

describe('SCRUM-19 event archive services', () => {
  it('calls archive/unarchive/delete RPCs with validated ids', async () => {
    const a = rpcClient({
      data: { id: EVENT_ID, status: 'archived', archived_at: '2026-12-05T00:00:00.000Z' },
      error: null,
    });
    await expect(archiveEvent(a.client, EVENT_ID)).resolves.toMatchObject({ status: 'archived' });
    expect(a.rpc).toHaveBeenCalledWith('archive_event', { p_event_id: EVENT_ID });

    const u = rpcClient({ data: { id: EVENT_ID, status: 'completed', archived_at: null }, error: null });
    await expect(unarchiveEvent(u.client, EVENT_ID)).resolves.toMatchObject({ status: 'completed' });
    expect(u.rpc).toHaveBeenCalledWith('unarchive_event', { p_event_id: EVENT_ID });

    const d = rpcClient({ data: { id: EVENT_ID, deleted: true }, error: null });
    await expect(deleteEvent(d.client, EVENT_ID)).resolves.toEqual({ id: EVENT_ID, deleted: true });
    expect(d.rpc).toHaveBeenCalledWith('delete_event', { p_event_id: EVENT_ID });

    await expect(archiveEvent(a.client, 'not-a-uuid')).rejects.toThrow();
  });

  it('surfaces the server block message when delete is unsafe', async () => {
    const d = rpcClient({
      data: null,
      error: { message: 'This event has registrations, attendance, or evaluation history and cannot be deleted. Archive it instead.' },
    });
    await expect(deleteEvent(d.client, EVENT_ID)).rejects.toThrow(/Archive it instead/);
  });

  it('fetches archived events and announcements', async () => {
    const e = rpcClient({ data: [ARCHIVED_EVENT], error: null });
    await expect(fetchArchivedEvents(e.client)).resolves.toHaveLength(1);
    expect(e.rpc).toHaveBeenCalledWith('list_archived_events');

    const n = rpcClient({ data: [ARCHIVED_ANN], error: null });
    await expect(fetchArchivedAnnouncements(n.client)).resolves.toHaveLength(1);
    expect(n.rpc).toHaveBeenCalledWith('list_archived_announcements');
  });
});

describe('SCRUM-19 archive UI', () => {
  it('lets host officers archive and delete (with confirmation) an unregistered event', async () => {
    const b = binding();
    const onArchived = jest.fn();
    const confirm = jest.fn(autoConfirm);
    const screen = await render(
      <EventArchiveActions event={BASE_EVENT} actor={officer} binding={b} confirm={confirm} onArchived={onArchived} />
    );
    await fireEvent.press(screen.getByTestId('event-archive-button'));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(b.onArchive).toHaveBeenCalledWith(EVENT_ID);
    await fireEvent.press(screen.getByTestId('event-delete-button'));
    expect(confirm.mock.calls[1]?.[4]).toBe(true);
    expect(b.onDelete).toHaveBeenCalledWith(EVENT_ID);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(onArchived).toHaveBeenCalled();
    await screen.unmount();
  });

  it('disables delete when people registered and hides actions from non-organizers', async () => {
    const b = binding();
    const screen = await render(
      <EventArchiveActions
        event={{ ...BASE_EVENT, registration_count: 2 }}
        actor={officer}
        binding={b}
        confirm={autoConfirm}
      />
    );
    expect(screen.getByTestId('event-delete-blocked-hint')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('event-delete-button'));
    expect(b.onDelete).not.toHaveBeenCalled();

    const s = await render(<EventArchiveActions event={BASE_EVENT} actor={student} binding={b} />);
    expect(s.queryByTestId('event-archive-button')).toBeNull();
    const o = await render(<EventArchiveActions event={BASE_EVENT} actor={otherOfficer} binding={b} />);
    expect(o.queryByTestId('event-archive-button')).toBeNull();
  });

  it('shows archived items read-only to students and restorable to host officers', async () => {
    const b = binding({ archivedEvents: [ARCHIVED_EVENT], archivedAnnouncements: [ARCHIVED_ANN] });
    const s = await render(<ArchivedItemsPanel actor={student} organizations={[]} binding={b} />);
    expect(s.getByTestId(`archived-event-${EVENT_ID}`)).toBeTruthy();
    expect(s.getByTestId(`archived-announcement-${ANN_ID}`)).toBeTruthy();
    expect(s.queryByTestId(`archived-event-restore-${EVENT_ID}`)).toBeNull();

    const o = await render(
      <ArchivedItemsPanel actor={officer} organizations={[]} binding={b} confirm={autoConfirm} />
    );
    await fireEvent.press(o.getByTestId(`archived-event-restore-${EVENT_ID}`));
    expect(b.onUnarchive).toHaveBeenCalledWith(EVENT_ID);
  });

  it('renders empty states', async () => {
    const screen = await render(<ArchivedItemsPanel actor={student} organizations={[]} binding={binding()} />);
    expect(screen.getByTestId('archived-events-empty')).toBeTruthy();
    expect(screen.getByTestId('archived-announcements-empty')).toBeTruthy();
  });
});

describe('SCRUM-19 migration contract', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase', 'migrations', '20261213000001_event_archive_delete.sql'),
    'utf8'
  );

  it('hides archived events from default listing and student RLS', () => {
    expect(sql).toContain("AND e.status <> 'archived'");
    expect(sql).toContain("status NOT IN ('draft', 'archived')");
    expect(sql).toContain('CREATE POLICY events_select_authenticated');
  });

  it('locks down new RPCs with REVOKE + explicit GRANT', () => {
    for (const sig of [
      'list_archived_events()',
      'archive_event(uuid)',
      'unarchive_event(uuid)',
      'delete_event(uuid)',
      'list_archived_announcements()',
      'is_registered_for_event(uuid)',
    ]) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${sig} FROM PUBLIC, anon;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${sig} TO authenticated;`);
    }
    expect(sql).toContain('GRANT SELECT (archived_at, archived_from_status) ON TABLE public.events TO authenticated;');
  });

  it('blocks hard delete when registrations, attendance, or evaluations exist', () => {
    const del = sql.slice(sql.indexOf('FUNCTION public.delete_event'));
    const guard = del.indexOf('public.event_registrations');
    const deleteIdx = del.indexOf('DELETE FROM public.events');
    expect(guard).toBeGreaterThan(-1);
    expect(del).toContain('public.attendance_scans');
    expect(del).toContain('public.attendance_records');
    expect(del).toContain('public.form_submissions');
    expect(deleteIdx).toBeGreaterThan(guard);
    expect(del).toContain('is_org_officer(v_event.organization_id)');
  });
});
