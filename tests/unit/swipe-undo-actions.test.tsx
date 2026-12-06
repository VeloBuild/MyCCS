import React from 'react';
import { AccessibilityInfo, Pressable, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { Announcement, RbacActor } from '../../shared/core-schema';
import { SwipeableActionRow } from '../../src/components/SwipeableActionRow';
import { UndoToast } from '../../src/components/UndoToast';
import {
  useUndoableActions,
  type TriggerUndoableActionParams,
  type UseUndoableActionsResult,
} from '../../src/hooks/useUndoableActions';
import {
  archiveAnnouncement,
  canManageAnnouncement,
  restoreArchivedAnnouncement,
  restoreDeletedAnnouncement,
  softDeleteAnnouncement,
} from '../../src/services/announcementActions';
import type { DeptOrgSupabaseClient } from '../../src/services/deptOrg';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const ANNOUNCEMENT_ID = '33333333-3333-4333-8333-333333333333';
const PROFILE_ID = '44444444-4444-4444-8444-444444444444';

const BASE_ANNOUNCEMENT: Announcement = {
  id: ANNOUNCEMENT_ID,
  organization_id: ORG_A_ID,
  title: 'CCS General Assembly',
  content: 'Attendance is required for all majors.',
  global_visibility: false,
  published_at: '2026-12-01T08:00:00.000Z',
  expires_at: null,
  deleted_at: null,
};

function createMockUpdateClient(
  result: { data: unknown | null; error: { message: string } | null }
) {
  const single = jest.fn().mockResolvedValue(result);
  const select = jest.fn().mockReturnValue({ single });
  const eq = jest.fn().mockReturnValue({ select });
  const update = jest.fn().mockReturnValue({ eq });
  const from = jest.fn().mockReturnValue({ update });

  return {
    client: { from } as unknown as DeptOrgSupabaseClient,
    spies: { from, update, eq, select, single },
  };
}

describe('canManageAnnouncement', () => {
  const orgAnnouncement = { organization_id: ORG_A_ID, global_visibility: false };
  const deptAnnouncement = { organization_id: null, global_visibility: true };

  it('allows active admin to manage both department and org announcements', () => {
    const admin: RbacActor = {
      profileId: PROFILE_ID,
      role: 'admin',
      isActive: true,
      memberships: [],
    };

    expect(canManageAnnouncement(admin, deptAnnouncement)).toBe(true);
    expect(canManageAnnouncement(admin, orgAnnouncement)).toBe(true);
  });

  it('denies inactive admin', () => {
    const inactiveAdmin: RbacActor = {
      profileId: PROFILE_ID,
      role: 'admin',
      isActive: false,
      memberships: [],
    };

    expect(canManageAnnouncement(inactiveAdmin, orgAnnouncement)).toBe(false);
    expect(canManageAnnouncement(inactiveAdmin, deptAnnouncement)).toBe(false);
  });

  it('allows approved officer of the same organization, but not department-wide announcements', () => {
    const officer: RbacActor = {
      profileId: PROFILE_ID,
      role: 'officer',
      isActive: true,
      memberships: [
        { organization_id: ORG_A_ID, role: 'officer', status: 'approved' },
      ],
    };

    expect(canManageAnnouncement(officer, orgAnnouncement)).toBe(true);
    expect(canManageAnnouncement(officer, deptAnnouncement)).toBe(false);
  });

  it('denies officer of a different organization or pending officer', () => {
    const otherOrgOfficer: RbacActor = {
      profileId: PROFILE_ID,
      role: 'officer',
      memberships: [
        { organization_id: ORG_B_ID, role: 'officer', status: 'approved' },
        { organization_id: ORG_A_ID, role: 'officer', status: 'pending' },
      ],
    };

    expect(canManageAnnouncement(otherOrgOfficer, orgAnnouncement)).toBe(false);
  });

  it('denies students even if approved member of the organization', () => {
    const student: RbacActor = {
      profileId: PROFILE_ID,
      role: 'student',
      memberships: [
        { organization_id: ORG_A_ID, role: 'member', status: 'approved' },
      ],
    };

    expect(canManageAnnouncement(student, orgAnnouncement)).toBe(false);
    expect(canManageAnnouncement(student, deptAnnouncement)).toBe(false);
  });
});

describe('announcementActions service', () => {
  it('softDeleteAnnouncement updates deleted_at and parses returned row', async () => {
    const deletedAt = '2026-12-03T10:00:00.000Z';
    const expected: Announcement = { ...BASE_ANNOUNCEMENT, deleted_at: deletedAt };
    const { client, spies } = createMockUpdateClient({ data: expected, error: null });

    const res = await softDeleteAnnouncement(client, ANNOUNCEMENT_ID, deletedAt);

    expect(spies.from).toHaveBeenCalledWith('announcements');
    expect(spies.update).toHaveBeenCalledWith({ deleted_at: deletedAt });
    expect(spies.eq).toHaveBeenCalledWith('id', ANNOUNCEMENT_ID);
    expect(res).toEqual(expected);
  });

  it('restoreDeletedAnnouncement clears deleted_at to null', async () => {
    const { client, spies } = createMockUpdateClient({
      data: BASE_ANNOUNCEMENT,
      error: null,
    });

    const res = await restoreDeletedAnnouncement(client, ANNOUNCEMENT_ID);

    expect(spies.update).toHaveBeenCalledWith({ deleted_at: null });
    expect(spies.eq).toHaveBeenCalledWith('id', ANNOUNCEMENT_ID);
    expect(res.deleted_at).toBeNull();
  });

  it('archiveAnnouncement updates expires_at to archived timestamp', async () => {
    const archivedAt = '2026-12-03T12:00:00.000Z';
    const expected: Announcement = { ...BASE_ANNOUNCEMENT, expires_at: archivedAt };
    const { client, spies } = createMockUpdateClient({ data: expected, error: null });

    const res = await archiveAnnouncement(client, ANNOUNCEMENT_ID, archivedAt);

    expect(spies.update).toHaveBeenCalledWith({ expires_at: archivedAt });
    expect(spies.eq).toHaveBeenCalledWith('id', ANNOUNCEMENT_ID);
    expect(res.expires_at).toBe(archivedAt);
  });

  it('restoreArchivedAnnouncement restores previous expires_at (timestamp or null)', async () => {
    const previousExpiresAt = '2026-12-20T00:00:00.000Z';
    const expected: Announcement = {
      ...BASE_ANNOUNCEMENT,
      expires_at: previousExpiresAt,
    };
    const { client, spies } = createMockUpdateClient({ data: expected, error: null });

    const res = await restoreArchivedAnnouncement(
      client,
      ANNOUNCEMENT_ID,
      previousExpiresAt
    );

    expect(spies.update).toHaveBeenCalledWith({ expires_at: previousExpiresAt });
    expect(res.expires_at).toBe(previousExpiresAt);

    const nullMock = createMockUpdateClient({
      data: { ...BASE_ANNOUNCEMENT, expires_at: null },
      error: null,
    });
    const restoredNull = await restoreArchivedAnnouncement(
      nullMock.client,
      ANNOUNCEMENT_ID,
      null
    );
    expect(nullMock.spies.update).toHaveBeenCalledWith({ expires_at: null });
    expect(restoredNull.expires_at).toBeNull();
  });

  it('throws when supabase returns an error', async () => {
    const { client } = createMockUpdateClient({
      data: null,
      error: { message: 'RLS policy denied' },
    });

    await expect(softDeleteAnnouncement(client, ANNOUNCEMENT_ID)).rejects.toThrow(
      'RLS policy denied'
    );
  });
});

describe('useUndoableActions', () => {
  let latestHook: UseUndoableActionsResult;

  function HookHarness({ timeoutMs }: { timeoutMs?: number }) {
    latestHook = useUndoableActions(
      timeoutMs !== undefined ? { timeoutMs } : undefined
    );
    return (
      <>
        <Text testID="toast-message">{latestHook.activeToast?.message ?? ''}</Text>
        <Pressable testID="hook-undo" onPress={latestHook.undo} />
        <Pressable testID="hook-dismiss" onPress={latestHook.dismiss} />
      </>
    );
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('applies optimistically and commits on timer expiry', async () => {
    const onOptimisticApply = jest.fn();
    const onUndo = jest.fn();
    const onCommit = jest.fn().mockResolvedValue(undefined);

    const screen = await render(<HookHarness timeoutMs={3000} />);

    await act(async () => {
      latestHook.triggerUndoableAction({
        id: 'act-1',
        message: 'Announcement archived',
        onOptimisticApply,
        onUndo,
        onCommit,
      });
    });

    expect(onOptimisticApply).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByTestId('toast-message').props.children).toBe(
      'Announcement archived'
    );
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Announcement archived. Undo available.'
    );

    await act(async () => {
      jest.advanceTimersByTime(3000);
      await Promise.resolve();
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.getByTestId('toast-message').props.children).toBe('');
  });

  it('cancels commit and restores state when undone before timer expires', async () => {
    const onOptimisticApply = jest.fn();
    const onUndo = jest.fn();
    const onCommit = jest.fn().mockResolvedValue(undefined);

    const screen = await render(<HookHarness timeoutMs={5000} />);

    await act(async () => {
      latestHook.triggerUndoableAction({
        id: 'act-2',
        message: 'Announcement deleted',
        onOptimisticApply,
        onUndo,
        onCommit,
      });
    });

    await fireEvent.press(screen.getByTestId('hook-undo'));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('toast-message').props.children).toBe('');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Action undone.'
    );

    await act(async () => {
      jest.advanceTimersByTime(6000);
      await Promise.resolve();
    });

    expect(onCommit).not.toHaveBeenCalled();
  });

  it('flushes and commits the previous pending action when a second action is triggered', async () => {
    const firstCommit = jest.fn().mockResolvedValue(undefined);
    const secondCommit = jest.fn().mockResolvedValue(undefined);

    const screen = await render(<HookHarness timeoutMs={5000} />);

    const firstAction: TriggerUndoableActionParams = {
      id: 'first',
      message: 'First archived',
      onOptimisticApply: jest.fn(),
      onUndo: jest.fn(),
      onCommit: firstCommit,
    };

    const secondAction: TriggerUndoableActionParams = {
      id: 'second',
      message: 'Second deleted',
      onOptimisticApply: jest.fn(),
      onUndo: jest.fn(),
      onCommit: secondCommit,
    };

    await act(async () => {
      latestHook.triggerUndoableAction(firstAction);
    });
    expect(firstCommit).not.toHaveBeenCalled();

    await act(async () => {
      latestHook.triggerUndoableAction(secondAction);
    });

    expect(firstCommit).toHaveBeenCalledTimes(1);
    expect(secondCommit).not.toHaveBeenCalled();
    expect(screen.getByTestId('toast-message').props.children).toBe('Second deleted');

    await act(async () => {
      jest.advanceTimersByTime(5000);
      await Promise.resolve();
    });

    expect(secondCommit).toHaveBeenCalledTimes(1);
  });

  it('rolls back via onUndo and calls onCommitError when commit fails', async () => {
    const err = new Error('Network offline');
    const onUndo = jest.fn();
    const onCommitError = jest.fn();
    const onCommit = jest.fn().mockRejectedValue(err);

    await render(<HookHarness timeoutMs={2000} />);

    await act(async () => {
      latestHook.triggerUndoableAction({
        id: 'fail-act',
        message: 'Deleting item',
        onOptimisticApply: jest.fn(),
        onUndo,
        onCommit,
        onCommitError,
      });
    });

    await act(async () => {
      jest.advanceTimersByTime(2000);
      await Promise.resolve();
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onCommitError).toHaveBeenCalledWith(err);
  });

  it('commits immediately on dismiss and on unmount', async () => {
    const dismissCommit = jest.fn().mockResolvedValue(undefined);
    const unmountCommit = jest.fn().mockResolvedValue(undefined);

    const screen = await render(<HookHarness timeoutMs={5000} />);

    await act(async () => {
      latestHook.triggerUndoableAction({
        id: 'dismiss-act',
        message: 'Archived item',
        onOptimisticApply: jest.fn(),
        onUndo: jest.fn(),
        onCommit: dismissCommit,
      });
    });

    await fireEvent.press(screen.getByTestId('hook-dismiss'));
    expect(dismissCommit).toHaveBeenCalledTimes(1);

    await act(async () => {
      latestHook.triggerUndoableAction({
        id: 'unmount-act',
        message: 'Deleted item',
        onOptimisticApply: jest.fn(),
        onUndo: jest.fn(),
        onCommit: unmountCommit,
      });
    });

    await act(async () => {
      await screen.unmount();
    });
    expect(unmountCommit).toHaveBeenCalledTimes(1);
  });
});

describe('UndoToast', () => {
  it('renders nothing when toast is null', async () => {
    const screen = await render(<UndoToast toast={null} onUndo={jest.fn()} />);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('renders message, invokes onUndo and onDismiss, and sets alert semantics', async () => {
    const onUndo = jest.fn();
    const onDismiss = jest.fn();

    const screen = await render(
      <UndoToast
        toast={{ id: 't-1', message: 'Announcement deleted', undoLabel: 'Restore' }}
        onUndo={onUndo}
        onDismiss={onDismiss}
      />
    );

    const toastNode = screen.getByTestId('undo-toast');
    expect(toastNode.props.accessibilityRole).toBe('alert');
    expect(toastNode.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('Announcement deleted')).toBeTruthy();
    expect(screen.getByText('Restore')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('undo-toast-button'));
    expect(onUndo).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('undo-toast-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('SwipeableActionRow', () => {
  it('renders children and triggers archive/delete via quick action buttons', async () => {
    const onArchive = jest.fn();
    const onDelete = jest.fn();

    const screen = await render(
      <SwipeableActionRow
        testID="ann-row"
        itemLabel="CCS General Assembly"
        onArchive={onArchive}
        onDelete={onDelete}
        showQuickActionButtons
        reduceMotion
      >
        <Text>Card Content</Text>
      </SwipeableActionRow>
    );

    expect(screen.getByText('Card Content')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('ann-row-archive-action'));
    expect(onArchive).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('ann-row-delete-action'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('triggers archive and delete via accessibilityActions', async () => {
    const onArchive = jest.fn();
    const onDelete = jest.fn();

    const screen = await render(
      <SwipeableActionRow
        testID="a11y-row"
        itemLabel="Orientation Notice"
        onArchive={onArchive}
        onDelete={onDelete}
        reduceMotion
      >
        <Text>Orientation Notice</Text>
      </SwipeableActionRow>
    );

    const row = screen.getByTestId('a11y-row');
    expect(row.props.accessibilityActions).toEqual([
      { name: 'archive', label: 'Archive Orientation Notice' },
      { name: 'delete', label: 'Delete Orientation Notice' },
    ]);

    await fireEvent(row, 'accessibilityAction', {
      nativeEvent: { actionName: 'archive' },
    });
    expect(onArchive).toHaveBeenCalledTimes(1);

    await fireEvent(row, 'accessibilityAction', {
      nativeEvent: { actionName: 'delete' },
    });
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('renders children directly with no swipe or action controls when enabled is false', async () => {
    const onArchive = jest.fn();
    const onDelete = jest.fn();

    const screen = await render(
      <SwipeableActionRow
        testID="disabled-row"
        enabled={false}
        itemLabel="Read-Only Announcement"
        onArchive={onArchive}
        onDelete={onDelete}
        showQuickActionButtons
      >
        <Text>Read-Only Content</Text>
      </SwipeableActionRow>
    );

    expect(screen.getByText('Read-Only Content')).toBeTruthy();
    expect(screen.queryByTestId('disabled-row')).toBeNull();
    expect(screen.queryByTestId('disabled-row-archive-action')).toBeNull();
    expect(screen.queryByTestId('disabled-row-delete-action')).toBeNull();
  });
});
