import { z } from 'zod';
import {
  MAX_CLOCK_OFFSET_ABS_MS,
  MAX_ONLINE_MEETING_URL_LENGTH,
  MAX_SYNC_SCANS_PER_BATCH,
  parseAllowedOnlineMeetingUrl,
  type AttendanceStatus,
  type CheckoutSource,
  type EventModality,
  type EventStatus,
} from './attendance-engine';
import {
  IsoTimestampSchema,
  SafeHttpUrlSchema,
  type RbacActor,
} from './core-schema';

export type { AttendanceStatus, CheckoutSource, EventModality, EventStatus };

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;

export const EventModalitySchema = z.enum(['onsite', 'online']);

export const EventStatusSchema = z.enum([
  'draft',
  'published',
  'ongoing',
  'completed',
  'archived',
]);

export const AttendanceStatusSchema = z.enum(['present', 'late', 'absent']);

export const CheckoutSourceSchema = z.enum(['scan', 'auto']);

export const OnlineMeetingUrlSchema = z
  .string()
  .trim()
  .min(1, 'Online meeting URL is required.')
  .max(
    MAX_ONLINE_MEETING_URL_LENGTH,
    `Online meeting URL must be at most ${MAX_ONLINE_MEETING_URL_LENGTH} characters.`
  )
  .superRefine((value, ctx) => {
    const parsed = parseAllowedOnlineMeetingUrl(value);
    if (!parsed.ok) {
      ctx.addIssue({
        code: 'custom',
        message: parsed.message,
      });
    }
  })
  .transform((value) => {
    const parsed = parseAllowedOnlineMeetingUrl(value);
    return parsed.ok ? parsed.normalizedUrl : value;
  });

const EventCapacitySchema = z
  .number()
  .int('Capacity must be a whole integer.')
  .min(1, 'Capacity must be at least 1.')
  .nullable();

const OnTimeGraceMinsSchema = z
  .number()
  .int('On-time grace minutes must be a whole integer.')
  .min(0, 'On-time grace minutes must be at least 0.')
  .max(720, 'On-time grace minutes must be at most 720.');

const LateWindowMinsSchema = z
  .number()
  .int('Late window minutes must be a whole integer.')
  .min(0, 'Late window minutes must be at least 0.')
  .max(720, 'Late window minutes must be at most 720.');

const CooldownSecsSchema = z
  .number()
  .int('Cooldown seconds must be a whole integer.')
  .min(1, 'Cooldown seconds must be at least 1.')
  .max(86400, 'Cooldown seconds must be at most 86400.');

const AutoCheckoutMinsSchema = z
  .number()
  .int('Auto-checkout minutes must be a whole integer.')
  .min(1, 'Auto-checkout minutes must be at least 1.')
  .max(1440, 'Auto-checkout minutes must be at most 1440.');

function validateEventTimingAndModality(
  data: {
    modality: EventModality;
    meeting_url: string | null;
    starts_at: string;
    ends_at: string;
  },
  ctx: z.RefinementCtx,
  options: { requireOnlineMeetingUrl: boolean }
): void {
  const startsMs = Date.parse(data.starts_at);
  const endsMs = Date.parse(data.ends_at);
  if (!Number.isFinite(startsMs) || !Number.isFinite(endsMs) || endsMs <= startsMs) {
    ctx.addIssue({
      code: 'custom',
      path: ['ends_at'],
      message: 'ends_at must be later than starts_at.',
    });
  }

  if (data.modality === 'online' && options.requireOnlineMeetingUrl && data.meeting_url === null) {
    ctx.addIssue({
      code: 'custom',
      path: ['meeting_url'],
      message: 'Online events require a validated Zoom, Google Meet, or MS Teams URL.',
    });
  }

  if (data.modality === 'onsite' && data.meeting_url !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['meeting_url'],
      message: 'Onsite events must not include an online meeting_url.',
    });
  }
}

export const MAX_EVENT_DESCRIPTION_LENGTH = 2000;

const EventDescriptionSchema = z
  .string()
  .max(
    MAX_EVENT_DESCRIPTION_LENGTH,
    `Event description must be at most ${MAX_EVENT_DESCRIPTION_LENGTH} characters.`
  );

const EventBaseShape = {
  id: z.string().uuid(),
  organization_id: z.string().uuid(),
  title: z.string().trim().min(1, 'Event title is required.').max(200),
  description: EventDescriptionSchema,
  flyer_url: SafeHttpUrlSchema.nullable(),
  modality: EventModalitySchema,
  meeting_url: OnlineMeetingUrlSchema.nullable(),
  capacity: EventCapacitySchema,
  starts_at: IsoTimestampSchema,
  ends_at: IsoTimestampSchema,
  on_time_grace_mins: OnTimeGraceMinsSchema,
  late_window_mins: LateWindowMinsSchema,
  cooldown_secs: CooldownSecsSchema,
  auto_checkout_mins: AutoCheckoutMinsSchema,
  status: EventStatusSchema,
  created_at: IsoTimestampSchema,
  updated_at: IsoTimestampSchema,
  deleted_at: IsoTimestampSchema.nullable(),
};

export const EventSchema = z
  .object(EventBaseShape)
  .strict()
  .superRefine((event, ctx) => {
    validateEventTimingAndModality(event, ctx, { requireOnlineMeetingUrl: true });
  });
export type Event = z.infer<typeof EventSchema>;

export const VisibleEventSchema = z
  .object({
    ...EventBaseShape,
    registration_count: z.number().int().min(0),
    is_registered: z.boolean(),
  })
  .strict()
  .superRefine((event, ctx) => {
    validateEventTimingAndModality(event, ctx, { requireOnlineMeetingUrl: false });
  });
export type VisibleEvent = z.infer<typeof VisibleEventSchema>;

export const EventCreateInputSchema = z
  .object({
    organization_id: z.string().uuid(),
    title: z.string().trim().min(1, 'Event title is required.').max(200),
    description: EventDescriptionSchema.default(''),
    flyer_url: SafeHttpUrlSchema.nullable().default(null),
    modality: EventModalitySchema,
    meeting_url: OnlineMeetingUrlSchema.nullable().default(null),
    capacity: EventCapacitySchema.default(null),
    starts_at: IsoTimestampSchema,
    ends_at: IsoTimestampSchema,
    on_time_grace_mins: OnTimeGraceMinsSchema.default(15),
    late_window_mins: LateWindowMinsSchema.default(30),
    cooldown_secs: CooldownSecsSchema.default(300),
    auto_checkout_mins: AutoCheckoutMinsSchema.default(120),
    status: EventStatusSchema.default('draft'),
  })
  .strict()
  .superRefine((event, ctx) => {
    validateEventTimingAndModality(event, ctx, { requireOnlineMeetingUrl: true });
  });
export type EventCreateInput = z.input<typeof EventCreateInputSchema>;

export const EventUpdateInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Event title is required.').max(200).optional(),
    description: EventDescriptionSchema.optional(),
    flyer_url: SafeHttpUrlSchema.nullable().optional(),
    modality: EventModalitySchema.optional(),
    meeting_url: OnlineMeetingUrlSchema.nullable().optional(),
    capacity: EventCapacitySchema.optional(),
    starts_at: IsoTimestampSchema.optional(),
    ends_at: IsoTimestampSchema.optional(),
    on_time_grace_mins: OnTimeGraceMinsSchema.optional(),
    late_window_mins: LateWindowMinsSchema.optional(),
    cooldown_secs: CooldownSecsSchema.optional(),
    auto_checkout_mins: AutoCheckoutMinsSchema.optional(),
    status: EventStatusSchema.optional(),
    deleted_at: IsoTimestampSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one event field is required for update.',
  })
  .superRefine((data, ctx) => {
    if (data.starts_at !== undefined && data.ends_at !== undefined) {
      if (Date.parse(data.ends_at) <= Date.parse(data.starts_at)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ends_at'],
          message: 'ends_at must be later than starts_at.',
        });
      }
    }

    if (data.modality === 'online' && (data.meeting_url === null || data.meeting_url === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['meeting_url'],
        message: 'Setting modality to online requires a validated meeting_url.',
      });
    }

    if (data.modality === 'onsite' && data.meeting_url !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['meeting_url'],
        message: 'Setting modality to onsite requires meeting_url to be null.',
      });
    }
  });
export type EventUpdateInput = z.infer<typeof EventUpdateInputSchema>;

export const EventRegistrationSchema = z
  .object({
    id: z.string().uuid(),
    event_id: z.string().uuid(),
    profile_id: z.string().uuid(),
    registered_at: IsoTimestampSchema,
  })
  .strict();
export type EventRegistration = z.infer<typeof EventRegistrationSchema>;

export const AttendanceRecordSchema = z
  .object({
    id: z.string().uuid(),
    event_id: z.string().uuid(),
    student_profile_id: z.string().uuid().nullable(),
    checked_in_at: IsoTimestampSchema,
    checked_out_at: IsoTimestampSchema.nullable(),
    checkout_source: CheckoutSourceSchema.nullable(),
    status: AttendanceStatusSchema,
  })
  .strict()
  .superRefine((record, ctx) => {
    if ((record.checked_out_at === null) !== (record.checkout_source === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['checkout_source'],
        message: 'checked_out_at and checkout_source must both be null or both be set.',
      });
    }
    if (
      record.checked_out_at !== null &&
      Date.parse(record.checked_out_at) < Date.parse(record.checked_in_at)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['checked_out_at'],
        message: 'checked_out_at cannot be earlier than checked_in_at.',
      });
    }
  });
export type AttendanceRecord = z.infer<typeof AttendanceRecordSchema>;

export const EventRosterEntrySchema = z
  .object({
    profileId: z.string().uuid(),
    displayName: z.string().trim().min(1, 'Display name is required.'),
    qrTokenDigest: z.string().regex(SHA256_HEX_REGEX, 'qrTokenDigest must be 64 hex chars.'),
    isRegistered: z.boolean(),
  })
  .strict();
export type EventRosterEntry = z.infer<typeof EventRosterEntrySchema>;

export const EventBootstrapResponseSchema = z
  .object({
    serverNow: IsoTimestampSchema,
    event: EventSchema.refine((event) => event.modality === 'onsite', {
      message: 'Attendance bootstrap is only available for onsite events.',
      path: ['modality'],
    }),
    roster: z.array(EventRosterEntrySchema),
  })
  .strict();
export type EventBootstrapResponse = z.infer<typeof EventBootstrapResponseSchema>;

export const SyncAttendanceScanInputSchema = z
  .object({
    clientScanId: z.string().uuid(),
    qrToken: z.string().trim().min(1, 'qrToken is required.').max(256),
    adjustedScannedAt: IsoTimestampSchema,
    clockOffsetMs: z
      .number()
      .int('clockOffsetMs must be a whole integer.')
      .min(-MAX_CLOCK_OFFSET_ABS_MS)
      .max(MAX_CLOCK_OFFSET_ABS_MS),
  })
  .strict();
export type SyncAttendanceScanInput = z.infer<typeof SyncAttendanceScanInputSchema>;

export const SyncAttendanceScansRequestSchema = z
  .object({
    eventId: z.string().uuid(),
    scans: z
      .array(SyncAttendanceScanInputSchema)
      .min(1, 'At least one scan is required.')
      .max(
        MAX_SYNC_SCANS_PER_BATCH,
        `At most ${MAX_SYNC_SCANS_PER_BATCH} scans may be synced per batch.`
      ),
  })
  .strict();
export type SyncAttendanceScansRequest = z.infer<typeof SyncAttendanceScansRequestSchema>;

export const RejectedAttendanceScanReasonSchema = z.enum([
  'invalid_qr_format',
  'invalid_qr_signature',
  'inactive_or_missing_profile',
  'token_mismatch',
  'client_scan_id_conflict',
  'clock_skew_rejected',
  'outside_event_window',
]);
export type RejectedAttendanceScanReason = z.infer<
  typeof RejectedAttendanceScanReasonSchema
>;

export const RejectedAttendanceScanSchema = z
  .object({
    clientScanId: z.string().uuid(),
    reason: RejectedAttendanceScanReasonSchema,
    message: z.string().trim().min(1),
  })
  .strict();
export type RejectedAttendanceScan = z.infer<typeof RejectedAttendanceScanSchema>;

export const SyncAttendanceScansResponseSchema = z
  .object({
    eventId: z.string().uuid(),
    acceptedCount: z.number().int().min(0),
    duplicateCount: z.number().int().min(0),
    rejectedCount: z.number().int().min(0),
    skewFlaggedCount: z.number().int().min(0),
    rejectedScans: z.array(RejectedAttendanceScanSchema),
    reconciledRecords: z.array(AttendanceRecordSchema),
  })
  .strict()
  .refine((res) => res.rejectedScans.length === res.rejectedCount, {
    message: 'rejectedScans length must equal rejectedCount.',
    path: ['rejectedCount'],
  });
export type SyncAttendanceScansResponse = z.infer<typeof SyncAttendanceScansResponseSchema>;

function isActorActive(actor: RbacActor): boolean {
  return actor.isActive !== false;
}

function isApprovedOrgOfficer(actor: RbacActor, organizationId: string): boolean {
  return actor.memberships.some(
    (membership) =>
      membership.organization_id === organizationId &&
      membership.role === 'officer' &&
      membership.status === 'approved'
  );
}

export function canManageEvent(
  actor: RbacActor,
  event: Pick<Event, 'organization_id' | 'deleted_at'>,
  action: 'create' | 'update' | 'delete' = 'update'
): boolean {
  if (!isActorActive(actor)) {
    return false;
  }

  if (actor.role === 'admin') {
    return true;
  }

  if (action !== 'create' && event.deleted_at !== null) {
    return false;
  }

  return isApprovedOrgOfficer(actor, event.organization_id);
}

export function canScanEventAttendance(
  actor: RbacActor,
  event: Pick<Event, 'organization_id' | 'modality' | 'status' | 'deleted_at'>
): boolean {
  if (
    !isActorActive(actor) ||
    event.deleted_at !== null ||
    event.modality !== 'onsite' ||
    (event.status !== 'published' && event.status !== 'ongoing')
  ) {
    return false;
  }

  return actor.role === 'admin' || isApprovedOrgOfficer(actor, event.organization_id);
}

// SCRUM-19: event archive (soft-hide) + safe hard delete.

export const ArchivedEventSchema = z
  .object({
    ...EventBaseShape,
    archived_at: IsoTimestampSchema,
    registration_count: z.number().int().min(0),
    is_registered: z.boolean(),
  })
  .strict()
  .superRefine((event, ctx) => {
    validateEventTimingAndModality(event, ctx, { requireOnlineMeetingUrl: false });
    if (event.status !== 'archived') {
      ctx.addIssue({
        code: 'custom',
        message: 'Archived event rows must have status "archived".',
        path: ['status'],
      });
    }
  });
export type ArchivedEvent = z.infer<typeof ArchivedEventSchema>;

export const ArchiveEventResponseSchema = z
  .object({
    id: z.string().uuid(),
    status: z.literal('archived'),
    archived_at: IsoTimestampSchema,
  })
  .strict();
export type ArchiveEventResponse = z.infer<typeof ArchiveEventResponseSchema>;

export const UnarchiveEventResponseSchema = z
  .object({
    id: z.string().uuid(),
    status: EventStatusSchema.exclude(['archived']),
    archived_at: z.null(),
  })
  .strict();
export type UnarchiveEventResponse = z.infer<typeof UnarchiveEventResponseSchema>;

export const DeleteEventResponseSchema = z
  .object({
    id: z.string().uuid(),
    deleted: z.literal(true),
  })
  .strict();
export type DeleteEventResponse = z.infer<typeof DeleteEventResponseSchema>;

export const EVENT_DELETE_BLOCKED_MESSAGE =
  'This event has registrations, attendance, or evaluation history and cannot be deleted. Archive it instead.';

/**
 * Client-side hint only; the delete_event RPC is authoritative. An event is a
 * hard-delete candidate when nobody registered.
 */
export function isEventHardDeleteCandidate(
  event: Pick<VisibleEvent, 'registration_count'>
): boolean {
  return event.registration_count === 0;
}
