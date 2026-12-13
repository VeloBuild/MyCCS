import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PublicProfileDto } from '../../shared/auth';
import {
  CcsCrestMark,
  CertsIcon,
  EventsIcon,
  HomeIcon,
  OrgsIcon,
  PersonIcon,
  SettingsIcon,
  ShieldIcon,
} from '../components/AppIcons';
import { AnimatedPressable, ErrorShakeView } from '../components/MotionPrimitives';
import type {
  Announcement,
  AnnouncementCreateInput,
  DepartmentInfo,
  DepartmentInfoCreateInput,
  DepartmentInfoUpdateInput,
  Organization,
  OrganizationUpdateInput,
  OrgMembership,
  RbacActor,
} from '../../shared/core-schema';
import {
  compareIsoTimestamps,
  findOrganizationById,
  type MobileHubRoute,
} from '../../shared/dept-org';
import { canManageOrgForms } from '../../shared/forms';
import { canManageEvent } from '../../shared/events';
import type { DecryptedCertificationKey } from '../../shared/gmetrix';
import type { CompressImageResponse } from '../../shared/media-upload';
import { AnnouncementsFeedView } from '../components/AnnouncementsFeedView';
import { CertificationsAndKeysView } from '../components/CertificationsAndKeysView';
import { DepartmentAboutView } from '../components/DepartmentAboutView';
import { EventsAndAttendanceView } from '../components/EventsAndAttendanceView';
import { FloatingBottomNav } from '../components/FloatingBottomNav';
import { IdentityCard } from '../components/IdentityCard';
import { NotificationBellButton } from '../components/NotificationBellButton';
import { NotificationsScreen } from '../components/NotificationsScreen';
import { OfficerQrScannerView } from '../components/OfficerQrScannerView';
import { QrCameraSlot } from '../components/QrCameraSlot';
import { OrgDetailView } from '../components/OrgDetailView';
import { OrgDirectoryView } from '../components/OrgDirectoryView';
import { SettingsView } from '../components/SettingsView';
import { UndoToast } from '../components/UndoToast';
import { useEventEvaluationForms } from '../hooks/useEventEvaluationForms';
import { useEventsAndAttendance } from '../hooks/useEventsAndAttendance';
import { useEventArchive } from '../hooks/useEventArchive';
import { useKeysAndAlerts } from '../hooks/useKeysAndAlerts';
import { useOrgMembershipForms } from '../hooks/useOrgMembershipForms';
import { useUndoableActions } from '../hooks/useUndoableActions';
import {
  useRealtimeRefresh,
  type RealtimeBinding,
  type RealtimeClientLike,
} from '../hooks/useRealtimeRefresh';
import {
  archiveAnnouncement,
  softDeleteAnnouncement,
} from '../services/announcementActions';
import type { AuthSupabaseClient } from '../services/auth';
import { useAppPreferences } from '../theme/appPreferences';
import { useSafeInsets } from '../theme/safeArea';
import { formatUserFacingError } from '../utils/userFacingError';
import {
  getClientSupabaseConfig,
  getSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabase';
import type { CertificationsSupabaseClient } from '../services/certifications';
import {
  adaptSupabaseClient,
  createAnnouncement,
  createDepartmentInfo,
  fetchOrganizationAnnouncements,
  loadHubSnapshot,
  updateDepartmentInfo,
  updateOrganizationProfile,
  type DeptOrgSupabaseClient,
  type HubSnapshot,
} from '../services/deptOrg';
import type { EventsSupabaseClient } from '../services/events';
import {
  adaptFormsSupabaseClient,
  type FormsSupabaseClient,
} from '../services/forms';
import { uploadCompressedOrgMedia } from '../services/mediaUpload';
import type { OfflineAttendanceStore } from '../services/offlineAttendanceDb';
import type { UploadAttendanceScanBatchFn } from '../services/offlineAttendanceSync';
import {
  resolveDeepLinkToHubRoute,
  type PushTokenDriver,
  type PushTokensRpcClient,
} from '../services/pushNotifications';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
  M3_ELEVATION,
  M3_SHAPE,
  M3_SIZES,
  M3_STATE_LAYERS,
  M3_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface MyCcsHubScreenProps {
  profile: PublicProfileDto;
  busy: boolean;
  errorMessage: string | null;
  onSignOut: () => void;
  deptOrgClient?: DeptOrgSupabaseClient;
  onUploadOrgMedia?: (
    organizationId: string,
    kind: 'logo' | 'cover',
    localUri: string
  ) => Promise<CompressImageResponse>;
  certificationsClient?: CertificationsSupabaseClient;
  onFetchMyCertificationKeys?: () => Promise<DecryptedCertificationKey[]>;
  pushTokenDriver?: PushTokenDriver;
  pushTokensClient?: PushTokensRpcClient;
  initialDeepLinkUrl?: string | null;
  now?: Date;
  eventsClient?: EventsSupabaseClient;
  offlineAttendanceStore?: OfflineAttendanceStore;
  onUploadEventFlyer?: (
    organizationId: string,
    localUri: string
  ) => Promise<CompressImageResponse>;
  onSyncAttendanceBatch?: UploadAttendanceScanBatchFn;
  formsClient?: FormsSupabaseClient;
  onUpdateProfileName?: (fullName: string) => Promise<PublicProfileDto>;
  onDeleteAccount?: () => Promise<void>;
}

type HubTabId = MobileHubRoute['tab'];

const TAB_ITEMS: ReadonlyArray<{ id: HubTabId; label: string }> = [
  { id: 'feed', label: 'Home' },
  { id: 'orgs', label: 'Orgs' },
  { id: 'events', label: 'Events' },
  { id: 'keys', label: 'Keys' },
  { id: 'identity', label: 'Profile' },
];

function getFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (trimmed.length === 0) {
    return 'Student';
  }
  return trimmed.split(/\s+/)[0] ?? 'Student';
}

function getInitial(fullName: string): string {
  const trimmed = fullName.trim();
  return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : 'C';
}

function renderTabIcon(tabId: HubTabId, color: string) {
  switch (tabId) {
    case 'feed':
      return <HomeIcon size={22} color={color} />;
    case 'department':
      return <ShieldIcon size={22} color={color} />;
    case 'orgs':
      return <OrgsIcon size={22} color={color} />;
    case 'events':
      return <EventsIcon size={22} color={color} />;
    case 'keys':
      return <CertsIcon size={22} color={color} />;
    case 'identity':
      return <PersonIcon size={22} color={color} />;
  }
}

function getHeaderTitle(route: MobileHubRoute): string {
  switch (route.tab) {
    case 'feed':
      return 'Announcements';
    case 'department':
      return 'Department';
    case 'orgs':
      return 'Organizations';
    case 'events':
      return 'Events';
    case 'keys':
      return 'Keys';
    case 'identity':
      return 'Identity';
  }
}

const ANNOUNCEMENTS_REALTIME_BINDINGS: ReadonlyArray<RealtimeBinding> = [
  { type: 'postgres_changes', table: 'announcements' },
];

function compareAnnouncementsNewestFirst(
  a: Announcement,
  b: Announcement
): number {
  const timeDiff = compareIsoTimestamps(b.published_at, a.published_at);
  if (timeDiff !== 0) {
    return timeDiff;
  }
  return a.id.localeCompare(b.id);
}

type SnapshotSeqs = {
  org: number;
  dept: number;
  ann: number;
  membership: number;
};

type HubSnapshotCacheEntry = {
  snapshot: HubSnapshot;
  startSeqs: SnapshotSeqs;
  mountId?: string;
};

type OrgPostsCacheEntry = {
  posts: Announcement[];
  startSeq: number;
  mountId?: string;
};

const ZERO_START_SEQS: SnapshotSeqs = {
  org: 0,
  dept: 0,
  ann: 0,
  membership: 0,
};

const deptOrgClientIds = new WeakMap<object, number>();
let nextDeptOrgClientId = 1;

export function getDeptOrgClientId(client?: DeptOrgSupabaseClient): number {
  if (!client) {
    return 0;
  }
  const existing = deptOrgClientIds.get(client);
  if (existing !== undefined) {
    return existing;
  }
  const assigned = nextDeptOrgClientId++;
  deptOrgClientIds.set(client, assigned);
  return assigned;
}

export function getHubSnapshotQueryKey(
  profileId: string,
  deptOrgClient?: DeptOrgSupabaseClient
) {
  return ['hub-snapshot', profileId, getDeptOrgClientId(deptOrgClient)] as const;
}

const HUB_SESSION_PREFIX = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
let nextHubMountCounter = 0;

function createHubMountId(): string {
  nextHubMountCounter += 1;
  return `${HUB_SESSION_PREFIX}:${nextHubMountCounter}`;
}

function unwrapHubSnapshotEntry(
  entry: HubSnapshotCacheEntry | HubSnapshot
): { snapshot: HubSnapshot; startSeqs: SnapshotSeqs; mountId?: string } {
  if ('snapshot' in entry) {
    return {
      snapshot: entry.snapshot,
      startSeqs: entry.startSeqs ?? ZERO_START_SEQS,
      mountId: entry.mountId,
    };
  }
  return { snapshot: entry, startSeqs: ZERO_START_SEQS };
}

function unwrapOrgPostsEntry(
  entry: OrgPostsCacheEntry | Announcement[] | undefined,
  currentMountId: string
): { posts: Announcement[]; startSeq: number } {
  if (!entry) {
    return { posts: [], startSeq: 0 };
  }
  if (Array.isArray(entry)) {
    return { posts: entry, startSeq: 0 };
  }
  const posts = Array.isArray(entry.posts) ? entry.posts : [];
  const startSeq =
    entry.mountId === currentMountId && typeof entry.startSeq === 'number'
      ? entry.startSeq
      : 0;
  return { posts, startSeq };
}

type OrgMutableField = keyof OrganizationUpdateInput;
type PendingOrgFieldMap = Partial<{
  [K in OrgMutableField]: { seq: number; value: Organization[K] };
}>;

function mergeMutatedMemberships(
  fetched: OrgMembership[],
  mutated: ReadonlyMap<string, { seq: number; value: OrgMembership }>,
  startSeq: number,
  profileId: string
): OrgMembership[] {
  const newer: OrgMembership[] = [];
  for (const entry of mutated.values()) {
    if (entry.seq > startSeq && entry.value.profile_id === profileId) {
      newer.push(entry.value);
    }
  }
  if (newer.length === 0) {
    return fetched;
  }
  const newerById = new Map(newer.map((item) => [item.id, item]));
  const remaining = fetched.filter((item) => !newerById.has(item.id));
  return [...newer, ...remaining];
}

function mergeAcknowledgedAnnouncements(
  fetched: Announcement[],
  acknowledged: ReadonlyArray<{ seq: number; post: Announcement }>,
  startSeq: number
): Announcement[] {
  const extras = acknowledged.filter((entry) => entry.seq > startSeq);
  if (extras.length === 0) {
    return fetched;
  }
  const byId = new Map<string, Announcement>();
  for (const item of fetched) {
    byId.set(item.id, item);
  }
  let added = false;
  for (const entry of extras) {
    if (!byId.has(entry.post.id)) {
      byId.set(entry.post.id, entry.post);
      added = true;
    }
  }
  if (!added) {
    return fetched;
  }
  return Array.from(byId.values()).sort(compareAnnouncementsNewestFirst);
}

export function MyCcsHubScreen({
  profile,
  busy,
  errorMessage,
  onSignOut,
  onUpdateProfileName,
  onDeleteAccount,
  deptOrgClient,
  onUploadOrgMedia,
  certificationsClient,
  onFetchMyCertificationKeys,
  pushTokenDriver,
  pushTokensClient,
  initialDeepLinkUrl,
  now,
  eventsClient,
  offlineAttendanceStore,
  onUploadEventFlyer,
  onSyncAttendanceBatch,
  formsClient,
}: MyCcsHubScreenProps) {
  const [route, setRoute] = useState<MobileHubRoute>(
    () => resolveDeepLinkToHubRoute(initialDeepLinkUrl) ?? { tab: 'feed' }
  );
  const [departmentInfo, setDepartmentInfo] = useState<DepartmentInfo | null>(
    null
  );
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [memberships, setMemberships] = useState<OrgMembership[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [overlayView, setOverlayView] = useState<
    'none' | 'notifications' | 'settings'
  >('none');

  const { colors, isDark, reduceMotion } = useAppPreferences();
  const safeInsets = useSafeInsets();
  const { activeToast, triggerUndoableAction, undo, dismiss } =
    useUndoableActions();

  const actor: RbacActor = {
    profileId: profile.id,
    role: profile.role,
    memberships,
  };

  const mountedRef = useRef(true);
  const activeProfileIdRef = useRef(profile.id);
  activeProfileIdRef.current = profile.id;
  const hubScopeKeyRef = useRef('');
  hubScopeKeyRef.current = `${profile.id}::${getDeptOrgClientId(deptOrgClient)}`;
  const mountIdRef = useRef<string | null>(null);
  if (mountIdRef.current === null) {
    mountIdRef.current = createHubMountId();
  }
  const currentMountId = mountIdRef.current;
  const hasLoadedRef = useRef(false);
  const hubFetchCompletionCountRef = useRef(0);
  const mutatingRef = useRef(false);
  const annMutationSeqRef = useRef(0);
  const acknowledgedOrgPostsRef = useRef<
    Record<string, Array<{ seq: number; post: Announcement }>>
  >({});
  const acknowledgedHubPostsRef = useRef<
    Array<{ seq: number; post: Announcement; scopeKey: string }>
  >([]);
  const suppressedPostIdsRef = useRef<Map<string, number>>(new Map());
  const [suppressedPostsVersion, setSuppressedPostsVersion] = useState(0);
  const [orgPostAcksVersion, setOrgPostAcksVersion] = useState(0);
  const suppressedHubPostAcksRef = useRef<
    Record<string, { seq: number; post: Announcement; scopeKey: string }>
  >({});
  const orgMutationSeqRef = useRef(0);
  const mutatedOrgsRef = useRef<Map<string, PendingOrgFieldMap>>(new Map());
  const deptMutationSeqRef = useRef(0);
  const mutatedDeptRef = useRef<{ seq: number; value: DepartmentInfo } | null>(
    null
  );
  const membershipMutationSeqRef = useRef(0);
  const mutatedMembershipsRef = useRef<
    Map<string, { seq: number; value: OrgMembership }>
  >(new Map());
  const routeRef = useRef(route);
  routeRef.current = route;
  const orgMembershipReloadRef = useRef<(() => Promise<void>) | null>(null);
  const eventEvaluationReloadRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const {
    certifications,
    decryptedKeys,
    notifications,
    keysLoading,
    certificationsLoading,
    notificationsLoading,
    keysError,
    certificationsError,
    notificationsError,
    unreadAlertsCount,
    loadKeysHubData,
    refreshNotificationsBadge,
    handleMarkKeyViewed,
    handleOpenNotification,
    handleMarkAllNotificationsRead,
    handleSignOutWithPushCleanup,
  } = useKeysAndAlerts({
    profileId: profile.id,
    route,
    setRoute,
    hasDeptOrgClient: Boolean(deptOrgClient),
    certificationsClient,
    onFetchMyCertificationKeys,
    pushTokenDriver,
    pushTokensClient,
    initialDeepLinkUrl,
    onSignOut,
  });

  const {
    events,
    eventsLoading,
    eventsError,
    eventMutating,
    eventActionMessage,
    selectedEventAttendance,
    attendanceLoading,
    detailPendingCount,
    scannerCache,
    scannerRosterCount,
    scannerPendingCount,
    scannerScans,
    scannerRejectedScans,
    lastScanResult,
    scannerBusy,
    scannerError,
    lastSyncSummary,
    networkOnline,
    autoSyncStatus,
    refreshEvents,
    handleRegisterEvent,
    handleRetryMeetingUrl,
    handleCancelRegistration,
    handleCreateEvent,
    handleUpdateEvent,
    handleUploadFlyer,
    handleBootstrapScanner,
    handleOfflineScan,
    handleSyncPendingScans,
    handleFinalizeAutoCheckout,
  } = useEventsAndAttendance({
    actor,
    route,
    setRoute,
    hasDeptOrgClient: Boolean(deptOrgClient),
    eventsClient,
    offlineStore: offlineAttendanceStore,
    onUploadEventFlyer,
    onSyncAttendanceBatch,
  });

  const eventArchiveAvailable =
    Boolean(eventsClient) || (!deptOrgClient && isSupabaseConfigured());
  const eventArchiveState = useEventArchive({
    profileId: profile.id,
    eventsClient,
    enabled:
      eventArchiveAvailable &&
      route.tab === 'events' &&
      route.view.kind === 'list',
    onEventsChanged: refreshEvents,
  });

  // Events list changed (restore, realtime, mutation): keep an open archive in sync.
  const archiveRefresh = eventArchiveState.refresh;
  const archiveListOpen = route.tab === 'events' && route.view.kind === 'list';
  const prevEventsRef = useRef(events);
  useEffect(() => {
    if (prevEventsRef.current === events) {
      return;
    }
    prevEventsRef.current = events;
    if (eventArchiveAvailable && archiveListOpen) {
      void archiveRefresh();
    }
  }, [events, eventArchiveAvailable, archiveListOpen, archiveRefresh]);
  const resolveClient = useCallback((): DeptOrgSupabaseClient => {
    return deptOrgClient ?? adaptSupabaseClient(getSupabaseClient());
  }, [deptOrgClient]);

  const canFetchDeptOrg =
    Boolean(deptOrgClient) || isSupabaseConfigured();

  const isRestoring = useIsRestoring();
  const queryClientInstance = useQueryClient();
  const deptOrgClientId = getDeptOrgClientId(deptOrgClient);
  const hubSnapshotQueryKey = useMemo(
    () => getHubSnapshotQueryKey(profile.id, deptOrgClient),
    [deptOrgClient, profile.id]
  );
  const getOrgPostsQueryKey = useCallback(
    (orgId: string) =>
      ['org-posts', profile.id, orgId, deptOrgClientId] as const,
    [deptOrgClientId, profile.id]
  );

  const hubSnapshotQuery = useQuery<HubSnapshotCacheEntry>({
    queryKey: hubSnapshotQueryKey,
    queryFn: async () => {
      const startSeqs: SnapshotSeqs = {
        org: orgMutationSeqRef.current,
        dept: deptMutationSeqRef.current,
        ann: annMutationSeqRef.current,
        membership: membershipMutationSeqRef.current,
      };
      const snapshot = await loadHubSnapshot(resolveClient(), profile.id);
      hubFetchCompletionCountRef.current += 1;
      return { snapshot, startSeqs, mountId: currentMountId };
    },
    enabled: canFetchDeptOrg,
  });

  useEffect(() => {
    return () => {
      void queryClientInstance.cancelQueries({
        queryKey: hubSnapshotQueryKey,
        exact: true,
      });
    };
  }, [hubSnapshotQueryKey, queryClientInstance]);

  const activeOrgId =
    route.tab === 'orgs' && route.view.kind === 'detail'
      ? route.view.orgId
      : null;

  const orgPostsQuery = useQuery<OrgPostsCacheEntry | Announcement[]>({
    queryKey: activeOrgId
      ? getOrgPostsQueryKey(activeOrgId)
      : (['org-posts', profile.id, null, deptOrgClientId] as const),
    queryFn: async () => {
      const startSeq = annMutationSeqRef.current;
      const posts = await fetchOrganizationAnnouncements(
        resolveClient(),
        activeOrgId!
      );
      return { posts, startSeq, mountId: currentMountId };
    },
    enabled: Boolean(activeOrgId) && canFetchDeptOrg,
  });

  // SCRUM-19: live announcement refresh (shared app client only).
  useRealtimeRefresh({
    getClient: () =>
      deptOrgClient || !isSupabaseConfigured()
        ? null
        : (getSupabaseClient() as unknown as RealtimeClientLike),
    enabled: canFetchDeptOrg && !deptOrgClient,
    channelName: `announcements-refresh:${profile.id}`,
    bindings: ANNOUNCEMENTS_REALTIME_BINDINGS,
    onChange: () => {
      if (route.tab === 'events' && route.view.kind === 'list') {
        void eventArchiveState.refresh();
      }
      void queryClientInstance
        .refetchQueries({ queryKey: hubSnapshotQueryKey, exact: true })
        .catch(() => undefined);
      if (activeOrgId) {
        void queryClientInstance
          .refetchQueries({
            queryKey: getOrgPostsQueryKey(activeOrgId),
            exact: true,
          })
          .catch(() => undefined);
      }
    },
  });

  const applySnapshot = useCallback(
    (
      snapshot: HubSnapshot,
      startSeqs: SnapshotSeqs,
      snapshotMountId?: string
    ) => {
      if (!mountedRef.current) {
        return;
      }
      const effectiveStartSeqs =
        snapshotMountId === currentMountId ? startSeqs : ZERO_START_SEQS;
      const {
        org: startOrgSeq,
        dept: startDeptSeq,
        ann: startAnnSeq,
        membership: startMembershipSeq,
      } = effectiveStartSeqs;

      const pendingDept = mutatedDeptRef.current;
      if (pendingDept && pendingDept.seq > startDeptSeq) {
        setDepartmentInfo(pendingDept.value);
      } else {
        mutatedDeptRef.current = null;
        setDepartmentInfo(snapshot.departmentInfo);
      }

      const mergedOrganizations = snapshot.organizations.map((org) => {
        const pendingFields = mutatedOrgsRef.current.get(org.id);
        if (!pendingFields) {
          return org;
        }
        let nextOrg: Organization = org;
        for (const key of Object.keys(pendingFields) as OrgMutableField[]) {
          const entry = pendingFields[key];
          if (entry && entry.seq > startOrgSeq) {
            nextOrg = { ...nextOrg, [key]: entry.value };
          }
        }
        return nextOrg;
      });
      for (const [orgId, pendingFields] of mutatedOrgsRef.current.entries()) {
        let remainingCount = 0;
        for (const key of Object.keys(pendingFields) as OrgMutableField[]) {
          const entry = pendingFields[key];
          if (!entry || entry.seq <= startOrgSeq) {
            delete pendingFields[key];
          } else {
            remainingCount += 1;
          }
        }
        if (remainingCount === 0) {
          mutatedOrgsRef.current.delete(orgId);
        }
      }
      setOrganizations(mergedOrganizations);
      const mergedMemberships = mergeMutatedMemberships(
        snapshot.memberships,
        mutatedMembershipsRef.current,
        startMembershipSeq,
        profile.id
      );
      for (const [membershipId, entry] of mutatedMembershipsRef.current.entries()) {
        if (
          entry.seq <= startMembershipSeq ||
          entry.value.profile_id !== profile.id
        ) {
          mutatedMembershipsRef.current.delete(membershipId);
        }
      }
      setMemberships(mergedMemberships);

      const activeScopeKey = hubScopeKeyRef.current;
      const mergedAnnouncements = mergeAcknowledgedAnnouncements(
        snapshot.announcements,
        acknowledgedHubPostsRef.current.filter(
          (entry) => entry.scopeKey === activeScopeKey
        ),
        startAnnSeq
      ).filter((row) => {
        const suppressedSeq = suppressedPostIdsRef.current.get(row.id);
        return suppressedSeq === undefined || suppressedSeq <= startAnnSeq;
      });
      acknowledgedHubPostsRef.current = acknowledgedHubPostsRef.current.filter(
        (entry) => entry.scopeKey !== activeScopeKey || entry.seq > startAnnSeq
      );
      setAnnouncements(mergedAnnouncements);
    },
    [currentMountId, profile.id]
  );

  const hubSnapshotEntry = hubSnapshotQuery.data as
    | HubSnapshotCacheEntry
    | HubSnapshot
    | undefined;
  useEffect(() => {
    if (hubSnapshotEntry) {
      const { snapshot, startSeqs, mountId } =
        unwrapHubSnapshotEntry(hubSnapshotEntry);
      applySnapshot(snapshot, startSeqs, mountId);
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [applySnapshot, hubSnapshotEntry]);

  useEffect(() => {
    if (hubSnapshotQuery.isError && !hubSnapshotQuery.isFetching) {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [hubSnapshotQuery.isError, hubSnapshotQuery.isFetching]);

  const refreshHub = useCallback(async () => {
    const capturedScopeKey = hubScopeKeyRef.current;
    if (!deptOrgClient && !isSupabaseConfigured()) {
      const isInitialLoad = !hasLoadedRef.current;
      hasLoadedRef.current = true;
      if (!isInitialLoad) {
        if (mountedRef.current && hubScopeKeyRef.current === capturedScopeKey) {
          setRefreshing(true);
        }
        try {
          if (routeRef.current.tab === 'keys') {
            await loadKeysHubData();
          } else if (routeRef.current.tab === 'events') {
            await Promise.all([
              refreshEvents(),
              refreshNotificationsBadge(),
              routeRef.current.view.kind === 'detail'
                ? (eventEvaluationReloadRef.current?.() ?? Promise.resolve())
                : Promise.resolve(),
            ]);
          } else if (
            routeRef.current.tab === 'orgs' &&
            routeRef.current.view.kind === 'detail'
          ) {
            await Promise.all([
              orgMembershipReloadRef.current?.() ?? Promise.resolve(),
              refreshNotificationsBadge(),
            ]);
          } else {
            await refreshNotificationsBadge();
          }
        } finally {
          if (mountedRef.current && hubScopeKeyRef.current === capturedScopeKey) {
            setRefreshing(false);
          }
        }
      }
      if (mountedRef.current && hubScopeKeyRef.current === capturedScopeKey) {
        setLoading(false);
        setRefreshing(false);
      }
      return;
    }

    const isInitialLoad = !hasLoadedRef.current;
    if (mountedRef.current) {
      if (isInitialLoad) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setHubError(null);
    }

    const beforeCompletionCount = hubFetchCompletionCountRef.current;
    try {
      const currentRoute = routeRef.current;
      const activeDetailOrgId =
        currentRoute.tab === 'orgs' && currentRoute.view.kind === 'detail'
          ? currentRoute.view.orgId
          : null;
      const activeDetailEventId =
        currentRoute.tab === 'events' && currentRoute.view.kind === 'detail'
          ? currentRoute.view.eventId
          : null;
      await Promise.all([
        queryClientInstance.refetchQueries(
          {
            queryKey: hubSnapshotQueryKey,
            exact: true,
          },
          { cancelRefetch: false }
        ),
        activeDetailOrgId
          ? queryClientInstance.refetchQueries(
              {
                queryKey: getOrgPostsQueryKey(activeDetailOrgId),
                exact: true,
              },
              { cancelRefetch: false }
            )
          : Promise.resolve(),
        !isInitialLoad && activeDetailOrgId
          ? (orgMembershipReloadRef.current?.() ?? Promise.resolve())
          : Promise.resolve(),
        !isInitialLoad
          ? currentRoute.tab === 'keys'
            ? loadKeysHubData()
            : currentRoute.tab === 'events'
              ? Promise.all([
                  refreshEvents(),
                  refreshNotificationsBadge(),
                  activeDetailEventId
                    ? (eventEvaluationReloadRef.current?.() ??
                        Promise.resolve())
                    : Promise.resolve(),
                ])
              : refreshNotificationsBadge()
          : Promise.resolve(),
      ]);
      if (!mountedRef.current || hubScopeKeyRef.current !== capturedScopeKey) {
        return;
      }
      const hubState = queryClientInstance.getQueryState(hubSnapshotQueryKey);
      if (hubState?.error) {
        throw hubState.error;
      }
      // Inline merge (idempotent under seq guards): structural sharing can keep
      // the data reference unchanged across fetches, so the data-change effect
      // alone would skip baseline reconciliation. Skip when paused offline so
      // stale cached snapshots do not overwrite pending local edits.
      const didCompleteFreshFetch =
        hubState?.fetchStatus !== 'paused' &&
        hubState?.status === 'success' &&
        hubFetchCompletionCountRef.current > beforeCompletionCount;
      if (didCompleteFreshFetch) {
        const cachedEntry = queryClientInstance.getQueryData<
          HubSnapshotCacheEntry | HubSnapshot
        >(hubSnapshotQueryKey);
        if (cachedEntry) {
          const { snapshot, startSeqs, mountId } =
            unwrapHubSnapshotEntry(cachedEntry);
          applySnapshot(snapshot, startSeqs, mountId);
        }
      }
    } catch (err) {
      if (mountedRef.current && hubScopeKeyRef.current === capturedScopeKey) {
        setHubError(
          formatUserFacingError(
            err,
            'We could not refresh your feed right now. Pull down to try again.',
            'hub-refresh'
          )
        );
      }
    } finally {
      if (mountedRef.current && hubScopeKeyRef.current === capturedScopeKey) {
        const finalHubState =
          queryClientInstance.getQueryState(hubSnapshotQueryKey);
        if (
          finalHubState?.status === 'success' ||
          finalHubState?.status === 'error'
        ) {
          hasLoadedRef.current = true;
          setLoading(false);
        }
        setRefreshing(false);
      }
    }
  }, [
    applySnapshot,
    deptOrgClient,
    getOrgPostsQueryKey,
    hubSnapshotQueryKey,
    loadKeysHubData,
    queryClientInstance,
    refreshEvents,
    refreshNotificationsBadge,
  ]);

  useEffect(() => {
    if (isRestoring) {
      return;
    }
    void refreshHub();
  }, [isRestoring, refreshHub]);

  const activeOrg = useMemo(
    () =>
      activeOrgId
        ? findOrganizationById(organizations, activeOrgId)
        : null,
    [activeOrgId, organizations]
  );

  const activeEventId =
    route.tab === 'events' && route.view.kind === 'detail'
      ? route.view.eventId
      : null;

  const activeEvent = useMemo(
    () =>
      activeEventId
        ? events.find((item) => item.id === activeEventId) ?? null
        : null,
    [activeEventId, events]
  );

  const resolvedFormsClient = useMemo<FormsSupabaseClient | null>(() => {
    if (formsClient) {
      return formsClient;
    }
    return !deptOrgClient && isSupabaseConfigured()
      ? adaptFormsSupabaseClient(getSupabaseClient())
      : null;
  }, [deptOrgClient, formsClient]);

  const handleMembershipChanged = useCallback(
    (updated: OrgMembership) => {
      if (!mountedRef.current || updated.profile_id !== profile.id) {
        return;
      }
      const seq = ++membershipMutationSeqRef.current;
      mutatedMembershipsRef.current.set(updated.id, { seq, value: updated });
      setMemberships((current) => [
        updated,
        ...current.filter((item) => item.id !== updated.id),
      ]);
    },
    [profile.id]
  );

  const orgMembershipForms = useOrgMembershipForms({
    client: resolvedFormsClient,
    organizationId: activeOrgId,
    profileId: profile.id,
    canManage: activeOrgId
      ? canManageOrgForms(actor, activeOrg ?? activeOrgId)
      : false,
    onMembershipChanged: handleMembershipChanged,
  });

  const eventEvaluationForms = useEventEvaluationForms({
    client: resolvedFormsClient,
    eventId: activeEventId,
    organizationId: activeEvent?.organization_id ?? null,
    profileId: profile.id,
    canManage: activeEvent ? canManageEvent(actor, activeEvent) : false,
  });

  orgMembershipReloadRef.current = orgMembershipForms.reload;
  eventEvaluationReloadRef.current = eventEvaluationForms.reload;

  const orgPostsData = orgPostsQuery.data;
  const activeOrgPosts = useMemo(() => {
    const { posts, startSeq } = unwrapOrgPostsEntry(
      orgPostsData,
      currentMountId
    );
    const acks = activeOrgId
      ? (acknowledgedOrgPostsRef.current[activeOrgId] ?? [])
      : [];
    const merged = mergeAcknowledgedAnnouncements(posts, acks, startSeq);
    return merged.filter((row) => {
      const suppressedSeq = suppressedPostIdsRef.current.get(row.id);
      return suppressedSeq === undefined || suppressedSeq <= startSeq;
    });
  }, [
    activeOrgId,
    currentMountId,
    orgPostAcksVersion,
    orgPostsData,
    suppressedPostsVersion,
  ]);

  useEffect(() => {
    if (!activeOrgId || !orgPostsData) {
      return;
    }
    const { startSeq } = unwrapOrgPostsEntry(orgPostsData, currentMountId);
    if (startSeq <= 0) {
      return;
    }
    const existing = acknowledgedOrgPostsRef.current[activeOrgId];
    if (!existing || existing.length === 0) {
      return;
    }
    const remaining = existing.filter((entry) => entry.seq > startSeq);
    if (remaining.length === 0) {
      delete acknowledgedOrgPostsRef.current[activeOrgId];
    } else if (remaining.length !== existing.length) {
      acknowledgedOrgPostsRef.current[activeOrgId] = remaining;
    }
  }, [activeOrgId, currentMountId, orgPostsData]);

  const runMutation = async <T,>(work: () => Promise<T>): Promise<T> => {
    if (mutatingRef.current) {
      throw new Error('Another update is already in progress.');
    }
    mutatingRef.current = true;
    setMutating(true);
    setHubError(null);
    try {
      return await work();
    } finally {
      mutatingRef.current = false;
      if (mountedRef.current) {
        setMutating(false);
      }
    }
  };

  const patchCachedDepartmentInfo = useCallback(
    (
      targetHubKey: ReturnType<typeof getHubSnapshotQueryKey>,
      saved: DepartmentInfo
    ) => {
      queryClientInstance.setQueryData<HubSnapshotCacheEntry | HubSnapshot>(
        targetHubKey,
        (existing) => {
          if (!existing) {
            return existing;
          }
          if ('snapshot' in existing) {
            return {
              ...existing,
              snapshot: {
                ...existing.snapshot,
                departmentInfo: saved,
              },
            };
          }
          return {
            ...existing,
            departmentInfo: saved,
          };
        }
      );
    },
    [queryClientInstance]
  );

  const handleCreateDepartmentInfo = async (
    input: DepartmentInfoCreateInput
  ) => {
    const ownerProfileId = profile.id;
    const targetHubKey = hubSnapshotQueryKey;
    await runMutation(async () => {
      const created = await createDepartmentInfo(resolveClient(), input);
      if (mountedRef.current && activeProfileIdRef.current === ownerProfileId) {
        const seq = ++deptMutationSeqRef.current;
        mutatedDeptRef.current = { seq, value: created };
        setDepartmentInfo(created);
        if (routeRef.current.tab === 'department') {
          setRoute({ tab: 'department', mode: 'view' });
        }
        await queryClientInstance.cancelQueries({
          queryKey: targetHubKey,
          exact: true,
        });
        if (
          mountedRef.current &&
          activeProfileIdRef.current === ownerProfileId
        ) {
          patchCachedDepartmentInfo(targetHubKey, created);
        }
      }
    });
  };

  const handleSaveDepartmentInfo = async (
    id: string,
    input: DepartmentInfoUpdateInput
  ) => {
    const ownerProfileId = profile.id;
    const targetHubKey = hubSnapshotQueryKey;
    await runMutation(async () => {
      const updated = await updateDepartmentInfo(resolveClient(), id, input);
      if (mountedRef.current && activeProfileIdRef.current === ownerProfileId) {
        const seq = ++deptMutationSeqRef.current;
        mutatedDeptRef.current = { seq, value: updated };
        setDepartmentInfo(updated);
        if (routeRef.current.tab === 'department') {
          setRoute({ tab: 'department', mode: 'view' });
        }
        await queryClientInstance.cancelQueries({
          queryKey: targetHubKey,
          exact: true,
        });
        if (
          mountedRef.current &&
          activeProfileIdRef.current === ownerProfileId
        ) {
          patchCachedDepartmentInfo(targetHubKey, updated);
        }
      }
    });
  };

  const handlePublishAnnouncement = async (input: AnnouncementCreateInput) => {
    const ownerProfileId = profile.id;
    const capturedScopeKey = hubScopeKeyRef.current;
    const targetHubKey = hubSnapshotQueryKey;
    const resolveOrgPostsQueryKey = getOrgPostsQueryKey;
    await runMutation(async () => {
      const created = await createAnnouncement(resolveClient(), input);
      if (mountedRef.current && activeProfileIdRef.current === ownerProfileId) {
        void queryClientInstance.cancelQueries({
          queryKey: targetHubKey,
          exact: true,
        });
        queryClientInstance.setQueryData<HubSnapshotCacheEntry | HubSnapshot>(
          targetHubKey,
          (existing) => {
            if (!existing) {
              return existing;
            }
            if ('snapshot' in existing) {
              return {
                ...existing,
                snapshot: {
                  ...existing.snapshot,
                  announcements: [
                    created,
                    ...existing.snapshot.announcements.filter(
                      (item) => item.id !== created.id
                    ),
                  ],
                },
              };
            }
            return {
              ...existing,
              announcements: [
                created,
                ...existing.announcements.filter(
                  (item) => item.id !== created.id
                ),
              ],
            };
          }
        );

        if (created.organization_id !== null) {
          const orgId = created.organization_id;
          const targetOrgKey = resolveOrgPostsQueryKey(orgId);
          void queryClientInstance.cancelQueries({
            queryKey: targetOrgKey,
            exact: true,
          });
          const existingState =
            queryClientInstance.getQueryState(targetOrgKey);
          const existingData = queryClientInstance.getQueryData<
            OrgPostsCacheEntry | Announcement[]
          >(targetOrgKey);
          if (
            existingData !== undefined &&
            existingState?.status === 'success'
          ) {
            queryClientInstance.setQueryData<
              OrgPostsCacheEntry | Announcement[]
            >(targetOrgKey, (current) => {
              if (!current) {
                return current;
              }
              const { posts, startSeq } = unwrapOrgPostsEntry(
                current,
                currentMountId
              );
              const nextPosts = [
                created,
                ...posts.filter((item) => item.id !== created.id),
              ];
              if (Array.isArray(current)) {
                return nextPosts;
              }
              return {
                posts: nextPosts,
                startSeq,
                mountId: currentMountId,
              };
            });
          } else {
            void queryClientInstance.invalidateQueries({
              queryKey: targetOrgKey,
              exact: true,
            });
          }
        }

        if (hubScopeKeyRef.current === capturedScopeKey) {
          const seq = ++annMutationSeqRef.current;
          acknowledgedHubPostsRef.current.push({
            seq,
            post: created,
            scopeKey: capturedScopeKey,
          });
          setAnnouncements((current) => [
            created,
            ...current.filter((item) => item.id !== created.id),
          ]);
          if (created.organization_id !== null) {
            const orgId = created.organization_id;
            const existingAck = acknowledgedOrgPostsRef.current[orgId] ?? [];
            acknowledgedOrgPostsRef.current[orgId] = [
              ...existingAck,
              { seq, post: created },
            ];
            setOrgPostAcksVersion((v) => v + 1);
          }
        }
      }
    });
  };

  const handleUpdateOrganization = async (
    organizationId: string,
    input: OrganizationUpdateInput
  ) => {
    await runMutation(async () => {
      const updated = await updateOrganizationProfile(
        resolveClient(),
        organizationId,
        input
      );
      if (mountedRef.current) {
        const seq = ++orgMutationSeqRef.current;
        const nextFields: PendingOrgFieldMap = {
          ...(mutatedOrgsRef.current.get(organizationId) ?? {}),
        };
        const appliedPatch: Partial<Organization> = {};
        const recordField = <K extends OrgMutableField>(key: K) => {
          (nextFields as Record<OrgMutableField, { seq: number; value: unknown }>)[key] = {
            seq,
            value: updated[key],
          };
          (appliedPatch as Record<OrgMutableField, unknown>)[key] = updated[key];
        };
        for (const key of Object.keys(input) as OrgMutableField[]) {
          if (input[key] !== undefined) {
            recordField(key);
          }
        }
        mutatedOrgsRef.current.set(organizationId, nextFields);
        setOrganizations((current) =>
          current.map((org) =>
            org.id === updated.id ? { ...org, ...appliedPatch } : org
          )
        );
      }
    });
  };

  const handleUploadMedia = async (
    organizationId: string,
    kind: 'logo' | 'cover',
    localUri: string
  ): Promise<CompressImageResponse> => {
    return runMutation(async () => {
      let uploaded: CompressImageResponse;
      if (onUploadOrgMedia) {
        uploaded = await onUploadOrgMedia(organizationId, kind, localUri);
      } else {
        const client = resolveClient();
        const sessionResult = await client.auth?.getSession();
        const accessToken = sessionResult?.data.session?.access_token ?? '';
        if (!accessToken) {
          throw new Error(
            'Active session token required before uploading media.'
          );
        }

        const { supabaseUrl, publishableKey } = getClientSupabaseConfig();
        uploaded = await uploadCompressedOrgMedia({
          localUri,
          organizationId,
          kind,
          accessToken,
          supabaseUrl,
          publishableKey,
        });
      }

      if (mountedRef.current) {
        const seq = ++orgMutationSeqRef.current;
        const mediaPatch: Partial<Organization> =
          kind === 'cover'
            ? { cover_url: uploaded.publicUrl }
            : { logo_url: uploaded.publicUrl };
        const nextFields: PendingOrgFieldMap = {
          ...(mutatedOrgsRef.current.get(organizationId) ?? {}),
        };
        if (kind === 'cover') {
          nextFields.cover_url = { seq, value: uploaded.publicUrl };
        } else {
          nextFields.logo_url = { seq, value: uploaded.publicUrl };
        }
        mutatedOrgsRef.current.set(organizationId, nextFields);
        setOrganizations((current) =>
          current.map((org) =>
            org.id === organizationId ? { ...org, ...mediaPatch } : org
          )
        );
      }

      return uploaded;
    });
  };

  const suppressedOrgPostAcksRef = useRef<
    Record<string, { seq: number; post: Announcement }>
  >({});

  const removeAnnouncementFromState = useCallback(
    (item: Announcement) => {
      const ownerProfileId = profile.id;
      if (!mountedRef.current || activeProfileIdRef.current !== ownerProfileId) {
        return;
      }
      suppressedPostIdsRef.current.set(item.id, Number.POSITIVE_INFINITY);
      setSuppressedPostsVersion((v) => v + 1);
      setAnnouncements((current) => current.filter((row) => row.id !== item.id));
      const activeScopeKey = hubScopeKeyRef.current;
      const matchedHubAck = acknowledgedHubPostsRef.current.find(
        (entry) =>
          entry.post.id === item.id && entry.scopeKey === activeScopeKey
      );
      if (matchedHubAck) {
        suppressedHubPostAcksRef.current[item.id] = matchedHubAck;
        acknowledgedHubPostsRef.current = acknowledgedHubPostsRef.current.filter(
          (entry) =>
            !(entry.post.id === item.id && entry.scopeKey === activeScopeKey)
        );
      }
      if (item.organization_id !== null) {
        const orgId = item.organization_id;
        const orgAcks = acknowledgedOrgPostsRef.current[orgId];
        if (orgAcks) {
          const matched = orgAcks.find((entry) => entry.post.id === item.id);
          if (matched) {
            suppressedOrgPostAcksRef.current[item.id] = matched;
            acknowledgedOrgPostsRef.current[orgId] = orgAcks.filter(
              (entry) => entry.post.id !== item.id
            );
            setOrgPostAcksVersion((v) => v + 1);
          }
        }
      }
    },
    [profile.id]
  );

  const restoreAnnouncementInState = useCallback(
    (item: Announcement) => {
      const ownerProfileId = profile.id;
      if (!mountedRef.current || activeProfileIdRef.current !== ownerProfileId) {
        return;
      }
      suppressedPostIdsRef.current.delete(item.id);
      setSuppressedPostsVersion((v) => v + 1);
      setAnnouncements((current) => {
        if (current.some((row) => row.id === item.id)) {
          return current;
        }
        return [item, ...current].sort(compareAnnouncementsNewestFirst);
      });
      const activeScopeKey = hubScopeKeyRef.current;
      const suppressedHubAck = suppressedHubPostAcksRef.current[item.id];
      if (suppressedHubAck) {
        delete suppressedHubPostAcksRef.current[item.id];
        if (
          suppressedHubAck.scopeKey === activeScopeKey &&
          !acknowledgedHubPostsRef.current.some(
            (entry) =>
              entry.post.id === item.id && entry.scopeKey === activeScopeKey
          )
        ) {
          acknowledgedHubPostsRef.current = [
            suppressedHubAck,
            ...acknowledgedHubPostsRef.current,
          ];
        }
      }
      queryClientInstance.setQueryData<HubSnapshotCacheEntry | HubSnapshot>(
        hubSnapshotQueryKey,
        (existing) => {
          if (!existing) {
            return existing;
          }
          const insertSorted = (list: Announcement[]) =>
            list.some((row) => row.id === item.id)
              ? list
              : [item, ...list].sort(compareAnnouncementsNewestFirst);
          if ('snapshot' in existing) {
            return {
              ...existing,
              snapshot: {
                ...existing.snapshot,
                announcements: insertSorted(existing.snapshot.announcements),
              },
            };
          }
          return {
            ...existing,
            announcements: insertSorted(existing.announcements),
          };
        }
      );
      if (item.organization_id !== null) {
        const orgId = item.organization_id;
        const suppressed = suppressedOrgPostAcksRef.current[item.id];
        if (suppressed) {
          delete suppressedOrgPostAcksRef.current[item.id];
          const existingAcks = acknowledgedOrgPostsRef.current[orgId] ?? [];
          if (!existingAcks.some((entry) => entry.post.id === item.id)) {
            acknowledgedOrgPostsRef.current[orgId] = [
              suppressed,
              ...existingAcks,
            ];
            setOrgPostAcksVersion((v) => v + 1);
          }
        }
        queryClientInstance.setQueryData<OrgPostsCacheEntry | Announcement[]>(
          getOrgPostsQueryKey(orgId),
          (existing) => {
            if (!existing) {
              return existing;
            }
            if (Array.isArray(existing)) {
              if (existing.some((row) => row.id === item.id)) {
                return existing;
              }
              return [item, ...existing].sort(compareAnnouncementsNewestFirst);
            }
            if (existing.posts.some((row) => row.id === item.id)) {
              return existing;
            }
            return {
              ...existing,
              posts: [item, ...existing.posts].sort(
                compareAnnouncementsNewestFirst
              ),
            };
          }
        );
      }
    },
    [
      getOrgPostsQueryKey,
      hubSnapshotQueryKey,
      profile.id,
      queryClientInstance,
    ]
  );

  const reconcileCommittedPostRemoval = useCallback(
    (
      item: Announcement,
      ownerProfileId: string,
      targetHubKey: readonly unknown[],
      targetOrgKey: readonly unknown[] | null
    ) => {
      if (mountedRef.current && activeProfileIdRef.current === ownerProfileId) {
        const commitSeq = ++annMutationSeqRef.current;
        suppressedPostIdsRef.current.set(item.id, commitSeq);
        setSuppressedPostsVersion((v) => v + 1);
        delete suppressedOrgPostAcksRef.current[item.id];
        delete suppressedHubPostAcksRef.current[item.id];
      }

      void queryClientInstance.cancelQueries({
        queryKey: targetHubKey,
        exact: true,
      });
      queryClientInstance.setQueryData<HubSnapshotCacheEntry | HubSnapshot>(
        targetHubKey,
        (existing) => {
          if (!existing) {
            return existing;
          }
          if ('snapshot' in existing) {
            return {
              ...existing,
              snapshot: {
                ...existing.snapshot,
                announcements: existing.snapshot.announcements.filter(
                  (row) => row.id !== item.id
                ),
              },
            };
          }
          return {
            ...existing,
            announcements: existing.announcements.filter(
              (row) => row.id !== item.id
            ),
          };
        }
      );
      void queryClientInstance.invalidateQueries({
        queryKey: targetHubKey,
        exact: true,
        refetchType: 'active',
      });

      if (targetOrgKey) {
        void queryClientInstance.cancelQueries({
          queryKey: targetOrgKey,
          exact: true,
        });
        queryClientInstance.setQueryData<OrgPostsCacheEntry | Announcement[]>(
          targetOrgKey,
          (existing) => {
            if (!existing) {
              return existing;
            }
            if (Array.isArray(existing)) {
              return existing.filter((row) => row.id !== item.id);
            }
            return {
              ...existing,
              posts: existing.posts.filter((row) => row.id !== item.id),
            };
          }
        );
        void queryClientInstance.invalidateQueries({
          queryKey: targetOrgKey,
          exact: true,
          refetchType: 'active',
        });
      }
    },
    [queryClientInstance]
  );

  const handleArchiveAnnouncement = useCallback(
    (item: Announcement) => {
      const ownerProfileId = profile.id;
      const targetHubKey = hubSnapshotQueryKey;
      const targetOrgKey =
        item.organization_id !== null
          ? getOrgPostsQueryKey(item.organization_id)
          : null;
      triggerUndoableAction({
        id: `archive-${item.id}`,
        message: `"${item.title}" archived`,
        undoLabel: 'Undo',
        onOptimisticApply: () => removeAnnouncementFromState(item),
        onUndo: () => restoreAnnouncementInState(item),
        onCommit: async () => {
          if (deptOrgClient || isSupabaseConfigured()) {
            await archiveAnnouncement(resolveClient(), item.id);
          }
          reconcileCommittedPostRemoval(
            item,
            ownerProfileId,
            targetHubKey,
            targetOrgKey
          );
        },
        onCommitError: (err) => {
          if (mountedRef.current && activeProfileIdRef.current === ownerProfileId) {
            setHubError(
              formatUserFacingError(
                err,
                'We could not archive that announcement. Please try again.'
              )
            );
          }
        },
      });
    },
    [
      deptOrgClient,
      getOrgPostsQueryKey,
      hubSnapshotQueryKey,
      profile.id,
      reconcileCommittedPostRemoval,
      removeAnnouncementFromState,
      resolveClient,
      restoreAnnouncementInState,
      triggerUndoableAction,
    ]
  );

  const handleDeleteAnnouncement = useCallback(
    (item: Announcement) => {
      const ownerProfileId = profile.id;
      const targetHubKey = hubSnapshotQueryKey;
      const targetOrgKey =
        item.organization_id !== null
          ? getOrgPostsQueryKey(item.organization_id)
          : null;
      triggerUndoableAction({
        id: `delete-${item.id}`,
        message: `"${item.title}" deleted`,
        undoLabel: 'Undo',
        onOptimisticApply: () => removeAnnouncementFromState(item),
        onUndo: () => restoreAnnouncementInState(item),
        onCommit: async () => {
          if (deptOrgClient || isSupabaseConfigured()) {
            await softDeleteAnnouncement(resolveClient(), item.id);
          }
          reconcileCommittedPostRemoval(
            item,
            ownerProfileId,
            targetHubKey,
            targetOrgKey
          );
        },
        onCommitError: (err) => {
          if (mountedRef.current && activeProfileIdRef.current === ownerProfileId) {
            setHubError(
              formatUserFacingError(
                err,
                'We could not delete that announcement. Please try again.'
              )
            );
          }
        },
      });
    },
    [
      deptOrgClient,
      getOrgPostsQueryKey,
      hubSnapshotQueryKey,
      profile.id,
      reconcileCommittedPostRemoval,
      removeAnnouncementFromState,
      resolveClient,
      restoreAnnouncementInState,
      triggerUndoableAction,
    ]
  );

  const handleSelectTab = (tab: HubTabId) => {
    setOverlayView('none');
    switch (tab) {
      case 'feed':
        setRoute({ tab: 'feed' });
        break;
      case 'department':
        setRoute({ tab: 'department', mode: 'view' });
        break;
      case 'orgs':
        setRoute({ tab: 'orgs', view: { kind: 'directory' } });
        break;
      case 'events':
        setRoute({ tab: 'events', view: { kind: 'list' } });
        break;
      case 'keys':
        setRoute({ tab: 'keys', section: 'my_keys' });
        break;
      case 'identity':
        setRoute({ tab: 'identity' });
        break;
    }
  };

  /**
   * Android system back (button and predictive gesture) walks the same
   * hierarchy as the on-screen back affordances: overlay -> sub-view ->
   * parent view -> Home tab, and only leaves the app from Home.
   */
  const handleSystemBackRef = useRef<() => boolean>(() => false);
  handleSystemBackRef.current = () => {
    if (overlayView !== 'none') {
      setOverlayView('none');
      return true;
    }
    switch (route.tab) {
      case 'feed':
        return false;
      case 'department':
        setRoute(
          route.mode === 'edit'
            ? { tab: 'department', mode: 'view' }
            : { tab: 'orgs', view: { kind: 'directory' } }
        );
        return true;
      case 'orgs':
        if (route.view.kind === 'detail') {
          setRoute(
            route.view.panel !== 'posts'
              ? {
                  tab: 'orgs',
                  view: {
                    kind: 'detail',
                    orgId: route.view.orgId,
                    panel: 'posts',
                  },
                }
              : { tab: 'orgs', view: { kind: 'directory' } }
          );
          return true;
        }
        setRoute({ tab: 'feed' });
        return true;
      case 'events':
        switch (route.view.kind) {
          case 'scanner':
          case 'edit':
            setRoute({
              tab: 'events',
              view: { kind: 'detail', eventId: route.view.eventId },
            });
            return true;
          case 'detail':
          case 'create':
            setRoute({ tab: 'events', view: { kind: 'list' } });
            return true;
          case 'list':
            setRoute({ tab: 'feed' });
            return true;
        }
        return true;
      case 'keys':
      case 'identity':
        setRoute({ tab: 'feed' });
        return true;
    }
    return false;
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => handleSystemBackRef.current()
    );
    return () => subscription.remove();
  }, []);

  const renderBody = () => {
    if (overlayView === 'notifications') {
      return (
        <NotificationsScreen
          notifications={notifications}
          loading={notificationsLoading}
          refreshing={refreshing}
          errorMessage={notificationsError}
          isDark={isDark}
          colors={colors}
          onRefresh={() => void refreshNotificationsBadge()}
          onBack={() => setOverlayView('none')}
          onOpenNotification={async (notification) => {
            setOverlayView('none');
            await handleOpenNotification(notification);
          }}
          onMarkAllRead={handleMarkAllNotificationsRead}
        />
      );
    }

    if (overlayView === 'settings') {
      const authClient = isSupabaseConfigured()
        ? (getSupabaseClient() as unknown as AuthSupabaseClient)
        : undefined;
      return (
        <SettingsView
          profile={profile}
          onBack={() => setOverlayView('none')}
          onSignOut={() => void handleSignOutWithPushCleanup()}
          authClient={authClient}
          onDeleteAccount={onDeleteAccount}
        />
      );
    }

    if (route.tab === 'identity') {
      const registeredEventsCount = events.filter((e) => e.is_registered).length;
      const activeOrgsCount = memberships.filter(
        (m) => m.status === 'approved'
      ).length;
      return (
        <IdentityCard
          profile={profile}
          busy={busy}
          errorMessage={errorMessage}
          onSignOut={() => void handleSignOutWithPushCleanup()}
          onUpdateProfileName={onUpdateProfileName}
          stats={{
            registeredEvents: registeredEventsCount,
            myOrgs: activeOrgsCount,
            unreadAlerts: unreadAlertsCount,
          }}
          onNavigateTab={(tab) => handleSelectTab(tab)}
          onOpenNotifications={() => setOverlayView('notifications')}
          onOpenSettings={() => setOverlayView('settings')}
        />
      );
    }

    const isHubLoading =
      canFetchDeptOrg &&
      (isRestoring ||
        (!hubSnapshotEntry &&
          (hubSnapshotQuery.isPending || hubSnapshotQuery.isFetching)) ||
        loading);

    if (isHubLoading) {
      return (
        <View style={styles.loadingState} testID="hub-loading">
          <ActivityIndicator size="small" color={CCS_CREST_COLORS.circuitBlue} />
          <Text style={styles.loadingText}>Loading MyCCS hub...</Text>
        </View>
      );
    }

    switch (route.tab) {
      case 'feed':
        return (
          <AnnouncementsFeedView
            announcements={announcements}
            organizations={organizations}
            actor={actor}
            busy={mutating}
            refreshing={refreshing}
            onRefresh={() => void refreshHub()}
            now={now}
            onPublishDepartmentAnnouncement={handlePublishAnnouncement}
            onArchiveAnnouncement={handleArchiveAnnouncement}
            onDeleteAnnouncement={handleDeleteAnnouncement}
            reduceMotion={reduceMotion}
          />
        );
      case 'department':
        return (
          <DepartmentAboutView
            departmentInfo={departmentInfo}
            actor={actor}
            mode={route.mode}
            busy={mutating}
            refreshing={refreshing}
            onRefresh={() => void refreshHub()}
            onBackToOrgs={() =>
              setRoute({ tab: 'orgs', view: { kind: 'directory' } })
            }
            onEnterEdit={() => setRoute({ tab: 'department', mode: 'edit' })}
            onCancelEdit={() => setRoute({ tab: 'department', mode: 'view' })}
            onCreate={handleCreateDepartmentInfo}
            onSave={handleSaveDepartmentInfo}
          />
        );
      case 'orgs': {
        if (route.view.kind === 'detail') {
          const selectedOrg = findOrganizationById(
            organizations,
            route.view.orgId
          );
          if (selectedOrg) {
            // Cached-first: posts render from the query cache; the spinner only
            // covers the initial fetch (never a background revalidation).
            const canFetchOrgPosts = canFetchDeptOrg;
            const isLoadingOrgPosts =
              selectedOrg.id === activeOrgId &&
              orgPostsQuery.isPending &&
              canFetchOrgPosts;
            const orgPostsError =
              selectedOrg.id === activeOrgId && orgPostsQuery.error
                ? formatUserFacingError(
                    orgPostsQuery.error,
                    'We could not load organization announcements. Pull down to refresh.',
                    'org-posts'
                  )
                : null;
            return (
              <OrgDetailView
                organization={selectedOrg}
                allOrganizations={organizations}
                memberships={memberships}
                announcements={
                  selectedOrg.id === activeOrgId
                    ? activeOrgPosts
                    : unwrapOrgPostsEntry(
                        queryClientInstance.getQueryData<
                          OrgPostsCacheEntry | Announcement[]
                        >(getOrgPostsQueryKey(selectedOrg.id)),
                        currentMountId
                      ).posts.filter((row) => {
                        const suppressedSeq = suppressedPostIdsRef.current.get(
                          row.id
                        );
                        return suppressedSeq === undefined;
                      })
                }
                actor={actor}
                panel={route.view.panel}
                busy={mutating}
                refreshing={refreshing}
                onRefresh={() => void refreshHub()}
                postsLoading={isLoadingOrgPosts}
                postsError={orgPostsError}
                now={now}
                onBack={() =>
                  setRoute({ tab: 'orgs', view: { kind: 'directory' } })
                }
                onSelectOrg={(orgId) =>
                  setRoute({
                    tab: 'orgs',
                    view: { kind: 'detail', orgId, panel: 'posts' },
                  })
                }
                onOpenEvents={() =>
                  setRoute({ tab: 'events', view: { kind: 'list' } })
                }
                onChangePanel={(panel) =>
                  setRoute({
                    tab: 'orgs',
                    view: { kind: 'detail', orgId: selectedOrg.id, panel },
                  })
                }
                onUpdateOrg={handleUpdateOrganization}
                onCreatePost={handlePublishAnnouncement}
                onUploadMedia={handleUploadMedia}
                onArchivePost={handleArchiveAnnouncement}
                onDeletePost={handleDeleteAnnouncement}
                reduceMotion={reduceMotion}
                membershipForms={
                  resolvedFormsClient
                    ? {
                        form: orgMembershipForms.form,
                        mySubmission: orgMembershipForms.mySubmission,
                        applications: orgMembershipForms.applications,
                        loading: orgMembershipForms.loading,
                        formResolved: orgMembershipForms.formResolved,
                        mutating: orgMembershipForms.mutating,
                        errorMessage: orgMembershipForms.errorMessage,
                        actionMessage: orgMembershipForms.actionMessage,
                        fieldErrors: orgMembershipForms.fieldErrors,
                        onReload: orgMembershipForms.reload,
                        onLoadApplications: orgMembershipForms.loadApplications,
                        onSaveForm: orgMembershipForms.saveForm,
                        onSubmitApplication:
                          orgMembershipForms.submitApplication,
                        onReviewApplication:
                          orgMembershipForms.reviewApplication,
                        onClearMessages: orgMembershipForms.clearMessages,
                      }
                    : undefined
                }
              />
            );
          }
        }

        return (
          <OrgDirectoryView
            organizations={organizations}
            memberships={memberships}
            refreshing={refreshing}
            onRefresh={() => void refreshHub()}
            onOpenDepartment={() => setRoute({ tab: 'department', mode: 'view' })}
            onSelectOrg={(orgId) =>
              setRoute({
                tab: 'orgs',
                view: { kind: 'detail', orgId, panel: 'posts' },
              })
            }
          />
        );
      }
      case 'events': {
        if (route.view.kind === 'scanner') {
          const scannerEventId = route.view.eventId;
          const scannerEvent =
            events.find((item) => item.id === scannerEventId) ?? null;
          return (
            <OfficerQrScannerView
              event={scannerEvent}
              eventId={scannerEventId}
              cache={scannerCache}
              rosterCount={scannerRosterCount}
              pendingCount={scannerPendingCount}
              scans={scannerScans}
              rejectedScans={scannerRejectedScans}
              lastScanResult={lastScanResult}
              lastSyncSummary={lastSyncSummary}
              networkOnline={networkOnline}
              autoSyncStatus={autoSyncStatus}
              busy={scannerBusy}
              refreshing={refreshing}
              onRefresh={() => void refreshHub()}
              errorMessage={scannerError}
              syncOnly={scannerEvent?.status === 'completed'}
              onBack={() =>
                setRoute({
                  tab: 'events',
                  view: { kind: 'detail', eventId: scannerEventId },
                })
              }
              onBootstrap={() => handleBootstrapScanner(scannerEventId)}
              onScan={(rawQrToken) =>
                handleOfflineScan(scannerEventId, rawQrToken)
              }
              onSyncPending={() => handleSyncPendingScans(scannerEventId)}
              renderCameraSlot={(onScanned, busy) => (
                <QrCameraSlot onScanned={onScanned} busy={busy} />
              )}
            />
          );
        }

        return (
          <EventsAndAttendanceView
            view={route.view}
            events={events}
            organizations={organizations}
            actor={actor}
            loading={eventsLoading}
            mutating={eventMutating}
            refreshing={refreshing}
            onRefresh={() => void refreshHub()}
            errorMessage={eventsError}
            actionMessage={eventActionMessage}
            attendanceRecords={selectedEventAttendance}
            attendanceLoading={attendanceLoading}
            onNavigate={(view) => {
              setRoute({ tab: 'events', view });
            }}
            onRegisterEvent={handleRegisterEvent}
            onCancelRegistration={handleCancelRegistration}
            onCreateEvent={handleCreateEvent}
            onUpdateEvent={handleUpdateEvent}
            onUploadFlyer={handleUploadFlyer}
            onRetryMeetingUrl={handleRetryMeetingUrl}
            scannerStorageAvailable={Boolean(offlineAttendanceStore)}
            detailPendingCount={detailPendingCount}
            onFinalizeAutoCheckout={handleFinalizeAutoCheckout}
            eventArchive={
              eventArchiveAvailable
                ? {
                    archivedEvents: eventArchiveState.archivedEvents,
                    archivedAnnouncements:
                      eventArchiveState.archivedAnnouncements,
                    loading: eventArchiveState.loading,
                    mutating: eventArchiveState.mutating,
                    errorMessage: eventArchiveState.errorMessage,
                    actionMessage: eventArchiveState.actionMessage,
                    onRefresh: eventArchiveState.refresh,
                    onArchive: eventArchiveState.archive,
                    onUnarchive: eventArchiveState.unarchive,
                    onDelete: eventArchiveState.remove,
                  }
                : undefined
            }
            evaluationForms={
              resolvedFormsClient
                ? {
                    form: eventEvaluationForms.form,
                    mySubmission: eventEvaluationForms.mySubmission,
                    metrics: eventEvaluationForms.metrics,
                    loading: eventEvaluationForms.loading,
                    formResolved: eventEvaluationForms.formResolved,
                    mutating: eventEvaluationForms.mutating,
                    errorMessage: eventEvaluationForms.errorMessage,
                    actionMessage: eventEvaluationForms.actionMessage,
                    fieldErrors: eventEvaluationForms.fieldErrors,
                    onReload: eventEvaluationForms.reload,
                    onSaveForm: eventEvaluationForms.saveForm,
                    onSubmitEvaluation: eventEvaluationForms.submitEvaluation,
                    onRefreshMetrics: eventEvaluationForms.refreshMetrics,
                    onClearMessages: eventEvaluationForms.clearMessages,
                  }
                : undefined
            }
          />
        );
      }
      case 'keys':
        return (
          <CertificationsAndKeysView
            section={route.section}
            certifications={certifications}
            keys={decryptedKeys}
            notifications={notifications}
            loading={keysLoading}
            certificationsLoading={certificationsLoading}
            notificationsLoading={notificationsLoading}
            refreshing={refreshing}
            onRefresh={() => void refreshHub()}
            keysError={keysError}
            certificationsError={certificationsError}
            notificationsError={notificationsError}
            onSelectSection={(section) => setRoute({ tab: 'keys', section })}
            onMarkKeyViewed={handleMarkKeyViewed}
            onOpenNotification={handleOpenNotification}
          />
        );
    }
  };

  const isScannerDarkMode =
    route.tab === 'events' && route.view.kind === 'scanner';
  const effectiveDarkChrome = isScannerDarkMode || isDark;
  const firstName = getFirstName(profile.fullName);
  const userInitial = getInitial(profile.fullName);
  const activeHeaderTitle =
    overlayView === 'notifications'
      ? 'Notifications'
      : overlayView === 'settings'
        ? 'Settings'
        : getHeaderTitle(route);

  const isOverlayOpen = overlayView !== 'none';
  const isOrgDetail =
    !isOverlayOpen &&
    route.tab === 'orgs' &&
    route.view.kind === 'detail' &&
    Boolean(findOrganizationById(organizations, route.view.orgId));
  const statusBarStyle =
    isScannerDarkMode ||
    isOrgDetail ||
    (route.tab === 'identity' && !isOverlayOpen) ||
    isDark
      ? 'light'
      : 'dark';
  const hubQueryErrorMessage = hubSnapshotQuery.error
    ? formatUserFacingError(
        hubSnapshotQuery.error,
        'We could not load your MyCCS feed right now. Pull down to refresh.',
        'hub-snapshot'
      )
    : null;
  const effectiveHubError = hubError ?? hubQueryErrorMessage;

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.crestCanvas },
        isScannerDarkMode && [styles.screenDark, { paddingTop: safeInsets.top }],
        isOverlayOpen && { paddingTop: safeInsets.top },
        { paddingLeft: safeInsets.left, paddingRight: safeInsets.right },
      ]}
      testID="myccs-hub-screen"
    >
      <StatusBar style={statusBarStyle} />
      {isScannerDarkMode ? (
        <View style={styles.topBarDark}>
          <View style={styles.brandRow}>
            <CcsCrestMark size={34} tone="onDark" />
            <View>
              <Text style={styles.brandTitleDark}>MyCCS</Text>
              <Text style={styles.sectionSubtitleDark}>
                {activeHeaderTitle}
              </Text>
            </View>
          </View>
        </View>
      ) : isOverlayOpen || isOrgDetail || route.tab === 'identity' ? null : (
        <View
          style={[
            styles.editorialTopBar,
            { paddingTop: safeInsets.top + CCS_CREST_SPACING.md },
          ]}
        >
          <View style={styles.heroHeaderRow}>
            <View style={styles.heroTitleCol}>
              <Text
                style={[
                  styles.editorialSubtitle,
                  { color: colors.inkSecondary },
                ]}
                numberOfLines={1}
              >
                {`Hello, ${firstName}`}
              </Text>
              <Text
                style={[styles.editorialGreeting, { color: colors.inkPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                accessibilityRole="header"
              >
                {activeHeaderTitle}
              </Text>
            </View>

            <View style={styles.heroActions}>
              <NotificationBellButton
                unreadCount={unreadAlertsCount}
                active={false}
                variant="surface"
                onPress={() => setOverlayView('notifications')}
                testID="header-notifications-bell"
              />
              <AnimatedPressable
                style={({ pressed }) => [
                  styles.surfaceCircleButton,
                  {
                    backgroundColor: colors.paperWhite,
                    borderColor: colors.crestRule,
                  },
                  pressed && styles.buttonPressed,
                ]}
                haptic="selection"
                onPress={() => setOverlayView('settings')}
                accessibilityRole="button"
                accessibilityLabel="Open settings"
                accessibilityHint="Opens appearance, accessibility, and account security settings"
                testID="header-settings-button"
              >
                <SettingsIcon size={18} color={colors.inkPrimary} />
              </AnimatedPressable>
              <AnimatedPressable
                style={({ pressed }) => [
                  styles.surfaceAvatarButton,
                  { backgroundColor: colors.crestNavy },
                  pressed && styles.buttonPressed,
                ]}
                haptic="selection"
                onPress={() => handleSelectTab('identity')}
                accessibilityRole="button"
                accessibilityLabel="Open profile and QR pass"
                accessibilityHint="Opens your digital student ID and attendance QR pass"
              >
                <Text style={styles.heroAvatarText}>{userInitial}</Text>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      )}

      {effectiveHubError && route.tab !== 'identity' ? (
        <ErrorShakeView triggerKey={effectiveHubError}>
          <View
            style={styles.errorBanner}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="hub-error-banner"
          >
            <Text style={styles.errorBannerText} selectable>
              {effectiveHubError}
            </Text>
          </View>
        </ErrorShakeView>
      ) : null}

      <View style={styles.body}>{renderBody()}</View>

      <UndoToast
        toast={activeToast}
        onUndo={undo}
        onDismiss={dismiss}
        bottomOffset={M3_SIZES.navBarHeight + safeInsets.bottom + 12}
        isDark={effectiveDarkChrome}
      />

      <FloatingBottomNav
        items={TAB_ITEMS}
        activeId={
          overlayView !== 'none'
            ? null
            : route.tab === 'department'
              ? 'orgs'
              : route.tab
        }
        onSelect={handleSelectTab}
        renderIcon={renderTabIcon}
        bottomInset={safeInsets.bottom}
        barBackgroundColor={
          effectiveDarkChrome
            ? CCS_CREST_COLORS.auditoriumElevated
            : colors.paperWhite
        }
        barBorderColor={
          effectiveDarkChrome
            ? CCS_CREST_COLORS.auditoriumBorder
            : colors.crestRule
        }
        activeContentColor={
          effectiveDarkChrome
            ? CCS_CREST_COLORS.auditoriumNavy
            : CCS_CREST_COLORS.paperWhite
        }
        activeHighlightColor={
          effectiveDarkChrome
            ? CCS_CREST_COLORS.paperWhite
            : colors.crestNavy
        }
        inactiveContentColor={
          effectiveDarkChrome
            ? 'rgba(255, 255, 255, 0.84)'
            : colors.inkSecondary
        }
        reduceMotion={reduceMotion}
        unreadBadgeTabId="keys"
        unreadCount={unreadAlertsCount}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
  },
  screenDark: {
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    paddingTop: CCS_CREST_SAFE_AREA.top,
  },
  editorialTopBar: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    paddingTop: CCS_CREST_SAFE_AREA.top + CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingBottom: CCS_CREST_SPACING.md,
  },
  editorialGreeting: {
    ...M3_TYPOGRAPHY.headlineSmall,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  editorialSubtitle: {
    ...M3_TYPOGRAPHY.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  surfaceCircleButton: {
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: M3_SHAPE.full,
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surfaceAvatarButton: {
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: M3_SHAPE.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.md,
  },
  heroTitleCol: {
    flex: 1,
    gap: 2,
  },
  heroGreeting: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.84)',
  },
  heroHeadline: {
    ...CCS_CREST_TYPOGRAPHY.display,
    fontSize: 23,
    lineHeight: 28,
    color: CCS_CREST_COLORS.paperWhite,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  heroRefreshButton: {
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: 40,
    paddingHorizontal: CCS_CREST_SPACING.md,
    justifyContent: 'center',
  },
  heroRefreshText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 12,
    fontWeight: '700',
  },
  heroIconButton: {
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroIconButtonActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  heroAvatarButton: {
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAvatarText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 15,
    fontWeight: '800',
  },
  topBarDark: {
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    borderBottomWidth: 1,
    borderBottomColor: CCS_CREST_COLORS.auditoriumBorder,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingVertical: CCS_CREST_SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  brandTitleDark: {
    fontSize: 17,
    fontWeight: '700',
    color: CCS_CREST_COLORS.darkInk,
  },
  sectionSubtitleDark: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.darkInkMuted,
  },
  refreshInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  refreshButtonDark: {
    backgroundColor: CCS_CREST_COLORS.auditoriumElevated,
    borderColor: CCS_CREST_COLORS.auditoriumBorder,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: 40,
    paddingHorizontal: CCS_CREST_SPACING.md,
    justifyContent: 'center',
  },
  refreshButtonTextDark: {
    color: CCS_CREST_COLORS.darkInk,
    fontSize: 12,
    fontWeight: '700',
  },
  buttonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.md,
    marginHorizontal: CCS_CREST_SPACING.xl,
    marginTop: CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
  },
  errorBannerText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
  },
  body: {
    flex: 1,
  },
  loadingState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.sm,
  },
  loadingText: {
    color: CCS_CREST_COLORS.inkSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
