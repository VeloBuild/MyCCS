import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { AnimatedPressable } from '../components/MotionPrimitives';
import { MorphingCurvedHeroHeader } from '../components/UiPrimitives';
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
import { IdentityCard, ProfileHeroContent } from '../components/IdentityCard';
import { NotificationBellButton } from '../components/NotificationBellButton';
import { NotificationsScreen } from '../components/NotificationsScreen';
import { OfficerQrScannerView } from '../components/OfficerQrScannerView';
import { OrgDetailView } from '../components/OrgDetailView';
import { OrgDirectoryView } from '../components/OrgDirectoryView';
import { SettingsView } from '../components/SettingsView';
import { UndoToast } from '../components/UndoToast';
import { useEventEvaluationForms } from '../hooks/useEventEvaluationForms';
import { useEventsAndAttendance } from '../hooks/useEventsAndAttendance';
import { useKeysAndAlerts } from '../hooks/useKeysAndAlerts';
import { useOrgMembershipForms } from '../hooks/useOrgMembershipForms';
import { useUndoableActions } from '../hooks/useUndoableActions';
import {
  archiveAnnouncement,
  softDeleteAnnouncement,
} from '../services/announcementActions';
import type { AuthSupabaseClient } from '../services/auth';
import { useAppPreferences } from '../theme/appPreferences';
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
      return <HomeIcon size={20} color={color} />;
    case 'department':
      return <ShieldIcon size={20} color={color} />;
    case 'orgs':
      return <OrgsIcon size={20} color={color} />;
    case 'events':
      return <EventsIcon size={20} color={color} />;
    case 'keys':
      return <CertsIcon size={20} color={color} />;
    case 'identity':
      return <PersonIcon size={20} color={color} />;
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
  const [identityCollapsed, setIdentityCollapsed] = useState(false);

  useEffect(() => {
    if (route.tab !== 'identity') {
      setIdentityCollapsed(false);
    }
  }, [route.tab]);

  const { colors, isDark, reduceMotion } = useAppPreferences();
  const { activeToast, triggerUndoableAction, undo, dismiss } =
    useUndoableActions();

  const actor: RbacActor = {
    profileId: profile.id,
    role: profile.role,
    memberships,
  };

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const mutatingRef = useRef(false);
  const annMutationSeqRef = useRef(0);
  const acknowledgedOrgPostsRef = useRef<
    Record<string, Array<{ seq: number; post: Announcement }>>
  >({});
  const acknowledgedHubPostsRef = useRef<
    Array<{ seq: number; post: Announcement }>
  >([]);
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

  const resolveClient = useCallback((): DeptOrgSupabaseClient => {
    return deptOrgClient ?? adaptSupabaseClient(getSupabaseClient());
  }, [deptOrgClient]);

  const canFetchDeptOrg =
    Boolean(deptOrgClient) || isSupabaseConfigured();

  // Mutation seq baselines captured when a snapshot fetch STARTS, so mutations
  // committed mid-fetch survive the merge (snapshot predates them).
  const fetchStartSeqsRef = useRef({
    org: 0,
    dept: 0,
    ann: 0,
    membership: 0,
  });

  const hubSnapshotQuery = useQuery({
    queryKey: ['hub-snapshot', profile.id],
    queryFn: async () => {
      const startSeqs = {
        org: orgMutationSeqRef.current,
        dept: deptMutationSeqRef.current,
        ann: annMutationSeqRef.current,
        membership: membershipMutationSeqRef.current,
      };
      const snapshot = await loadHubSnapshot(resolveClient(), profile.id);
      return { snapshot, startSeqs };
    },
    enabled: canFetchDeptOrg,
  });

  const activeOrgId =
    route.tab === 'orgs' && route.view.kind === 'detail'
      ? route.view.orgId
      : null;

  const orgPostsQuery = useQuery({
    queryKey: ['org-posts', profile.id, activeOrgId],
    queryFn: () => fetchOrganizationAnnouncements(resolveClient(), activeOrgId!),
    enabled: Boolean(activeOrgId) && canFetchDeptOrg,
  });

  const queryClientInstance = useQueryClient();


  const applySnapshot = useCallback(
    (
      snapshot: HubSnapshot,
      startSeqs: { org: number; dept: number; ann: number; membership: number }
    ) => {
      if (!mountedRef.current) {
        return;
      }
      const {
        org: startOrgSeq,
        dept: startDeptSeq,
        ann: startAnnSeq,
        membership: startMembershipSeq,
      } = startSeqs;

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

      const mergedAnnouncements = mergeAcknowledgedAnnouncements(
        snapshot.announcements,
        acknowledgedHubPostsRef.current,
        startAnnSeq
      );
      acknowledgedHubPostsRef.current = acknowledgedHubPostsRef.current.filter(
        (entry) => entry.seq > startAnnSeq
      );
      setAnnouncements(mergedAnnouncements);
    },
    [profile.id]
  );

  const hubSnapshotEntry = hubSnapshotQuery.data;
  useEffect(() => {
    if (hubSnapshotEntry) {
      const snapshot =
        'snapshot' in hubSnapshotEntry
          ? hubSnapshotEntry.snapshot
          : (hubSnapshotEntry as unknown as HubSnapshot);
      const startSeqs =
        'startSeqs' in hubSnapshotEntry
          ? hubSnapshotEntry.startSeqs
          : { org: 0, dept: 0, ann: 0, membership: 0 };
      applySnapshot(snapshot, startSeqs);
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [applySnapshot, hubSnapshotEntry]);

  const refreshHub = useCallback(async () => {
    if (!deptOrgClient && !isSupabaseConfigured()) {
      const isInitialLoad = !hasLoadedRef.current;
      hasLoadedRef.current = true;
      if (!isInitialLoad) {
        if (mountedRef.current) {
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
          if (mountedRef.current) {
            setRefreshing(false);
          }
        }
      }
      if (mountedRef.current) {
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
            queryKey: ['hub-snapshot', profile.id],
          },
          { cancelRefetch: false }
        ),
        activeDetailOrgId
          ? queryClientInstance.refetchQueries(
              {
                queryKey: ['org-posts', profile.id, activeDetailOrgId],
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
      const hubState = queryClientInstance.getQueryState([
        'hub-snapshot',
        profile.id,
      ]);
      if (hubState?.error) {
        throw hubState.error;
      }
      // Inline merge (idempotent under seq guards): structural sharing can keep
      // the data reference unchanged across fetches, so the data-change effect
      // alone would skip baseline reconciliation.
      const cachedEntry = queryClientInstance.getQueryData<
        | {
            snapshot: HubSnapshot;
            startSeqs: {
              org: number;
              dept: number;
              ann: number;
              membership: number;
            };
          }
        | HubSnapshot
      >(['hub-snapshot', profile.id]);
      if (cachedEntry) {
        const snapshot =
          'snapshot' in cachedEntry ? cachedEntry.snapshot : cachedEntry;
        const startSeqs =
          'startSeqs' in cachedEntry
            ? cachedEntry.startSeqs
            : { org: 0, dept: 0, ann: 0, membership: 0 };
        applySnapshot(snapshot, startSeqs);
      }
    } catch (err) {
      if (mountedRef.current) {
        setHubError(
          err instanceof Error ? err.message : 'Failed to load MyCCS hub data.'
        );
      }
    } finally {
      if (mountedRef.current) {
        hasLoadedRef.current = true;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [
    applySnapshot,
    deptOrgClient,
    loadKeysHubData,
    profile.id,
    queryClientInstance,
    refreshEvents,
    refreshNotificationsBadge,
  ]);

  useEffect(() => {
    void refreshHub();
  }, [refreshHub]);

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
    const acks = activeOrgId
      ? (acknowledgedOrgPostsRef.current[activeOrgId] ?? [])
      : [];
    // shortcut: org acks are not pruned once server data covers them; dedupe by id keeps this correct, prune if ack volume ever matters
    return mergeAcknowledgedAnnouncements(orgPostsData ?? [], acks, 0);
  }, [activeOrgId, orgPostsData]);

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

  const handleCreateDepartmentInfo = async (
    input: DepartmentInfoCreateInput
  ) => {
    await runMutation(async () => {
      const created = await createDepartmentInfo(resolveClient(), input);
      if (mountedRef.current) {
        const seq = ++deptMutationSeqRef.current;
        mutatedDeptRef.current = { seq, value: created };
        setDepartmentInfo(created);
        if (routeRef.current.tab === 'department') {
          setRoute({ tab: 'department', mode: 'view' });
        }
      }
    });
  };

  const handleSaveDepartmentInfo = async (
    id: string,
    input: DepartmentInfoUpdateInput
  ) => {
    await runMutation(async () => {
      const updated = await updateDepartmentInfo(resolveClient(), id, input);
      if (mountedRef.current) {
        const seq = ++deptMutationSeqRef.current;
        mutatedDeptRef.current = { seq, value: updated };
        setDepartmentInfo(updated);
        if (routeRef.current.tab === 'department') {
          setRoute({ tab: 'department', mode: 'view' });
        }
      }
    });
  };

  const handlePublishAnnouncement = async (input: AnnouncementCreateInput) => {
    await runMutation(async () => {
      const created = await createAnnouncement(resolveClient(), input);
      if (mountedRef.current) {
        const seq = ++annMutationSeqRef.current;
        acknowledgedHubPostsRef.current.push({ seq, post: created });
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
          queryClientInstance.setQueryData<Announcement[]>(
            ['org-posts', profile.id, orgId],
            (current) => [
              created,
              ...(current ?? []).filter((item) => item.id !== created.id),
            ],
          );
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
      setAnnouncements((current) => current.filter((row) => row.id !== item.id));
      acknowledgedHubPostsRef.current = acknowledgedHubPostsRef.current.filter(
        (entry) => entry.post.id !== item.id
      );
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
          }
        }
        queryClientInstance.setQueryData<Announcement[]>(
          ['org-posts', profile.id, orgId],
          (existing) =>
            existing ? existing.filter((row) => row.id !== item.id) : existing
        );
      }
    },
    [profile.id, queryClientInstance]
  );

  const restoreAnnouncementInState = useCallback(
    (item: Announcement) => {
      setAnnouncements((current) => {
        if (current.some((row) => row.id === item.id)) {
          return current;
        }
        return [item, ...current].sort(compareAnnouncementsNewestFirst);
      });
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
          }
        }
        queryClientInstance.setQueryData<Announcement[]>(
          ['org-posts', profile.id, orgId],
          (existing) => {
            const list = existing ?? [];
            if (list.some((row) => row.id === item.id)) {
              return list;
            }
            return [item, ...list].sort(compareAnnouncementsNewestFirst);
          }
        );
      }
    },
    [profile.id, queryClientInstance]
  );

  const handleArchiveAnnouncement = useCallback(
    (item: Announcement) => {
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
        },
        onCommitError: (err) => {
          if (mountedRef.current) {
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
      removeAnnouncementFromState,
      resolveClient,
      restoreAnnouncementInState,
      triggerUndoableAction,
    ]
  );

  const handleDeleteAnnouncement = useCallback(
    (item: Announcement) => {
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
        },
        onCommitError: (err) => {
          if (mountedRef.current) {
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

  const renderBody = () => {
    if (overlayView === 'notifications') {
      return (
        <NotificationsScreen
          notifications={notifications}
          loading={keysLoading}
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
          onOpenSettings={() => setOverlayView('settings')}
          hideHeader
          onCollapseChange={setIdentityCollapsed}
        />
      );
    }

    if (loading) {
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
                ? orgPostsQuery.error instanceof Error
                  ? orgPostsQuery.error.message
                  : 'Failed to load organization announcements.'
                : null;
            return (
              <OrgDetailView
                organization={selectedOrg}
                allOrganizations={organizations}
                memberships={memberships}
                announcements={
                  selectedOrg.id === activeOrgId
                    ? activeOrgPosts
                    : (queryClientInstance.getQueryData<Announcement[]>([
                        'org-posts',
                        profile.id,
                        selectedOrg.id,
                      ]) ?? [])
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
            evaluationForms={
              resolvedFormsClient
                ? {
                    form: eventEvaluationForms.form,
                    mySubmission: eventEvaluationForms.mySubmission,
                    metrics: eventEvaluationForms.metrics,
                    loading: eventEvaluationForms.loading,
                    mutating: eventEvaluationForms.mutating,
                    errorMessage: eventEvaluationForms.errorMessage,
                    actionMessage: eventEvaluationForms.actionMessage,
                    fieldErrors: eventEvaluationForms.fieldErrors,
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
  const statusBarStyle =
    isScannerDarkMode || !isOverlayOpen || isDark ? 'light' : 'dark';

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.crestCanvas },
        isScannerDarkMode && styles.screenDark,
        isOverlayOpen && { paddingTop: CCS_CREST_SAFE_AREA.top },
      ]}
      testID="myccs-hub-screen"
    >
      <StatusBar style={statusBarStyle} />
      {isScannerDarkMode ? (
        <View style={styles.topBarDark}>
          <View style={styles.brandRow}>
            <CcsCrestMark size={34} />
            <View>
              <Text style={styles.brandTitleDark}>MyCCS</Text>
              <Text style={styles.sectionSubtitleDark}>
                {activeHeaderTitle}
              </Text>
            </View>
          </View>
        </View>
      ) : isOverlayOpen ? null : (
        <MorphingCurvedHeroHeader
          expanded={route.tab === 'identity' && !identityCollapsed}
          compactContent={
            route.tab === 'identity' ? (
              <View style={styles.heroHeaderRow}>
                <View style={styles.heroTitleCol}>
                  <Text
                    style={styles.heroHeadline}
                    numberOfLines={1}
                    testID="profile-compact-name"
                  >
                    {profile.fullName}
                  </Text>
                </View>

                <View style={styles.heroActions}>
                  <NotificationBellButton
                    unreadCount={unreadAlertsCount}
                    active={false}
                    variant="hero"
                    onPress={() => setOverlayView('notifications')}
                    testID="header-notifications-bell"
                  />
                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.heroIconButton,
                      pressed && styles.buttonPressed,
                    ]}
                    onPress={() => setOverlayView('settings')}
                    accessibilityRole="button"
                    accessibilityLabel="Open settings"
                    testID="header-settings-button"
                  >
                    <SettingsIcon
                      size={18}
                      color={CCS_CREST_COLORS.paperWhite}
                    />
                  </AnimatedPressable>
                </View>
              </View>
            ) : (
              <View style={styles.heroHeaderRow}>
                <View style={styles.heroTitleCol}>
                  <Text style={styles.heroGreeting}>{`Hi, ${firstName}`}</Text>
                  <Text style={styles.heroHeadline}>{activeHeaderTitle}</Text>
                </View>

                <View style={styles.heroActions}>
                  <NotificationBellButton
                    unreadCount={unreadAlertsCount}
                    active={false}
                    variant="hero"
                    onPress={() => setOverlayView('notifications')}
                    testID="header-notifications-bell"
                  />
                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.heroIconButton,
                      pressed && styles.buttonPressed,
                    ]}
                    onPress={() => setOverlayView('settings')}
                    accessibilityRole="button"
                    accessibilityLabel="Open settings"
                    testID="header-settings-button"
                  >
                    <SettingsIcon
                      size={18}
                      color={CCS_CREST_COLORS.paperWhite}
                    />
                  </AnimatedPressable>
                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.heroAvatarButton,
                      pressed && styles.buttonPressed,
                    ]}
                    onPress={() => handleSelectTab('identity')}
                    accessibilityRole="button"
                    accessibilityLabel="Open profile and QR pass"
                  >
                    <Text style={styles.heroAvatarText}>{userInitial}</Text>
                  </AnimatedPressable>
                </View>
              </View>
            )
          }
          expandedContent={
            <ProfileHeroContent
              profile={profile}
              onUpdateProfileName={onUpdateProfileName}
            />
          }
        />
      )}

      {hubError && route.tab !== 'identity' ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="hub-error-banner"
        >
          <Text style={styles.errorBannerText}>{hubError}</Text>
        </View>
      ) : null}

      <View style={styles.body}>{renderBody()}</View>

      <UndoToast
        toast={activeToast}
        onUndo={undo}
        onDismiss={dismiss}
        bottomOffset={CCS_CREST_SIZES.bottomNavHeight + CCS_CREST_SAFE_AREA.bottom + 12}
        isDark={effectiveDarkChrome}
      />

      <View
        style={[
          styles.bottomNav,
          effectiveDarkChrome && styles.bottomNavDark,
          isDark &&
            !isScannerDarkMode && {
              backgroundColor: colors.paperWhite,
              borderTopColor: colors.crestRule,
            },
        ]}
        accessibilityRole="tablist"
        testID="hub-bottom-nav"
      >
        {TAB_ITEMS.map((item) => {
          const isActive =
            overlayView === 'none' &&
            (route.tab === item.id ||
              (item.id === 'orgs' && route.tab === 'department'));
          const unreadSuffix =
            item.id === 'keys' && unreadAlertsCount > 0
              ? `, ${unreadAlertsCount} unread alerts`
              : '';
          const iconColor = isActive
            ? effectiveDarkChrome
              ? CCS_CREST_COLORS.scannerBeam
              : CCS_CREST_COLORS.circuitBlue
            : effectiveDarkChrome
              ? CCS_CREST_COLORS.darkInkMuted
              : CCS_CREST_COLORS.inkMuted;
          return (
            <AnimatedPressable
              key={item.id}
              containerStyle={styles.tabSlot}
              scaleTo={0.94}
              style={({ pressed }) => [
                styles.tabButton,
                pressed && styles.tabButtonPressed,
              ]}
              onPress={() => handleSelectTab(item.id)}
              accessibilityRole="tab"
              accessibilityLabel={`${item.label}${unreadSuffix}`}
              accessibilityState={{ selected: isActive }}
              testID={`tab-${item.id}`}
            >
              <View
                style={[
                  styles.tabIconPill,
                  {
                    backgroundColor: isActive
                      ? effectiveDarkChrome
                        ? 'rgba(56, 189, 248, 0.16)'
                        : CCS_CREST_COLORS.circuitTint
                      : 'transparent',
                  },
                ]}
              >
                {renderTabIcon(item.id, iconColor)}
                {item.id === 'keys' && unreadAlertsCount > 0 ? (
                  <View
                    style={styles.tabUnreadBadge}
                    testID="tab-keys-unread-badge"
                  >
                    <Text style={styles.tabUnreadBadgeText}>
                      {unreadAlertsCount}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  effectiveDarkChrome && styles.tabLabelDark,
                  isActive &&
                    (effectiveDarkChrome
                      ? styles.tabLabelActiveDark
                      : styles.tabLabelActive),
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </AnimatedPressable>
          );
        })}
      </View>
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
    borderWidth: 1,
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
    borderWidth: 1.25,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroIconButtonActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    borderColor: CCS_CREST_COLORS.paperWhite,
  },
  heroAvatarButton: {
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    borderWidth: 1.25,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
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
    borderWidth: 1,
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
    borderWidth: 1,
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
  bottomNav: {
    minHeight: CCS_CREST_SIZES.bottomNavHeight + CCS_CREST_SAFE_AREA.bottom,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom + 6,
    ...CCS_CREST_SHADOWS.bottomNav,
  },
  bottomNavDark: {
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    borderTopColor: CCS_CREST_COLORS.auditoriumBorder,
  },
  tabSlot: {
    flex: 1,
  },
  tabButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tabButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  tabIconPill: {
    position: 'relative',
    width: 52,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  tabLabelDark: {
    color: CCS_CREST_COLORS.darkInkMuted,
  },
  tabLabelActive: {
    color: CCS_CREST_COLORS.circuitBlue,
    fontWeight: '700',
  },
  tabLabelActiveDark: {
    color: CCS_CREST_COLORS.scannerBeam,
    fontWeight: '700',
  },
  tabUnreadBadge: {
    position: 'absolute',
    top: -2,
    right: 2,
    backgroundColor: CCS_CREST_COLORS.absentCrimson,
    borderRadius: CCS_CREST_RADII.pill,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabUnreadBadgeText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 9.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
