import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { PublicProfileDto } from '../../shared/auth';
import {
  CcsCrestMark,
  CertsIcon,
  EventsIcon,
  HomeIcon,
  OrgsIcon,
  QrIcon,
  RefreshIcon,
  ShieldIcon,
} from '../components/AppIcons';
import { AnimatedPressable, FadeSlideView } from '../components/MotionPrimitives';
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
import type { DecryptedCertificationKey } from '../../shared/gmetrix';
import type { CompressImageResponse } from '../../shared/media-upload';
import { AnnouncementsFeedView } from '../components/AnnouncementsFeedView';
import { CertificationsAndKeysView } from '../components/CertificationsAndKeysView';
import { DepartmentAboutView } from '../components/DepartmentAboutView';
import { EventsAndAttendanceView } from '../components/EventsAndAttendanceView';
import { IdentityCard } from '../components/IdentityCard';
import { OfficerQrScannerView } from '../components/OfficerQrScannerView';
import { OrgDetailView } from '../components/OrgDetailView';
import { OrgDirectoryView } from '../components/OrgDirectoryView';
import { useEventsAndAttendance } from '../hooks/useEventsAndAttendance';
import { useKeysAndAlerts } from '../hooks/useKeysAndAlerts';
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
} from '../services/deptOrg';
import type { EventsSupabaseClient } from '../services/events';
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
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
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
}

type HubTabId = MobileHubRoute['tab'];

const TAB_ITEMS: ReadonlyArray<{ id: HubTabId; label: string }> = [
  { id: 'feed', label: 'Feed' },
  { id: 'department', label: 'Department' },
  { id: 'orgs', label: 'Orgs' },
  { id: 'events', label: 'Events' },
  { id: 'keys', label: 'Keys' },
  { id: 'identity', label: 'Identity' },
];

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
      return <QrIcon size={20} color={color} />;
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
  const [orgAnnouncementsByOrgId, setOrgAnnouncementsByOrgId] = useState<
    Record<string, Announcement[]>
  >({});
  const [orgPostsLoading, setOrgPostsLoading] = useState(false);
  const [orgPostsError, setOrgPostsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);

  const actor: RbacActor = {
    profileId: profile.id,
    role: profile.role,
    memberships,
  };

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const refreshIdRef = useRef(0);
  const orgPostsReqIdRef = useRef(0);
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
  const routeRef = useRef(route);
  routeRef.current = route;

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

  const loadOrgAnnouncements = useCallback(
    async (orgId: string) => {
      if (!deptOrgClient && !isSupabaseConfigured()) {
        if (mountedRef.current) {
          setOrgPostsLoading(false);
          setOrgPostsError(null);
        }
        return;
      }

      const requestId = ++orgPostsReqIdRef.current;
      const startAnnSeq = annMutationSeqRef.current;
      if (mountedRef.current) {
        setOrgPostsLoading(true);
        setOrgPostsError(null);
      }

      try {
        const posts = await fetchOrganizationAnnouncements(
          resolveClient(),
          orgId
        );
        if (!mountedRef.current || orgPostsReqIdRef.current !== requestId) {
          return;
        }
        const orgAck = acknowledgedOrgPostsRef.current[orgId] ?? [];
        const mergedPosts = mergeAcknowledgedAnnouncements(
          posts,
          orgAck,
          startAnnSeq
        );
        const remainingAck = orgAck.filter((entry) => entry.seq > startAnnSeq);
        if (remainingAck.length > 0) {
          acknowledgedOrgPostsRef.current[orgId] = remainingAck;
        } else {
          delete acknowledgedOrgPostsRef.current[orgId];
        }
        setOrgAnnouncementsByOrgId((current) => ({
          ...current,
          [orgId]: mergedPosts,
        }));
      } catch (err) {
        if (mountedRef.current && orgPostsReqIdRef.current === requestId) {
          setOrgPostsError(
            err instanceof Error
              ? err.message
              : 'Failed to load organization announcements.'
          );
        }
      } finally {
        if (mountedRef.current && orgPostsReqIdRef.current === requestId) {
          setOrgPostsLoading(false);
        }
      }
    },
    [deptOrgClient, resolveClient]
  );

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
            await Promise.all([refreshEvents(), refreshNotificationsBadge()]);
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

    const requestId = ++refreshIdRef.current;
    const isInitialLoad = !hasLoadedRef.current;
    const startOrgSeq = orgMutationSeqRef.current;
    const startDeptSeq = deptMutationSeqRef.current;
    const startAnnSeq = annMutationSeqRef.current;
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
      const [snapshot] = await Promise.all([
        loadHubSnapshot(resolveClient(), profile.id),
        activeDetailOrgId
          ? loadOrgAnnouncements(activeDetailOrgId)
          : Promise.resolve(),
        !isInitialLoad
          ? currentRoute.tab === 'keys'
            ? loadKeysHubData()
            : currentRoute.tab === 'events'
              ? Promise.all([refreshEvents(), refreshNotificationsBadge()])
              : refreshNotificationsBadge()
          : Promise.resolve(),
      ]);
      if (!mountedRef.current || refreshIdRef.current !== requestId) {
        return;
      }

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
      setMemberships(snapshot.memberships);

      const mergedAnnouncements = mergeAcknowledgedAnnouncements(
        snapshot.announcements,
        acknowledgedHubPostsRef.current,
        startAnnSeq
      );
      acknowledgedHubPostsRef.current = acknowledgedHubPostsRef.current.filter(
        (entry) => entry.seq > startAnnSeq
      );
      setAnnouncements(mergedAnnouncements);
    } catch (err) {
      if (mountedRef.current && refreshIdRef.current === requestId) {
        setHubError(
          err instanceof Error ? err.message : 'Failed to load MyCCS hub data.'
        );
      }
    } finally {
      if (mountedRef.current && refreshIdRef.current === requestId) {
        hasLoadedRef.current = true;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [
    deptOrgClient,
    loadKeysHubData,
    loadOrgAnnouncements,
    profile.id,
    refreshEvents,
    refreshNotificationsBadge,
    resolveClient,
  ]);

  useEffect(() => {
    void refreshHub();
  }, [refreshHub]);

  const activeOrgId =
    route.tab === 'orgs' && route.view.kind === 'detail'
      ? route.view.orgId
      : null;

  useEffect(() => {
    if (!activeOrgId) {
      orgPostsReqIdRef.current += 1;
      setOrgPostsLoading(false);
      setOrgPostsError(null);
      return;
    }
    void loadOrgAnnouncements(activeOrgId);
  }, [activeOrgId, loadOrgAnnouncements]);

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
          setOrgAnnouncementsByOrgId((current) => ({
            ...current,
            [orgId]: [
              created,
              ...(current[orgId] ?? []).filter((item) => item.id !== created.id),
            ],
          }));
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

  const handleSelectTab = (tab: HubTabId) => {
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
    if (route.tab === 'identity') {
      return (
        <IdentityCard
          profile={profile}
          busy={busy}
          errorMessage={errorMessage}
          onSignOut={() => void handleSignOutWithPushCleanup()}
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
            now={now}
            onPublishDepartmentAnnouncement={handlePublishAnnouncement}
          />
        );
      case 'department':
        return (
          <DepartmentAboutView
            departmentInfo={departmentInfo}
            actor={actor}
            mode={route.mode}
            busy={mutating}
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
            const hasLoadedOrgPosts = Object.prototype.hasOwnProperty.call(
              orgAnnouncementsByOrgId,
              selectedOrg.id
            );
            const canFetchOrgPosts =
              Boolean(deptOrgClient) || isSupabaseConfigured();
            const isLoadingOrgPosts =
              orgPostsLoading ||
              (!hasLoadedOrgPosts && canFetchOrgPosts && orgPostsError === null);
            return (
              <OrgDetailView
                organization={selectedOrg}
                allOrganizations={organizations}
                memberships={memberships}
                announcements={orgAnnouncementsByOrgId[selectedOrg.id] ?? []}
                actor={actor}
                panel={route.view.panel}
                busy={mutating}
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
              />
            );
          }
        }

        return (
          <OrgDirectoryView
            organizations={organizations}
            memberships={memberships}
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
  const refreshDisabled = loading || refreshing || mutating;

  return (
    <View
      style={[styles.screen, isScannerDarkMode && styles.screenDark]}
      testID="myccs-hub-screen"
    >
      <StatusBar style={isScannerDarkMode ? 'light' : 'dark'} />
      {route.tab !== 'identity' ? (
        <View style={[styles.topBar, isScannerDarkMode && styles.topBarDark]}>
          <View style={styles.brandRow}>
            <CcsCrestMark size={34} />
            <View>
              <Text
                style={[
                  styles.brandTitle,
                  isScannerDarkMode && styles.brandTitleDark,
                ]}
              >
                MyCCS
              </Text>
              <Text
                style={[
                  styles.sectionSubtitle,
                  isScannerDarkMode && styles.sectionSubtitleDark,
                ]}
              >
                {getHeaderTitle(route)}
              </Text>
            </View>
          </View>
          <AnimatedPressable
            style={({ pressed }) => [
              styles.refreshButton,
              isScannerDarkMode && styles.refreshButtonDark,
              pressed && styles.buttonPressed,
              refreshDisabled && styles.buttonDisabled,
            ]}
            onPress={() => void refreshHub()}
            disabled={refreshDisabled}
            accessibilityRole="button"
            accessibilityState={{ disabled: refreshDisabled }}
            testID="hub-refresh-button"
          >
            <View style={styles.refreshInner}>
              <RefreshIcon
                size={15}
                color={
                  isScannerDarkMode
                    ? CCS_CREST_COLORS.darkInk
                    : CCS_CREST_COLORS.crestNavy
                }
              />
              <Text
                style={[
                  styles.refreshButtonText,
                  isScannerDarkMode && styles.refreshButtonTextDark,
                ]}
              >
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </Text>
            </View>
          </AnimatedPressable>
        </View>
      ) : null}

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

      <FadeSlideView key={route.tab} style={styles.body}>
        {renderBody()}
      </FadeSlideView>

      <View
        style={[styles.bottomNav, isScannerDarkMode && styles.bottomNavDark]}
        accessibilityRole="tablist"
        testID="hub-bottom-nav"
      >
        {TAB_ITEMS.map((item) => {
          const isActive = route.tab === item.id;
          const unreadSuffix =
            item.id === 'keys' && unreadAlertsCount > 0
              ? `, ${unreadAlertsCount} unread alerts`
              : '';
          const iconColor = isActive
            ? isScannerDarkMode
              ? CCS_CREST_COLORS.scannerBeam
              : CCS_CREST_COLORS.circuitBlue
            : isScannerDarkMode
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
                  styles.activeBar,
                  isActive
                    ? isScannerDarkMode
                      ? styles.activeBarVisibleDark
                      : styles.activeBarVisible
                    : styles.activeBarHidden,
                ]}
              />
              <View style={styles.tabIconWrap}>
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
                  isScannerDarkMode && styles.tabLabelDark,
                  isActive &&
                    (isScannerDarkMode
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
    paddingTop: CCS_CREST_SAFE_AREA.top,
  },
  screenDark: {
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
  },
  topBar: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderBottomWidth: 1,
    borderBottomColor: CCS_CREST_COLORS.crestRule,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingVertical: CCS_CREST_SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBarDark: {
    backgroundColor: CCS_CREST_COLORS.auditoriumNavy,
    borderBottomColor: CCS_CREST_COLORS.auditoriumBorder,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  brandTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  brandTitleDark: {
    color: CCS_CREST_COLORS.darkInk,
  },
  sectionSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  sectionSubtitleDark: {
    color: CCS_CREST_COLORS.darkInkMuted,
  },
  refreshButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.md,
    justifyContent: 'center',
  },
  refreshInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  refreshButtonDark: {
    backgroundColor: CCS_CREST_COLORS.auditoriumElevated,
    borderColor: CCS_CREST_COLORS.auditoriumBorder,
  },
  refreshButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  refreshButtonTextDark: {
    color: CCS_CREST_COLORS.darkInk,
  },
  buttonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderBottomWidth: 1,
    borderBottomColor: CCS_CREST_COLORS.absentCrimson,
    paddingHorizontal: CCS_CREST_SPACING.xl,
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
    paddingHorizontal: 4,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom + 6,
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
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingTop: 4,
    paddingBottom: 2,
  },
  tabButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  activeBar: {
    width: 24,
    height: 3,
    borderRadius: CCS_CREST_RADII.pill,
    marginBottom: 2,
  },
  activeBarVisible: {
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
  },
  activeBarVisibleDark: {
    backgroundColor: CCS_CREST_COLORS.scannerBeam,
  },
  activeBarHidden: {
    backgroundColor: 'transparent',
  },
  tabIconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 10.5,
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
    top: -4,
    right: -10,
    backgroundColor: CCS_CREST_COLORS.laurelGold,
    borderRadius: CCS_CREST_RADII.pill,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabUnreadBadgeText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontSize: 9.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
