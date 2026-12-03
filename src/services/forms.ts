import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  IsoTimestampSchema,
  OrgMembershipStatusSchema,
  type OrgMembershipStatus,
} from '../../shared/core-schema';
import {
  EventEvaluationMetricsSchema,
  FormCreateInputSchema,
  FormSchema,
  FormSubmissionSchema,
  FormUpdateInputSchema,
  OrgMembershipApplicationSchema,
  ReviewMembershipApplicationResultSchema,
  SubmitMembershipApplicationResultSchema,
  validateAndPruneFormAnswers,
  type EventEvaluationMetrics,
  type Form,
  type FormCreateInput,
  type FormSubmission,
  type FormUpdateInput,
  type OrgMembershipApplication,
  type ReviewMembershipApplicationResult,
  type SubmitMembershipApplicationResult,
} from '../../shared/forms';

const UuidSchema = z.string().uuid('Must be a valid UUID.');
const OrgMembershipReviewDecisionSchema = z.enum(['approved', 'rejected']);
const OrgMembershipApplicationsArraySchema = z.array(
  OrgMembershipApplicationSchema
);

const FORM_COLUMNS =
  'id, organization_id, event_id, form_type, title, schema_json, is_active, created_at, updated_at';
const FORM_SUBMISSION_COLUMNS =
  'id, form_id, profile_id, answers_json, submitted_at';

export class FormValidationError extends Error {
  readonly fieldErrors: Record<string, string>;

  constructor(
    fieldErrors: Record<string, string>,
    message = 'Please fix the highlighted form fields before submitting.'
  ) {
    super(message);
    this.name = 'FormValidationError';
    this.fieldErrors = fieldErrors;
  }
}

export interface FormsQueryResult<T> {
  data: T | null;
  error: { message: string; code?: string } | null;
}

export interface FormsSingleTerminal {
  single(): PromiseLike<FormsQueryResult<unknown>>;
}

export interface FormsUpdateFilterChain {
  eq(column: string, value: unknown): FormsUpdateFilterChain;
  select(columns?: string): FormsSingleTerminal;
}

export interface FormsListTerminal
  extends PromiseLike<FormsQueryResult<unknown[]>> {
  eq(column: string, value: unknown): FormsListTerminal;
  order(
    column: string,
    options?: { ascending?: boolean }
  ): FormsListTerminal;
  limit(count: number): PromiseLike<FormsQueryResult<unknown[]>>;
}

export interface FormsSelectChain {
  eq(column: string, value: unknown): FormsListTerminal;
  order(
    column: string,
    options?: { ascending?: boolean }
  ): FormsListTerminal;
}

export interface FormsTableBuilder {
  select(columns?: string): FormsSelectChain;
  insert(values: Record<string, unknown>): {
    select(columns?: string): FormsSingleTerminal;
  };
  update(values: Record<string, unknown>): FormsUpdateFilterChain;
}

export interface FormsSupabaseClient {
  from(relation: string): FormsTableBuilder;
  rpc(
    fn: string,
    params?: Record<string, unknown>
  ): PromiseLike<FormsQueryResult<unknown>>;
}

export function adaptFormsSupabaseClient(
  client: SupabaseClient
): FormsSupabaseClient {
  return client as unknown as FormsSupabaseClient;
}

export function formatFormServiceError(err: unknown, fallback: string): string {
  if (err instanceof FormValidationError) {
    return err.message;
  }
  if (err instanceof z.ZodError) {
    const issue = err.issues[0];
    if (!issue) {
      return fallback;
    }
    const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    return `${path}${issue.message || fallback}`;
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message.trim();
  }
  return fallback;
}

function parseAtBoundary<T>(
  schema: z.ZodType<T>,
  value: unknown,
  fallbackMessage: string
): T {
  const result = schema.safeParse(value);
  if (result.success) {
    return result.data;
  }
  throw new Error(formatFormServiceError(result.error, fallbackMessage));
}

function toSupabaseError(
  error: { message?: string } | null | undefined,
  fallback: string
): Error {
  const message =
    typeof error?.message === 'string' && error.message.trim().length > 0
      ? error.message.trim()
      : fallback;
  return new Error(message);
}

async function fetchSingleForm(
  client: FormsSupabaseClient,
  filterColumn: 'organization_id' | 'event_id',
  filterId: string,
  formType: 'membership' | 'post_event',
  options?: { includeInactive?: boolean }
): Promise<Form | null> {
  let query = client
    .from('forms')
    .select(FORM_COLUMNS)
    .eq(filterColumn, filterId)
    .eq('form_type', formType);

  if (!options?.includeInactive) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query
    .order('is_active', { ascending: false })
    .order('updated_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) {
    throw toSupabaseError(error, 'Failed to load form.');
  }

  if (!data || data.length === 0) {
    return null;
  }

  return parseAtBoundary(FormSchema, data[0], 'Invalid form payload.');
}

export async function fetchOrgMembershipForm(
  client: FormsSupabaseClient,
  organizationId: string,
  options?: { includeInactive?: boolean }
): Promise<Form | null> {
  const parsedOrgId = parseAtBoundary(
    UuidSchema,
    organizationId,
    'Invalid organization ID.'
  );
  return fetchSingleForm(
    client,
    'organization_id',
    parsedOrgId,
    'membership',
    options
  );
}

export async function fetchEventEvaluationForm(
  client: FormsSupabaseClient,
  eventId: string,
  options?: { includeInactive?: boolean }
): Promise<Form | null> {
  const parsedEventId = parseAtBoundary(
    UuidSchema,
    eventId,
    'Invalid event ID.'
  );
  return fetchSingleForm(
    client,
    'event_id',
    parsedEventId,
    'post_event',
    options
  );
}

export async function createForm(
  client: FormsSupabaseClient,
  input: FormCreateInput
): Promise<Form> {
  const parsedInput = parseAtBoundary(
    FormCreateInputSchema,
    input,
    'Invalid form creation input.'
  );

  const { data, error } = await client
    .from('forms')
    .insert(parsedInput)
    .select(FORM_COLUMNS)
    .single();

  if (error || !data) {
    throw toSupabaseError(error, 'Failed to create form.');
  }

  return parseAtBoundary(FormSchema, data, 'Invalid created form payload.');
}

export async function updateForm(
  client: FormsSupabaseClient,
  formId: string,
  input: FormUpdateInput,
  options?: { expectedUpdatedAt?: string }
): Promise<Form> {
  const parsedFormId = parseAtBoundary(UuidSchema, formId, 'Invalid form ID.');
  const parsedInput = parseAtBoundary(
    FormUpdateInputSchema,
    input,
    'Invalid form update input.'
  );
  const parsedExpectedUpdatedAt =
    options?.expectedUpdatedAt !== undefined
      ? parseAtBoundary(
          IsoTimestampSchema,
          options.expectedUpdatedAt,
          'Invalid expected updated_at timestamp.'
        )
      : undefined;

  let query = client
    .from('forms')
    .update(parsedInput)
    .eq('id', parsedFormId);

  if (parsedExpectedUpdatedAt !== undefined) {
    query = query.eq('updated_at', parsedExpectedUpdatedAt);
  }

  const { data, error } = await query.select(FORM_COLUMNS).single();

  if (parsedExpectedUpdatedAt !== undefined) {
    const errMsg =
      typeof error?.message === 'string' ? error.message.toLowerCase() : '';
    const isNoRowsError =
      error?.code === 'PGRST116' ||
      errMsg.includes('0 rows') ||
      errMsg.includes('cannot coerce');
    if ((!error && !data) || isNoRowsError) {
      throw new Error(
        'This form was updated by another officer. Reload the form and try again.'
      );
    }
  }

  if (error || !data) {
    throw toSupabaseError(error, 'Failed to update form.');
  }

  return parseAtBoundary(FormSchema, data, 'Invalid updated form payload.');
}

export async function fetchMyFormSubmission(
  client: FormsSupabaseClient,
  formId: string,
  profileId: string
): Promise<FormSubmission | null> {
  const parsedFormId = parseAtBoundary(UuidSchema, formId, 'Invalid form ID.');
  const parsedProfileId = parseAtBoundary(
    UuidSchema,
    profileId,
    'Invalid profile ID.'
  );

  const { data, error } = await client
    .from('form_submissions')
    .select(FORM_SUBMISSION_COLUMNS)
    .eq('form_id', parsedFormId)
    .eq('profile_id', parsedProfileId)
    .limit(1);

  if (error) {
    throw toSupabaseError(error, 'Failed to load form submission.');
  }

  if (!data || data.length === 0) {
    return null;
  }

  return parseAtBoundary(
    FormSubmissionSchema,
    data[0],
    'Invalid form submission payload.'
  );
}

export async function submitOrgMembershipApplication(
  client: FormsSupabaseClient,
  params: {
    organizationId: string;
    form?: Form | null;
    rawAnswers?: Record<string, unknown>;
  }
): Promise<SubmitMembershipApplicationResult> {
  const parsedOrgId = parseAtBoundary(
    UuidSchema,
    params.organizationId,
    'Invalid organization ID.'
  );

  let formId: string | null = null;
  let expectedUpdatedAt: string | null = null;
  let prunedAnswers: Record<string, unknown> = {};

  if (params.form) {
    const parsedForm = parseAtBoundary(
      FormSchema,
      params.form,
      'Invalid organization membership form.'
    );
    if (parsedForm.form_type !== 'membership') {
      throw new Error('Selected form is not an organization membership form.');
    }
    if (parsedForm.organization_id.toLowerCase() !== parsedOrgId.toLowerCase()) {
      throw new Error(
        'Selected form does not belong to the target organization.'
      );
    }

    const validation = validateAndPruneFormAnswers(
      parsedForm.schema_json,
      params.rawAnswers ?? {}
    );
    if (!validation.ok) {
      throw new FormValidationError(validation.fieldErrors);
    }

    formId = parsedForm.id;
    expectedUpdatedAt = parsedForm.updated_at;
    prunedAnswers = validation.prunedAnswers;
  }

  const { data, error } = await client.rpc(
    'submit_org_membership_application',
    {
      p_organization_id: parsedOrgId,
      p_form_id: formId,
      p_answers_json: prunedAnswers,
      p_expected_updated_at: expectedUpdatedAt,
    }
  );

  if (error || !data) {
    throw toSupabaseError(
      error,
      'Failed to submit organization membership application.'
    );
  }

  return parseAtBoundary(
    SubmitMembershipApplicationResultSchema,
    data,
    'Invalid membership application response.'
  );
}

export async function listOrgMembershipApplications(
  client: FormsSupabaseClient,
  organizationId: string,
  status?: OrgMembershipStatus
): Promise<OrgMembershipApplication[]> {
  const parsedOrgId = parseAtBoundary(
    UuidSchema,
    organizationId,
    'Invalid organization ID.'
  );
  const parsedStatus =
    status !== undefined
      ? parseAtBoundary(
          OrgMembershipStatusSchema,
          status,
          'Invalid membership status filter.'
        )
      : null;

  const { data, error } = await client.rpc('list_org_membership_applications', {
    p_organization_id: parsedOrgId,
    p_status: parsedStatus,
  });

  if (error) {
    throw toSupabaseError(error, 'Failed to load membership applications.');
  }

  return parseAtBoundary(
    OrgMembershipApplicationsArraySchema,
    data ?? [],
    'Invalid membership applications response.'
  );
}

export async function reviewOrgMembershipApplication(
  client: FormsSupabaseClient,
  membershipId: string,
  status: 'approved' | 'rejected',
  expectedCreatedAt?: string | null
): Promise<ReviewMembershipApplicationResult> {
  const parsedMembershipId = parseAtBoundary(
    UuidSchema,
    membershipId,
    'Invalid membership ID.'
  );
  const parsedStatus = parseAtBoundary(
    OrgMembershipReviewDecisionSchema,
    status,
    'Review decision must be approved or rejected.'
  );

  const { data, error } = await client.rpc('review_org_membership_application', {
    p_membership_id: parsedMembershipId,
    p_status: parsedStatus,
    p_expected_created_at: expectedCreatedAt ?? null,
  });

  if (error || !data) {
    throw toSupabaseError(error, 'Failed to review membership application.');
  }

  return parseAtBoundary(
    ReviewMembershipApplicationResultSchema,
    data,
    'Invalid membership review response.'
  );
}

export async function submitPostEventEvaluation(
  client: FormsSupabaseClient,
  params: {
    eventId: string;
    form: Form;
    rawAnswers: Record<string, unknown>;
  }
): Promise<FormSubmission> {
  const parsedEventId = parseAtBoundary(
    UuidSchema,
    params.eventId,
    'Invalid event ID.'
  );
  const parsedForm = parseAtBoundary(
    FormSchema,
    params.form,
    'Invalid event evaluation form.'
  );
  if (parsedForm.form_type !== 'post_event') {
    throw new Error('Selected form is not a post-event evaluation form.');
  }
  if (
    parsedForm.event_id === null ||
    parsedForm.event_id.toLowerCase() !== parsedEventId.toLowerCase()
  ) {
    throw new Error('Selected form does not belong to the target event.');
  }

  const validation = validateAndPruneFormAnswers(
    parsedForm.schema_json,
    params.rawAnswers
  );
  if (!validation.ok) {
    throw new FormValidationError(validation.fieldErrors);
  }

  const { data, error } = await client.rpc('submit_post_event_evaluation', {
    p_event_id: parsedEventId,
    p_answers_json: validation.prunedAnswers,
    p_form_id: parsedForm.id,
    p_expected_updated_at: parsedForm.updated_at,
  });

  if (error || !data) {
    throw toSupabaseError(error, 'Failed to submit event evaluation.');
  }

  return parseAtBoundary(
    FormSubmissionSchema,
    data,
    'Invalid event evaluation submission response.'
  );
}

export async function fetchEventEvaluationMetrics(
  client: FormsSupabaseClient,
  eventId: string
): Promise<EventEvaluationMetrics> {
  const parsedEventId = parseAtBoundary(
    UuidSchema,
    eventId,
    'Invalid event ID.'
  );

  const { data, error } = await client.rpc('get_event_evaluation_metrics', {
    p_event_id: parsedEventId,
  });

  if (error || !data) {
    throw toSupabaseError(error, 'Failed to load event evaluation metrics.');
  }

  return parseAtBoundary(
    EventEvaluationMetricsSchema,
    data,
    'Invalid event evaluation metrics response.'
  );
}
