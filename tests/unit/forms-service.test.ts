import { createElement, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTrackedQueryClient } from './query-test-utils';
import type { OrgMembership } from '../../shared/core-schema';
import type {
  EventEvaluationMetrics,
  Form,
  FormSchemaJson,
  FormSubmission,
  OrgMembershipApplication,
} from '../../shared/forms';
import {
  useEventEvaluationForms,
  type UseEventEvaluationFormsParams,
} from '../../src/hooks/useEventEvaluationForms';
import {
  useOrgMembershipForms,
  type UseOrgMembershipFormsParams,
} from '../../src/hooks/useOrgMembershipForms';
import {
  adaptFormsSupabaseClient,
  createForm,
  fetchEventEvaluationForm,
  fetchEventEvaluationMetrics,
  fetchMyFormSubmission,
  fetchOrgMembershipForm,
  FormValidationError,
  listOrgMembershipApplications,
  reviewOrgMembershipApplication,
  submitOrgMembershipApplication,
  submitPostEventEvaluation,
  updateForm,
  type FormsQueryResult,
  type FormsSupabaseClient,
} from '../../src/services/forms';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '11111111-1111-4111-8111-111111111112';
const EVENT_A_ID = '22222222-2222-4222-8222-222222222221';
const EVENT_B_ID = '22222222-2222-4222-8222-222222222222';
const FORM_A_ID = '33333333-3333-4333-8333-333333333331';

function renderHookWithQuery<Result, Props>(
  renderCallback: (props: Props) => Result,
  options?: { initialProps?: NoInfer<Props> }
) {
  const queryClient = createTrackedQueryClient();
  return renderHook(renderCallback, {
    ...options,
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
}
const FORM_B_ID = '33333333-3333-4333-8333-333333333332';
const FORM_C_ID = '33333333-3333-4333-8333-333333333333';
const PROFILE_ID = '44444444-4444-4444-8444-444444444441';
const PROFILE_B_ID = '44444444-4444-4444-8444-444444444442';
const MEMBERSHIP_ID = '55555555-5555-4555-8555-555555555551';
const SUBMISSION_ID = '66666666-6666-4666-8666-666666666661';
const NOTIFICATION_ID = '77777777-7777-4777-8777-777777777771';
const ISO_NOW = '2026-12-03T10:00:00Z';

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const MEMBERSHIP_SCHEMA: FormSchemaJson = {
  version: 1,
  fields: [
    {
      id: 'track',
      type: 'single_choice',
      label: 'Preferred Track',
      required: true,
      options: ['Member', 'Volunteer'],
    },
    {
      id: 'availability',
      type: 'short_text',
      label: 'Volunteer Availability',
      required: true,
      visibleIf: { fieldId: 'track', equals: 'Volunteer' },
    },
  ],
};

const EVALUATION_SCHEMA: FormSchemaJson = {
  version: 1,
  fields: [
    {
      id: 'rating',
      type: 'rating_1_5',
      label: 'Session Rating',
      required: true,
    },
    {
      id: 'improve_note',
      type: 'short_text',
      label: 'What can we improve?',
      required: true,
      visibleIf: { fieldId: 'rating', equals: 2 },
    },
  ],
};

function makeForm(overrides: Partial<Form> = {}): Form {
  return {
    id: FORM_A_ID,
    organization_id: ORG_A_ID,
    event_id: null,
    form_type: 'membership',
    title: 'Org Membership Form',
    schema_json: MEMBERSHIP_SCHEMA,
    is_active: true,
    created_at: ISO_NOW,
    updated_at: ISO_NOW,
    ...overrides,
  };
}

function makeSubmission(overrides: Partial<FormSubmission> = {}): FormSubmission {
  return {
    id: SUBMISSION_ID,
    form_id: FORM_A_ID,
    profile_id: PROFILE_ID,
    answers_json: { track: 'Member' },
    submitted_at: ISO_NOW,
    ...overrides,
  };
}

function makeMembership(overrides: Partial<OrgMembership> = {}): OrgMembership {
  return {
    id: MEMBERSHIP_ID,
    profile_id: PROFILE_ID,
    organization_id: ORG_A_ID,
    role: 'member',
    status: 'pending',
    submission_id: SUBMISSION_ID,
    created_at: ISO_NOW,
    ...overrides,
  };
}

function makeApplication(
  overrides: Partial<OrgMembershipApplication> = {}
): OrgMembershipApplication {
  return {
    membershipId: MEMBERSHIP_ID,
    organizationId: ORG_A_ID,
    profileId: PROFILE_ID,
    displayName: 'Juan Dela Cruz',
    role: 'member',
    status: 'pending',
    submissionId: SUBMISSION_ID,
    answersJson: { track: 'Member' },
    submittedAt: ISO_NOW,
    createdAt: ISO_NOW,
    ...overrides,
  };
}

function makeMetrics(
  overrides: Partial<EventEvaluationMetrics> = {}
): EventEvaluationMetrics {
  return {
    eventId: EVENT_A_ID,
    formId: FORM_A_ID,
    formTitle: 'Event Evaluation',
    isActive: true,
    totalResponses: 2,
    fields: [
      {
        fieldId: 'rating',
        label: 'Session Rating',
        type: 'rating_1_5',
        answeredCount: 2,
        averageRating: 4.5,
        distribution: [
          { rating: 1, count: 0, percentage: 0 },
          { rating: 2, count: 0, percentage: 0 },
          { rating: 3, count: 0, percentage: 0 },
          { rating: 4, count: 1, percentage: 50 },
          { rating: 5, count: 1, percentage: 50 },
        ],
      },
    ],
    ...overrides,
  };
}

interface RecordedSelectQuery {
  relation: string;
  columns?: string;
  eqs: Array<[string, unknown]>;
  orders: Array<[string, { ascending?: boolean } | undefined]>;
  limitCount?: number;
}

interface MockFormsClientController {
  client: FormsSupabaseClient;
  selectQueries: RecordedSelectQuery[];
  inserts: Array<{ relation: string; values: Record<string, unknown> }>;
  updates: Array<{
    relation: string;
    values: Record<string, unknown>;
    eqs: Array<[string, unknown]>;
  }>;
  rpcCalls: Array<{ fn: string; params: Record<string, unknown> | undefined }>;
}

function createMockFormsClient(handlers: {
  onSelect?: (
    query: RecordedSelectQuery
  ) => Promise<FormsQueryResult<unknown[]>> | FormsQueryResult<unknown[]>;
  onInsert?: (
    relation: string,
    values: Record<string, unknown>
  ) => Promise<FormsQueryResult<unknown>> | FormsQueryResult<unknown>;
  onUpdate?: (
    relation: string,
    values: Record<string, unknown>,
    eqs: Array<[string, unknown]>
  ) => Promise<FormsQueryResult<unknown>> | FormsQueryResult<unknown>;
  onRpc?: (
    fn: string,
    params: Record<string, unknown> | undefined
  ) => Promise<FormsQueryResult<unknown>> | FormsQueryResult<unknown>;
}): MockFormsClientController {
  const selectQueries: RecordedSelectQuery[] = [];
  const inserts: Array<{ relation: string; values: Record<string, unknown> }> =
    [];
  const updates: Array<{
    relation: string;
    values: Record<string, unknown>;
    eqs: Array<[string, unknown]>;
  }> = [];
  const rpcCalls: Array<{
    fn: string;
    params: Record<string, unknown> | undefined;
  }> = [];

  const client: FormsSupabaseClient = {
    from(relation: string) {
      return {
        select(columns?: string) {
          const query: RecordedSelectQuery = {
            relation,
            columns,
            eqs: [],
            orders: [],
          };

          const executeSelect = () => {
            selectQueries.push({
              relation: query.relation,
              columns: query.columns,
              eqs: [...query.eqs],
              orders: [...query.orders],
              limitCount: query.limitCount,
            });
            return Promise.resolve(
              handlers.onSelect
                ? handlers.onSelect(query)
                : { data: [], error: null }
            );
          };

          const terminal = {
            eq(column: string, value: unknown) {
              query.eqs.push([column, value]);
              return terminal;
            },
            order(column: string, options?: { ascending?: boolean }) {
              query.orders.push([column, options]);
              return terminal;
            },
            limit(count: number) {
              query.limitCount = count;
              return executeSelect();
            },
            then<TResult1 = FormsQueryResult<unknown[]>, TResult2 = never>(
              onfulfilled?:
                | ((
                    value: FormsQueryResult<unknown[]>
                  ) => TResult1 | PromiseLike<TResult1>)
                | null,
              onrejected?:
                | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
                | null
            ) {
              return executeSelect().then(onfulfilled, onrejected);
            },
          };

          return terminal;
        },

        insert(values: Record<string, unknown>) {
          return {
            select() {
              return {
                single() {
                  inserts.push({ relation, values });
                  return Promise.resolve(
                    handlers.onInsert
                      ? handlers.onInsert(relation, values)
                      : { data: null, error: { message: 'No insert handler' } }
                  );
                },
              };
            },
          };
        },

        update(values: Record<string, unknown>) {
          const eqs: Array<[string, unknown]> = [];
          const chain = {
            eq(column: string, value: unknown) {
              eqs.push([column, value]);
              return chain;
            },
            select() {
              return {
                single() {
                  updates.push({ relation, values, eqs });
                  return Promise.resolve(
                    handlers.onUpdate
                      ? handlers.onUpdate(relation, values, eqs)
                      : {
                          data: null,
                          error: { message: 'No update handler' },
                        }
                  );
                },
              };
            },
          };
          return chain;
        },
      };
    },

    rpc(fn: string, params?: Record<string, unknown>) {
      rpcCalls.push({ fn, params });
      return Promise.resolve(
        handlers.onRpc
          ? handlers.onRpc(fn, params)
          : { data: null, error: { message: `Unhandled RPC ${fn}` } }
      );
    },
  };

  return { client, selectQueries, inserts, updates, rpcCalls };
}

describe('forms service', () => {
  it('adapts a SupabaseClient without wrapping its methods', () => {
    const mockRaw = { from: jest.fn(), rpc: jest.fn() };
    const adapted = adaptFormsSupabaseClient(
      mockRaw as unknown as SupabaseClient
    );
    expect(adapted).toBe(mockRaw);
  });

  it('fetches org membership and post-event forms with active filtering by default and optional includeInactive', async () => {
    const orgForm = makeForm();
    const eventForm = makeForm({
      id: FORM_B_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'Event Eval Form',
      schema_json: EVALUATION_SCHEMA,
      is_active: false,
    });

    const mock = createMockFormsClient({
      onSelect: (query) => {
        const isMembership = query.eqs.some(
          ([col, val]) => col === 'form_type' && val === 'membership'
        );
        return {
          data: [isMembership ? orgForm : eventForm],
          error: null,
        };
      },
    });

    const loadedOrg = await fetchOrgMembershipForm(mock.client, ORG_A_ID);
    expect(loadedOrg).toEqual(orgForm);
    expect(mock.selectQueries[0].eqs).toEqual([
      ['organization_id', ORG_A_ID],
      ['form_type', 'membership'],
      ['is_active', true],
    ]);
    expect(mock.selectQueries[0].orders).toEqual([
      ['is_active', { ascending: false }],
      ['updated_at', { ascending: false }],
      ['created_at', { ascending: false }],
    ]);
    expect(mock.selectQueries[0].limitCount).toBe(1);

    const loadedEvent = await fetchEventEvaluationForm(mock.client, EVENT_A_ID, {
      includeInactive: true,
    });
    expect(loadedEvent).toEqual(eventForm);
    expect(mock.selectQueries[1].eqs).toEqual([
      ['event_id', EVENT_A_ID],
      ['form_type', 'post_event'],
    ]);
    expect(mock.selectQueries[1].limitCount).toBe(1);
  });

  it('returns null when no form or submission exists and rejects malformed payloads', async () => {
    const emptyMock = createMockFormsClient({
      onSelect: () => ({ data: [], error: null }),
    });
    await expect(
      fetchOrgMembershipForm(emptyMock.client, ORG_A_ID)
    ).resolves.toBeNull();
    await expect(
      fetchMyFormSubmission(emptyMock.client, FORM_A_ID, PROFILE_ID)
    ).resolves.toBeNull();

    const invalidPayloadMock = createMockFormsClient({
      onSelect: () => ({ data: [{ id: 'not-a-uuid' }], error: null }),
    });
    await expect(
      fetchEventEvaluationForm(invalidPayloadMock.client, EVENT_A_ID)
    ).rejects.toThrow();
    await expect(
      fetchOrgMembershipForm(invalidPayloadMock.client, 'bad-uuid')
    ).rejects.toThrow(/uuid/i);
  });

  it('validates createForm and updateForm at the boundary and surfaces Supabase errors', async () => {
    const created = makeForm();
    const updated = makeForm({ title: 'Updated Org Form', is_active: false });
    const mock = createMockFormsClient({
      onInsert: () => ({ data: created, error: null }),
      onUpdate: () => ({ data: updated, error: null }),
    });

    const createRes = await createForm(mock.client, {
      organization_id: ORG_A_ID,
      event_id: null,
      form_type: 'membership',
      title: 'Org Membership Form',
      schema_json: MEMBERSHIP_SCHEMA,
      is_active: true,
    });
    expect(createRes).toEqual(created);
    expect(mock.inserts).toHaveLength(1);

    const updateRes = await updateForm(mock.client, FORM_A_ID, {
      title: 'Updated Org Form',
      is_active: false,
    });
    expect(updateRes).toEqual(updated);
    expect(mock.updates[0].eqs).toEqual([['id', FORM_A_ID]]);

    await expect(
      createForm(mock.client, {
        organization_id: ORG_A_ID,
        event_id: EVENT_A_ID,
        form_type: 'membership',
        title: 'Invalid Scope',
        schema_json: MEMBERSHIP_SCHEMA,
        is_active: true,
      })
    ).rejects.toThrow(/event_id = null/i);

    await expect(updateForm(mock.client, FORM_A_ID, {})).rejects.toThrow(
      /at least one form field/i
    );

    const failingMock = createMockFormsClient({
      onInsert: () => ({
        data: null,
        error: { message: 'new row violates row-level security policy' },
      }),
    });
    await expect(
      createForm(failingMock.client, {
        organization_id: ORG_A_ID,
        event_id: null,
        form_type: 'membership',
        title: 'Org Membership Form',
        schema_json: MEMBERSHIP_SCHEMA,
        is_active: true,
      })
    ).rejects.toThrow(/row-level security policy/);
  });

  it('prunes hidden answers before submitOrgMembershipApplication RPC and skips RPC on FormValidationError', async () => {
    const membership = makeMembership();
    const submission = makeSubmission({ answers_json: { track: 'Member' } });
    const mock = createMockFormsClient({
      onRpc: () => ({
        data: { membership, submission },
        error: null,
      }),
    });
    const form = makeForm();

    // Invalid: track=Volunteer makes required `availability` visible and missing -> must throw FormValidationError and NOT call RPC.
    let capturedError: unknown;
    try {
      await submitOrgMembershipApplication(mock.client, {
        organizationId: ORG_A_ID,
        form,
        rawAnswers: { track: 'Volunteer', availability: '   ' },
      });
    } catch (err) {
      capturedError = err;
    }

    expect(capturedError).toBeInstanceOf(FormValidationError);
    expect((capturedError as FormValidationError).fieldErrors).toEqual({
      availability: 'This field is required.',
    });
    expect(mock.rpcCalls).toHaveLength(0);

    // Valid with stale hidden answer: track=Member hides `availability`, so it must be pruned before RPC.
    const result = await submitOrgMembershipApplication(mock.client, {
      organizationId: ORG_A_ID,
      form,
      rawAnswers: { track: 'Member', availability: 'Weekends only' },
    });

    expect(result).toEqual({ membership, submission });
    expect(mock.rpcCalls).toEqual([
      {
        fn: 'submit_org_membership_application',
        params: {
          p_organization_id: ORG_A_ID,
          p_form_id: FORM_A_ID,
          p_answers_json: { track: 'Member' },
          p_expected_updated_at: ISO_NOW,
        },
      },
    ]);
  });

  it('parses +00:00 Postgres timestamp offsets cleanly through submitOrgMembershipApplication', async () => {
    const pgFormUpdatedAt = '2026-12-03T10:15:30.123456+00:00';
    const pgForm = makeForm({
      created_at: '2026-12-03T09:00:00+00:00',
      updated_at: pgFormUpdatedAt,
    });
    const membership = makeMembership({
      created_at: '2026-12-03T10:16:00+00:00',
    });
    const submission = makeSubmission({
      answers_json: { track: 'Member' },
      submitted_at: '2026-12-03T10:16:00+00:00',
    });
    const mock = createMockFormsClient({
      onRpc: () => ({
        data: { membership, submission },
        error: null,
      }),
    });

    const result = await submitOrgMembershipApplication(mock.client, {
      organizationId: ORG_A_ID,
      form: pgForm,
      rawAnswers: { track: 'Member' },
    });

    expect(result).toEqual({ membership, submission });
    expect(mock.rpcCalls).toEqual([
      {
        fn: 'submit_org_membership_application',
        params: {
          p_organization_id: ORG_A_ID,
          p_form_id: FORM_A_ID,
          p_answers_json: { track: 'Member' },
          p_expected_updated_at: pgFormUpdatedAt,
        },
      },
    ]);
  });

  it('supports formless org membership application with p_form_id = null', async () => {
    const membership = makeMembership({ submission_id: null });
    const mock = createMockFormsClient({
      onRpc: () => ({
        data: { membership, submission: null },
        error: null,
      }),
    });

    const result = await submitOrgMembershipApplication(mock.client, {
      organizationId: ORG_A_ID,
    });

    expect(result).toEqual({ membership, submission: null });
    expect(mock.rpcCalls).toEqual([
      {
        fn: 'submit_org_membership_application',
        params: {
          p_organization_id: ORG_A_ID,
          p_form_id: null,
          p_answers_json: {},
          p_expected_updated_at: null,
        },
      },
    ]);
  });

  it('prunes hidden answers before submitPostEventEvaluation RPC and skips RPC on FormValidationError', async () => {
    const evalForm = makeForm({
      id: FORM_B_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'Event Evaluation',
      schema_json: EVALUATION_SCHEMA,
    });
    const submission = makeSubmission({
      form_id: FORM_B_ID,
      answers_json: { rating: 5 },
    });
    const mock = createMockFormsClient({
      onRpc: () => ({ data: submission, error: null }),
    });

    let capturedError: unknown;
    try {
      await submitPostEventEvaluation(mock.client, {
        eventId: EVENT_A_ID,
        form: evalForm,
        rawAnswers: { rating: 2 },
      });
    } catch (err) {
      capturedError = err;
    }

    expect(capturedError).toBeInstanceOf(FormValidationError);
    expect((capturedError as FormValidationError).fieldErrors).toEqual({
      improve_note: 'This field is required.',
    });
    expect(mock.rpcCalls).toHaveLength(0);

    const saved = await submitPostEventEvaluation(mock.client, {
      eventId: EVENT_A_ID,
      form: evalForm,
      rawAnswers: { rating: 5, improve_note: 'Stale hidden text' },
    });
    expect(saved).toEqual(submission);
    expect(mock.rpcCalls).toEqual([
      {
        fn: 'submit_post_event_evaluation',
        params: {
          p_event_id: EVENT_A_ID,
          p_answers_json: { rating: 5 },
          p_form_id: FORM_B_ID,
          p_expected_updated_at: ISO_NOW,
        },
      },
    ]);
  });

  it('validates listOrgMembershipApplications, reviewOrgMembershipApplication, and fetchEventEvaluationMetrics responses', async () => {
    const app = makeApplication();
    const reviewedMembership = makeMembership({ status: 'approved' });
    const metrics = makeMetrics();

    const mock = createMockFormsClient({
      onRpc: (fn) => {
        if (fn === 'list_org_membership_applications') {
          return { data: [app], error: null };
        }
        if (fn === 'review_org_membership_application') {
          return {
            data: {
              membership: reviewedMembership,
              notificationId: NOTIFICATION_ID,
            },
            error: null,
          };
        }
        if (fn === 'get_event_evaluation_metrics') {
          return { data: metrics, error: null };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const apps = await listOrgMembershipApplications(
      mock.client,
      ORG_A_ID,
      'pending'
    );
    expect(apps).toEqual([app]);
    expect(mock.rpcCalls[0]).toEqual({
      fn: 'list_org_membership_applications',
      params: { p_organization_id: ORG_A_ID, p_status: 'pending' },
    });

    const reviewRes = await reviewOrgMembershipApplication(
      mock.client,
      MEMBERSHIP_ID,
      'approved',
      ISO_NOW
    );
    expect(reviewRes).toEqual({
      membership: reviewedMembership,
      notificationId: NOTIFICATION_ID,
    });
    expect(mock.rpcCalls[1]).toEqual({
      fn: 'review_org_membership_application',
      params: {
        p_membership_id: MEMBERSHIP_ID,
        p_status: 'approved',
        p_expected_created_at: ISO_NOW,
      },
    });

    const metricsRes = await fetchEventEvaluationMetrics(mock.client, EVENT_A_ID);
    expect(metricsRes).toEqual(metrics);
    expect(mock.rpcCalls[2]).toEqual({
      fn: 'get_event_evaluation_metrics',
      params: { p_event_id: EVENT_A_ID },
    });

    // Boundary failure when RPC returns malformed data or error
    const badMock = createMockFormsClient({
      onRpc: (fn) => {
        if (fn === 'list_org_membership_applications') {
          return { data: [{ membershipId: 'bad' }], error: null };
        }
        return { data: null, error: { message: 'Permission denied' } };
      },
    });

    await expect(
      listOrgMembershipApplications(badMock.client, ORG_A_ID)
    ).rejects.toThrow(/uuid/i);
    await expect(
      reviewOrgMembershipApplication(badMock.client, MEMBERSHIP_ID, 'rejected')
    ).rejects.toThrow('Permission denied');
    await expect(
      fetchEventEvaluationMetrics(badMock.client, EVENT_A_ID)
    ).rejects.toThrow('Permission denied');
  });

  it('updateForm enforces optimistic expectedUpdatedAt check and throws conflict error on 0-row mismatch', async () => {
    const staleTimestamp = '2026-12-03T10:00:00Z';
    const updated = makeForm({ title: 'Optimistic Update' });

    const okMock = createMockFormsClient({
      onUpdate: () => ({ data: updated, error: null }),
    });
    const res = await updateForm(
      okMock.client,
      FORM_A_ID,
      { title: 'Optimistic Update' },
      { expectedUpdatedAt: staleTimestamp }
    );
    expect(res).toEqual(updated);
    expect(okMock.updates[0].eqs).toEqual([
      ['id', FORM_A_ID],
      ['updated_at', staleTimestamp],
    ]);

    const pgrst116Mock = createMockFormsClient({
      onUpdate: () => ({
        data: null,
        error: {
          code: 'PGRST116',
          message: 'JSON object requested, multiple (or no) rows returned',
        },
      }),
    });
    await expect(
      updateForm(
        pgrst116Mock.client,
        FORM_A_ID,
        { title: 'Stale Write' },
        { expectedUpdatedAt: staleTimestamp }
      )
    ).rejects.toThrow(/updated by another officer/i);

    const zeroRowsMock = createMockFormsClient({
      onUpdate: () => ({
        data: null,
        error: { message: 'Cannot coerce the result to a single JSON object (0 rows)' },
      }),
    });
    await expect(
      updateForm(
        zeroRowsMock.client,
        FORM_A_ID,
        { title: 'Stale Write' },
        { expectedUpdatedAt: staleTimestamp }
      )
    ).rejects.toThrow(/updated by another officer/i);

    const emptyDataMock = createMockFormsClient({
      onUpdate: () => ({ data: null, error: null }),
    });
    await expect(
      updateForm(
        emptyDataMock.client,
        FORM_A_ID,
        { title: 'Stale Write' },
        { expectedUpdatedAt: staleTimestamp }
      )
    ).rejects.toThrow(/updated by another officer/i);

    const rlsErrorMock = createMockFormsClient({
      onUpdate: () => ({
        data: null,
        error: { message: 'new row violates row-level security policy' },
      }),
    });
    await expect(
      updateForm(
        rlsErrorMock.client,
        FORM_A_ID,
        { title: 'Blocked Write' },
        { expectedUpdatedAt: staleTimestamp }
      )
    ).rejects.toThrow(/row-level security policy/i);
  });
});

describe('useOrgMembershipForms hook', () => {
  it('loads form, submission, and applications, supports save/submit/review, and discards stale org switches', async () => {
    const orgAForm = makeForm({ id: FORM_A_ID, organization_id: ORG_A_ID });
    const orgBForm = makeForm({
      id: FORM_B_ID,
      organization_id: ORG_B_ID,
      title: 'Org B Form',
    });
    const orgAApp = makeApplication({ organizationId: ORG_A_ID });
    const orgBApp = makeApplication({
      membershipId: '55555555-5555-4555-8555-555555555552',
      organizationId: ORG_B_ID,
      displayName: 'Maria Santos',
    });
    const orgBApprovedApp = makeApplication({
      membershipId: '55555555-5555-4555-8555-555555555553',
      organizationId: ORG_B_ID,
      displayName: 'Pedro Reyes',
      status: 'approved',
    });
    const orgADeferred = createDeferred<FormsQueryResult<unknown[]>>();
    const onMembershipChanged = jest.fn();

    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          const orgPair = query.eqs.find(([col]) => col === 'organization_id');
          if (orgPair?.[1] === ORG_A_ID) {
            return orgADeferred.promise;
          }
          return { data: [orgBForm], error: null };
        }
        return { data: [], error: null };
      },
      onRpc: (fn, params) => {
        if (fn === 'list_org_membership_applications') {
          if (params?.p_organization_id === ORG_A_ID) {
            return { data: [orgAApp], error: null };
          }
          if (params?.p_status === 'approved') {
            return { data: [orgBApprovedApp], error: null };
          }
          if (params?.p_status === null) {
            return { data: [orgBApp, orgBApprovedApp], error: null };
          }
          return { data: [orgBApp], error: null };
        }
        if (fn === 'review_org_membership_application') {
          return {
            data: {
              membership: makeMembership({
                id: orgBApp.membershipId,
                organization_id: ORG_B_ID,
                status: 'approved',
              }),
              notificationId: NOTIFICATION_ID,
            },
            error: null,
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
      onUpdate: () => ({
        data: { ...orgBForm, title: 'Org B Updated' },
        error: null,
      }),
    });

    const hook = await renderHookWithQuery(
      (props: UseOrgMembershipFormsParams) => useOrgMembershipForms(props),
      {
        initialProps: {
          client: mock.client,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
          onMembershipChanged,
        },
      }
    );

    expect(hook.result.current.loading).toBe(true);

    // Switch to Org B before Org A finishes loading
    await hook.rerender({
      client: mock.client,
      organizationId: ORG_B_ID,
      profileId: PROFILE_ID,
      canManage: true,
      onMembershipChanged,
    });

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.form?.id).toBe(FORM_B_ID);
    });
    expect(hook.result.current.applications).toEqual([orgBApp]);
    expect(
      mock.rpcCalls.filter(
        (call) => call.fn === 'list_org_membership_applications'
      )
    ).toContainEqual({
      fn: 'list_org_membership_applications',
      params: { p_organization_id: ORG_B_ID, p_status: 'pending' },
    });

    // Lazy fetch for historical approved/all applications
    await act(async () => {
      await hook.result.current.loadApplications('approved');
    });
    expect(hook.result.current.applications).toEqual([orgBApprovedApp]);
    expect(
      mock.rpcCalls[mock.rpcCalls.length - 1]
    ).toEqual({
      fn: 'list_org_membership_applications',
      params: { p_organization_id: ORG_B_ID, p_status: 'approved' },
    });

    await act(async () => {
      await hook.result.current.loadApplications();
    });
    expect(hook.result.current.applications).toEqual([
      orgBApp,
      orgBApprovedApp,
    ]);
    expect(
      mock.rpcCalls[mock.rpcCalls.length - 1]
    ).toEqual({
      fn: 'list_org_membership_applications',
      params: { p_organization_id: ORG_B_ID, p_status: null },
    });

    // Reset back to pending list before review assertion
    await act(async () => {
      await hook.result.current.loadApplications('pending');
    });

    // Resolve stale Org A load now — must NOT overwrite Org B state
    await act(async () => {
      orgADeferred.resolve({ data: [orgAForm], error: null });
    });

    expect(hook.result.current.form?.id).toBe(FORM_B_ID);
    expect(hook.result.current.applications).toEqual([orgBApp]);

    // Update Org B form
    await act(async () => {
      const ok = await hook.result.current.saveForm({
        title: 'Org B Updated',
        schema_json: MEMBERSHIP_SCHEMA,
        is_active: true,
      });
      expect(ok).toBe(true);
    });
    expect(hook.result.current.form?.title).toBe('Org B Updated');
    expect(hook.result.current.actionMessage).toBe('Membership form updated.');

    // Review application updates list & invokes callback
    await act(async () => {
      const ok = await hook.result.current.reviewApplication(
        orgBApp.membershipId,
        'approved'
      );
      expect(ok).toBe(true);
    });
    expect(hook.result.current.applications[0].status).toBe('approved');
    expect(onMembershipChanged).toHaveBeenCalledTimes(1);

    await act(async () => {
      hook.result.current.clearMessages();
    });
    expect(hook.result.current.actionMessage).toBeNull();
    expect(hook.result.current.errorMessage).toBeNull();

    await hook.unmount();
  });

  it('guards double-tap submitApplication via mutatingRef and populates fieldErrors on validation failure', async () => {
    const activeForm = makeForm();
    const submission = makeSubmission();
    const membership = makeMembership();
    const submitDeferred = createDeferred<FormsQueryResult<unknown>>();
    const onMembershipChanged = jest.fn();

    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          return { data: [activeForm], error: null };
        }
        return { data: [], error: null };
      },
      onRpc: (fn) => {
        if (fn === 'submit_org_membership_application') {
          return submitDeferred.promise;
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const hook = await renderHookWithQuery(
      (props: UseOrgMembershipFormsParams) => useOrgMembershipForms(props),
      {
        initialProps: {
          client: mock.client,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: false,
          onMembershipChanged,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.form?.id).toBe(FORM_A_ID);
    });

    // Validation error populates fieldErrors without calling RPC
    await act(async () => {
      const ok = await hook.result.current.submitApplication({});
      expect(ok).toBe(false);
    });
    expect(hook.result.current.fieldErrors).toEqual({
      track: 'Please select an option.',
    });
    expect(mock.rpcCalls).toHaveLength(0);

    // Concurrent double-submit: second call returns false immediately without calling RPC a second time
    let firstPromise!: Promise<boolean>;
    let secondResult!: boolean;
    await act(async () => {
      firstPromise = hook.result.current.submitApplication({ track: 'Member' });
      secondResult = await hook.result.current.submitApplication({
        track: 'Member',
      });
    });

    expect(secondResult).toBe(false);
    expect(mock.rpcCalls).toHaveLength(1);
    expect(hook.result.current.mutating).toBe(true);

    await act(async () => {
      submitDeferred.resolve({
        data: { membership, submission },
        error: null,
      });
      const firstResult = await firstPromise;
      expect(firstResult).toBe(true);
    });

    expect(hook.result.current.mutating).toBe(false);
    expect(hook.result.current.mySubmission).toEqual(submission);
    expect(hook.result.current.fieldErrors).toEqual({});
    expect(onMembershipChanged).toHaveBeenCalledWith(membership);

    await hook.unmount();
  });

  it('unlocks mutating on org switch mid-mutation, discards stale completion, and auto-reloads replacement form on stale error', async () => {
    const orgAForm = makeForm({ id: FORM_A_ID, organization_id: ORG_A_ID });
    const orgBForm = makeForm({ id: FORM_B_ID, organization_id: ORG_B_ID });
    const replacementUpdatedAt = '2026-12-03T11:00:00Z';
    const orgBUpdatedForm = makeForm({
      id: FORM_C_ID,
      organization_id: ORG_B_ID,
      title: 'Refreshed Org B Form',
      updated_at: replacementUpdatedAt,
    });
    const replacementMembership = makeMembership({
      id: MEMBERSHIP_ID,
      organization_id: ORG_B_ID,
    });
    const replacementSubmission = makeSubmission({
      form_id: FORM_C_ID,
      answers_json: { track: 'Member' },
    });
    const slowOrgASubmit = createDeferred<FormsQueryResult<unknown>>();
    const slowOrgBSubmit = createDeferred<FormsQueryResult<unknown>>();
    let orgBFormFetchCount = 0;
    let orgBSubmitAttempt = 0;

    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          const orgPair = query.eqs.find(([col]) => col === 'organization_id');
          if (orgPair?.[1] === ORG_A_ID) {
            return { data: [orgAForm], error: null };
          }
          orgBFormFetchCount += 1;
          return {
            data: [orgBFormFetchCount === 1 ? orgBForm : orgBUpdatedForm],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      onRpc: (fn, params) => {
        if (fn === 'submit_org_membership_application') {
          if (params?.p_organization_id === ORG_A_ID) {
            return slowOrgASubmit.promise;
          }
          orgBSubmitAttempt += 1;
          if (orgBSubmitAttempt === 1) {
            return slowOrgBSubmit.promise;
          }
          return {
            data: {
              membership: replacementMembership,
              submission: replacementSubmission,
            },
            error: null,
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const hook = await renderHookWithQuery(
      (props: UseOrgMembershipFormsParams) => useOrgMembershipForms(props),
      {
        initialProps: {
          client: mock.client,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: false,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.form?.id).toBe(FORM_A_ID);
    });

    let orgASubmitPromise!: Promise<boolean>;
    await act(async () => {
      orgASubmitPromise = hook.result.current.submitApplication({
        track: 'Member',
      });
    });
    expect(hook.result.current.mutating).toBe(true);

    // Switch to Org B while Org A submit is still in flight -> must immediately unlock
    await hook.rerender({
      client: mock.client,
      organizationId: ORG_B_ID,
      profileId: PROFILE_ID,
      canManage: false,
    });

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.form?.id).toBe(FORM_B_ID);
    });
    expect(hook.result.current.mutating).toBe(false);

    // Org B can start its own mutation immediately
    let orgBSubmitPromise!: Promise<boolean>;
    await act(async () => {
      orgBSubmitPromise = hook.result.current.submitApplication({
        track: 'Member',
      });
    });
    expect(hook.result.current.mutating).toBe(true);

    // Stale Org A mutation finishes -> must NOT clear Org B mutating or pollute Org B state
    await act(async () => {
      slowOrgASubmit.resolve({
        data: null,
        error: { message: 'Org A stale failure' },
      });
      await orgASubmitPromise;
    });
    expect(hook.result.current.mutating).toBe(true);
    expect(hook.result.current.errorMessage).toBeNull();
    expect(hook.result.current.actionMessage).toBeNull();

    // Org B fails with stale form_id mismatch -> sets errorMessage and auto-reloads latest form
    await act(async () => {
      slowOrgBSubmit.resolve({
        data: null,
        error: {
          message:
            'Provided form_id does not match the organization active membership form',
        },
      });
      const ok = await orgBSubmitPromise;
      expect(ok).toBe(false);
    });

    expect(hook.result.current.mutating).toBe(false);
    expect(hook.result.current.errorMessage).toMatch(/form_id/);
    await waitFor(() => {
      expect(hook.result.current.form?.id).toBe(FORM_C_ID);
      expect(hook.result.current.form?.title).toBe('Refreshed Org B Form');
    });
    expect(hook.result.current.errorMessage).toMatch(/form_id/);

    // Next submission sends the reloaded replacement form ID and updated_at
    await act(async () => {
      const ok = await hook.result.current.submitApplication({
        track: 'Member',
      });
      expect(ok).toBe(true);
    });
    expect(mock.rpcCalls[mock.rpcCalls.length - 1]).toEqual({
      fn: 'submit_org_membership_application',
      params: {
        p_organization_id: ORG_B_ID,
        p_form_id: FORM_C_ID,
        p_answers_json: { track: 'Member' },
        p_expected_updated_at: replacementUpdatedAt,
      },
    });

    await hook.unmount();
  });

  it('prevents delayed loadApplications from overwriting reviewApplication approval, preserves form on applications error, and clears state on profileId/client change', async () => {
    const orgAForm = makeForm({ id: FORM_A_ID, organization_id: ORG_A_ID });
    const pendingApp = makeApplication({
      membershipId: MEMBERSHIP_ID,
      organizationId: ORG_A_ID,
      createdAt: ISO_NOW,
      status: 'pending',
    });
    const approvedMembership = makeMembership({
      id: MEMBERSHIP_ID,
      organization_id: ORG_A_ID,
      status: 'approved',
    });
    const delayedLoad = createDeferred<FormsQueryResult<unknown[]>>();
    let appsCallCount = 0;

    const mockA = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          return { data: [orgAForm], error: null };
        }
        return { data: [], error: null };
      },
      onRpc: (fn) => {
        if (fn === 'list_org_membership_applications') {
          appsCallCount += 1;
          if (appsCallCount === 1) {
            return { data: [pendingApp], error: null };
          }
          return delayedLoad.promise;
        }
        if (fn === 'review_org_membership_application') {
          return {
            data: {
              membership: approvedMembership,
              notificationId: NOTIFICATION_ID,
            },
            error: null,
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const hook = await renderHookWithQuery(
      (props: UseOrgMembershipFormsParams) => useOrgMembershipForms(props),
      {
        initialProps: {
          client: mockA.client,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.applications).toEqual([pendingApp]);
    });

    // Start a delayed loadApplications read, then complete reviewApplication approval first
    let delayedLoadPromise!: Promise<void>;
    await act(async () => {
      delayedLoadPromise = hook.result.current.loadApplications('pending');
    });

    await act(async () => {
      const ok = await hook.result.current.reviewApplication(
        MEMBERSHIP_ID,
        'approved'
      );
      expect(ok).toBe(true);
    });
    expect(hook.result.current.applications[0].status).toBe('approved');
    expect(
      mockA.rpcCalls.find(
        (call) => call.fn === 'review_org_membership_application'
      )
    ).toEqual({
      fn: 'review_org_membership_application',
      params: {
        p_membership_id: MEMBERSHIP_ID,
        p_status: 'approved',
        p_expected_created_at: ISO_NOW,
      },
    });

    // Delayed loadApplications resolves with stale 'pending' -> must NOT overwrite approved status
    await act(async () => {
      delayedLoad.resolve({ data: [pendingApp], error: null });
      await delayedLoadPromise;
    });
    expect(hook.result.current.applications[0].status).toBe('approved');

    // Switching profileId on the same organizationId clears prior account state
    const mockB = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          return { data: [orgAForm], error: null };
        }
        return { data: [], error: null };
      },
      onRpc: (fn) => {
        if (fn === 'list_org_membership_applications') {
          return {
            data: null,
            error: { message: 'Applications list unavailable' },
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    await hook.rerender({
      client: mockB.client,
      organizationId: ORG_A_ID,
      profileId: PROFILE_B_ID,
      canManage: true,
    });

    // Even when listOrgMembershipApplications fails, fetchedForm is preserved
    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
    });
    expect(hook.result.current.form?.id).toBe(FORM_A_ID);
    expect(hook.result.current.applications).toEqual([]);
    expect(hook.result.current.errorMessage).toBe(
      'Applications list unavailable'
    );

    await hook.unmount();
  });

  it('saveForm enforces optimistic updated_at conflict reload and supports createNew replacement for inactive forms', async () => {
    const initialUpdatedAt = '2026-12-03T10:00:00Z';
    const reloadedUpdatedAt = '2026-12-03T10:05:00Z';
    const initialInactiveForm = makeForm({
      id: FORM_A_ID,
      organization_id: ORG_A_ID,
      title: 'Old Paused Form',
      is_active: false,
      updated_at: initialUpdatedAt,
    });
    const reloadedForm = makeForm({
      id: FORM_A_ID,
      organization_id: ORG_A_ID,
      title: 'Officer B Edit',
      is_active: false,
      updated_at: reloadedUpdatedAt,
    });
    const replacementForm = makeForm({
      id: FORM_B_ID,
      organization_id: ORG_A_ID,
      title: 'Replacement Active Form',
      is_active: true,
      updated_at: '2026-12-03T10:10:00Z',
    });

    let formSelectCount = 0;
    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          formSelectCount += 1;
          return {
            data: [formSelectCount === 1 ? initialInactiveForm : reloadedForm],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      onRpc: (fn) => {
        if (fn === 'list_org_membership_applications') {
          return { data: [], error: null };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
      onUpdate: () => ({
        data: null,
        error: { code: 'PGRST116', message: '0 rows' },
      }),
      onInsert: () => ({
        data: replacementForm,
        error: null,
      }),
    });

    const hook = await renderHookWithQuery(
      (props: UseOrgMembershipFormsParams) => useOrgMembershipForms(props),
      {
        initialProps: {
          client: mock.client,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.form?.id).toBe(FORM_A_ID);
    });

    // Save existing form passes expectedUpdatedAt and triggers auto-reload on conflict
    await act(async () => {
      const ok = await hook.result.current.saveForm({
        title: 'Officer A Edit',
        schema_json: MEMBERSHIP_SCHEMA,
        is_active: false,
      });
      expect(ok).toBe(false);
    });

    expect(mock.updates[0].eqs).toEqual([
      ['id', FORM_A_ID],
      ['updated_at', initialUpdatedAt],
    ]);
    expect(hook.result.current.errorMessage).toMatch(
      /updated by another officer/i
    );
    await waitFor(() => {
      expect(hook.result.current.form?.updated_at).toBe(reloadedUpdatedAt);
      expect(hook.result.current.form?.title).toBe('Officer B Edit');
    });
    expect(hook.result.current.errorMessage).toMatch(
      /updated by another officer/i
    );

    // createNew: true calls createForm even though an inactive form is loaded
    await act(async () => {
      const ok = await hook.result.current.saveForm({
        title: 'Replacement Active Form',
        schema_json: MEMBERSHIP_SCHEMA,
        is_active: true,
        createNew: true,
      });
      expect(ok).toBe(true);
    });

    expect(mock.inserts).toHaveLength(1);
    expect(mock.updates).toHaveLength(1);
    expect(hook.result.current.form).toEqual(replacementForm);
    expect(hook.result.current.actionMessage).toBe('Membership form created.');

    await hook.unmount();
  });
});

describe('useEventEvaluationForms hook', () => {
  it('loads form and metrics, discards stale event switches, guards double-submit, and refreshes metrics', async () => {
    const formA = makeForm({
      id: FORM_A_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'Event A Eval',
      schema_json: EVALUATION_SCHEMA,
    });
    const formB = makeForm({
      id: FORM_B_ID,
      event_id: EVENT_B_ID,
      form_type: 'post_event',
      title: 'Event B Eval',
      schema_json: EVALUATION_SCHEMA,
    });
    const metricsA = makeMetrics({ eventId: EVENT_A_ID, formId: FORM_A_ID });
    const metricsB = makeMetrics({
      eventId: EVENT_B_ID,
      formId: FORM_B_ID,
      totalResponses: 5,
    });
    const metricsBRefreshed = makeMetrics({
      eventId: EVENT_B_ID,
      formId: FORM_B_ID,
      totalResponses: 6,
    });
    const submissionB = makeSubmission({
      form_id: FORM_B_ID,
      answers_json: { rating: 5 },
    });

    const eventADeferred = createDeferred<FormsQueryResult<unknown[]>>();
    const submitDeferred = createDeferred<FormsQueryResult<unknown>>();
    let metricsCallCount = 0;

    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          const eventPair = query.eqs.find(([col]) => col === 'event_id');
          if (eventPair?.[1] === EVENT_A_ID) {
            return eventADeferred.promise;
          }
          return { data: [formB], error: null };
        }
        return { data: [], error: null };
      },
      onRpc: (fn, params) => {
        if (fn === 'get_event_evaluation_metrics') {
          if (params?.p_event_id === EVENT_A_ID) {
            return { data: metricsA, error: null };
          }
          metricsCallCount += 1;
          return {
            data: metricsCallCount === 1 ? metricsB : metricsBRefreshed,
            error: null,
          };
        }
        if (fn === 'submit_post_event_evaluation') {
          return submitDeferred.promise;
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const hook = await renderHookWithQuery(
      (props: UseEventEvaluationFormsParams) => useEventEvaluationForms(props),
      {
        initialProps: {
          client: mock.client,
          eventId: EVENT_A_ID,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
        },
      }
    );

    expect(hook.result.current.loading).toBe(true);

    // Switch to Event B before Event A resolves
    await hook.rerender({
      client: mock.client,
      eventId: EVENT_B_ID,
      organizationId: ORG_A_ID,
      profileId: PROFILE_ID,
      canManage: true,
    });

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.form?.id).toBe(FORM_B_ID);
    });
    expect(hook.result.current.metrics).toEqual(metricsB);

    // Stale Event A completion is ignored
    await act(async () => {
      eventADeferred.resolve({ data: [formA], error: null });
    });
    expect(hook.result.current.form?.id).toBe(FORM_B_ID);
    expect(hook.result.current.metrics).toEqual(metricsB);

    // Validation error sets fieldErrors without RPC
    await act(async () => {
      const ok = await hook.result.current.submitEvaluation({ rating: 2 });
      expect(ok).toBe(false);
    });
    expect(hook.result.current.fieldErrors).toEqual({
      improve_note: 'This field is required.',
    });

    // Double-submit guard
    let firstSubmit!: Promise<boolean>;
    let secondSubmit!: boolean;
    await act(async () => {
      firstSubmit = hook.result.current.submitEvaluation({ rating: 5 });
      secondSubmit = await hook.result.current.submitEvaluation({ rating: 5 });
    });
    expect(secondSubmit).toBe(false);
    expect(
      mock.rpcCalls.filter((call) => call.fn === 'submit_post_event_evaluation')
    ).toHaveLength(1);

    await act(async () => {
      submitDeferred.resolve({ data: submissionB, error: null });
      expect(await firstSubmit).toBe(true);
    });
    expect(hook.result.current.mySubmission).toEqual(submissionB);

    // Refresh metrics picks up updated aggregate
    await act(async () => {
      await hook.result.current.refreshMetrics();
    });
    expect(hook.result.current.metrics).toEqual(metricsBRefreshed);

    await hook.unmount();
  });

  it('creates a new evaluation form when none exists and clears state when eventId becomes null', async () => {
    const createdForm = makeForm({
      id: FORM_A_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'New Event Eval',
      schema_json: EVALUATION_SCHEMA,
    });

    const mock = createMockFormsClient({
      onSelect: () => ({ data: [], error: null }),
      onInsert: () => ({ data: createdForm, error: null }),
      onRpc: (fn) => {
        if (fn === 'get_event_evaluation_metrics') {
          return {
            data: {
              eventId: EVENT_A_ID,
              formId: null,
              formTitle: null,
              isActive: null,
              totalResponses: 0,
              fields: [],
            },
            error: null,
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const hook = await renderHookWithQuery(
      (props: UseEventEvaluationFormsParams) => useEventEvaluationForms(props),
      {
        initialProps: {
          client: mock.client,
          eventId: EVENT_A_ID,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.metrics).toEqual({
        eventId: EVENT_A_ID,
        formId: null,
        formTitle: null,
        isActive: null,
        totalResponses: 0,
        fields: [],
      });
    });
    expect(hook.result.current.form).toBeNull();

    await act(async () => {
      const ok = await hook.result.current.saveForm({
        title: 'New Event Eval',
        schema_json: EVALUATION_SCHEMA,
        is_active: true,
      });
      expect(ok).toBe(true);
    });
    expect(hook.result.current.form).toEqual(createdForm);
    expect(mock.inserts).toHaveLength(1);

    await hook.rerender({
      client: mock.client,
      eventId: null,
      organizationId: null,
      profileId: PROFILE_ID,
      canManage: true,
    });
    expect(hook.result.current.form).toBeNull();
    expect(hook.result.current.metrics).toBeNull();

    await hook.unmount();
  });

  it('unlocks mutating on event switch mid-mutation, auto-reloads on stale form error, and clears actionMessage on metrics error', async () => {
    const formA = makeForm({
      id: FORM_A_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      schema_json: EVALUATION_SCHEMA,
    });
    const formB = makeForm({
      id: FORM_B_ID,
      event_id: EVENT_B_ID,
      form_type: 'post_event',
      title: 'Event B Eval v1',
      schema_json: EVALUATION_SCHEMA,
    });
    const formBV2 = makeForm({
      id: FORM_B_ID,
      event_id: EVENT_B_ID,
      form_type: 'post_event',
      title: 'Event B Eval v2',
      schema_json: EVALUATION_SCHEMA,
    });
    const slowEventASubmit = createDeferred<FormsQueryResult<unknown>>();
    const slowEventBSubmit = createDeferred<FormsQueryResult<unknown>>();
    let eventBFormFetchCount = 0;
    let shouldFailMetrics = false;

    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          const eventPair = query.eqs.find(([col]) => col === 'event_id');
          if (eventPair?.[1] === EVENT_A_ID) {
            return { data: [formA], error: null };
          }
          eventBFormFetchCount += 1;
          return {
            data: [eventBFormFetchCount === 1 ? formB : formBV2],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      onUpdate: () => ({
        data: formBV2,
        error: null,
      }),
      onRpc: (fn, params) => {
        if (fn === 'submit_post_event_evaluation') {
          if (params?.p_event_id === EVENT_A_ID) {
            return slowEventASubmit.promise;
          }
          return slowEventBSubmit.promise;
        }
        if (fn === 'get_event_evaluation_metrics') {
          if (shouldFailMetrics) {
            return {
              data: null,
              error: { message: 'Metrics query failed' },
            };
          }
          if (params?.p_event_id === EVENT_A_ID) {
            return {
              data: makeMetrics({ eventId: EVENT_A_ID, formId: FORM_A_ID }),
              error: null,
            };
          }
          return {
            data: makeMetrics({ eventId: EVENT_B_ID, formId: FORM_B_ID }),
            error: null,
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const hook = await renderHookWithQuery(
      (props: UseEventEvaluationFormsParams) => useEventEvaluationForms(props),
      {
        initialProps: {
          client: mock.client,
          eventId: EVENT_A_ID,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.form?.id).toBe(FORM_A_ID);
      expect(hook.result.current.metrics?.eventId).toBe(EVENT_A_ID);
    });

    let eventASubmitPromise!: Promise<boolean>;
    await act(async () => {
      eventASubmitPromise = hook.result.current.submitEvaluation({ rating: 5 });
    });
    expect(hook.result.current.mutating).toBe(true);

    // Switch to Event B while Event A submission is in flight
    await hook.rerender({
      client: mock.client,
      eventId: EVENT_B_ID,
      organizationId: ORG_A_ID,
      profileId: PROFILE_ID,
      canManage: true,
    });

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.form?.id).toBe(FORM_B_ID);
    });
    expect(hook.result.current.mutating).toBe(false);

    // Event B starts a submission
    let eventBSubmitPromise!: Promise<boolean>;
    await act(async () => {
      eventBSubmitPromise = hook.result.current.submitEvaluation({ rating: 4 });
    });
    expect(hook.result.current.mutating).toBe(true);

    // Stale Event A resolves -> ignored, does not unlock Event B mutating
    await act(async () => {
      slowEventASubmit.resolve({
        data: null,
        error: { message: 'Event A stale failure' },
      });
      await eventASubmitPromise;
    });
    expect(hook.result.current.mutating).toBe(true);
    expect(hook.result.current.errorMessage).toBeNull();

    // Event B fails with stale evaluation form error -> auto-reloads form
    await act(async () => {
      slowEventBSubmit.resolve({
        data: null,
        error: {
          message:
            'No active post-event evaluation form found for this event',
        },
      });
      const ok = await eventBSubmitPromise;
      expect(ok).toBe(false);
    });

    expect(hook.result.current.mutating).toBe(false);
    expect(hook.result.current.errorMessage).toMatch(
      /active post-event evaluation form/i
    );
    await waitFor(() => {
      expect(hook.result.current.form?.title).toBe('Event B Eval v2');
    });

    // Save form sets actionMessage, then refreshMetrics failure must clear actionMessage
    await act(async () => {
      const savedOk = await hook.result.current.saveForm({
        title: 'Event B Eval v2',
        schema_json: EVALUATION_SCHEMA,
        is_active: true,
      });
      expect(savedOk).toBe(true);
    });
    expect(hook.result.current.actionMessage).toBe('Evaluation form updated.');

    shouldFailMetrics = true;
    await act(async () => {
      await hook.result.current.refreshMetrics();
    });
    expect(hook.result.current.errorMessage).toBe('Metrics query failed');
    expect(hook.result.current.actionMessage).toBeNull();

    await hook.unmount();
  });

  it('preserves fetched evaluation form when fetchEventEvaluationMetrics fails during reload', async () => {
    const formA = makeForm({
      id: FORM_A_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'Event A Eval',
      schema_json: EVALUATION_SCHEMA,
    });
    const submissionA = makeSubmission({
      form_id: FORM_A_ID,
      answers_json: { rating: 5 },
    });

    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          return { data: [formA], error: null };
        }
        if (query.relation === 'form_submissions') {
          return { data: [submissionA], error: null };
        }
        return { data: [], error: null };
      },
      onRpc: (fn) => {
        if (fn === 'get_event_evaluation_metrics') {
          return {
            data: null,
            error: { message: 'Metrics RPC temporarily unavailable' },
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
    });

    const hook = await renderHookWithQuery(
      (props: UseEventEvaluationFormsParams) => useEventEvaluationForms(props),
      {
        initialProps: {
          client: mock.client,
          eventId: EVENT_A_ID,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
    });

    expect(hook.result.current.form).toEqual(formA);
    expect(hook.result.current.mySubmission).toEqual(submissionA);
    expect(hook.result.current.metrics).toBeNull();
    expect(hook.result.current.errorMessage).toBe(
      'Metrics RPC temporarily unavailable'
    );

    await hook.unmount();
  });

  it('saveForm enforces optimistic updated_at conflict reload and supports createNew replacement for inactive evaluation forms', async () => {
    const initialUpdatedAt = '2026-12-03T10:00:00Z';
    const reloadedUpdatedAt = '2026-12-03T10:05:00Z';
    const initialEvalForm = makeForm({
      id: FORM_A_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'Paused Eval Form',
      schema_json: EVALUATION_SCHEMA,
      is_active: false,
      updated_at: initialUpdatedAt,
    });
    const reloadedEvalForm = makeForm({
      id: FORM_A_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'Concurrent Officer Eval Form',
      schema_json: EVALUATION_SCHEMA,
      is_active: false,
      updated_at: reloadedUpdatedAt,
    });
    const replacementEvalForm = makeForm({
      id: FORM_B_ID,
      event_id: EVENT_A_ID,
      form_type: 'post_event',
      title: 'Replacement Active Eval Form',
      schema_json: EVALUATION_SCHEMA,
      is_active: true,
      updated_at: '2026-12-03T10:10:00Z',
    });

    let formSelectCount = 0;
    const mock = createMockFormsClient({
      onSelect: (query) => {
        if (query.relation === 'forms') {
          formSelectCount += 1;
          return {
            data: [formSelectCount === 1 ? initialEvalForm : reloadedEvalForm],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      onRpc: (fn) => {
        if (fn === 'get_event_evaluation_metrics') {
          return {
            data: makeMetrics({ eventId: EVENT_A_ID, formId: FORM_A_ID }),
            error: null,
          };
        }
        return { data: null, error: { message: 'Unexpected RPC' } };
      },
      onUpdate: () => ({
        data: null,
        error: { code: 'PGRST116', message: '0 rows' },
      }),
      onInsert: () => ({
        data: replacementEvalForm,
        error: null,
      }),
    });

    const hook = await renderHookWithQuery(
      (props: UseEventEvaluationFormsParams) => useEventEvaluationForms(props),
      {
        initialProps: {
          client: mock.client,
          eventId: EVENT_A_ID,
          organizationId: ORG_A_ID,
          profileId: PROFILE_ID,
          canManage: true,
        },
      }
    );

    await waitFor(() => {
      expect(hook.result.current.form?.id).toBe(FORM_A_ID);
    });

    await act(async () => {
      const ok = await hook.result.current.saveForm({
        title: 'Stale Eval Edit',
        schema_json: EVALUATION_SCHEMA,
        is_active: false,
      });
      expect(ok).toBe(false);
    });

    expect(mock.updates[0].eqs).toEqual([
      ['id', FORM_A_ID],
      ['updated_at', initialUpdatedAt],
    ]);
    expect(hook.result.current.errorMessage).toMatch(
      /updated by another officer/i
    );
    await waitFor(() => {
      expect(hook.result.current.form?.updated_at).toBe(reloadedUpdatedAt);
      expect(hook.result.current.form?.title).toBe(
        'Concurrent Officer Eval Form'
      );
    });

    await act(async () => {
      const ok = await hook.result.current.saveForm({
        title: 'Replacement Active Eval Form',
        schema_json: EVALUATION_SCHEMA,
        is_active: true,
        createNew: true,
      });
      expect(ok).toBe(true);
    });

    expect(mock.inserts).toHaveLength(1);
    expect(mock.updates).toHaveLength(1);
    expect(hook.result.current.form).toEqual(replacementEvalForm);
    expect(hook.result.current.actionMessage).toBe('Evaluation form created.');

    await hook.unmount();
  });
});
