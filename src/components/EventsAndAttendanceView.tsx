import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import DateTimePicker from '@expo/ui/community/datetime-picker';
import {
  canManageOrganization,
  type Organization,
  type RbacActor,
} from '../../shared/core-schema';
import { formatManilaDate, formatManilaDateTime } from '../../shared/dept-org';
import {
  applyEventTimeOfDay,
  defaultEventWindow,
  parseManilaWallClock,
  shiftEndWithStart,
  toManilaIso,
} from '../utils/eventTime';
import {
  canManageEvent,
  canScanEventAttendance,
  EventCreateInputSchema,
  EventUpdateInputSchema,
  MAX_EVENT_DESCRIPTION_LENGTH,
  OnlineMeetingUrlSchema,
  type AttendanceRecord,
  type EventCreateInput,
  type EventModality,
  type EventStatus,
  type EventUpdateInput,
  type VisibleEvent,
} from '../../shared/events';
import type {
  EventEvaluationMetrics,
  Form,
  FormSchemaJson,
  FormSubmission,
} from '../../shared/forms';
import type { CompressImageResponse } from '../../shared/media-upload';
import {
  BackIcon,
  ChevronIcon,
  ClockIcon,
  EventsIcon,
  OrgsIcon,
  PlusIcon,
  ScanIcon,
} from './AppIcons';
import { ConditionalFormBuilder } from './ConditionalFormBuilder';
import { ConditionalFormRenderer } from './ConditionalFormRenderer';
import { EventEvaluationMetricsPanel } from './EventEvaluationMetricsPanel';
import {
  ArchivedItemsPanel,
  EventArchiveActions,
  type EventArchiveBinding,
} from './EventArchiveControls';
import { AnimatedPressable } from './MotionPrimitives';
import { RollingCounter } from './RollingCounter';
import { TimeScrubberSheet } from './TimeScrubber';
import {
  buildRefreshControl,
  PeakSuccessBanner,
  SearchField,
  SegmentedControl,
  SkeletonCard,
} from './UiPrimitives';
import {
  type CcsCrestPalette,
  useAppPreferences,
} from '../theme/appPreferences';
import { formatUserFacingError } from '../utils/userFacingError';
import { pickSingleImageFromLibrary } from '../utils/imagePicker';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export type EventsViewRoute =
  | { kind: 'list' }
  | { kind: 'detail'; eventId: string }
  | { kind: 'create' }
  | { kind: 'edit'; eventId: string }
  | { kind: 'scanner'; eventId: string };

export interface EventEvaluationFormsBinding {
  form: Form | null;
  formResolved?: boolean;
  mySubmission: FormSubmission | null;
  metrics: EventEvaluationMetrics | null;
  loading: boolean;
  mutating: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onReload?: () => Promise<void> | void;
  errorMessage: string | null;
  actionMessage: string | null;
  fieldErrors: Record<string, string>;
  onSaveForm: (input: {
    title: string;
    schema_json: FormSchemaJson;
    is_active: boolean;
    createNew?: boolean;
  }) => Promise<boolean> | Promise<void> | void;
  onSubmitEvaluation: (
    rawAnswers: Record<string, unknown>
  ) => Promise<boolean> | Promise<void> | void;
  onRefreshMetrics: () => Promise<void> | void;
  onClearMessages: () => void;
}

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
  refreshing?: boolean;
  onRefresh?: () => void;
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
  evaluationForms?: EventEvaluationFormsBinding;
  eventArchive?: EventArchiveBinding;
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

const MONTH_ABBRS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

function getEventDateParts(iso: string): {
  month: string;
  day: string;
  time: string;
} {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return { month: 'TBD', day: '--', time: '' };
  }
  const shifted = new Date(ms + MANILA_OFFSET_MS);
  const month = MONTH_ABBRS[shifted.getUTCMonth()] ?? 'TBD';
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return { month, day, time: `${hh}:${mm} PHT` };
}

function formatManilaTime(iso: string): string {
  const wall = parseManilaWallClock(iso);
  if (!wall) {
    return '';
  }
  return `${String(wall.hours).padStart(2, '0')}:${String(
    wall.minutes
  ).padStart(2, '0')}`;
}

type EventDateField = 'starts' | 'ends';
type EventDatePart = 'date' | 'time';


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

function getStatusBadgeStyle(
  status: EventStatus,
  colors: CcsCrestPalette = CCS_CREST_COLORS
) {
  switch (status) {
    case 'published':
    case 'ongoing':
      return {
        badge: [styles.emeraldBadge, { backgroundColor: colors.presentEmeraldSoft }],
        text: [styles.emeraldBadgeText, { color: colors.presentEmerald }],
      };
    case 'draft':
      return {
        badge: [styles.goldBadge, { backgroundColor: colors.laurelGoldSoft }],
        text: [styles.goldBadgeText, { color: colors.laurelGoldInk }],
      };
    case 'completed':
    case 'archived':
      return {
        badge: [styles.mutedBadge, { backgroundColor: colors.slateWell }],
        text: [styles.mutedBadgeText, { color: colors.inkMuted }],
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
  const { colors, isDark } = useAppPreferences();
  const primaryActionBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const inputThemeStyle = {
    backgroundColor: colors.inputBg,
    borderColor: colors.crestRuleStrong,
    color: colors.inkPrimary,
  };
  const cardSurfaceStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRule,
  };
  const secondaryBtnThemeStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRuleStrong,
  };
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
  const [defaultWindow] = useState(() => defaultEventWindow(Date.now()));
  const [startsAt, setStartsAt] = useState(
    initialEvent?.starts_at ?? defaultWindow.startsAt
  );
  const [endsAt, setEndsAt] = useState(
    initialEvent?.ends_at ?? defaultWindow.endsAt
  );
  const [openPicker, setOpenPicker] = useState<{
    field: EventDateField;
    part: EventDatePart;
  } | null>(null);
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

  const togglePicker = (field: EventDateField, part: EventDatePart) => {
    setOpenPicker((prev) =>
      prev && prev.field === field && prev.part === part
        ? null
        : { field, part }
    );
  };

  const pickerValueFor = (field: EventDateField): Date => {
    const iso = field === 'starts' ? startsAt : endsAt;
    const wall =
      parseManilaWallClock(iso) ??
      parseManilaWallClock(
        field === 'starts' ? defaultWindow.startsAt : defaultWindow.endsAt
      );
    if (!wall) {
      return new Date();
    }
    return new Date(wall.year, wall.month, wall.day, 12, 0, 0);
  };

  const timeMinutesFor = (field: EventDateField): number => {
    const wall =
      parseManilaWallClock(field === 'starts' ? startsAt : endsAt) ??
      parseManilaWallClock(
        field === 'starts' ? defaultWindow.startsAt : defaultWindow.endsAt
      );
    if (!wall) return 540;
    return wall.hours * 60 + wall.minutes;
  };

  const handleTimeScrubberConfirm = (
    field: EventDateField,
    totalMinutes: number
  ) => {
    const next = applyEventTimeOfDay(field, totalMinutes, startsAt, endsAt);
    if (next) {
      setStartsAt(next.startsAt);
      setEndsAt(next.endsAt);
    }
    setOpenPicker(null);
  };

  const handlePickerChange = (
    field: EventDateField,
    part: EventDatePart,
    picked: Date
  ) => {
    const base =
      parseManilaWallClock(field === 'starts' ? startsAt : endsAt) ??
      parseManilaWallClock(
        field === 'starts' ? defaultWindow.startsAt : defaultWindow.endsAt
      );
    if (!base || Number.isNaN(picked.getTime())) {
      return;
    }
    if (part === 'time') {
      const next = applyEventTimeOfDay(
        field,
        picked.getHours() * 60 + picked.getMinutes(),
        startsAt,
        endsAt
      );
      if (next) {
        setStartsAt(next.startsAt);
        setEndsAt(next.endsAt);
      }
    } else {
      const nextIso = toManilaIso({
        ...base,
        year: picked.getFullYear(),
        month: picked.getMonth(),
        day: picked.getDate(),
      });
      if (field === 'starts') {
        // Move the end with the start so the duration (and any
        // midnight crossing) is preserved on the new date.
        setEndsAt(shiftEndWithStart(startsAt, endsAt, nextIso));
        setStartsAt(nextIso);
      } else {
        setEndsAt(nextIso);
      }
    }
    if (Platform.OS === 'android') {
      setOpenPicker(null);
    }
  };

  const handlePickFlyerPress = async () => {
    if (uploadingFlyer) {
      return;
    }
    setValidationError(null);
    try {
      const picked = await pickSingleImageFromLibrary();
      if (!picked) {
        return;
      }
      setFlyerLocalUri(picked.uri);
    } catch (err) {
      setValidationError(
        formatUserFacingError(
          err,
          'We could not open your photo library. Please try again.',
          'events-image-picker'
        )
      );
    }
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
          formatUserFacingError(
            err,
            'We could not upload that flyer. Check the file path and try again.',
            'events-flyer-upload'
          )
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
        formatUserFacingError(
          err,
          'Please review the highlighted event details and try again.',
          'events-form-submit'
        )
      );
    }
  };

  const displayError = validationError ?? serverError;

  return (
    <ScrollView
      style={{ backgroundColor: colors.crestCanvas }}
      contentContainerStyle={styles.content}
      testID="event-form-view"
    >
      <View style={styles.innerColumn}>
      <View style={styles.headerRow}>
        <Pressable
          style={[styles.secondaryButton, secondaryBtnThemeStyle]}
          onPress={onCancel}
          disabled={mutating || uploadingFlyer}
          testID="event-form-cancel-button"
        >
          <Text
            style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}
          >
            Cancel
          </Text>
        </Pressable>
        <Text style={[styles.sectionTitle, { color: colors.inkPrimary }]}>
          {mode === 'create' ? 'New Event' : 'Edit Event'}
        </Text>
      </View>

      {displayError ? (
        <View
          style={[
            styles.errorBanner,
            {
              backgroundColor: colors.absentCrimsonSoft,
              borderColor: colors.absentCrimsonBorder,
            },
          ]}
          testID="event-form-error"
        >
          <Text
            style={[styles.errorBannerText, { color: colors.absentCrimson }]}
          >
            {displayError}
          </Text>
        </View>
      ) : null}

      <View style={[styles.card, cardSurfaceStyle]}>
        {mode === 'create' && manageableOrgs.length > 0 ? (
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
              Host Organization
            </Text>
            <View style={styles.pillRow}>
              {manageableOrgs.map((org) => {
                const selected = organizationId === org.id;
                return (
                  <Pressable
                    key={org.id}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: colors.paperWhite,
                        borderColor: colors.crestRuleStrong,
                      },
                      selected && [
                        styles.pillActive,
                        {
                          backgroundColor: primaryActionBg,
                          borderColor: primaryActionBg,
                        },
                      ],
                      (mutating || uploadingFlyer) && styles.buttonDisabled,
                    ]}
                    disabled={mutating || uploadingFlyer}
                    onPress={() => handleSelectOrganization(org.id)}
                    testID={`event-form-org-${org.id}`}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        { color: colors.inkSecondary },
                        selected && [
                          styles.pillTextActive,
                          { color: primaryActionInk },
                        ],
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
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
            Title
          </Text>
          <TextInput
            style={[styles.input, inputThemeStyle]}
            value={title}
            onChangeText={setTitle}
            placeholder="CCS General Assembly"
            placeholderTextColor={colors.inkMuted}
            testID="event-form-title-input"
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
            Description
          </Text>
          <TextInput
            style={[styles.input, styles.multilineInput, inputThemeStyle]}
            value={description}
            onChangeText={setDescription}
            placeholder="Agenda, venue, or joining notes"
            placeholderTextColor={colors.inkMuted}
            multiline
            maxLength={MAX_EVENT_DESCRIPTION_LENGTH}
            testID="event-form-description-input"
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
            Modality
          </Text>
          <View style={styles.pillRow}>
            {(['onsite', 'online'] as const).map((option) => {
              const selected = modality === option;
              return (
                <Pressable
                  key={option}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: colors.paperWhite,
                      borderColor: colors.crestRuleStrong,
                    },
                    selected && [
                      styles.pillActive,
                      {
                        backgroundColor: primaryActionBg,
                        borderColor: primaryActionBg,
                      },
                    ],
                  ]}
                  onPress={() => setModality(option)}
                  testID={`event-form-modality-${option}`}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: colors.inkSecondary },
                      selected && [
                        styles.pillTextActive,
                        { color: primaryActionInk },
                      ],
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
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
            Status
          </Text>
          <View style={styles.pillRow}>
            {EVENT_STATUSES.map((option) => {
              const selected = status === option;
              return (
                <Pressable
                  key={option}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: colors.paperWhite,
                      borderColor: colors.crestRuleStrong,
                    },
                    selected && [
                      styles.pillActive,
                      {
                        backgroundColor: primaryActionBg,
                        borderColor: primaryActionBg,
                      },
                    ],
                  ]}
                  onPress={() => setStatus(option)}
                  testID={`event-form-status-${option}`}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: colors.inkSecondary },
                      selected && [
                        styles.pillTextActive,
                        { color: primaryActionInk },
                      ],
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
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
            Schedule (Philippine Time)
          </Text>
          <View style={styles.gridRow}>
            <View style={styles.gridCol}>
              <Text style={[styles.subLabel, { color: colors.inkSecondary }]}>
                Starts
              </Text>
              <Pressable
                style={[
                  styles.pickerField,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRuleStrong,
                  },
                ]}
                onPress={() => togglePicker('starts', 'date')}
                accessibilityRole="button"
                accessibilityLabel={`Set start date, currently ${formatManilaDate(
                  startsAt
                )}`}
                testID="event-form-starts-date"
              >
                <Text
                  style={[styles.pickerFieldValue, { color: colors.inkPrimary }]}
                  numberOfLines={1}
                >
                  {formatManilaDate(startsAt)}
                </Text>
                <EventsIcon size={16} color={colors.inkMuted} />
              </Pressable>
              <Pressable
                style={[
                  styles.pickerField,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRuleStrong,
                  },
                ]}
                onPress={() => togglePicker('starts', 'time')}
                accessibilityRole="button"
                accessibilityLabel={`Set start time, currently ${formatManilaTime(
                  startsAt
                )}`}
                testID="event-form-starts-time"
              >
                <ClockIcon size={16} color={colors.inkMuted} />
                <Text
                  style={[styles.pickerFieldValue, { color: colors.inkPrimary }]}
                  numberOfLines={1}
                >
                  {formatManilaTime(startsAt)}
                </Text>
              </Pressable>
            </View>

            <View style={styles.gridCol}>
              <Text style={[styles.subLabel, { color: colors.inkSecondary }]}>
                Ends
              </Text>
              <Pressable
                style={[
                  styles.pickerField,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRuleStrong,
                  },
                ]}
                onPress={() => togglePicker('ends', 'date')}
                accessibilityRole="button"
                accessibilityLabel={`Set end date, currently ${formatManilaDate(
                  endsAt
                )}`}
                testID="event-form-ends-date"
              >
                <Text
                  style={[styles.pickerFieldValue, { color: colors.inkPrimary }]}
                  numberOfLines={1}
                >
                  {formatManilaDate(endsAt)}
                </Text>
                <EventsIcon size={16} color={colors.inkMuted} />
              </Pressable>
              <Pressable
                style={[
                  styles.pickerField,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRuleStrong,
                  },
                ]}
                onPress={() => togglePicker('ends', 'time')}
                accessibilityRole="button"
                accessibilityLabel={`Set end time, currently ${formatManilaTime(
                  endsAt
                )}`}
                testID="event-form-ends-time"
              >
                <ClockIcon size={16} color={colors.inkMuted} />
                <Text
                  style={[styles.pickerFieldValue, { color: colors.inkPrimary }]}
                  numberOfLines={1}
                >
                  {formatManilaTime(endsAt)}
                </Text>
              </Pressable>
            </View>
          </View>

          {openPicker?.part === 'date' ? (
            <View style={styles.pickerPanel}>
              <DateTimePicker
                value={pickerValueFor(openPicker.field)}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                is24Hour
                accentColor={primaryActionBg}
                themeVariant={isDark ? 'dark' : 'light'}
                positiveButton={{ label: 'Set' }}
                negativeButton={{ label: 'Cancel' }}
                onValueChange={(_event, date) =>
                  handlePickerChange(openPicker.field, 'date', date)
                }
                onDismiss={() => setOpenPicker(null)}
              />
            </View>
          ) : null}

          <TimeScrubberSheet
            visible={openPicker?.part === 'time'}
            title={openPicker?.field === 'ends' ? 'End Time' : 'Start Time'}
            subtitle="Philippine Time"
            initialMinutes={timeMinutesFor(openPicker?.field ?? 'starts')}
            step={15}
            format="12h"
            onConfirm={(minutes) =>
              handleTimeScrubberConfirm(openPicker?.field ?? 'starts', minutes)
            }
            onDismiss={() => setOpenPicker(null)}
            testID="event-form-time-sheet"
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
            Capacity (optional)
          </Text>
          <TextInput
            style={[styles.input, inputThemeStyle]}
            value={capacity}
            onChangeText={(text) => setCapacity(text.replace(/\D+/g, ''))}
            keyboardType="number-pad"
            inputMode="numeric"
            placeholder="Leave blank for unlimited slots"
            placeholderTextColor={colors.inkMuted}
            accessibilityLabel="Event capacity"
            accessibilityHint="Enter a whole number of slots, or leave blank for unlimited slots"
            testID="event-form-capacity-input"
          />
        </View>

        {modality === 'online' ? (
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
              Meeting URL (Zoom, Google Meet, or MS Teams)
            </Text>
            <TextInput
              style={[styles.input, inputThemeStyle]}
              value={meetingUrl}
              onChangeText={setMeetingUrl}
              autoCapitalize="none"
              placeholder="https://meet.google.com/abc-defg-hij"
              placeholderTextColor={colors.inkMuted}
              testID="event-form-meeting-url-input"
            />
          </View>
        ) : (
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
              Onsite Attendance Rules
            </Text>
            <View style={styles.gridRow}>
              <View style={styles.gridCol}>
                <Text style={[styles.subLabel, { color: colors.inkSecondary }]}>
                  Grace (min)
                </Text>
                <RollingCounter
                  value={Number(onTimeGraceMins) || 0}
                  min={0}
                  max={720}
                  step={1}
                  fastStep={10}
                  label="Grace minutes"
                  disabled={mutating}
                  onChange={(next) => setOnTimeGraceMins(String(next))}
                  testID="event-form-grace-input"
                />
              </View>
              <View style={styles.gridCol}>
                <Text style={[styles.subLabel, { color: colors.inkSecondary }]}>
                  Late (min)
                </Text>
                <RollingCounter
                  value={Number(lateWindowMins) || 0}
                  min={0}
                  max={720}
                  step={1}
                  fastStep={10}
                  label="Late window minutes"
                  disabled={mutating}
                  onChange={(next) => setLateWindowMins(String(next))}
                  testID="event-form-late-input"
                />
              </View>
            </View>
            <View style={styles.gridRow}>
              <View style={styles.gridCol}>
                <Text style={[styles.subLabel, { color: colors.inkSecondary }]}>
                  Cooldown (sec)
                </Text>
                <RollingCounter
                  value={Number(cooldownSecs) || 1}
                  min={1}
                  max={86400}
                  step={10}
                  fastStep={60}
                  label="Cooldown seconds"
                  disabled={mutating}
                  onChange={(next) => setCooldownSecs(String(next))}
                  testID="event-form-cooldown-input"
                />
              </View>
              <View style={styles.gridCol}>
                <Text style={[styles.subLabel, { color: colors.inkSecondary }]}>
                  Auto-checkout (min)
                </Text>
                <RollingCounter
                  value={Number(autoCheckoutMins) || 1}
                  min={1}
                  max={1440}
                  step={5}
                  fastStep={30}
                  label="Auto-checkout minutes"
                  disabled={mutating}
                  onChange={(next) => setAutoCheckoutMins(String(next))}
                  testID="event-form-autocheckout-input"
                />
              </View>
            </View>
          </View>
        )}

        {onUploadFlyer ? (
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
              Event Flyer (optional)
            </Text>
            <TextInput
              style={[styles.input, inputThemeStyle]}
              value={flyerLocalUri}
              onChangeText={setFlyerLocalUri}
              autoCapitalize="none"
              placeholder="file:///path/to/flyer.jpg"
              placeholderTextColor={colors.inkMuted}
              testID="event-form-flyer-uri-input"
            />
            <Pressable
              style={[
                styles.secondaryButton,
                secondaryBtnThemeStyle,
                styles.pickImageButton,
                (mutating || uploadingFlyer) && styles.buttonDisabled,
              ]}
              onPress={() => void handlePickFlyerPress()}
              disabled={mutating || uploadingFlyer}
              accessibilityRole="button"
              accessibilityLabel="Choose event flyer image from photo library"
              accessibilityState={{ disabled: mutating || uploadingFlyer }}
              testID="event-form-pick-flyer-button"
            >
              <Text
                style={[
                  styles.secondaryButtonText,
                  { color: colors.inkPrimary },
                ]}
              >
                Choose Image
              </Text>
            </Pressable>
            <View style={styles.inlineRow}>
              <Pressable
                style={[styles.secondaryButton, secondaryBtnThemeStyle]}
                onPress={() => void handleUploadFlyerPress()}
                disabled={mutating || uploadingFlyer}
                testID="event-form-upload-flyer-button"
              >
                <Text
                  style={[
                    styles.secondaryButtonText,
                    { color: colors.inkPrimary },
                  ]}
                >
                  {uploadingFlyer ? 'Uploading...' : 'Upload Flyer'}
                </Text>
              </Pressable>
              {flyerStatus ? (
                <Text
                  style={[
                    styles.successInlineText,
                    { color: colors.presentEmerald },
                  ]}
                >
                  {flyerStatus}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        <Pressable
          style={[
            styles.primaryButton,
            { backgroundColor: primaryActionBg },
            (mutating || uploadingFlyer) && styles.buttonDisabled,
          ]}
          onPress={() => void handleSubmit()}
          disabled={mutating || uploadingFlyer}
          testID="event-form-submit-button"
        >
          <Text style={[styles.primaryButtonText, { color: primaryActionInk }]}>
            {mutating
              ? 'Saving...'
              : mode === 'create'
                ? 'Save Event'
                : 'Save Changes'}
          </Text>
        </Pressable>
      </View>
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
  refreshing = false,
  onRefresh,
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
  evaluationForms,
  eventArchive,
}: EventsAndAttendanceViewProps) {
  const { colors, isDark } = useAppPreferences();
  const [showArchived, setShowArchived] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const viewMountedRef = useRef(true);
  useEffect(() => {
    viewMountedRef.current = true;
    return () => {
      viewMountedRef.current = false;
    };
  }, []);
  const accentColor = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionPressedBg = isDark
    ? colors.circuitBlueDeep
    : colors.heroBlueDeep;
  const primaryActionInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const cardSurfaceStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRule,
  };
  const secondaryBtnThemeStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRuleStrong,
  };
  const errorBannerThemeStyle = {
    backgroundColor: colors.absentCrimsonSoft,
    borderColor: colors.absentCrimsonBorder,
  };
  const [modalityFilter, setModalityFilter] = useState<ModalityFilter>('all');
  const [registeredOnly, setRegisteredOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const hasActiveEventFilters =
    modalityFilter !== 'all' ||
    registeredOnly ||
    searchQuery.trim().length > 0;
  const [linkError, setLinkError] = useState<string | null>(null);
  const [evalPanel, setEvalPanel] = useState<'none' | 'builder' | 'metrics'>(
    'none'
  );
  const detailEventId = view.kind === 'detail' ? view.eventId : null;

  useEffect(() => {
    setEvalPanel('none');
  }, [detailEventId]);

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
    const q = searchQuery.trim().toLowerCase();
    return events.filter((event) => {
      if (modalityFilter !== 'all' && event.modality !== modalityFilter) {
        return false;
      }
      if (registeredOnly && !event.is_registered) {
        return false;
      }
      if (q.length > 0) {
        const orgName = getOrgName(organizations, event.organization_id).toLowerCase();
        return (
          event.title.toLowerCase().includes(q) ||
          event.description.toLowerCase().includes(q) ||
          orgName.includes(q)
        );
      }
      return true;
    });
  }, [events, modalityFilter, registeredOnly, searchQuery, organizations]);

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
        <View
          style={[styles.content, { backgroundColor: colors.crestCanvas }]}
          testID="event-not-found"
        >
          <Pressable
            style={[styles.secondaryButton, secondaryBtnThemeStyle]}
            onPress={() => onNavigate({ kind: 'list' })}
            testID="event-form-cancel-button"
          >
            <Text
              style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}
            >
              Back to Events
            </Text>
          </Pressable>
          <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
            Event not found.
          </Text>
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
        <View
          style={[styles.content, { backgroundColor: colors.crestCanvas }]}
          testID="event-detail-missing"
        >
          <Pressable
            style={[styles.secondaryButton, secondaryBtnThemeStyle]}
            onPress={() => onNavigate({ kind: 'list' })}
            testID="event-detail-back-button"
          >
            <Text
              style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}
            >
              Back to Events
            </Text>
          </Pressable>
          <View style={[styles.card, cardSurfaceStyle]}>
            <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
              Event not found
            </Text>
            <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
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
    const statusBadge = getStatusBadgeStyle(event.status, colors);

    const handleJoinMeeting = async () => {
      if (!event.meeting_url) {
        return;
      }
      setLinkError(null);
      try {
        await Linking.openURL(event.meeting_url);
      } catch (err) {
        setLinkError(
          formatUserFacingError(
            err,
            'We could not open that meeting link. Check that your browser or meeting app is installed and try again.',
            'events-meeting-link'
          )
        );
      }
    };

    const remainingSpots =
      event.capacity !== null
        ? Math.max(0, event.capacity - event.registration_count)
        : null;

    const handleToggleEvalPanel = (target: 'builder' | 'metrics') => {
      evaluationForms?.onClearMessages();
      setEvalPanel((current) => (current === target ? 'none' : target));
    };

    const eventEvalForm =
      evaluationForms?.form?.event_id === event.id
        ? evaluationForms.form
        : null;
    const eventEvalSubmission =
      eventEvalForm &&
      evaluationForms?.mySubmission?.form_id === eventEvalForm.id
        ? evaluationForms.mySubmission
        : null;
    const eventEvalMetrics =
      evaluationForms?.metrics?.eventId === event.id
        ? evaluationForms.metrics
        : null;

    return (
      <ScrollView
        style={{ backgroundColor: colors.crestCanvas }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={buildRefreshControl(refreshing, onRefresh)}
        testID="event-detail-view"
      >
        <View style={styles.innerColumn}>
          <View style={styles.detailNavRow}>
            <AnimatedPressable
              style={({ pressed }) => [
                styles.circleBackButton,
                cardSurfaceStyle,
                pressed && styles.pressed,
              ]}
              onPress={() => onNavigate({ kind: 'list' })}
              accessibilityRole="button"
              accessibilityLabel="Back to events"
              testID="event-detail-back-button"
            >
              <BackIcon size={18} color={colors.inkPrimary} />
            </AnimatedPressable>
            <Text style={[styles.detailNavTitle, { color: colors.inkPrimary }]}>
              Event Details
            </Text>
            <View style={styles.circleSpacer} />
          </View>

          {errorMessage || linkError ? (
            <View
              style={[styles.errorBanner, errorBannerThemeStyle]}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID="events-error-banner"
            >
              <Text
                style={[styles.errorBannerText, { color: colors.absentCrimson }]}
              >
                {errorMessage ?? linkError}
              </Text>
            </View>
          ) : null}

          {actionMessage ? (
            <PeakSuccessBanner
              title={event.is_registered ? "You're In!" : 'Updated'}
              message={actionMessage}
              testID="events-action-banner"
            />
          ) : null}

          <View style={[styles.card, cardSurfaceStyle]}>
            <View
              style={[
                styles.detailHeroBanner,
                { backgroundColor: colors.circuitTint },
              ]}
            >
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.circuitBadge,
                    {
                      backgroundColor: isDark
                        ? colors.slateWell
                        : colors.circuitTint,
                    },
                  ]}
                >
                  <Text
                    style={[styles.circuitBadgeText, { color: accentColor }]}
                  >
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
                    style={[
                      styles.emeraldBadge,
                      { backgroundColor: colors.presentEmeraldSoft },
                    ]}
                    testID={`event-registered-badge-${event.id}`}
                  >
                    <Text
                      style={[
                        styles.emeraldBadgeText,
                        { color: colors.presentEmerald },
                      ]}
                    >
                      Registered
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.detailTitle, { color: colors.inkPrimary }]}>
                {event.title}
              </Text>
              <Text style={[styles.metaText, { color: colors.inkSecondary }]}>
                {getOrgName(organizations, event.organization_id)}
              </Text>
            </View>

            {event.description.trim().length > 0 ? (
              <Text style={[styles.bodyText, { color: colors.inkSecondary }]}>
                {event.description}
              </Text>
            ) : null}

            <View style={styles.infoTileGrid}>
              <View
                style={[
                  styles.infoTile,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRule,
                  },
                ]}
              >
                <View
                  style={[
                    styles.infoIconTile,
                    { backgroundColor: colors.circuitTint },
                  ]}
                  accessibilityElementsHidden
                >
                  <ClockIcon size={17} color={accentColor} />
                </View>
                <View style={styles.infoTileText}>
                  <Text
                    style={[styles.tileMicroLabel, { color: colors.inkMuted }]}
                  >
                    SCHEDULE
                  </Text>
                  <Text
                    style={[
                      styles.tilePrimaryText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    {`Starts: ${formatManilaDateTime(event.starts_at)}`}
                  </Text>
                  <Text
                    style={[
                      styles.tileSubText,
                      { color: colors.inkSecondary },
                    ]}
                  >
                    {`Ends: ${formatManilaDateTime(event.ends_at)}`}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.infoTile,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRule,
                  },
                ]}
              >
                <View
                  style={[
                    styles.infoIconTile,
                    { backgroundColor: colors.circuitTint },
                  ]}
                  accessibilityElementsHidden
                >
                  <OrgsIcon size={17} color={accentColor} />
                </View>
                <View style={styles.infoTileText}>
                  <Text
                    style={[styles.tileMicroLabel, { color: colors.inkMuted }]}
                  >
                    CAPACITY
                  </Text>
                  <Text
                    style={[
                      styles.tilePrimaryText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    {getCapacityLabel(event)}
                  </Text>
                  <Text
                    style={[
                      styles.tileSubText,
                      { color: colors.inkSecondary },
                    ]}
                  >
                    {remainingSpots !== null
                      ? `${remainingSpots} ${remainingSpots === 1 ? 'spot' : 'spots'} left`
                      : 'Open capacity'}
                  </Text>
                </View>
              </View>
            </View>

            {event.modality === 'online' ? (
              <View
                style={[
                  styles.infoBox,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRule,
                  },
                ]}
                testID="event-online-section"
              >
                <Text
                  style={[styles.sectionHeading, { color: colors.inkPrimary }]}
                >
                  Online Meeting
                </Text>
                {event.meeting_url ? (
                  <>
                    <Text
                      style={[styles.meetingUrlText, { color: accentColor }]}
                      testID="event-meeting-url"
                    >
                      {event.meeting_url}
                    </Text>
                    <AnimatedPressable
                      style={({ pressed }) => [
                        styles.primaryButton,
                        { backgroundColor: primaryActionBg },
                        pressed && [
                          styles.primaryButtonPressed,
                          { backgroundColor: primaryActionPressedBg },
                        ],
                      ]}
                      onPress={() => void handleJoinMeeting()}
                      testID="event-join-meeting-button"
                    >
                      <Text
                        style={[
                          styles.primaryButtonText,
                          { color: primaryActionInk },
                        ]}
                      >
                        Join Online Meeting
                      </Text>
                    </AnimatedPressable>
                  </>
                ) : event.is_registered ? (
                  <>
                    <Text
                      style={[styles.mutedText, { color: colors.inkMuted }]}
                      testID="event-meeting-locked-message"
                    >
                      Meeting link is unavailable right now.
                    </Text>
                    {onRetryMeetingUrl ? (
                      <Pressable
                        style={[
                          styles.secondaryButton,
                          secondaryBtnThemeStyle,
                          mutating && styles.buttonDisabled,
                        ]}
                        onPress={() => void onRetryMeetingUrl(event.id)}
                        disabled={mutating}
                        testID="retry-meeting-url-button"
                      >
                        <Text
                          style={[
                            styles.secondaryButtonText,
                            { color: colors.inkPrimary },
                          ]}
                        >
                          {mutating ? 'Loading...' : 'Retry Meeting Link'}
                        </Text>
                      </Pressable>
                    ) : null}
                  </>
                ) : (
                  <Text
                    style={[styles.mutedText, { color: colors.inkMuted }]}
                    testID="event-meeting-locked-message"
                  >
                    Register for this event to unlock the validated meeting link.
                  </Text>
                )}
              </View>
            ) : (
              <View
                style={[
                  styles.infoBox,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.crestRule,
                  },
                ]}
                testID="event-onsite-section"
              >
                <Text
                  style={[styles.sectionHeading, { color: colors.inkPrimary }]}
                >
                  Onsite Attendance Rules
                </Text>
                <Text style={[styles.metaLine, { color: colors.inkSecondary }]}>
                  {`On-time grace: ${event.on_time_grace_mins} min | Late window: ${event.late_window_mins} min`}
                </Text>
                <Text style={[styles.metaLine, { color: colors.inkSecondary }]}>
                  {`Cooldown: ${event.cooldown_secs} s | Auto-checkout: ${event.auto_checkout_mins} min`}
                </Text>
              </View>
            )}
          </View>

          <View style={[styles.actionDockCard, cardSurfaceStyle]}>
            <View style={styles.actionsColumn}>
              {event.is_registered ? (
                <Pressable
                  style={[
                    styles.secondaryButton,
                    secondaryBtnThemeStyle,
                    mutating && styles.buttonDisabled,
                  ]}
                  onPress={() => void onCancelRegistration(event.id)}
                  disabled={mutating}
                  testID="event-cancel-registration-button"
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    {mutating ? 'Updating...' : 'Cancel Registration'}
                  </Text>
                </Pressable>
              ) : (
                <>
                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.primaryButton,
                      { backgroundColor: primaryActionBg },
                      pressed && [
                        styles.primaryButtonPressed,
                        { backgroundColor: primaryActionPressedBg },
                      ],
                      (mutating || isFull || !isOpen) && styles.buttonDisabled,
                    ]}
                    onPress={() => void onRegisterEvent(event.id)}
                    disabled={mutating || isFull || !isOpen}
                    testID="event-register-button"
                  >
                    <Text
                      style={[
                        styles.primaryButtonText,
                        { color: primaryActionInk },
                      ]}
                    >
                      {mutating ? 'Registering...' : 'Register'}
                    </Text>
                  </AnimatedPressable>
                  {isFull ? (
                    <Text
                      style={[
                        styles.warningText,
                        { color: colors.absentCrimson },
                      ]}
                      testID="event-full-notice"
                    >
                      Event is at full capacity.
                    </Text>
                  ) : !isOpen ? (
                    <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                      Registration is closed for this event.
                    </Text>
                  ) : null}
                </>
              )}

              {canScan || canOpenSyncOnly ? (
                scannerStorageAvailable ? (
                  <AnimatedPressable
                    style={({ pressed }) => [
                      styles.primaryButton,
                      { backgroundColor: primaryActionBg },
                      pressed && [
                        styles.primaryButtonPressed,
                        { backgroundColor: primaryActionPressedBg },
                      ],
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
                      <ScanIcon size={16} color={primaryActionInk} />
                      <Text
                        style={[
                          styles.primaryButtonText,
                          { color: primaryActionInk },
                        ]}
                      >
                        {canScan
                          ? 'Open Offline QR Scanner'
                          : `Sync Pending Scans (${detailPendingCount})`}
                      </Text>
                    </View>
                  </AnimatedPressable>
                ) : (
                  <Text
                    style={[styles.mutedText, { color: colors.inkMuted }]}
                    testID="scanner-storage-unavailable-note"
                  >
                    Offline QR scanner is unavailable until local SQLite storage is configured.
                  </Text>
                )
              ) : null}

              {canManage ? (
                <View style={styles.manageActionRow}>
                  <Pressable
                    style={[
                      styles.secondaryButton,
                      secondaryBtnThemeStyle,
                      styles.actionFlex,
                    ]}
                    onPress={() =>
                      onNavigate({ kind: 'edit', eventId: event.id })
                    }
                    disabled={mutating}
                    testID="event-edit-button"
                  >
                    <Text
                      style={[
                        styles.secondaryButtonText,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      Edit Event
                    </Text>
                  </Pressable>
                  {event.modality === 'onsite' ? (
                    <Pressable
                      style={[
                        styles.secondaryButton,
                        secondaryBtnThemeStyle,
                        styles.actionFlex,
                        mutating && styles.buttonDisabled,
                      ]}
                      onPress={() => void onFinalizeAutoCheckout(event.id)}
                      disabled={mutating}
                      testID="event-auto-checkout-button"
                    >
                      <Text
                        style={[
                          styles.secondaryButtonText,
                          { color: colors.inkPrimary },
                        ]}
                      >
                        Run Auto-Checkout
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              {canManage && eventArchive ? (
                <EventArchiveActions
                  event={event}
                  actor={actor}
                  binding={eventArchive}
                  disabled={mutating}
                  onArchived={() => {
                    const current = viewRef.current;
                    if (
                      viewMountedRef.current &&
                      current.kind === 'detail' &&
                      current.eventId === event.id
                    ) {
                      onNavigate({ kind: 'list' });
                    }
                  }}
                />
              ) : null}
              {canManage && eventArchive?.errorMessage ? (
                <Text
                  style={[styles.warningText, { color: colors.absentCrimson }]}
                  accessibilityRole="alert"
                  testID="event-archive-error"
                >
                  {eventArchive.errorMessage}
                </Text>
              ) : null}

              {canManage && evaluationForms ? (
                <View style={styles.manageActionRow}>
                  <Pressable
                    style={[
                      styles.secondaryButton,
                      secondaryBtnThemeStyle,
                      styles.actionFlex,
                      evaluationForms.mutating && styles.buttonDisabled,
                    ]}
                    onPress={() => handleToggleEvalPanel('builder')}
                    disabled={evaluationForms.mutating}
                    accessibilityRole="button"
                    accessibilityLabel="Configure post-event evaluation form"
                    accessibilityState={{ disabled: evaluationForms.mutating }}
                    testID="event-eval-form-button"
                  >
                    <Text
                      style={[
                        styles.secondaryButtonText,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      Evaluation Form
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.secondaryButton,
                      secondaryBtnThemeStyle,
                      styles.actionFlex,
                    ]}
                    onPress={() => handleToggleEvalPanel('metrics')}
                    accessibilityRole="button"
                    accessibilityLabel="View host evaluation metrics"
                    testID="event-eval-metrics-button"
                  >
                    <Text
                      style={[
                        styles.secondaryButtonText,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      {eventEvalMetrics && eventEvalMetrics.totalResponses > 0
                        ? `Metrics (${eventEvalMetrics.totalResponses})`
                        : 'Evaluation Metrics'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>

          {canManage && evaluationForms && evalPanel === 'builder' ? (
            <View
              style={[styles.card, cardSurfaceStyle]}
              testID="event-eval-builder-section"
            >
              {eventEvalForm === null &&
              (evaluationForms.loading ||
                evaluationForms.formResolved === false) ? (
                <View
                  style={styles.actionsColumn}
                  testID={
                    evaluationForms.loading
                      ? 'event-eval-builder-loading'
                      : 'event-eval-builder-unresolved'
                  }
                >
                  <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                    {evaluationForms.loading
                      ? 'Loading evaluation form...'
                      : evaluationForms.errorMessage ??
                        'Unable to load the current evaluation form while offline. Retry when connected.'}
                  </Text>
                  {!evaluationForms.loading &&
                  (evaluationForms.onReload ?? evaluationForms.onRefresh) ? (
                    <Pressable
                      style={[styles.secondaryButton, secondaryBtnThemeStyle]}
                      onPress={() =>
                        void (
                          evaluationForms.onReload ?? evaluationForms.onRefresh
                        )?.()
                      }
                      accessibilityRole="button"
                      accessibilityLabel="Retry loading evaluation form"
                      testID="event-eval-builder-retry"
                    >
                      <Text
                        style={[
                          styles.secondaryButtonText,
                          { color: colors.inkPrimary },
                        ]}
                      >
                        Retry
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <ConditionalFormBuilder
                  key={eventEvalForm?.id ?? `new-event-form-${event.id}`}
                  formType="post_event"
                  initialForm={eventEvalForm}
                  saving={evaluationForms.mutating}
                  errorMessage={evaluationForms.errorMessage}
                  actionMessage={evaluationForms.actionMessage}
                  onSave={async (input) => {
                    await evaluationForms.onSaveForm(input);
                  }}
                  onCancel={() => {
                    evaluationForms.onClearMessages();
                    setEvalPanel('none');
                  }}
                />
              )}
            </View>
          ) : null}

          {canManage && evaluationForms && evalPanel === 'metrics' ? (
            <View
              style={[styles.card, cardSurfaceStyle]}
              testID="event-eval-metrics-section"
            >
              <EventEvaluationMetricsPanel
                metrics={eventEvalMetrics}
                loading={evaluationForms.loading}
                errorMessage={evaluationForms.errorMessage}
                onRefresh={evaluationForms.onRefreshMetrics}
              />
            </View>
          ) : null}

          {evaluationForms &&
          eventEvalForm &&
          eventEvalForm.is_active &&
          (!evaluationForms.mySubmission ||
            evaluationForms.mySubmission.form_id === eventEvalForm.id) &&
          (eventEvalSubmission !== null ||
            (event.status !== 'archived' &&
              (event.modality === 'onsite'
                ? attendanceRecords.some(
                    (r) =>
                      r.student_profile_id === actor.profileId &&
                      (r.status === 'present' || r.status === 'late')
                  )
                : event.is_registered &&
                  (event.status === 'ongoing' ||
                    event.status === 'completed' ||
                    (event.status === 'published' &&
                      Date.now() >= Date.parse(event.starts_at)))))) ? (
            <View
              style={[styles.card, cardSurfaceStyle]}
              testID="event-evaluation-student-section"
            >
              {eventEvalSubmission ? (
                <>
                  <Text
                    style={[
                      styles.sectionHeading,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    Evaluation Submitted
                  </Text>
                  <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                    Thank you for submitting your feedback for this event.
                  </Text>
                  <ConditionalFormRenderer
                    key={`submitted-${eventEvalForm.id}`}
                    title={eventEvalForm.title}
                    schema={eventEvalForm.schema_json}
                    initialAnswers={eventEvalSubmission.answers_json}
                    submitting={false}
                    submitLabel="Submitted"
                    readOnly
                    onSubmit={() => {}}
                  />
                </>
              ) : (
                <ConditionalFormRenderer
                  key={`eval-${eventEvalForm.id}-${eventEvalForm.updated_at}`}
                  title={eventEvalForm.title}
                  schema={eventEvalForm.schema_json}
                  submitting={evaluationForms.mutating}
                  submitLabel="Submit Evaluation"
                  fieldErrors={evaluationForms.fieldErrors}
                  errorMessage={evaluationForms.errorMessage}
                  actionMessage={evaluationForms.actionMessage}
                  onSubmit={evaluationForms.onSubmitEvaluation}
                />
              )}
            </View>
          ) : null}

          {event.modality === 'onsite' || attendanceRecords.length > 0 ? (
            <View
              style={[styles.card, cardSurfaceStyle]}
              testID="event-attendance-list"
            >
              <Text
                style={[styles.sectionHeading, { color: colors.inkPrimary }]}
              >
                Attendance Summary
              </Text>
              {attendanceLoading ? (
                <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                  Loading attendance...
                </Text>
              ) : attendanceRecords.length === 0 ? (
                <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                  No attendance records yet.
                </Text>
              ) : (
                attendanceRecords.map((record, idx) => (
                  <View
                    key={record.id}
                    style={[
                      styles.recordRow,
                      idx > 0 && [
                        styles.rowRule,
                        { borderTopColor: colors.crestRule },
                      ],
                    ]}
                    testID={`attendance-record-${record.id}`}
                  >
                    <View style={styles.recordHeader}>
                      <View
                        style={[
                          styles.statusBadge,
                          record.status === 'present'
                            ? [
                                styles.emeraldBadge,
                                { backgroundColor: colors.presentEmeraldSoft },
                              ]
                            : record.status === 'late'
                              ? [
                                  styles.goldBadge,
                                  { backgroundColor: colors.laurelGoldSoft },
                                ]
                              : [
                                  styles.mutedBadge,
                                  { backgroundColor: colors.slateWell },
                                ],
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            record.status === 'present'
                              ? [
                                  styles.emeraldBadgeText,
                                  { color: colors.presentEmerald },
                                ]
                              : record.status === 'late'
                                ? [
                                    styles.goldBadgeText,
                                    { color: colors.laurelGoldInk },
                                  ]
                                : [
                                    styles.mutedBadgeText,
                                    { color: colors.inkMuted },
                                  ],
                          ]}
                        >
                          {record.status.toUpperCase()}
                        </Text>
                      </View>
                      <Text
                        style={[styles.metaText, { color: colors.inkSecondary }]}
                      >
                        {record.checkout_source
                          ? `Checkout: ${record.checkout_source}`
                          : 'Open check-in'}
                      </Text>
                    </View>
                    <Text
                      style={[styles.metaLine, { color: colors.inkSecondary }]}
                    >
                      {`In: ${formatManilaDateTime(record.checked_in_at)}`}
                    </Text>
                    {record.checked_out_at ? (
                      <Text
                        style={[
                          styles.metaLine,
                          { color: colors.inkSecondary },
                        ]}
                      >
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
      style={{ backgroundColor: colors.crestCanvas }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        showArchived && eventArchive
          ? buildRefreshControl(eventArchive.loading, () => {
              void eventArchive.onRefresh();
            })
          : buildRefreshControl(refreshing, onRefresh)
      }
      testID="events-list-view"
    >
      <View style={styles.innerColumn}>
        <View style={styles.filterGroup}>
          {!showArchived ? (
            <>
              <SegmentedControl
                value={modalityFilter}
                onChange={setModalityFilter}
                options={MODALITY_FILTERS.map((f) => ({
                  id: f.id,
                  label: f.label,
                  testID: `events-filter-${f.id}`,
                }))}
              />
              <SearchField
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search events or host orgs..."
                testID="events-search-input"
              />
            </>
          ) : null}
          <View style={styles.quickFilterRow}>
            {!showArchived ? (
            <>
            <Pressable
              style={({ pressed }) => [
                styles.quickChip,
                {
                  backgroundColor: colors.paperWhite,
                  borderColor: colors.crestRuleStrong,
                },
                !registeredOnly && [
                  styles.quickChipActive,
                  {
                    backgroundColor: colors.circuitTint,
                    borderColor: colors.circuitBorder,
                  },
                ],
                pressed && styles.pressed,
              ]}
              onPress={() => setRegisteredOnly(false)}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              accessibilityRole="button"
              accessibilityState={{ selected: !registeredOnly }}
            >
              <Text
                style={[
                  styles.quickChipText,
                  { color: colors.inkSecondary },
                  !registeredOnly && [
                    styles.quickChipTextActive,
                    { color: accentColor },
                  ],
                ]}
              >
                All Events
              </Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.quickChip,
                {
                  backgroundColor: colors.paperWhite,
                  borderColor: colors.crestRuleStrong,
                },
                registeredOnly && [
                  styles.quickChipActive,
                  {
                    backgroundColor: colors.circuitTint,
                    borderColor: colors.circuitBorder,
                  },
                ],
                pressed && styles.pressed,
              ]}
              onPress={() => setRegisteredOnly(true)}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              accessibilityRole="button"
              accessibilityState={{ selected: registeredOnly }}
            >
              <Text
                style={[
                  styles.quickChipText,
                  { color: colors.inkSecondary },
                  registeredOnly && [
                    styles.quickChipTextActive,
                    { color: accentColor },
                  ],
                ]}
              >
                Registered
              </Text>
            </Pressable>
            </>
            ) : null}
            {eventArchive ? (
              <Pressable
                style={({ pressed }) => [
                  styles.quickChip,
                  {
                    backgroundColor: colors.paperWhite,
                    borderColor: colors.crestRuleStrong,
                  },
                  showArchived && [
                    styles.quickChipActive,
                    {
                      backgroundColor: colors.circuitTint,
                      borderColor: colors.circuitBorder,
                    },
                  ],
                  pressed && styles.pressed,
                ]}
                onPress={() => {
                  const next = !showArchived;
                  setShowArchived(next);
                  if (next) {
                    void eventArchive.onRefresh();
                  }
                }}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityLabel="Show archived events and announcements"
                accessibilityState={{ selected: showArchived }}
                testID="events-filter-archived"
              >
                <Text
                  style={[
                    styles.quickChipText,
                    { color: colors.inkSecondary },
                    showArchived && [
                      styles.quickChipTextActive,
                      { color: accentColor },
                    ],
                  ]}
                >
                  Archived
                </Text>
              </Pressable>
            ) : null}
          </View>
          {canCreateEvents ? (
            <AnimatedPressable
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: primaryActionBg },
                pressed && [
                  styles.primaryButtonPressed,
                  { backgroundColor: primaryActionPressedBg },
                ],
              ]}
              onPress={() => onNavigate({ kind: 'create' })}
              accessibilityRole="button"
              testID="events-new-button"
            >
              <View style={styles.buttonInlineRow}>
                <PlusIcon size={15} color={primaryActionInk} />
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: primaryActionInk },
                  ]}
                >
                  New Event
                </Text>
              </View>
            </AnimatedPressable>
          ) : null}
        </View>

        {errorMessage ? (
          <View
            style={[styles.errorBanner, errorBannerThemeStyle]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="events-error-banner"
          >
            <Text
              style={[styles.errorBannerText, { color: colors.absentCrimson }]}
            >
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {actionMessage ? (
          <PeakSuccessBanner
            title="Event Updated"
            message={actionMessage}
            testID="events-action-banner"
          />
        ) : null}

        {showArchived && eventArchive ? (
          <ArchivedItemsPanel
            actor={actor}
            organizations={organizations}
            binding={eventArchive}
          />
        ) : loading && events.length === 0 ? (
          <View style={styles.eventCardsStack} testID="events-loading">
            <SkeletonCard label="Loading events" />
            <SkeletonCard label="Loading events" />
            <SkeletonCard label="Loading events" />
          </View>
        ) : filteredEvents.length === 0 ? (
          <View style={[styles.emptyCard, cardSurfaceStyle]} testID="events-empty">
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.circuitTint },
              ]}
              accessibilityElementsHidden
            >
              <EventsIcon size={22} color={accentColor} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.inkPrimary }]}>
              {hasActiveEventFilters
                ? 'No events match your filters'
                : 'No events yet'}
            </Text>
            <Text
              style={[
                styles.mutedText,
                styles.emptyBodyCentered,
                { color: colors.inkMuted },
              ]}
            >
              {hasActiveEventFilters
                ? 'Try a different search or show all events.'
                : 'Nothing is scheduled right now. Pull down to refresh, or check back soon. Events from your organizations will show up here.'}
            </Text>
            {hasActiveEventFilters ? (
              <Pressable
                onPress={() => {
                  setModalityFilter('all');
                  setRegisteredOnly(false);
                  setSearchQuery('');
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear event filters"
                testID="events-clear-filters"
                style={({ pressed }) => [
                  styles.emptyClearButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.emptyClearText, { color: accentColor }]}>
                  Clear filters
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.eventCardsStack}>
            {filteredEvents.map((event) => {
              const statusBadge = getStatusBadgeStyle(event.status, colors);
              const dateParts = getEventDateParts(event.starts_at);
              const spotsLeft =
                event.capacity !== null
                  ? Math.max(0, event.capacity - event.registration_count)
                  : null;
              return (
                <AnimatedPressable
                  key={event.id}
                  scaleTo={0.985}
                  style={({ pressed }) => [
                    styles.eventListCard,
                    cardSurfaceStyle,
                    pressed && styles.pressed,
                  ]}
                  onPress={() =>
                    onNavigate({ kind: 'detail', eventId: event.id })
                  }
                  accessibilityRole="button"
                  testID={`event-card-${event.id}`}
                >
                  <View
                    style={[
                      styles.dateTile,
                      { backgroundColor: colors.circuitTint },
                    ]}
                    accessibilityElementsHidden
                  >
                    <Text
                      style={[styles.dateTileMonth, { color: accentColor }]}
                    >
                      {dateParts.month}
                    </Text>
                    <Text style={[styles.dateTileDay, { color: accentColor }]}>
                      {dateParts.day}
                    </Text>
                  </View>

                  <View style={styles.eventCardContent}>
                    <Text
                      style={[styles.cardTitle, { color: colors.inkPrimary }]}
                      numberOfLines={1}
                    >
                      {event.title}
                    </Text>
                    <Text
                      style={[styles.eventSubLine, { color: colors.inkMuted }]}
                      numberOfLines={1}
                    >
                      {`${dateParts.time} · ${getOrgName(organizations, event.organization_id)}`}
                    </Text>

                    <View style={styles.badgeRow}>
                      {event.is_registered ? (
                        <View
                          style={[
                            styles.emeraldBadge,
                            { backgroundColor: colors.presentEmeraldSoft },
                          ]}
                          testID={`event-registered-badge-${event.id}`}
                        >
                          <Text
                            style={[
                              styles.emeraldBadgeText,
                              { color: colors.presentEmerald },
                            ]}
                          >
                            Registered
                          </Text>
                        </View>
                      ) : spotsLeft !== null && spotsLeft > 0 ? (
                        <View
                          style={[
                            styles.goldBadge,
                            { backgroundColor: colors.laurelGoldSoft },
                          ]}
                        >
                          <Text
                            style={[
                              styles.goldBadgeText,
                              { color: colors.laurelGoldInk },
                            ]}
                          >
                            {`${spotsLeft} spots left`}
                          </Text>
                        </View>
                      ) : null}
                      <View
                        style={[
                          styles.circuitBadge,
                          { backgroundColor: colors.circuitTint },
                        ]}
                      >
                        <Text
                          style={[
                            styles.circuitBadgeText,
                            { color: accentColor },
                          ]}
                        >
                          {event.modality === 'online' ? 'Online' : 'Onsite'}
                        </Text>
                      </View>
                      <View style={[styles.statusBadge, statusBadge.badge]}>
                        <Text style={[styles.statusBadgeText, statusBadge.text]}>
                          {event.status}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.chevronWrap} accessibilityElementsHidden>
                    <ChevronIcon size={16} color={colors.inkMuted} />
                  </View>
                </AnimatedPressable>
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
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SIZES.floatingNavClearance,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  filterGroup: {
    gap: CCS_CREST_SPACING.md,
  },
  quickFilterRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  quickChip: {
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: 16,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipActive: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderColor: CCS_CREST_COLORS.circuitBorder,
  },
  quickChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
  },
  quickChipTextActive: {
    color: CCS_CREST_COLORS.heroBlue,
    fontWeight: '700',
  },
  eventCardsStack: {
    gap: CCS_CREST_SPACING.md,
  },
  eventListCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  dateTile: {
    width: 56,
    height: 58,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  dateTileMonth: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: CCS_CREST_COLORS.heroBlue,
  },
  dateTileDay: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 23,
    color: CCS_CREST_COLORS.heroBlue,
    fontVariant: ['tabular-nums'],
  },
  eventCardContent: {
    flex: 1,
    gap: 4,
  },
  eventSubLine: {
    fontSize: 12.5,
    fontWeight: '500',
    color: CCS_CREST_COLORS.inkMuted,
  },
  chevronWrap: {
    paddingLeft: 2,
  },
  detailNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  circleBackButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    alignItems: 'center',
    justifyContent: 'center',
    ...CCS_CREST_SHADOWS.card,
  },
  detailNavTitle: {
    ...CCS_CREST_TYPOGRAPHY.headline,
    fontSize: 16,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  circleSpacer: {
    width: 42,
  },
  detailHeroBanner: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.lg,
    gap: 6,
  },
  infoTileGrid: {
    gap: CCS_CREST_SPACING.sm,
  },
  infoTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    backgroundColor: CCS_CREST_COLORS.inputBg,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
  },
  infoIconTile: {
    width: 40,
    height: 40,
    borderRadius: CCS_CREST_RADII.sm,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTileText: {
    flex: 1,
    gap: 2,
  },
  tileMicroLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.inkMuted,
  },
  tilePrimaryText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
    fontVariant: ['tabular-nums'],
  },
  tileSubText: {
    fontSize: 12,
    fontWeight: '500',
    color: CCS_CREST_COLORS.inkSecondary,
    fontVariant: ['tabular-nums'],
  },
  actionDockCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    ...CCS_CREST_SHADOWS.card,
  },
  manageActionRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  actionFlex: {
    flex: 1,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  buttonInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  sectionTitle: {
    ...CCS_CREST_TYPOGRAPHY.headline,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  pill: {
    minHeight: 40,
    paddingHorizontal: CCS_CREST_SPACING.md,
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillActive: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    borderColor: CCS_CREST_COLORS.heroBlue,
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
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  emptyCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingVertical: CCS_CREST_SPACING.xxxl,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
    ...CCS_CREST_SHADOWS.card,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: CCS_CREST_SPACING.xs,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  circuitBadge: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  circuitBadgeText: {
    color: CCS_CREST_COLORS.heroBlue,
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emeraldBadge: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  emeraldBadgeText: {
    color: CCS_CREST_COLORS.presentEmerald,
    fontSize: 11,
    fontWeight: '700',
  },
  goldBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  goldBadgeText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
    fontSize: 11,
    fontWeight: '700',
  },
  mutedBadge: {
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  mutedBadgeText: {
    color: CCS_CREST_COLORS.inkMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  detailTitle: {
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 27,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  bodyText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  metaText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkSecondary,
  },
  metaLine: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkSecondary,
    fontVariant: ['tabular-nums'],
  },
  infoBox: {
    backgroundColor: CCS_CREST_COLORS.inputBg,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.sm,
  },
  sectionHeading: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  meetingUrlText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.heroBlue,
  },
  actionsColumn: {
    gap: CCS_CREST_SPACING.sm,
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.primaryButtonHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  primaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 14.5,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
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
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  errorBanner: {
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  errorBannerText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
  },
  warningText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
    textAlign: 'center',
  },
  mutedText: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkMuted,
    lineHeight: 19,
  },
  emptyBodyCentered: {
    textAlign: 'center',
  },
  emptyClearButton: {
    marginTop: CCS_CREST_SPACING.sm,
    minHeight: 48,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyClearText: {
    fontSize: 14,
    fontWeight: '700',
  },
  recordRow: {
    paddingVertical: CCS_CREST_SPACING.sm,
    gap: 4,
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
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.inkMuted,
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
    backgroundColor: CCS_CREST_COLORS.inputBg,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
    fontSize: 14,
    color: CCS_CREST_COLORS.inkPrimary,
    minHeight: CCS_CREST_SIZES.inputHeight,
  },
  multilineInput: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  pickerField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    paddingHorizontal: CCS_CREST_SPACING.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
    marginBottom: CCS_CREST_SPACING.xs,
  },
  pickerFieldValue: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  pickerPanel: {
    marginTop: CCS_CREST_SPACING.xs,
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
  pickImageButton: {
    alignSelf: 'flex-start',
    marginTop: CCS_CREST_SPACING.xs,
  },
  successInlineText: {
    fontSize: 13,
    fontWeight: '600',
    color: CCS_CREST_COLORS.presentEmerald,
  },
});
