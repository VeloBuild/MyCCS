import { createElement } from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { View } from 'react-native';
import { formatManilaDate } from '../../shared/dept-org';
import {
  GMETRIX_MY_KEYS_DEEP_LINK,
  GMETRIX_PUSH_BODY,
  GMETRIX_PUSH_TITLE,
  type Notification,
} from '../../shared/gmetrix';
import { NotificationBellButton } from '../../src/components/NotificationBellButton';
import { NotificationsScreen } from '../../src/components/NotificationsScreen';
import {
  markAllNotificationsRead,
  type CertificationsQueryResult,
  type CertificationsSupabaseClient,
} from '../../src/services/certifications';

const STUDENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_STUDENT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NOTIF_GMETRIX_UNREAD_ID = '66666666-6666-4666-8666-666666666661';
const NOTIF_ORG_UNREAD_ID = '66666666-6666-4666-8666-666666666662';
const NOTIF_EVENT_READ_ID = '66666666-6666-4666-8666-666666666663';
const ORG_ID = '99999999-9999-4999-8999-999999999991';

const SAMPLE_NOTIFICATIONS: Notification[] = [
  {
    id: NOTIF_GMETRIX_UNREAD_ID,
    profile_id: STUDENT_ID,
    type: 'gmetrix_key',
    title: GMETRIX_PUSH_TITLE,
    body: GMETRIX_PUSH_BODY,
    deep_link: GMETRIX_MY_KEYS_DEEP_LINK,
    read_at: null,
    created_at: '2026-11-27T08:05:00.000Z',
  },
  {
    id: NOTIF_ORG_UNREAD_ID,
    profile_id: STUDENT_ID,
    type: 'org_application',
    title: 'CCS Robotics Society Approved',
    body: 'Your membership application has been approved by the officers.',
    deep_link: `myccs://orgs/${ORG_ID}`,
    read_at: null,
    created_at: '2026-11-26T14:30:00.000Z',
  },
  {
    id: NOTIF_EVENT_READ_ID,
    profile_id: STUDENT_ID,
    type: 'event',
    title: 'CCS Tech Week Schedule',
    body: 'Department symposium schedule has been posted.',
    deep_link: 'myccs://events/ccs-tech-week',
    read_at: '2026-11-25T11:00:00.000Z',
    created_at: '2026-11-25T10:00:00.000Z',
  },
];

function createMockNotificationsUpdateClient(options: {
  notifications: Notification[];
  errorMessage?: string;
}) {
  const rows = options.notifications.map((n) => ({ ...n }));
  const updateSpy = jest.fn();
  const eqSpy = jest.fn();
  const isSpy = jest.fn();

  const client: CertificationsSupabaseClient = {
    from(relation: string) {
      return {
        select() {
          throw new Error('select not expected in update test');
        },
        update(values: Record<string, unknown>) {
          updateSpy(relation, values);
          return {
            eq(eqCol: string, eqVal: unknown) {
              eqSpy(eqCol, eqVal);
              return {
                is(isCol: string, isVal: null) {
                  isSpy(isCol, isVal);
                  return {
                    select: async (): Promise<
                      CertificationsQueryResult<unknown[]>
                    > => {
                      if (options.errorMessage) {
                        return {
                          data: null,
                          error: { message: options.errorMessage },
                        };
                      }
                      if (
                        relation === 'notifications' &&
                        eqCol === 'profile_id' &&
                        isCol === 'read_at'
                      ) {
                        const updated: Notification[] = [];
                        for (const item of rows) {
                          if (
                            item.profile_id === eqVal &&
                            item.read_at === null
                          ) {
                            item.read_at = String(values.read_at);
                            updated.push({ ...item });
                          }
                        }
                        return { data: updated, error: null };
                      }
                      return { data: [], error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  return { client, rows, updateSpy, eqSpy, isSpy };
}

describe('NotificationBellButton', () => {
  it('renders unread badge and accessible label when unreadCount > 0', async () => {
    const onPress = jest.fn();
    const view = await render(
      createElement(NotificationBellButton, {
        unreadCount: 3,
        onPress,
      })
    );

    const button = view.getByTestId('notification-bell-button');
    expect(button.props.accessibilityLabel).toBe('Notifications, 3 unread');
    expect(view.getByTestId('notification-bell-button-badge')).toBeTruthy();
    expect(view.getByText('3')).toBeTruthy();

    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('caps badge display at 99+ when unreadCount exceeds 99', async () => {
    const view = await render(
      createElement(NotificationBellButton, {
        unreadCount: 142,
        onPress: jest.fn(),
        variant: 'surface',
        active: true,
        testID: 'custom-bell',
      })
    );

    const button = view.getByTestId('custom-bell');
    expect(button.props.accessibilityLabel).toBe('Notifications, 142 unread');
    expect(button.props.accessibilityState).toEqual({ selected: true });
    expect(view.getByText('99+')).toBeTruthy();
  });

  it('hides badge and uses plain accessible label when unreadCount is 0', async () => {
    const view = await render(
      createElement(NotificationBellButton, {
        unreadCount: 0,
        onPress: jest.fn(),
      })
    );

    const button = view.getByTestId('notification-bell-button');
    expect(button.props.accessibilityLabel).toBe('Notifications');
    expect(view.queryByTestId('notification-bell-button-badge')).toBeNull();
  });
});

describe('NotificationsScreen', () => {
  it('renders notifications with type pills, Manila timestamps, and unread indicators', async () => {
    const view = await render(
      createElement(NotificationsScreen, {
        notifications: SAMPLE_NOTIFICATIONS,
        onBack: jest.fn(),
        onOpenNotification: jest.fn(),
        onMarkAllRead: jest.fn(),
      })
    );

    expect(view.getByText('Notifications')).toBeTruthy();
    expect(view.getByTestId('notifications-unread-pill')).toBeTruthy();
    expect(view.getByText('2 unread')).toBeTruthy();
    expect(view.getByTestId('notifications-mark-all-read-button')).toBeTruthy();

    expect(view.getByText(GMETRIX_PUSH_TITLE)).toBeTruthy();
    expect(view.getByText('CCS Robotics Society Approved')).toBeTruthy();
    expect(view.getByText('CCS Tech Week Schedule')).toBeTruthy();
    expect(
      view.getByText(formatManilaDate(SAMPLE_NOTIFICATIONS[0].created_at))
    ).toBeTruthy();

    expect(
      view.getByTestId(`notification-unread-dot-${NOTIF_GMETRIX_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.getByTestId(`notification-unread-dot-${NOTIF_ORG_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.queryByTestId(`notification-unread-dot-${NOTIF_EVENT_READ_ID}`)
    ).toBeNull();
  });

  it('filters notifications by Unread, GMetrix, Orgs, Events, and All', async () => {
    const view = await render(
      createElement(NotificationsScreen, {
        notifications: SAMPLE_NOTIFICATIONS,
        onBack: jest.fn(),
        onOpenNotification: jest.fn(),
      })
    );

    // Filter: Unread
    await fireEvent.press(view.getByTestId('notifications-filter-unread'));
    expect(
      view.getByTestId(`notification-item-${NOTIF_GMETRIX_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.getByTestId(`notification-item-${NOTIF_ORG_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.queryByTestId(`notification-item-${NOTIF_EVENT_READ_ID}`)
    ).toBeNull();

    // Filter: GMetrix
    await fireEvent.press(view.getByTestId('notifications-filter-gmetrix_key'));
    expect(
      view.getByTestId(`notification-item-${NOTIF_GMETRIX_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.queryByTestId(`notification-item-${NOTIF_ORG_UNREAD_ID}`)
    ).toBeNull();
    expect(
      view.queryByTestId(`notification-item-${NOTIF_EVENT_READ_ID}`)
    ).toBeNull();

    // Filter: Orgs
    await fireEvent.press(
      view.getByTestId('notifications-filter-org_application')
    );
    expect(
      view.getByTestId(`notification-item-${NOTIF_ORG_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.queryByTestId(`notification-item-${NOTIF_GMETRIX_UNREAD_ID}`)
    ).toBeNull();

    // Filter: Events
    await fireEvent.press(view.getByTestId('notifications-filter-event'));
    expect(
      view.getByTestId(`notification-item-${NOTIF_EVENT_READ_ID}`)
    ).toBeTruthy();
    expect(
      view.queryByTestId(`notification-item-${NOTIF_GMETRIX_UNREAD_ID}`)
    ).toBeNull();

    // Back to All
    await fireEvent.press(view.getByTestId('notifications-filter-all'));
    expect(
      view.getByTestId(`notification-item-${NOTIF_GMETRIX_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.getByTestId(`notification-item-${NOTIF_ORG_UNREAD_ID}`)
    ).toBeTruthy();
    expect(
      view.getByTestId(`notification-item-${NOTIF_EVENT_READ_ID}`)
    ).toBeTruthy();
  });

  it('triggers onOpenNotification, onMarkAllRead, and onBack callbacks', async () => {
    const onBack = jest.fn();
    const onOpenNotification = jest.fn();
    const onMarkAllRead = jest.fn().mockResolvedValue(undefined);

    const view = await render(
      createElement(NotificationsScreen, {
        notifications: SAMPLE_NOTIFICATIONS,
        onBack,
        onOpenNotification,
        onMarkAllRead,
      })
    );

    await fireEvent.press(
      view.getByTestId(`notification-item-${NOTIF_ORG_UNREAD_ID}`)
    );
    expect(onOpenNotification).toHaveBeenCalledWith(SAMPLE_NOTIFICATIONS[1]);

    await fireEvent.press(
      view.getByTestId('notifications-mark-all-read-button')
    );
    await waitFor(() => {
      expect(onMarkAllRead).toHaveBeenCalledTimes(1);
    });

    await fireEvent.press(view.getByTestId('notifications-back-button'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('hides Mark all read button when there are no unread notifications', async () => {
    const allRead = SAMPLE_NOTIFICATIONS.map((item) => ({
      ...item,
      read_at: item.read_at ?? '2026-11-28T00:00:00.000Z',
    }));

    const view = await render(
      createElement(NotificationsScreen, {
        notifications: allRead,
        onBack: jest.fn(),
        onOpenNotification: jest.fn(),
        onMarkAllRead: jest.fn(),
      })
    );

    expect(view.queryByTestId('notifications-mark-all-read-button')).toBeNull();
    expect(view.queryByTestId('notifications-unread-pill')).toBeNull();

    // Switching to Unread filter shows the distinct "All caught up" empty state
    await fireEvent.press(view.getByTestId('notifications-filter-unread'));
    expect(view.getByTestId('notifications-empty')).toBeTruthy();
    expect(view.getByText('All caught up')).toBeTruthy();
  });

  it('shows loading, error banner, and All empty states explicitly', async () => {
    const loadingRender = await render(
      createElement(NotificationsScreen, {
        notifications: [],
        loading: true,
        onBack: jest.fn(),
        onOpenNotification: jest.fn(),
      })
    );
    expect(loadingRender.getByTestId('notifications-loading')).toBeTruthy();

    await loadingRender.rerender(
      createElement(NotificationsScreen, {
        notifications: [],
        loading: false,
        errorMessage: 'Unable to sync notifications right now.',
        isDark: true,
        onBack: jest.fn(),
        onOpenNotification: jest.fn(),
      })
    );
    const errorBanner = loadingRender.getByTestId(
      'notifications-error-banner'
    );
    expect(errorBanner.props.accessibilityRole).toBe('alert');
    expect(
      loadingRender.getByText('Unable to sync notifications right now.')
    ).toBeTruthy();
    expect(loadingRender.getByTestId('notifications-empty')).toBeTruthy();
    expect(loadingRender.getByText('No notifications yet')).toBeTruthy();
  });

  it('wraps notification cards via renderNotificationWrapper extension hook', async () => {
    const view = await render(
      createElement(NotificationsScreen, {
        notifications: [SAMPLE_NOTIFICATIONS[0]],
        onBack: jest.fn(),
        onOpenNotification: jest.fn(),
        renderNotificationWrapper: (notification, children) =>
          createElement(
            View,
            { testID: `wrapped-${notification.id}` },
            children
          ),
      })
    );

    expect(view.getByTestId(`wrapped-${NOTIF_GMETRIX_UNREAD_ID}`)).toBeTruthy();
    expect(
      view.getByTestId(`notification-item-${NOTIF_GMETRIX_UNREAD_ID}`)
    ).toBeTruthy();
  });
});

describe('markAllNotificationsRead', () => {
  it('updates all unread notifications for the given profileId and returns parsed rows', async () => {
    const otherStudentUnread: Notification = {
      ...SAMPLE_NOTIFICATIONS[0],
      id: '66666666-6666-4666-8666-666666666699',
      profile_id: OTHER_STUDENT_ID,
      read_at: null,
    };

    const { client, rows, updateSpy, eqSpy, isSpy } =
      createMockNotificationsUpdateClient({
        notifications: [...SAMPLE_NOTIFICATIONS, otherStudentUnread],
      });

    const readAt = '2026-11-28T06:00:00.000Z';
    const updated = await markAllNotificationsRead(client, STUDENT_ID, readAt);

    expect(updateSpy).toHaveBeenCalledWith('notifications', {
      read_at: readAt,
    });
    expect(eqSpy).toHaveBeenCalledWith('profile_id', STUDENT_ID);
    expect(isSpy).toHaveBeenCalledWith('read_at', null);

    expect(updated).toHaveLength(2);
    expect(updated.map((n) => n.id)).toEqual([
      NOTIF_GMETRIX_UNREAD_ID,
      NOTIF_ORG_UNREAD_ID,
    ]);
    expect(updated.every((n) => n.read_at === readAt)).toBe(true);

    // Other student's notification remains untouched
    const untouched = rows.find((n) => n.profile_id === OTHER_STUDENT_ID);
    expect(untouched?.read_at).toBeNull();

    // Second call is idempotent and returns empty array
    const secondCall = await markAllNotificationsRead(
      client,
      STUDENT_ID,
      '2026-11-28T06:05:00.000Z'
    );
    expect(secondCall).toEqual([]);
  });

  it('rejects invalid UUID/timestamp and propagates Supabase errors', async () => {
    const { client } = createMockNotificationsUpdateClient({
      notifications: [],
    });

    await expect(
      markAllNotificationsRead(client, 'invalid-uuid')
    ).rejects.toThrow();

    await expect(
      markAllNotificationsRead(client, STUDENT_ID, 'not-an-iso-timestamp')
    ).rejects.toThrow();

    const failing = createMockNotificationsUpdateClient({
      notifications: SAMPLE_NOTIFICATIONS,
      errorMessage: 'RLS denied bulk notification update',
    });

    await expect(
      markAllNotificationsRead(failing.client, STUDENT_ID)
    ).rejects.toThrow('RLS denied bulk notification update');
  });
});
