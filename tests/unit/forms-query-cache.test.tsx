import { createElement } from 'react';
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import type { Organization, RbacActor } from '../../shared/core-schema';
import type { VisibleEvent } from '../../shared/events';
import type {
  Form,
  FormSubmission,
  OrgMembershipApplication,
} from '../../shared/forms';
import { EventsAndAttendanceView } from '../../src/components/EventsAndAttendanceView';
import { OrgDetailView } from '../../src/components/OrgDetailView';
import { useEventEvaluationForms } from '../../src/hooks/useEventEvaluationForms';
import { useOrgMembershipForms } from '../../src/hooks/useOrgMembershipForms';
import type { FormsSupabaseClient } from '../../src/services/forms';
import {
  createTrackedQueryClient,
  renderWithQueryClient,
} from './query-test-utils';

const ORG_ID = '77777777-7777-4777-8777-777777777771';
const EVENT_ID = '77777777-7777-4777-8777-777777777772';
const PROFILE_ID = '55555555-5555-4555-8555-555555555551';
const MEMBERSHIP_ID = '66666666-6666-4666-8666-666666666661';
const NOTIFICATION_ID = '99999999-9999-4999-8999-999999999991';
const ISO_NOW = '2026-11-25T00:00:00.000Z';

const CACHED_FORM: Form = {
  id: '88888888-8888-4888-8888-888888888888',
  organization_id: ORG_ID,
  event_id: null,
  form_type: 'membership',
  title: 'Dev Society Membership',
  schema_json: {
    version: 1,
    fields: [
      {
        id: 'q1',
        type: 'short_text',
        label: 'Student number',
        required: true,
      },
    ],
  },
  is_active: true,
  created_at: '2026-11-20T00:00:00.000Z',
  updated_at: ISO_NOW,
};

const EVAL_FORM: Form = {
  id: '88888888-8888-4888-8888-888888888889',
  organization_id: ORG_ID,
  event_id: EVENT_ID,
  form_type: 'post_event',
  title: 'Event Eval Form v1',
  schema_json: {
    version: 1,
    fields: [
      {
        id: 'rating',
        type: 'rating_1_5',
        label: 'Rating',
        required: true,
      },
    ],
  },
  is_active: true,
  created_at: '2026-11-20T00:00:00.000Z',
  updated_at: ISO_NOW,
};

const PENDING_APP: OrgMembershipApplication = {
  membershipId: MEMBERSHIP_ID,
  organizationId: ORG_ID,
  profileId: PROFILE_ID,
  displayName: 'Maria Clara',
  role: 'member',
  status: 'pending',
  submissionId: null,
  answersJson: {},
  submittedAt: ISO_NOW,
  createdAt: ISO_NOW,
};

const SAMPLE_ORG: Organization = {
  id: ORG_ID,
  parent_org_id: null,
  name: 'CCS Dev Society',
  details: 'Student builders in CCS',
  logo_url: null,
  cover_url: null,
  created_at: ISO_NOW,
  deleted_at: null,
};

const SAMPLE_EVENT: VisibleEvent = {
  id: EVENT_ID,
  organization_id: ORG_ID,
  title: 'TypeScript Workshop',
  description: 'Hands-on session',
  flyer_url: null,
  modality: 'onsite',
  meeting_url: null,
  capacity: 100,
  starts_at: '2026-12-01T01:00:00.000Z',
  ends_at: '2026-12-01T03:00:00.000Z',
  on_time_grace_mins: 15,
  late_window_mins: 30,
  cooldown_secs: 300,
  auto_checkout_mins: 120,
  status: 'completed',
  created_at: ISO_NOW,
  updated_at: ISO_NOW,
  deleted_at: null,
  registration_count: 1,
  is_registered: true,
};

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function createSwitchableFormsClient(handlers: {
  onFormSelect: (
    eqs: Array<[string, unknown]>
  ) =>
    | Promise<{ data: unknown[] | null; error: { message: string } | null }>
    | { data: unknown[] | null; error: { message: string } | null };
  onSubmissionSelect?: () =>
    | Promise<{ data: unknown[] | null; error: { message: string } | null }>
    | { data: unknown[] | null; error: { message: string } | null };
  onRpc?: (
    fn: string,
    params?: Record<string, unknown>
  ) =>
    | Promise<{ data: unknown; error: { message: string } | null }>
    | { data: unknown; error: { message: string } | null };
}): FormsSupabaseClient {
  return {
    from(relation: string) {
      return {
        select() {
          const eqs: Array<[string, unknown]> = [];
          const execute = () => {
            if (relation === 'forms') {
              return Promise.resolve(handlers.onFormSelect([...eqs]));
            }
            if (relation === 'form_submissions' && handlers.onSubmissionSelect) {
              return Promise.resolve(handlers.onSubmissionSelect());
            }
            return Promise.resolve({ data: [], error: null });
          };
          const chain = {
            eq(col: string, val: unknown) {
              eqs.push([col, val]);
              return chain;
            },
            order() {
              return chain;
            },
            limit() {
              return execute();
            },
            then<TResult1, TResult2>(
              onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
              onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
            ) {
              return execute().then(onfulfilled, onrejected);
            },
          };
          return chain;
        },
        insert() {
          return {
            select: () => ({
              single: () => Promise.resolve({ data: null, error: { message: 'noop' } }),
            }),
          };
        },
        update() {
          const chain = {
            eq: () => chain,
            select: () => ({
              single: () => Promise.resolve({ data: null, error: { message: 'noop' } }),
            }),
          };
          return chain;
        },
      };
    },
    rpc(fn: string, params?: Record<string, unknown>) {
      if (handlers.onRpc) {
        return Promise.resolve(handlers.onRpc(fn, params));
      }
      if (fn === 'list_org_membership_applications') {
        return Promise.resolve({ data: [], error: null });
      }
      if (fn === 'get_event_evaluation_metrics') {
        return Promise.resolve({
          data: {
            eventId: EVENT_ID,
            formId: null,
            formTitle: null,
            isActive: null,
            totalResponses: 0,
            fields: [],
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: { message: `Unhandled ${fn}` } });
    },
  } as unknown as FormsSupabaseClient;
}

afterEach(() => {
  onlineManager.setOnline(true);
});

describe('org membership forms cached reads (spec-09)', () => {
  it('keeps the rendered form visible with a retry path when a reload fails', async () => {
    const client = createTrackedQueryClient();
    let formReadCount = 0;
    let shouldFailFormRead = false;

    const formsClient = createSwitchableFormsClient({
      onFormSelect: () => {
        formReadCount += 1;
        if (shouldFailFormRead) {
          return {
            data: null,
            error: { message: 'Membership forms RPC unreachable.' },
          };
        }
        return { data: [CACHED_FORM], error: null };
      },
    });

    let hookApi!: ReturnType<typeof useOrgMembershipForms>;
    function Harness() {
      hookApi = useOrgMembershipForms({
        client: formsClient,
        organizationId: ORG_ID,
        profileId: PROFILE_ID,
        canManage: true,
      });
      return null;
    }

    await renderWithQueryClient(createElement(Harness), client);

    await waitFor(() => {
      expect(hookApi.form).toEqual(CACHED_FORM);
      expect(hookApi.loading).toBe(false);
    });
    expect(hookApi.errorMessage).toBeNull();
    const mountReadCount = formReadCount;
    expect(mountReadCount).toBeGreaterThanOrEqual(1);

    shouldFailFormRead = true;
    await act(async () => {
      await hookApi.reload();
    });

    expect(formReadCount).toBeGreaterThan(mountReadCount);
    expect(hookApi.form).toEqual(CACHED_FORM);
    expect(hookApi.errorMessage).toContain('Membership forms RPC unreachable.');
    expect(typeof hookApi.reload).toBe('function');
  });

  it('treats paused offline initial reads as unresolved/loading, blocks formless apply, and keeps disabled scope non-loading', async () => {
    onlineManager.setOnline(false);

    const client = new QueryClient({
      defaultOptions: {
        queries: {
          gcTime: 0,
          retry: false,
          networkMode: 'online',
        },
      },
    });
    const rpcSpy = jest.fn();
    const formsClient = createSwitchableFormsClient({
      onFormSelect: () => ({ data: [], error: null }),
      onRpc: (fn, params) => {
        rpcSpy(fn, params);
        return { data: [], error: null };
      },
    });

    let evalApi!: ReturnType<typeof useEventEvaluationForms>;
    let orgApi!: ReturnType<typeof useOrgMembershipForms>;
    function Harness({ active }: { active: boolean }) {
      evalApi = useEventEvaluationForms({
        client: active ? formsClient : null,
        eventId: active ? EVENT_ID : null,
        organizationId: active ? ORG_ID : null,
        profileId: PROFILE_ID,
        canManage: true,
      });
      orgApi = useOrgMembershipForms({
        client: active ? formsClient : null,
        organizationId: active ? ORG_ID : null,
        profileId: PROFILE_ID,
        canManage: false,
      });
      return null;
    }

    const rendered = await renderWithQueryClient(
      createElement(Harness, { active: true }),
      client
    );

    expect(evalApi.loading).toBe(true);
    expect(evalApi.formResolved).toBe(false);
    expect(orgApi.loading).toBe(true);
    expect(orgApi.formResolved).toBe(false);

    // Formless submit is blocked while the membership form read is unresolved.
    await act(async () => {
      const ok = await orgApi.submitApplication({});
      expect(ok).toBe(false);
    });
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(orgApi.errorMessage).toMatch(/unable to verify/i);

    // Disabled scopes (null eventId/organizationId/client) must not stay loading.
    await rendered.rerender(
      createElement(
        QueryClientProvider,
        { client },
        createElement(Harness, { active: false })
      )
    );
    expect(evalApi.loading).toBe(false);
    expect(orgApi.loading).toBe(false);
  });

  it('keeps EventsAndAttendanceView builder and OrgDetailView formless apply blocked when formResolved is false', async () => {
    const officerActor: RbacActor = {
      profileId: PROFILE_ID,
      role: 'officer',
      memberships: [
        { organization_id: ORG_ID, role: 'officer', status: 'approved' },
      ],
    };
    const studentActor: RbacActor = {
      profileId: PROFILE_ID,
      role: 'student',
      memberships: [],
    };
    const onReload = jest.fn();

    const evalClient = createTrackedQueryClient();
    const evalScreen = await renderWithQueryClient(
      createElement(EventsAndAttendanceView, {
        view: { kind: 'detail', eventId: EVENT_ID },
        events: [SAMPLE_EVENT],
        organizations: [SAMPLE_ORG],
        actor: officerActor,
        loading: false,
        mutating: false,
        errorMessage: null,
        actionMessage: null,
        attendanceRecords: [],
        attendanceLoading: false,
        onNavigate: jest.fn(),
        onRegisterEvent: jest.fn(),
        onCancelRegistration: jest.fn(),
        onCreateEvent: jest.fn(),
        onUpdateEvent: jest.fn(),
        onFinalizeAutoCheckout: jest.fn(),
        evaluationForms: {
          form: null,
          formResolved: false,
          mySubmission: null,
          metrics: null,
          loading: false,
          mutating: false,
          errorMessage: 'Offline: cannot fetch evaluation form.',
          actionMessage: null,
          fieldErrors: {},
          onReload,
          onSaveForm: jest.fn(),
          onSubmitEvaluation: jest.fn(),
          onRefreshMetrics: jest.fn(),
          onClearMessages: jest.fn(),
        },
      }),
      evalClient
    );

    await fireEvent.press(evalScreen.getByTestId('event-eval-form-button'));
    expect(evalScreen.getByTestId('event-eval-builder-unresolved')).toBeTruthy();
    expect(evalScreen.queryByTestId('form-builder')).toBeNull();
    await fireEvent.press(evalScreen.getByTestId('event-eval-builder-retry'));
    expect(onReload).toHaveBeenCalledTimes(1);

    const orgClient = createTrackedQueryClient();
    const orgScreen = await renderWithQueryClient(
      createElement(OrgDetailView, {
        organization: SAMPLE_ORG,
        allOrganizations: [SAMPLE_ORG],
        memberships: [],
        announcements: [],
        actor: studentActor,
        panel: 'apply',
        onBack: jest.fn(),
        onSelectOrg: jest.fn(),
        onChangePanel: jest.fn(),
        onUpdateOrg: jest.fn().mockResolvedValue(undefined),
        onCreatePost: jest.fn().mockResolvedValue(undefined),
        membershipForms: {
          form: null,
          formResolved: false,
          mySubmission: null,
          applications: [],
          loading: false,
          mutating: false,
          errorMessage: 'Offline: cannot fetch membership form.',
          actionMessage: null,
          fieldErrors: {},
          onReload,
          onLoadApplications: jest.fn(),
          onSaveForm: jest.fn(),
          onSubmitApplication: jest.fn(),
          onReviewApplication: jest.fn(),
          onClearMessages: jest.fn(),
        },
      }),
      orgClient
    );

    expect(orgScreen.getByTestId('org-apply-unresolved')).toBeTruthy();
    expect(orgScreen.queryByTestId('org-formless-apply-submit')).toBeNull();
    await fireEvent.press(orgScreen.getByTestId('org-apply-retry'));
    expect(onReload).toHaveBeenCalledTimes(2);
  });

  it('scopes commit counters per resource and refetches only active canManage key in useEventEvaluationForms', async () => {
    const client = createTrackedQueryClient();
    const updatedEvalForm: Form = {
      ...EVAL_FORM,
      title: 'Event Eval Form v2',
      updated_at: '2026-11-26T00:00:00.000Z',
    };
    const submission: FormSubmission = {
      id: '99999999-9999-4999-8999-999999999992',
      form_id: EVAL_FORM.id,
      profile_id: PROFILE_ID,
      answers_json: { rating: 5 },
      submitted_at: ISO_NOW,
    };

    const formRefetchDeferred = createDeferred<{
      data: unknown[] | null;
      error: { message: string } | null;
    }>();
    let formFetchCount = 0;
    const inactiveKeySpy = jest.fn().mockResolvedValue(null);

    // Seed an inactive cache entry under the opposite canManage flag.
    await client.fetchQuery({
      queryKey: ['evaluation-form', EVENT_ID, true],
      queryFn: inactiveKeySpy,
    });
    inactiveKeySpy.mockClear();

    const formsClient = createSwitchableFormsClient({
      onFormSelect: () => {
        formFetchCount += 1;
        if (formFetchCount === 1) {
          return { data: [EVAL_FORM], error: null };
        }
        return formRefetchDeferred.promise;
      },
      onRpc: (fn) => {
        if (fn === 'submit_post_event_evaluation') {
          return { data: submission, error: null };
        }
        return { data: null, error: { message: `Unhandled ${fn}` } };
      },
    });

    let hookApi!: ReturnType<typeof useEventEvaluationForms>;
    function Harness() {
      hookApi = useEventEvaluationForms({
        client: formsClient,
        eventId: EVENT_ID,
        organizationId: ORG_ID,
        profileId: PROFILE_ID,
        canManage: false,
      });
      return null;
    }

    await renderWithQueryClient(createElement(Harness), client);
    await waitFor(() => {
      expect(hookApi.form?.title).toBe('Event Eval Form v1');
    });

    // Start a form reload (which should NOT refetch the inactive canManage=true key),
    // then commit submitEvaluation before the form reload resolves.
    let reloadPromise!: Promise<void>;
    await act(async () => {
      reloadPromise = hookApi.reload();
    });
    expect(inactiveKeySpy).not.toHaveBeenCalled();

    await act(async () => {
      const ok = await hookApi.submitEvaluation({ rating: 5 });
      expect(ok).toBe(true);
    });
    expect(hookApi.mySubmission).toEqual(submission);

    // Resolving the form refetch must NOT be rejected by submitEvaluation's commit.
    await act(async () => {
      formRefetchDeferred.resolve({ data: [updatedEvalForm], error: null });
      await reloadPromise;
    });

    await waitFor(() => {
      expect(hookApi.form?.title).toBe('Event Eval Form v2');
    });
    expect(hookApi.mySubmission).toEqual(submission);
  });

  it('reconciles review caches, preserves selected filter on conflict, isolates form refetches, and clears state on canManage change', async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          gcTime: Infinity,
          retry: false,
          networkMode: 'offlineFirst',
        },
      },
    });
    const inactiveForm: Form = {
      ...CACHED_FORM,
      title: 'Officer Inactive Draft',
      is_active: false,
    };
    const updatedForm: Form = {
      ...inactiveForm,
      title: 'Officer Inactive Draft v2',
      updated_at: '2026-11-26T00:00:00.000Z',
    };
    const rejectedApp: OrgMembershipApplication = {
      ...PENDING_APP,
      membershipId: '66666666-6666-4666-8666-666666666662',
      displayName: 'Jose Rizal',
      status: 'rejected',
    };

    const formRefetchDeferred = createDeferred<{
      data: unknown[] | null;
      error: { message: string } | null;
    }>();
    const rejectedFetchDeferred = createDeferred<{
      data: unknown;
      error: { message: string } | null;
    }>();
    const reviewDeferred = createDeferred<{
      data: unknown;
      error: { message: string } | null;
    }>();

    let formFetchCount = 0;
    let shouldFailReviewWithConflict = false;
    const listAppParams: Array<Record<string, unknown> | undefined> = [];

    const formsClient = createSwitchableFormsClient({
      onFormSelect: (eqs) => {
        const activeOnly = eqs.some(
          ([col, val]) => col === 'is_active' && val === true
        );
        if (activeOnly) {
          return { data: [], error: null };
        }
        formFetchCount += 1;
        if (formFetchCount === 1) {
          return { data: [inactiveForm], error: null };
        }
        return formRefetchDeferred.promise;
      },
      onRpc: (fn, params) => {
        if (fn === 'list_org_membership_applications') {
          listAppParams.push(params);
          if (params?.p_status === 'rejected') {
            return rejectedFetchDeferred.promise;
          }
          if (params?.p_status === 'approved') {
            return { data: [{ ...PENDING_APP, status: 'approved' }], error: null };
          }
          if (params?.p_status === null) {
            return { data: [PENDING_APP, rejectedApp], error: null };
          }
          return { data: [PENDING_APP], error: null };
        }
        if (fn === 'review_org_membership_application') {
          if (shouldFailReviewWithConflict) {
            return {
              data: null,
              error: { message: 'Application is no longer pending.' },
            };
          }
          return reviewDeferred.promise;
        }
        return { data: null, error: { message: `Unhandled ${fn}` } };
      },
    });

    // Pre-seed 'approved' and undefined (All) caches to verify reconciliation.
    client.setQueryData(
      ['membership-applications', ORG_ID, PROFILE_ID, 'approved'],
      []
    );
    client.setQueryData(
      ['membership-applications', ORG_ID, PROFILE_ID, undefined],
      [PENDING_APP, rejectedApp]
    );

    let hookApi!: ReturnType<typeof useOrgMembershipForms>;
    function Harness({ canManage }: { canManage: boolean }) {
      hookApi = useOrgMembershipForms({
        client: formsClient,
        organizationId: ORG_ID,
        profileId: PROFILE_ID,
        canManage,
      });
      return null;
    }

    const rendered = await renderWithQueryClient(
      createElement(Harness, { canManage: true }),
      client
    );
    await waitFor(() => {
      expect(hookApi.form?.title).toBe('Officer Inactive Draft');
      expect(hookApi.applications).toEqual([PENDING_APP]);
    });

    // Start a form refetch, start reviewing PENDING_APP -> approved, and switch to 'rejected' mid-flight.
    let reloadPromise!: Promise<void>;
    let reviewPromise!: Promise<boolean>;
    let rejectedLoadPromise!: Promise<void>;
    await act(async () => {
      reloadPromise = hookApi.reload();
      reviewPromise = hookApi.reviewApplication(MEMBERSHIP_ID, 'approved');
      rejectedLoadPromise = hookApi.loadApplications('rejected');
    });

    await act(async () => {
      reviewDeferred.resolve({
        data: {
          membership: {
            id: MEMBERSHIP_ID,
            profile_id: PROFILE_ID,
            organization_id: ORG_ID,
            role: 'member',
            status: 'approved',
            submission_id: null,
            created_at: ISO_NOW,
          },
          notificationId: NOTIFICATION_ID,
        },
        error: null,
      });
      expect(await reviewPromise).toBe(true);
    });

    // Cache reconciliation: removed from 'pending', updated in All (undefined), invalidated 'approved'.
    expect(
      client.getQueryData([
        'membership-applications',
        ORG_ID,
        PROFILE_ID,
        'pending',
      ])
    ).toEqual([]);
    expect(
      client.getQueryData<OrgMembershipApplication[]>([
        'membership-applications',
        ORG_ID,
        PROFILE_ID,
        undefined,
      ])?.[0]?.status
    ).toBe('approved');
    expect(
      client.getQueryState([
        'membership-applications',
        ORG_ID,
        PROFILE_ID,
        'approved',
      ])?.isInvalidated
    ).toBe(true);

    // Both the in-flight 'rejected' fetch and the in-flight form refetch still apply cleanly.
    await act(async () => {
      rejectedFetchDeferred.resolve({ data: [rejectedApp], error: null });
      formRefetchDeferred.resolve({ data: [updatedForm], error: null });
      await Promise.all([rejectedLoadPromise, reloadPromise]);
    });

    await waitFor(() => {
      expect(hookApi.applications).toEqual([rejectedApp]);
      expect(hookApi.form?.title).toBe('Officer Inactive Draft v2');
    });

    // Review conflict refreshes the currently selected filter ('rejected'), not 'pending'.
    shouldFailReviewWithConflict = true;
    listAppParams.length = 0;
    await act(async () => {
      const ok = await hookApi.reviewApplication(MEMBERSHIP_ID, 'approved');
      expect(ok).toBe(false);
    });
    expect(listAppParams).toContainEqual({
      p_organization_id: ORG_ID,
      p_status: 'rejected',
    });

    // Downgrading canManage immediately clears previous permission-scope form/applications.
    await rendered.rerender(
      createElement(
        QueryClientProvider,
        { client },
        createElement(Harness, { canManage: false })
      )
    );
    await waitFor(() => {
      expect(hookApi.form).toBeNull();
      expect(hookApi.applications).toEqual([]);
    });

    client.clear();
  });

  it('scopes submission commit cache by form ID and keeps Form B empty when Form A resolves late', async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          gcTime: 60_000,
          retry: false,
          networkMode: 'offlineFirst',
        },
      },
    });
    const FORM_B_ID = '88888888-8888-4888-8888-888888888890';
    const FORM_B: Form = {
      ...CACHED_FORM,
      id: FORM_B_ID,
      title: 'Dev Society Membership v2',
      updated_at: '2026-11-26T00:00:00.000Z',
    };
    const submissionA: FormSubmission = {
      id: '99999999-9999-4999-8999-999999999911',
      form_id: CACHED_FORM.id,
      profile_id: PROFILE_ID,
      answers_json: { q1: '2026-001' },
      submitted_at: ISO_NOW,
    };

    let activeServerForm: Form = CACHED_FORM;
    let submitDeferred: {
      promise: Promise<{ data: unknown; error: { message: string } | null }>;
      resolve: (value: { data: unknown; error: { message: string } | null }) => void;
    } | null = null;
    const makeDeferred = () => {
      let resolve!: (value: { data: unknown; error: { message: string } | null }) => void;
      const promise = new Promise<{ data: unknown; error: { message: string } | null }>(
        (res) => {
          resolve = res;
        }
      );
      return { promise, resolve };
    };

    const formsClient = createSwitchableFormsClient({
      onFormSelect: () => ({ data: [activeServerForm], error: null }),
      onSubmissionSelect: () => ({ data: [], error: null }),
      onRpc: (fn) => {
        if (fn === 'submit_org_membership_application') {
          submitDeferred = makeDeferred();
          return submitDeferred.promise;
        }
        return { data: [], error: null };
      },
    });

    let hookApi!: ReturnType<typeof useOrgMembershipForms>;
    function Harness() {
      hookApi = useOrgMembershipForms({
        client: formsClient,
        organizationId: ORG_ID,
        profileId: PROFILE_ID,
        canManage: false,
      });
      return null;
    }

    await renderWithQueryClient(createElement(Harness), client);

    await waitFor(() => {
      expect(hookApi.form?.id).toBe(CACHED_FORM.id);
      expect(hookApi.loading).toBe(false);
    });

    let submitPromise!: Promise<boolean>;
    await act(async () => {
      submitPromise = hookApi.submitApplication({ q1: '2026-001' });
      await Promise.resolve();
    });
    expect(submitDeferred).not.toBeNull();

    activeServerForm = FORM_B;
    await act(async () => {
      await hookApi.reload();
    });

    await act(async () => {
      submitDeferred!.resolve({
        data: {
          submission: submissionA,
          membership: {
            id: MEMBERSHIP_ID,
            organization_id: ORG_ID,
            profile_id: PROFILE_ID,
            role: 'member',
            status: 'pending',
            submission_id: submissionA.id,
            created_at: ISO_NOW,
          },
        },
        error: null,
      });
      const ok = await submitPromise;
      expect(ok).toBe(true);
    });

    await waitFor(() => {
      expect(hookApi.form?.id).toBe(FORM_B_ID);
      expect(hookApi.mySubmission).toBeNull();
    });
    expect(
      client.getQueryData(['form-submission', ORG_ID, PROFILE_ID, CACHED_FORM.id])
    ).toEqual(submissionA);

    client.clear();
  });
});
