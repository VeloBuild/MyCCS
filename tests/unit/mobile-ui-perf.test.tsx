import { render } from '@testing-library/react-native';
import { AppPreferencesProvider } from '../../src/theme/appPreferences';
import { AnnouncementsFeedView } from '../../src/components/AnnouncementsFeedView';
import { NotificationsScreen } from '../../src/components/NotificationsScreen';
import { OrgDirectoryView } from '../../src/components/OrgDirectoryView';
import * as AppIcons from '../../src/components/AppIcons';
import type { Announcement, Organization, RbacActor } from '../../shared/core-schema';
import type { Notification } from '../../shared/gmetrix';

const REACT_MEMO_TYPE = Symbol.for('react.memo');

const ICON_EXPORT_NAMES = [
  'HomeIcon',
  'ShieldIcon',
  'OrgsIcon',
  'EventsIcon',
  'CertsIcon',
  'PersonIcon',
  'PencilIcon',
  'QrIcon',
  'ScanIcon',
  'KeyIcon',
  'RefreshIcon',
  'BackIcon',
  'ChevronIcon',
  'FlipIcon',
  'SunIcon',
  'BellIcon',
  'LockIcon',
  'MailIcon',
  'MapPinIcon',
  'MegaphoneIcon',
  'PlusIcon',
  'LogOutIcon',
  'CheckCircleIcon',
  'SearchIcon',
  'UserIcon',
  'IdCardIcon',
  'EyeIcon',
  'EyeOffIcon',
  'ClockIcon',
  'CloseIcon',
  'ExpandIcon',
  'CcsCrestMark',
  'QrMatrixSvg',
  'ArchiveIcon',
  'TrashIcon',
  'SettingsIcon',
];

const ACTOR: RbacActor = {
  profileId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  role: 'admin',
  memberships: [],
};

const NOW = new Date('2026-11-27T12:00:00.000Z');

function makeAnnouncement(id: string, index: number): Announcement {
  return {
    id,
    organization_id: null,
    title: `Notice ${index + 1}`,
    content: 'Department update used by the perf guard test.',
    global_visibility: true,
    published_at: new Date(
      Date.parse('2026-11-27T11:00:00.000Z') - index * 60_000
    ).toISOString(),
    expires_at: null,
    deleted_at: null,
  };
}

describe('CR-H08: AppIcons exports are memoized', () => {
  it('keeps the exact export names and wraps every icon in React.memo', () => {
    expect(Object.keys(AppIcons).sort()).toEqual([...ICON_EXPORT_NAMES].sort());

    for (const name of ICON_EXPORT_NAMES) {
      const icon = AppIcons[
        name as keyof typeof AppIcons
      ] as unknown as { $$typeof?: symbol; type?: { name?: string } };
      expect(icon.$$typeof).toBe(REACT_MEMO_TYPE);
      expect(icon.type?.name).toBe(name);
    }
  });
});

describe('CR-H07: dynamic feeds render through FlatList', () => {
  it('announcements feed keeps items beyond the initial window virtualized', async () => {
    const announcements = Array.from({ length: 30 }, (_, index) =>
      makeAnnouncement(`perf-ann-${index}`, index)
    );
    const view = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <AnnouncementsFeedView
          announcements={announcements}
          organizations={[]}
          actor={ACTOR}
          now={NOW}
        />
      </AppPreferencesProvider>
    );

    expect(view.getByTestId('announcement-item-perf-ann-0')).toBeTruthy();
    expect(view.queryByTestId('announcement-item-perf-ann-29')).toBeNull();
  });

  it('announcements feed renders small feeds fully and exposes refreshControl', async () => {
    const announcements = Array.from({ length: 6 }, (_, index) =>
      makeAnnouncement(`perf-small-${index}`, index)
    );
    const view = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <AnnouncementsFeedView
          announcements={announcements}
          organizations={[]}
          actor={ACTOR}
          now={NOW}
          onRefresh={() => {}}
        />
      </AppPreferencesProvider>
    );

    for (let index = 0; index < announcements.length; index++) {
      expect(
        view.getByTestId(`announcement-item-perf-small-${index}`)
      ).toBeTruthy();
    }
    expect(
      view.getByTestId('announcements-feed-view').props.refreshControl
    ).toBeDefined();
  });

  it('notifications screen renders items, filter chips, and refreshControl', async () => {
    const notifications: Notification[] = [
      {
        id: '66666666-6666-4666-8666-666666666671',
        profile_id: ACTOR.profileId,
        type: 'gmetrix_key',
        title: 'Perf Guard Key Notice',
        body: 'Body for the perf guard notification.',
        deep_link: 'myccs://mykeys',
        read_at: null,
        created_at: '2026-11-27T08:05:00.000Z',
      },
      {
        id: '66666666-6666-4666-8666-666666666672',
        profile_id: ACTOR.profileId,
        type: 'event',
        title: 'Perf Guard Event Notice',
        body: 'Body for the perf guard event.',
        deep_link: 'myccs://events/ccs-tech-week',
        read_at: '2026-11-25T11:00:00.000Z',
        created_at: '2026-11-25T10:00:00.000Z',
      },
    ];
    const view = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <NotificationsScreen
          notifications={notifications}
          onBack={() => {}}
          onOpenNotification={() => {}}
          onRefresh={() => {}}
        />
      </AppPreferencesProvider>
    );

    expect(
      view.getByTestId('notification-item-66666666-6666-4666-8666-666666666671')
    ).toBeTruthy();
    expect(view.getByTestId('notifications-filter-all')).toBeTruthy();
    expect(
      view.getByTestId('notifications-scroll-view').props.refreshControl
    ).toBeDefined();
  });

  it('org directory renders rows through FlatList and shows the empty state', async () => {
    const organizations: Organization[] = [
      {
        id: 'perf-org-1',
        parent_org_id: null,
        name: 'Perf Guard Org One',
        details: 'First org for the perf guard test.',
        logo_url: null,
        cover_url: null,
        created_at: '2026-09-01T00:00:00.000Z',
        deleted_at: null,
      },
      {
        id: 'perf-org-2',
        parent_org_id: null,
        name: 'Perf Guard Org Two',
        details: 'Second org for the perf guard test.',
        logo_url: null,
        cover_url: null,
        created_at: '2026-09-02T00:00:00.000Z',
        deleted_at: null,
      },
    ];
    const view = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <OrgDirectoryView
          organizations={organizations}
          memberships={[]}
          onSelectOrg={() => {}}
        />
      </AppPreferencesProvider>
    );

    expect(view.getByTestId('org-row-perf-org-1')).toBeTruthy();
    expect(view.getByTestId('org-tree-group-perf-org-1')).toBeTruthy();

    const empty = await render(
      <AppPreferencesProvider initialPreferences={{ themeMode: 'light' }}>
        <OrgDirectoryView
          organizations={[]}
          memberships={[]}
          onSelectOrg={() => {}}
        />
      </AppPreferencesProvider>
    );
    expect(empty.getByTestId('org-directory-empty')).toBeTruthy();
  });
});
