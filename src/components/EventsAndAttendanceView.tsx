import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  canManageOrganization,
  type Organization,
  type RbacActor,
} from '../../shared/core-schema';
import {
  canManageEvent,
  canScanEventAttendance,
  EventCreateInputSchema,
  EventUpdateInputSchema,
  OnlineMeetingUrlSchema,
  type AttendanceRecord,
  type EventCreateInput,
  type EventModality,
  type EventStatus,
  type EventUpdateInput,
  type VisibleEvent,
} from '../../shared/events';
import type { CompressImageResponse } from '../../shared/media-upload';
import {
  BackIcon,
  ChevronIcon,
  EventsIcon,
  PlusIcon,
  ScanIcon,
} from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
} from '../theme/ccsCrest';

export type EventsViewRoute =
  | { kind: 'list' }
  | { kind: 'detail'; eventId: string }
  | { kind: 'create' }
  | { kind: 'edit'; eventId: string }
  | { kind: 'scanner'; eventId: string };

export interface EventsAndAttendanceViewProps {
  view:
    | { kind: 'list' }
    | { kind: 'detail'; eventId: string }
    | { kind: 'create' }
    | { kind: 'edit'; eventId: string };
  events: readonly VisibleEvent[];
  organizations: readonly Organization[];
  actor: RbacActor;
  loading: boolean;
  mutating: boolean;
  errorMessage: string | null;
  actionMessage: string | null;
  attendanceRecords: readonly AttendanceRecord[];
  attendanceLoading: boolean;
  onNavigate: (view: EventsViewRoute) => void;
  onRegisterEvent: (eventId: string) => Promise<void> | void;
  onCancelRegistration: (eventId: string) => Promise<void> | void;
  onCreateEvent: (
    input: EventCreateInput
  ) => Promise<boolean> | Promise<void> | void;
  onUpdateEvent: (
    eventId: string,
    input: EventUpdateInput
  ) => Promise<boolean> | Promise<void> | void;
  onUploadFlyer?: (
    organizationId: string,
    localUri: string
  ) => Promise<CompressImageResponse>;
  onRetryMeetingUrl?: (eventId: string) => Promise<void> | void;
  scannerStorageAvailable?: boolean;
  detailPendingCount?: number;
  onFinalizeAutoCheckout: (eventId: string) => Promise<void> | void;
}

type ModalityFilter = 'all' | EventModality;

const MODALITY_FILTERS: ReadonlyArray<{ id: ModalityFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'onsite', label: 'Onsite' },
  { id: 'online', label: 'Online' },
];

const EVENT_STATUSES: ReadonlyArray<EventStatus> = [
  'draft',
  'published',
  'ongoing',
  'completed',
  'archived',
];

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const STRICT_INT_REGEX = /^\d+$/;

function formatManilaDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return iso;
  }
  const shifted = new Date(ms + MANILA_OFFSET_MS).toISOString();
  return `${shifted.slice(0, 10)} ${shifted.slice(11, 16)} PHT`;
}

function parseStrictIntField(raw: string, label: string): number {
  const trimmed = raw.trim();
  if (!STRICT_INT_REGEX.test(trimmed)) {
    throw new Error(`${label} must be a whole number.`);
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} is out of range.`);
  }
  return value;
}

function parseOptionalCapacity(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return parseStrictIntField(trimmed, 'Capacity');
}

function getOrgName(
  organizations: readonly Organization[],
  organizationId: string
): string {
  return (
    organizations.find((org) => org.id === organizationId)?.name ??
    'CCS Organization'
  );
}

function resolveManageableOrganizations(
  organizations: readonly Organization[],
  actor: RbacActor
): Organization[] {
  return organizations.filter(
    (org) => org.deleted_at === null && canManageOrganization(actor, org)
  );
}

function getCapacityLabel(event: VisibleEvent): string {
  return event.capacity !== null
    ? `${event.registration_count} / ${event.capacity} registered`
    : `${event.registration_count} registered`;
}

function getStatusBadgeStyle(status: EventStatus) {
  switch (status) {
    case 'published':
    case 'ongoing':
      return {
        badge: styles.emeraldBadge,
        text: styles.emeraldBadgeText,
      };
    case 'draft':
      return {
        badge: styles.goldBadge,
        text: styles.goldBadgeText,
      };
    case 'completed':
    case 'archived':
      return {
        badge: styles.mutedBadge,
        text: styles.mutedBadgeText,
      };
  }
}

interface EventFormViewProps {
  mode: 'create' | 'edit';
  initialEvent: VisibleEvent | null;
  manageableOrgs: readonly Organization[];
  actor: RbacActor;
  mutating: boolean;
  serverError: string | null;
  onCancel: () => void;
  onCreateEvent: (
    input: EventCreateInput
  ) => Promise<boolean> | Promise<void> | void;
  onUpdateEvent: (
    eventId: string,
    input: EventUpdateInput
  ) => Promise<boolean> | Promise<void> | void;
  onUploadFlyer?: (
    organizationId: string,
    localUri: string
  ) => Promise<CompressImageResponse>;
}

function EventFormView({
  mode,
  initialEvent,
  manageableOrgs,
  actor,
  mutating,
  serverError,
  onCancel,
  onCreateEvent,
  onUpdateEvent,
  onUploadFlyer,
}: EventFormViewProps) {
  const fallbackOrgId =
    initialEvent?.organization_id ??
    manageableOrgs[0]?.id ??
    actor.memberships.find(
      (m) => m.role === 'officer' && m.status === 'approved'
    )?.organization_id ??
    '';

  const [organizationId, setOrganizationId] = useState(fallbackOrgId);
  const [title, setTitle] = useState(initialEvent?.title ?? '');
  const [description, setDescription] = useState(
    initialEvent?.description ?? ''
  );
  const [modality, setModality] = useState<EventModality>(
    initialEvent?.modality ?? 'onsite'
  );
  const [status, setStatus] = useState<EventStatus>(
    initialEvent?.status ?? 'published'
  );
  const [startsAt, setStartsAt] = useState(
    initialEvent?.starts_at ?? '2026-12-10T09:00:00+08:00'
  );
  const [endsAt, setEndsAt] = useState(
    initialEvent?.ends_at ?? '2026-12-10T12:00:00+08:00'
  );
  const [capacity, setCapacity] = useState(
    initialEvent?.capacity !== null && initialEvent?.capacity !== undefined
      ? String(initialEvent.capacity)
      : ''
  );
  const [meetingUrl, setMeetingUrl] = useState(
    initialEvent?.meeting_url ?? ''
  );
  const [onTimeGraceMins, setOnTimeGraceMins] = useState(
    String(initialEvent?.on_time_grace_mins ?? 15)
  );
  const [lateWindowMins, setLateWindowMins] = useState(
    String(initialEvent?.late_window_mins ?? 30)
  );
  const [cooldownSecs, setCooldownSecs] = useState(
    String(initialEvent?.cooldown_secs ?? 300)
  );
  const [autoCheckoutMins, setAutoCheckoutMins] = useState(
    String(initialEvent?.auto_checkout_mins ?? 120)
  );
  const [flyerLocalUri, setFlyerLocalUri] = useState('');
  const [flyerUrl, setFlyerUrl] = useState<string | null>(
    initialEvent?.flyer_url ?? null
  );
  const [flyerStatus, setFlyerStatus] = useState<string | null>(null);
  const [uploadingFlyer, setUploadingFlyer] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const organizationIdRef = useRef(organizationId);

  useEffect(() => {
    if (initialEvent?.organization_id) {
      organizationIdRef.current = initialEvent.organization_id;
      setOrganizationId(initialEvent.organization_id);
    }
  }, [initialEvent?.organization_id]);

  const handleSelectOrganization = (nextOrgId: string) => {
    if (nextOrgId === organizationId) {
      return;
    }
    organizationIdRef.current = nextOrgId;
    setOrganizationId(nextOrgId);
    setFlyerUrl(null);
    setFlyerStatus(null);
  };

  const handleUploadFlyerPress = async () => {
    if (!onUploadFlyer) {
      return;
    }
    const trimmedUri = flyerLocalUri.trim();
    if (trimmedUri.length === 0) {
      setValidationError('Enter a local flyer URI before uploading.');
      return;
    }
    if (!organizationId) {
      setValidationError('Select a host organization first.');
      return;
    }

    const targetOrgId = organizationId;
    setValidationError(null);
    setFlyerStatus(null);
    setUploadingFlyer(true);
    try {
      const uploaded = await onUploadFlyer(targetOrgId, trimmedUri);
      if (organizationIdRef.current === targetOrgId) {
        setFlyerUrl(uploaded.publicUrl);
        setFlyerStatus('Flyer uploaded.');
      }
    } catch (err) {
      if (organizationIdRef.current === targetOrgId) {
        setValidationError(
          err instanceof Error ? err.message : 'Failed to upload flyer.'
        );
      }
    } finally {
      setUploadingFlyer(false);
    }
  };

  const handleSubmit = async () => {
    setValidationError(null);

    try {
      const parsedCapacity = parseOptionalCapacity(capacity);
      const onsiteRules =
        modality === 'onsite'
          ? {
              on_time_grace_mins: parseStrictIntField(
                onTimeGraceMins,
                'On-time grace minutes'
              ),
              late_window_mins: parseStrictIntField(
                lateWindowMins,
                'Late window minutes'
              ),
              cooldown_secs: parseStrictIntField(
                cooldownSecs,
                'Cooldown seconds'
              ),
              auto_checkout_mins: parseStrictIntField(
                autoCheckoutMins,
                'Auto-checkout minutes'
              ),
            }
          : {};

      let normalizedMeetingUrl: string | null = null;
      if (modality === 'online') {
        const parsedMeeting = OnlineMeetingUrlSchema.safeParse(meetingUrl);
        if (!parsedMeeting.success) {
          setValidationError(
            parsedMeeting.error.issues[0]?.message ??
              'Online meeting URL must be a valid Zoom, Google Meet, or MS Teams HTTPS link.'
          );
          return;
        }
        normalizedMeetingUrl = parsedMeeting.data;
      }

      if (mode === 'create') {
        const parsed = EventCreateInputSchema.safeParse({
          organization_id: organizationId,
          title,
          description,
          flyer_url: flyerUrl,
          modality,
          meeting_url: normalizedMeetingUrl,
          capacity: parsedCapacity,
          starts_at: startsAt.trim(),
          ends_at: endsAt.trim(),
          ...onsiteRules,
          status,
        });

        if (!parsed.success) {
          setValidationError(
            parsed.error.issues[0]?.message ?? 'Invalid event fields.'
          );
          return;
        }

        await onCreateEvent(parsed.data);
        return;
      }

      if (!initialEvent) {
        return;
      }

      const parsedUpdate = EventUpdateInputSchema.safeParse({
        title,
        description,
        flyer_url: flyerUrl,
        modality,
        meeting_url: normalizedMeetingUrl,
        capacity: parsedCapacity,
        starts_at: startsAt.trim(),
        ends_at: endsAt.trim(),
        ...onsiteRules,
        status,
      });

      if (!parsedUpdate.success) {
        setValidationError(
          parsedUpdate.error.issues[0]?.message ?? 'Invalid event update.'
        );
        return;
      }

      await onUpdateEvent(initialEvent.id, parsedUpdate.data);
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Invalid event form input.'
      );
    }
  };

  const displayError = validationError ?? serverError;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      testID="event-form-view"
    >
      <View style={styles.headerRow}>
        <Pressable
          style={styles.secondaryButton}
          onPress={onCancel}
          disabled={mutating || uploadingFlyer}
          testID="event-form-cancel-button"
        >
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>
        <Text style={styles.sectionTitle}>
          {mode === 'create' ? 'New Event' : 'Edit Event'}
        </Text>
      </View>

      {displayError ? (
        <View style={styles.errorBanner} testID="event-form-error">
          <Text style={styles.errorBannerText}>{displayError}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        {mode === 'create' && manageableOrgs.length > 0 ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Host Organization</Text>
            <View style={styles.pillRow}>
              {manageableOrgs.map((org) => {
                const selected = organizationId === org.id;
                return (
                  <Pressable
                    key={org.id}
                    style={[
                      styles.pill,
                      selected && styles.pillActive,
                      (mutating || uploadingFlyer) && styles.buttonDisabled,
                    ]}
                    disabled={mutating || uploadingFlyer}
                    onPress={() => handleSelectOrganization(org.id)}
                    testID={`event-form-org-${org.id}`}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        selected && styles.pillTextActive,
                      ]}
                    >
                      {org.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Title</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="CCS General Assembly"
            placeholderTextColor={CCS_CREST_COLORS.inkMuted}
            testID="event-form-title-input"
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Description</Text>
          <TextInput
            style={[styles.input, styles.multilineInput]}
            value={description}
            onChangeText={setDescription}
            placeholder="Agenda, venue, or joining notes"
            placeholderTextColor={CCS_CREST_COLORS.inkMuted}
            multiline
            testID="event-form-description-input"
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Modality</Text>
          <View style={styles.pillRow}>
            {(['onsite', 'online'] as const).map((option) => {
              const selected = modality === option;
              return (
                <Pressable
                  key={option}
                  style={[styles.pill, selected && styles.pillActive]}
                  onPress={() => setModality(option)}
                  testID={`event-form-modality-${option}`}
                >
                  <Text
                    style={[
                      styles.pillText,
                      selected && styles.pillTextActive,
                    ]}
                  >
                    {option === 'onsite' ? 'Onsite' : 'Online'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Status</Text>
          <View style={styles.pillRow}>
            {EVENT_STATUSES.map((option) => {
              const selected = status === option;
              return (
                <Pressable
                  key={option}
                  style={[styles.pill, selected && styles.pillActive]}
                  onPress={() => setStatus(option)}
                  testID={`event-form-status-${option}`}
                >
                  <Text
                    style={[
                      styles.pillText,
                      selected && styles.pillTextActive,
                    ]}
                  >
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Starts At (ISO +08:00)</Text>
          <TextInput
            style={styles.input}
            value={startsAt}
            onChangeText={setStartsAt}
            autoCapitalize="none"
            testID="event-form-starts-input"
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Ends At (ISO +08:00)</Text>
          <TextInput
            style={styles.input}
            value={endsAt}
            onChangeText={setEndsAt}
            autoCapitalize="none"
            testID="event-form-ends-input"
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Capacity (optional)</Text>
          <TextInput
            style={styles.input}
            value={capacity}
            onChangeText={setCapacity}
            keyboardType="number-pad"
            placeholder="Leave blank for unlimited"
            placeholderTextColor={CCS_CREST_COLORS.inkMuted}
            testID="event-form-capacity-input"
          />
        </View>

        {modality === 'online' ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              Meeting URL (Zoom, Google Meet, or MS Teams)
            </Text>
            <TextInput
              style={styles.input}
              value={meetingUrl}
              onChangeText={setMeetingUrl}
              autoCapitalize="none"
              placeholder="https://meet.google.com/abc-defg-hij"
              placeholderTextColor={CCS_CREST_COLORS.inkMuted}
              testID="event-form-meeting-url-input"
            />
          </View>
        ) : (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Onsite Attendance Rules</Text>
            <View style={styles.gridRow}>
              <View style={styles.gridCol}>
                <Text style={styles.subLabel}>Grace (min)</Text>
                <TextInput
                  style={styles.input}
                  value={onTimeGraceMins}
                  onChangeText={setOnTimeGraceMins}
                  keyboardType="number-pad"
                  testID="event-form-grace-input"
                />
              </View>
              <View style={styles.gridCol}>
                <Text style={styles.subLabel}>Late (min)</Text>
                <TextInput
                  style={styles.input}
                  value={lateWindowMins}
                  onChangeText={setLateWindowMins}
                  keyboardType="number-pad"
                  testID="event-form-late-input"
                />
              </View>
            </View>
            <View style={styles.gridRow}>
              <View style={styles.gridCol}>
                <Text style={styles.subLabel}>Cooldown (sec)</Text>
                <TextInput
                  style={styles.input}
                  value={cooldownSecs}
                  onChangeText={setCooldownSecs}
                  keyboardType="number-pad"
                  testID="event-form-cooldown-input"
                />
              </View>
              <View style={styles.gridCol}>
                <Text style={styles.subLabel}>Auto-checkout (min)</Text>
                <TextInput
                  style={styles.input}
                  value={autoCheckoutMins}
                  onChangeText={setAutoCheckoutMins}
                  keyboardType="number-pad"
                  testID="event-form-autocheckout-input"
                />
              </View>
            </View>
          </View>
        )}

        {onUploadFlyer ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Event Flyer (optional)</Text>
            <TextInput
              style={styles.input}
              value={flyerLocalUri}
              onChangeText={setFlyerLocalUri}
              autoCapitalize="none"
              placeholder="file:///path/to/flyer.jpg"
              placeholderTextColor={CCS_CREST_COLORS.inkMuted}
              testID="event-form-flyer-uri-input"
            />
            <View style={styles.inlineRow}>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => void handleUploadFlyerPress()}
                disabled={mutating || uploadingFlyer}
                testID="event-form-upload-flyer-button"
              >
                <Text style={styles.secondaryButtonText}>
                  {uploadingFlyer ? 'Uploading...' : 'Upload Flyer'}
                </Text>
              </Pressable>
              {flyerStatus ? (
                <Text style={styles.successInlineText}>{flyerStatus}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        <Pressable
          style={[
            styles.primaryButton,
            (mutating || uploadingFlyer) && styles.buttonDisabled,
          ]}
          onPress={() => void handleSubmit()}
          disabled={mutating || uploadingFlyer}
          testID="event-form-submit-button"
        >
          <Text style={styles.primaryButtonText}>
            {mutating
              ? 'Saving...'
              : mode === 'create'
                ? 'Save Event'
                : 'Save Changes'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

export function EventsAndAttendanceView({
  view,
  events,
  organizations,
  actor,
  loading,
  mutating,
  errorMessage,
  actionMessage,
  attendanceRecords,
  attendanceLoading,
  onNavigate,
  onRegisterEvent,
  onCancelRegistration,
  onCreateEvent,
  onUpdateEvent,
  onUploadFlyer,
  onRetryMeetingUrl,
  scannerStorageAvailable = true,
  detailPendingCount = 0,
  onFinalizeAutoCheckout,
}: EventsAndAttendanceViewProps) {
  const [modalityFilter, setModalityFilter] = useState<ModalityFilter>('all');
  const [linkError, setLinkError] = useState<string | null>(null);

  const manageableOrgs = useMemo(
    () => resolveManageableOrganizations(organizations, actor),
    [actor, organizations]
  );

  const canCreateEvents =
    manageableOrgs.length > 0 ||
    (organizations.length === 0 &&
      (actor.role === 'admin' ||
        actor.memberships.some(
          (m) => m.role === 'officer' && m.status === 'approved'
        )));

  const filteredEvents = useMemo(() => {
    if (modalityFilter === 'all') {
      return events;
    }
    return events.filter((event) => event.modality === modalityFilter);
  }, [events, modalityFilter]);

  if (view.kind === 'create') {
    return (
      <EventFormView
        key="create"
        mode="create"
        initialEvent={null}
        manageableOrgs={manageableOrgs}
        actor={actor}
        mutating={mutating}
        serverError={errorMessage}
        onCancel={() => onNavigate({ kind: 'list' })}
        onCreateEvent={onCreateEvent}
        onUpdateEvent={onUpdateEvent}
        onUploadFlyer={onUploadFlyer}
      />
    );
  }

  if (view.kind === 'edit') {
    const targetEvent =
      events.find((event) => event.id === view.eventId) ?? null;
    if (!targetEvent) {
      return (
        <View style={styles.content} testID="event-not-found">
          <Pressable
            style={styles.secondaryButton}
            onPress={() => onNavigate({ kind: 'list' })}
            testID="event-form-cancel-button"
          >
            <Text style={styles.secondaryButtonText}>Back to Events</Text>
          </Pressable>
          <Text style={styles.emptyTitle}>Event not found.</Text>
        </View>
      );
    }

    return (
      <EventFormView
        key={`edit-${targetEvent.id}`}
        mode="edit"
        initialEvent={targetEvent}
        manageableOrgs={manageableOrgs}
        actor={actor}
        mutating={mutating}
        serverError={errorMessage}
        onCancel={() =>
          onNavigate({ kind: 'detail', eventId: targetEvent.id })
        }
        onCreateEvent={onCreateEvent}
        onUpdateEvent={onUpdateEvent}
        onUploadFlyer={onUploadFlyer}
      />
    );
  }

  if (view.kind === 'detail') {
    const event = events.find((item) => item.id === view.eventId) ?? null;
    if (!event) {
      return (
        <View style={styles.content} testID="event-detail-missing">
          <Pressable
            style={styles.secondaryButton}
            onPress={() => onNavigate({ kind: 'list' })}
            testID="event-detail-back-button"
          >
            <Text style={styles.secondaryButtonText}>Back to Events</Text>
          </Pressable>
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>Event not found</Text>
            <Text style={styles.mutedText}>
              This event may have been removed or is not visible to your account.
            </Text>
          </View>
        </View>
      );
    }

    const canManage = canManageEvent(actor, event, 'update');
    const canScan = canScanEventAttendance(actor, event);
    const canOpenSyncOnly =
      canManage &&
      event.modality === 'onsite' &&
      event.status === 'completed' &&
      !canScan &&
      detailPendingCount > 0;
    const isFull =
      event.capacity !== null && event.registration_count >= event.capacity;
    const isOpen = event.status === 'published' || event.status === 'ongoing';
    const statusBadge = getStatusBadgeStyle(event.status);

    const handleJoinMeeting = async () => {
      if (!event.meeting_url) {
        return;
      }
      setLinkError(null);
      try {
        await Linking.openURL(event.meeting_url);
      } catch (err) {
        setLinkError(
          err instanceof Error
            ? err.message
            : 'Unable to open online meeting link.'
        );
      }
    };

    return (
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        testID="event-detail-view"
      >
        <View style={styles.innerColumn}>
        <View style={styles.headerRow}>
          <AnimatedPressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.pressed,
            ]}
            onPress={() => onNavigate({ kind: 'list' })}
            accessibilityRole="button"
            testID="event-detail-back-button"
          >
            <View style={styles.buttonInlineRow}>
              <BackIcon size={15} color={CCS_CREST_COLORS.crestNavy} />
              <Text style={styles.secondaryButtonText}>Back</Text>
            </View>
          </AnimatedPressable>
        </View>

        {errorMessage || linkError ? (
          <View
            style={styles.errorBanner}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="events-error-banner"
          >
            <Text style={styles.errorBannerText}>
              {errorMessage ?? linkError}
            </Text>
          </View>
        ) : null}

        {actionMessage ? (
          <View
            style={styles.successBanner}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="events-action-banner"
          >
            <Text style={styles.successBannerText}>{actionMessage}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={styles.badgeRow}>
            <View style={styles.circuitBadge}>
              <Text style={styles.circuitBadgeText}>
                {event.modality === 'online' ? 'Online' : 'Onsite'}
              </Text>
            </View>
            <View style={[styles.statusBadge, statusBadge.badge]}>
              <Text style={[styles.statusBadgeText, statusBadge.text]}>
                {event.status}
              </Text>
            </View>
            {event.is_registered ? (
              <View
                style={styles.emeraldBadge}
                testID={`event-registered-badge-${event.id}`}
              >
                <Text style={styles.emeraldBadgeText}>Registered</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.detailTitle}>{event.title}</Text>
          <Text style={styles.metaText}>
            {getOrgName(organizations, event.organization_id)}
          </Text>
          {event.description.trim().length > 0 ? (
            <Text style={styles.bodyText}>{event.description}</Text>
          ) : null}

          <View style={styles.metaWell}>
            <Text style={styles.metaLine}>
              {`Starts: ${formatManilaDateTime(event.starts_at)}`}
            </Text>
            <Text style={styles.metaLine}>
              {`Ends: ${formatManilaDateTime(event.ends_at)}`}
            </Text>
            <Text style={styles.metaLine}>{getCapacityLabel(event)}</Text>
          </View>

          {event.modality === 'online' ? (
            <View style={styles.infoBox} testID="event-online-section">
              <Text style={styles.sectionHeading}>Online Meeting</Text>
              {event.meeting_url ? (
                <>
                  <Text style={styles.meetingUrlText} testID="event-meeting-url">
                    {event.meeting_url}
                  </Text>
                  <Pressable
                    style={styles.primaryButton}
                    onPress={() => void handleJoinMeeting()}
                    testID="event-join-meeting-button"
                  >
                    <Text style={styles.primaryButtonText}>
                      Join Online Meeting
                    </Text>
                  </Pressable>
                </>
              ) : event.is_registered ? (
                <>
                  <Text
                    style={styles.mutedText}
                    testID="event-meeting-locked-message"
                  >
                    Meeting link is unavailable right now.
                  </Text>
                  {onRetryMeetingUrl ? (
                    <Pressable
                      style={[
                        styles.secondaryButton,
                        mutating && styles.buttonDisabled,
                      ]}
                      onPress={() => void onRetryMeetingUrl(event.id)}
                      disabled={mutating}
                      testID="retry-meeting-url-button"
                    >
                      <Text style={styles.secondaryButtonText}>
                        {mutating ? 'Loading...' : 'Retry Meeting Link'}
                      </Text>
                    </Pressable>
                  ) : null}
                </>
              ) : (
                <Text
                  style={styles.mutedText}
                  testID="event-meeting-locked-message"
                >
                  Register for this event to unlock the validated meeting link.
                </Text>
              )}
            </View>
          ) : (
            <View style={styles.infoBox} testID="event-onsite-section">
              <Text style={styles.sectionHeading}>Onsite Attendance Rules</Text>
              <Text style={styles.metaLine}>
                {`On-time grace: ${event.on_time_grace_mins} min | Late window: ${event.late_window_mins} min`}
              </Text>
              <Text style={styles.metaLine}>
                {`Cooldown: ${event.cooldown_secs} s | Auto-checkout: ${event.auto_checkout_mins} min`}
              </Text>
            </View>
          )}

          <View style={styles.actionsColumn}>
            {event.is_registered ? (
              <Pressable
                style={[
                  styles.secondaryButton,
                  mutating && styles.buttonDisabled,
                ]}
                onPress={() => void onCancelRegistration(event.id)}
                disabled={mutating}
                testID="event-cancel-registration-button"
              >
                <Text style={styles.secondaryButtonText}>
                  {mutating ? 'Updating...' : 'Cancel Registration'}
                </Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  style={[
                    styles.primaryButton,
                    (mutating || isFull || !isOpen) && styles.buttonDisabled,
                  ]}
                  onPress={() => void onRegisterEvent(event.id)}
                  disabled={mutating || isFull || !isOpen}
                  testID="event-register-button"
                >
                  <Text style={styles.primaryButtonText}>
                    {mutating ? 'Registering...' : 'Register'}
                  </Text>
                </Pressable>
                {isFull ? (
                  <Text style={styles.warningText} testID="event-full-notice">
                    Event is at full capacity.
                  </Text>
                ) : !isOpen ? (
                  <Text style={styles.mutedText}>
                    Registration is closed for this event.
                  </Text>
                ) : null}
              </>
            )}

            {canManage ? (
              <Pressable
                style={styles.secondaryButton}
                onPress={() =>
                  onNavigate({ kind: 'edit', eventId: event.id })
                }
                disabled={mutating}
                testID="event-edit-button"
              >
                <Text style={styles.secondaryButtonText}>Edit Event</Text>
              </Pressable>
            ) : null}

            {canScan || canOpenSyncOnly ? (
              scannerStorageAvailable ? (
                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.primaryButtonPressed,
                  ]}
                  onPress={() =>
                    onNavigate({ kind: 'scanner', eventId: event.id })
                  }
                  accessibilityRole="button"
                  testID={
                    canScan
                      ? 'event-open-scanner-button'
                      : 'event-open-sync-only-button'
                  }
                >
                  <View style={styles.buttonInlineRow}>
                    <ScanIcon size={16} color={CCS_CREST_COLORS.paperWhite} />
                    <Text style={styles.primaryButtonText}>
                      {canScan
                        ? 'Open Offline QR Scanner'
                        : `Sync Pending Scans (${detailPendingCount})`}
                    </Text>
                  </View>
                </AnimatedPressable>
              ) : (
                <Text
                  style={styles.mutedText}
                  testID="scanner-storage-unavailable-note"
                >
                  Offline QR scanner is unavailable until local SQLite storage is configured.
                </Text>
              )
            ) : null}

            {canManage && event.modality === 'onsite' ? (
              <Pressable
                style={[
                  styles.secondaryButton,
                  mutating && styles.buttonDisabled,
                ]}
                onPress={() => void onFinalizeAutoCheckout(event.id)}
                disabled={mutating}
                testID="event-auto-checkout-button"
              >
                <Text style={styles.secondaryButtonText}>
                  Run Auto-Checkout
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {event.modality === 'onsite' || attendanceRecords.length > 0 ? (
          <View style={styles.card} testID="event-attendance-list">
            <Text style={styles.sectionHeading}>Attendance Summary</Text>
            {attendanceLoading ? (
              <Text style={styles.mutedText}>Loading attendance...</Text>
            ) : attendanceRecords.length === 0 ? (
              <Text style={styles.mutedText}>No attendance records yet.</Text>
            ) : (
              attendanceRecords.map((record, idx) => (
                <View
                  key={record.id}
                  style={[styles.recordRow, idx > 0 && styles.rowRule]}
                  testID={`attendance-record-${record.id}`}
                >
                  <View style={styles.recordHeader}>
                    <Text style={styles.recordStatus}>
                      {record.status.toUpperCase()}
                    </Text>
                    <Text style={styles.metaText}>
                      {record.checkout_source
                        ? `Checkout: ${record.checkout_source}`
                        : 'Open check-in'}
                    </Text>
                  </View>
                  <Text style={styles.metaLine}>
                    {`In: ${formatManilaDateTime(record.checked_in_at)}`}
                  </Text>
                  {record.checked_out_at ? (
                    <Text style={styles.metaLine}>
                      {`Out: ${formatManilaDateTime(record.checked_out_at)}`}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      testID="events-list-view"
    >
      <View style={styles.innerColumn}>
      <View style={styles.filterTabBar} accessibilityRole="tablist">
        {MODALITY_FILTERS.map((filter) => {
          const active = modalityFilter === filter.id;
          return (
            <Pressable
              key={filter.id}
              style={({ pressed }) => [
                styles.filterTab,
                active && styles.filterTabActive,
                pressed && styles.pressed,
              ]}
              onPress={() => setModalityFilter(filter.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              testID={`events-filter-${filter.id}`}
            >
              <Text
                style={[
                  styles.filterTabText,
                  active && styles.filterTabTextActive,
                ]}
              >
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {canCreateEvents ? (
        <View style={styles.toolbarRow}>
          <AnimatedPressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
            ]}
            onPress={() => onNavigate({ kind: 'create' })}
            accessibilityRole="button"
            testID="events-new-button"
          >
            <View style={styles.buttonInlineRow}>
              <PlusIcon size={15} color={CCS_CREST_COLORS.paperWhite} />
              <Text style={styles.primaryButtonText}>+ New Event</Text>
            </View>
          </AnimatedPressable>
        </View>
      ) : null}

      {errorMessage ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="events-error-banner"
        >
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      {actionMessage ? (
        <View
          style={styles.successBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="events-action-banner"
        >
          <Text style={styles.successBannerText}>{actionMessage}</Text>
        </View>
      ) : null}

      {loading && events.length === 0 ? (
        <View style={styles.card} testID="events-loading">
          <Text style={styles.mutedText}>Loading events...</Text>
        </View>
      ) : filteredEvents.length === 0 ? (
        <View style={styles.card} testID="events-empty">
          <Text style={styles.emptyTitle}>No events match this filter</Text>
          <Text style={styles.mutedText}>
            Department and student organization events will appear here when
            published.
          </Text>
        </View>
      ) : (
        <View style={styles.sheet}>
          {filteredEvents.map((event, index) => {
            const statusBadge = getStatusBadgeStyle(event.status);
            return (
              <Pressable
                key={event.id}
                style={({ pressed }) => [
                  styles.eventLedgerRow,
                  index > 0 && styles.rowRule,
                  pressed && styles.pressed,
                ]}
                onPress={() =>
                  onNavigate({ kind: 'detail', eventId: event.id })
                }
                accessibilityRole="button"
                testID={`event-card-${event.id}`}
              >
                <View style={styles.badgeRow}>
                  <View style={styles.circuitBadge}>
                    <Text style={styles.circuitBadgeText}>
                      {event.modality === 'online' ? 'Online' : 'Onsite'}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, statusBadge.badge]}>
                    <Text style={[styles.statusBadgeText, statusBadge.text]}>
                      {event.status}
                    </Text>
                  </View>
                  {event.is_registered ? (
                    <View
                      style={styles.emeraldBadge}
                      testID={`event-registered-badge-${event.id}`}
                    >
                      <Text style={styles.emeraldBadgeText}>Registered</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.eventTitleRow}>
                  <Text style={styles.cardTitle}>{event.title}</Text>
                  <ChevronIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
                </View>
                <Text style={styles.metaText}>
                  {getOrgName(organizations, event.organization_id)}
                </Text>
                <View style={styles.metaIconRow}>
                  <EventsIcon size={13} color={CCS_CREST_COLORS.inkMuted} />
                  <Text style={styles.metaLine}>
                    {formatManilaDateTime(event.starts_at)}
                  </Text>
                </View>
                <Text style={styles.metaLine}>{getCapacityLabel(event)}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: CCS_CREST_SPACING.xl,
    paddingBottom: CCS_CREST_SPACING.xxl,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  sheet: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingHorizontal: CCS_CREST_SPACING.lg,
  },
  eventLedgerRow: {
    paddingVertical: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.xs,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.circuitBlue,
  },
  buttonInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterTabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: CCS_CREST_COLORS.crestRule,
  },
  filterTab: {
    flex: 1,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  filterTabActive: {
    borderBottomColor: CCS_CREST_COLORS.circuitBlue,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  filterTabTextActive: {
    color: CCS_CREST_COLORS.crestNavy,
    fontWeight: '700',
  },
  eventTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  metaIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  pill: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.md,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillActive: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderColor: CCS_CREST_COLORS.crestNavy,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
  },
  pillTextActive: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.xs,
  },
  circuitBadge: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.circuitBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.sm,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  circuitBadgeText: {
    color: CCS_CREST_COLORS.circuitBlue,
    fontSize: 12,
    fontWeight: '600',
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.sm,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emeraldBadge: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderColor: CCS_CREST_COLORS.presentEmerald,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.sm,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  emeraldBadgeText: {
    color: CCS_CREST_COLORS.presentEmerald,
    fontSize: 12,
    fontWeight: '600',
  },
  goldBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderColor: CCS_CREST_COLORS.laurelGoldBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.sm,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  goldBadgeText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
    fontSize: 12,
    fontWeight: '600',
  },
  mutedBadge: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.sm,
    paddingHorizontal: CCS_CREST_SPACING.sm,
    paddingVertical: CCS_CREST_SPACING.xs,
  },
  mutedBadgeText: {
    color: CCS_CREST_COLORS.inkMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  detailTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  metaText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  metaWell: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.xs,
  },
  metaLine: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkSecondary,
    fontVariant: ['tabular-nums'],
  },
  infoBox: {
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.sm,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  meetingUrlText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.circuitBlue,
  },
  actionsColumn: {
    gap: CCS_CREST_SPACING.sm,
    marginTop: CCS_CREST_SPACING.xs,
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimson,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  errorBannerText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
  },
  successBanner: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderColor: CCS_CREST_COLORS.presentEmerald,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  successBannerText: {
    color: CCS_CREST_COLORS.presentEmerald,
    fontSize: 13,
    fontWeight: '600',
  },
  warningText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  mutedText: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkMuted,
    lineHeight: 19,
  },
  recordRow: {
    paddingVertical: CCS_CREST_SPACING.sm,
    gap: 2,
  },
  rowRule: {
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
  },
  recordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recordStatus: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  fieldGroup: {
    gap: CCS_CREST_SPACING.xs,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.crestNavy,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
    marginBottom: 2,
  },
  input: {
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
    fontSize: 14,
    color: CCS_CREST_COLORS.inkPrimary,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
  },
  multilineInput: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  gridRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  gridCol: {
    flex: 1,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    marginTop: CCS_CREST_SPACING.xs,
  },
  successInlineText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.presentEmerald,
  },
});
