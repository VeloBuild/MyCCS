import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PublicProfileDto } from '../../shared/auth';
import type { Organization, RbacActor } from '../../shared/core-schema';
import type { VisibleEvent } from '../../shared/events';
import type {
  EventEvaluationMetrics,
  Form,
  FormSchemaJson,
  FormSubmission,
  OrgMembershipApplication,
} from '../../shared/forms';
import type { Notification } from '../../shared/gmetrix';
import { CertificationsAndKeysView } from '../../src/components/CertificationsAndKeysView';
import { ConditionalFormBuilder } from '../../src/components/ConditionalFormBuilder';
import { ConditionalFormRenderer } from '../../src/components/ConditionalFormRenderer';
import { EventEvaluationMetricsPanel } from '../../src/components/EventEvaluationMetricsPanel';
import { EventsAndAttendanceView } from '../../src/components/EventsAndAttendanceView';
import { OrgDetailView } from '../../src/components/OrgDetailView';
import { OrgMembershipApplicationsPanel } from '../../src/components/OrgMembershipApplicationsPanel';
import { MyCcsHubScreen } from '../../src/screens/MyCcsHubScreen';
import type { DeptOrgSupabaseClient } from '../../src/services/deptOrg';
import type { FormsSupabaseClient } from '../../src/services/forms';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTrackedQueryClient } from './query-test-utils';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: {
    JPEG: 'jpeg',
    PNG: 'png',
    WEBP: 'webp',
  },
  ImageManipulator: {
    manipulate: jest.fn(),
  },
}));

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';
const FORM_ID = '33333333-3333-4333-8333-333333333333';
const STUDENT_ID = '44444444-4444-4444-8444-444444444444';
const OFFICER_ID = '55555555-5555-4555-8555-555555555555';
const MEMBERSHIP_ID = '66666666-6666-4666-8666-666666666666';

const CONDITIONAL_SCHEMA: FormSchemaJson = {
  version: 1,
  fields: [
    {
      id: 'role_track',
      type: 'single_choice',
      label: 'Preferred Track',
      required: true,
      options: ['Engineering', 'Design'],
    },
    {
      id: 'github_handle',
      type: 'short_text',
      label: 'GitHub Handle',
      required: true,
      placeholder: '@username',
      visibleIf: { fieldId: 'role_track', equals: 'Engineering' },
    },
    {
      id: 'skills',
      type: 'multi_choice',
      label: 'Core Skills',
      required: false,
      options: ['TypeScript', 'Figma', 'SQL'],
    },
    {
      id: 'enthusiasm',
      type: 'rating_1_5',
      label: 'Interest Level',
      required: true,
    },
  ],
};

const SAMPLE_ORG: Organization = {
  id: ORG_ID,
  parent_org_id: null,
  name: 'CCS Dev Society',
  details: 'Student builders in CCS',
  logo_url: null,
  cover_url: null,
  created_at: '2026-12-01T00:00:00.000Z',
  deleted_at: null,
};

const SAMPLE_MEMBERSHIP_FORM: Form = {
  id: FORM_ID,
  organization_id: ORG_ID,
  event_id: null,
  form_type: 'membership',
  title: 'Dev Society Application',
  schema_json: CONDITIONAL_SCHEMA,
  is_active: true,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_EVAL_FORM: Form = {
  id: FORM_ID,
  organization_id: ORG_ID,
  event_id: EVENT_ID,
  form_type: 'post_event',
  title: 'Workshop Feedback',
  schema_json: {
    version: 1,
    fields: [
      {
        id: 'overall_rating',
        type: 'rating_1_5',
        label: 'Overall Rating',
        required: true,
      },
      {
        id: 'low_reason',
        type: 'short_text',
        label: 'What can we improve?',
        required: true,
        visibleIf: { fieldId: 'overall_rating', equals: 2 },
      },
    ],
  },
  is_active: true,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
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
  created_at: '2026-11-25T00:00:00.000Z',
  updated_at: '2026-11-25T00:00:00.000Z',
  deleted_at: null,
  registration_count: 1,
  is_registered: true,
};

describe('spec-07 mobile forms and metrics UI', () => {
  it('ConditionalFormRenderer toggles 1-level visibleIf fields live and submits answers', async () => {
    const onSubmit = jest.fn().mockResolvedValue(true);
    const screen = await render(
      <ConditionalFormRenderer
        title="Dev Society Application"
        schema={CONDITIONAL_SCHEMA}
        submitting={false}
        submitLabel="Submit Application"
        onSubmit={onSubmit}
      />
    );

    expect(screen.queryByTestId('form-field-github_handle')).toBeNull();

    await fireEvent.press(screen.getByText('Engineering'));
    expect(screen.getByTestId('form-field-github_handle')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText('GitHub Handle'),
      '@alexis'
    );
    await fireEvent.press(screen.getByText('TypeScript'));
    await fireEvent.press(screen.getByLabelText('Interest Level rating 5 of 5'));
    await fireEvent.press(screen.getByTestId('form-submit-button'));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        role_track: 'Engineering',
        github_handle: '@alexis',
        skills: ['TypeScript'],
        enthusiasm: 5,
      });
    });

    await fireEvent.press(screen.getByText('Design'));
    expect(screen.queryByTestId('form-field-github_handle')).toBeNull();
  });

  it('ConditionalFormRenderer deselects optional single_choice and rating_1_5 on second press while keeping required selections active', async () => {
    const onSubmit = jest.fn().mockResolvedValue(true);
    const optionalSchema: FormSchemaJson = {
      version: 1,
      fields: [
        {
          id: 'required_choice',
          type: 'single_choice',
          label: 'Primary Role',
          required: true,
          options: ['Attendee', 'Volunteer'],
        },
        {
          id: 'optional_choice',
          type: 'single_choice',
          label: 'T-Shirt Size',
          required: false,
          options: ['Medium', 'Large'],
        },
        {
          id: 'optional_rating',
          type: 'rating_1_5',
          label: 'Optional Rating',
          required: false,
        },
      ],
    };

    const screen = await render(
      <ConditionalFormRenderer
        title="Optional Toggle Check"
        schema={optionalSchema}
        submitting={false}
        submitLabel="Submit"
        onSubmit={onSubmit}
      />
    );

    const requiredOption = screen.getByLabelText('Primary Role: Attendee');
    await fireEvent.press(requiredOption);
    await fireEvent.press(requiredOption);
    expect(requiredOption.props.accessibilityState.selected).toBe(true);

    const optionalOption = screen.getByLabelText('T-Shirt Size: Large');
    await fireEvent.press(optionalOption);
    expect(optionalOption.props.accessibilityState.selected).toBe(true);
    await fireEvent.press(optionalOption);
    expect(optionalOption.props.accessibilityState.selected).toBe(false);

    const optionalRating = screen.getByLabelText('Optional Rating rating 4 of 5');
    await fireEvent.press(optionalRating);
    expect(optionalRating.props.accessibilityState.selected).toBe(true);
    await fireEvent.press(optionalRating);
    expect(optionalRating.props.accessibilityState.selected).toBe(false);

    await fireEvent.press(screen.getByTestId('form-submit-button'));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        required_choice: 'Attendee',
      });
    });
  });

  it('ConditionalFormBuilder validates and saves a new form', async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    const screen = await render(
      <ConditionalFormBuilder
        formType="membership"
        initialForm={null}
        saving={false}
        onSave={onSave}
      />
    );

    await fireEvent.changeText(screen.getByTestId('form-builder-title'), '   ');
    await fireEvent.press(screen.getByTestId('form-builder-save'));
    expect(onSave).not.toHaveBeenCalled();

    await fireEvent.changeText(
      screen.getByTestId('form-builder-title'),
      'Member Intake'
    );
    await fireEvent.changeText(
      screen.getByLabelText('Question 1 label'),
      'Why do you want to join?'
    );
    await fireEvent.press(screen.getByTestId('form-builder-save'));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    expect(onSave.mock.calls[0][0].title).toBe('Member Intake');
    expect(onSave.mock.calls[0][0].schema_json.fields.length).toBeGreaterThanOrEqual(
      1
    );
  });

  it('OrgMembershipApplicationsPanel renders displayName + answers and invokes officer review', async () => {
    const onReview = jest.fn().mockResolvedValue(true);
    const applications: OrgMembershipApplication[] = [
      {
        membershipId: MEMBERSHIP_ID,
        organizationId: ORG_ID,
        profileId: STUDENT_ID,
        displayName: 'Maria Clara',
        role: 'member',
        status: 'pending',
        submissionId: '77777777-7777-4777-8777-777777777777',
        answersJson: {
          role_track: 'Engineering',
          github_handle: '@mclara',
        },
        submittedAt: '2026-12-02T01:00:00.000Z',
        createdAt: '2026-12-02T01:00:00.000Z',
      },
    ];

    const screen = await render(
      <OrgMembershipApplicationsPanel
        applications={applications}
        form={SAMPLE_MEMBERSHIP_FORM}
        loading={false}
        mutating={false}
        onReview={onReview}
      />
    );

    expect(screen.getByText('Maria Clara')).toBeTruthy();
    expect(screen.getByText('Preferred Track')).toBeTruthy();
    expect(screen.getByText('@mclara')).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId(`approve-application-${MEMBERSHIP_ID}`)
    );
    expect(onReview).toHaveBeenCalledWith(MEMBERSHIP_ID, 'approved');
  });

  it('EventEvaluationMetricsPanel displays rating average, choice percentages, and text feedback', async () => {
    const metrics: EventEvaluationMetrics = {
      eventId: EVENT_ID,
      formId: FORM_ID,
      formTitle: 'Workshop Feedback',
      isActive: true,
      totalResponses: 2,
      fields: [
        {
          fieldId: 'overall_rating',
          label: 'Overall Rating',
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
        {
          fieldId: 'topics',
          label: 'Favorite Topic',
          type: 'single_choice',
          answeredCount: 2,
          options: [
            { option: 'Zod', count: 2, percentage: 100 },
            { option: 'SQL', count: 0, percentage: 0 },
          ],
        },
        {
          fieldId: 'notes',
          label: 'Additional Notes',
          type: 'short_text',
          answeredCount: 1,
          totalTextCount: 1,
          responses: ['Clear pacing and helpful examples'],
        },
      ],
    };

    const screen = await render(
      <EventEvaluationMetricsPanel metrics={metrics} loading={false} />
    );

    expect(screen.getByTestId('event-metrics-total-responses')).toBeTruthy();
    expect(
      screen.getByTestId('event-metrics-total-responses').props.children
    ).toBe('Responses (Current Form): 2');
    expect(screen.getByText(/4\.5/)).toBeTruthy();
    expect(screen.getByText('Zod')).toBeTruthy();
    expect(screen.getByText(/100%/)).toBeTruthy();
    expect(
      screen.getByText('Clear pacing and helpful examples')
    ).toBeTruthy();
  });

  it('OrgDetailView exposes Apply panel for students and Applications/Form panels for officers', async () => {
    const studentActor: RbacActor = {
      profileId: STUDENT_ID,
      role: 'student',
      memberships: [],
    };
    const officerActor: RbacActor = {
      profileId: OFFICER_ID,
      role: 'officer',
      memberships: [
        { organization_id: ORG_ID, role: 'officer', status: 'approved' },
      ],
    };
    const onChangePanel = jest.fn();
    const pendingApplication: OrgMembershipApplication = {
      membershipId: MEMBERSHIP_ID,
      organizationId: ORG_ID,
      profileId: STUDENT_ID,
      displayName: 'Maria Clara',
      role: 'member',
      status: 'pending',
      submissionId: '77777777-7777-4777-8777-777777777777',
      answersJson: { role_track: 'Engineering', github_handle: '@mclara' },
      submittedAt: '2026-12-02T01:00:00.000Z',
      createdAt: '2026-12-02T01:00:00.000Z',
    };
    const baseMembershipForms = {
      form: SAMPLE_MEMBERSHIP_FORM,
      mySubmission: null,
      applications: [pendingApplication],
      loading: false,
      mutating: false,
      errorMessage: null,
      actionMessage: null,
      fieldErrors: {},
      onReload: jest.fn(),
      onLoadApplications: jest.fn(),
      onSaveForm: jest.fn().mockResolvedValue(true),
      onSubmitApplication: jest.fn().mockResolvedValue(true),
      onReviewApplication: jest.fn().mockResolvedValue(true),
      onClearMessages: jest.fn(),
    };

    const screen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[]}
        announcements={[]}
        actor={studentActor}
        panel="apply"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={onChangePanel}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={baseMembershipForms}
      />
    );

    expect(screen.getByTestId('org-apply-button')).toBeTruthy();
    expect(screen.getByTestId('org-apply-panel')).toBeTruthy();
    expect(screen.getByTestId('form-renderer')).toBeTruthy();

    const officerFormScreen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[]}
        announcements={[]}
        actor={officerActor}
        panel="membership_form"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={onChangePanel}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={baseMembershipForms}
      />
    );

    expect(
      officerFormScreen.getByTestId('org-membership-form-button')
    ).toBeTruthy();
    expect(officerFormScreen.getByTestId('org-applications-button')).toBeTruthy();
    expect(
      officerFormScreen.getByTestId('org-membership-form-panel')
    ).toBeTruthy();
    expect(officerFormScreen.getByTestId('form-builder')).toBeTruthy();

    await fireEvent.press(
      officerFormScreen.getByTestId('org-applications-button')
    );
    expect(onChangePanel).toHaveBeenCalledWith('applications');

    const officerAppsScreen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[]}
        announcements={[]}
        actor={officerActor}
        panel="applications"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={onChangePanel}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={baseMembershipForms}
      />
    );

    expect(
      officerAppsScreen.getByTestId('org-applications-section')
    ).toBeTruthy();
    expect(officerAppsScreen.getByTestId('org-applications-panel')).toBeTruthy();
    expect(officerAppsScreen.getByText('Maria Clara')).toBeTruthy();
  });

  it('EventsAndAttendanceView renders student evaluation form for onsite attendee and metrics for host officer', async () => {
    const studentActor: RbacActor = {
      profileId: STUDENT_ID,
      role: 'student',
      memberships: [],
    };
    const officerActor: RbacActor = {
      profileId: OFFICER_ID,
      role: 'officer',
      memberships: [
        { organization_id: ORG_ID, role: 'officer', status: 'approved' },
      ],
    };

    const evalBinding = {
      form: SAMPLE_EVAL_FORM,
      mySubmission: null,
      metrics: {
        eventId: EVENT_ID,
        formId: FORM_ID,
        formTitle: 'Workshop Feedback',
        isActive: true,
        totalResponses: 1,
        fields: [],
      },
      loading: false,
      mutating: false,
      errorMessage: null,
      actionMessage: null,
      fieldErrors: {},
      onSaveForm: jest.fn().mockResolvedValue(true),
      onSubmitEvaluation: jest.fn().mockResolvedValue(true),
      onRefreshMetrics: jest.fn(),
      onClearMessages: jest.fn(),
    };

    const studentView = await render(
      <EventsAndAttendanceView
        view={{ kind: 'detail', eventId: EVENT_ID }}
        events={[SAMPLE_EVENT]}
        organizations={[SAMPLE_ORG]}
        actor={studentActor}
        loading={false}
        mutating={false}
        errorMessage={null}
        actionMessage={null}
        attendanceRecords={[
          {
            id: '88888888-8888-4888-8888-888888888888',
            event_id: EVENT_ID,
            student_profile_id: STUDENT_ID,
            checked_in_at: '2026-12-01T01:05:00.000Z',
            checked_out_at: '2026-12-01T03:00:00.000Z',
            checkout_source: 'scan',
            status: 'present',
          },
        ]}
        attendanceLoading={false}
        onNavigate={jest.fn()}
        onRegisterEvent={jest.fn()}
        onCancelRegistration={jest.fn()}
        onCreateEvent={jest.fn()}
        onUpdateEvent={jest.fn()}
        onFinalizeAutoCheckout={jest.fn()}
        evaluationForms={evalBinding}
      />
    );

    expect(
      studentView.getByTestId('event-evaluation-student-section')
    ).toBeTruthy();

    const officerView = await render(
      <EventsAndAttendanceView
        view={{ kind: 'detail', eventId: EVENT_ID }}
        events={[SAMPLE_EVENT]}
        organizations={[SAMPLE_ORG]}
        actor={officerActor}
        loading={false}
        mutating={false}
        errorMessage={null}
        actionMessage={null}
        attendanceRecords={[]}
        attendanceLoading={false}
        onNavigate={jest.fn()}
        onRegisterEvent={jest.fn()}
        onCancelRegistration={jest.fn()}
        onCreateEvent={jest.fn()}
        onUpdateEvent={jest.fn()}
        onFinalizeAutoCheckout={jest.fn()}
        evaluationForms={evalBinding}
      />
    );

    await fireEvent.press(officerView.getByTestId('event-eval-metrics-button'));
    expect(officerView.getByTestId('event-eval-metrics-section')).toBeTruthy();
  });

  it('ConditionalFormBuilder keeps dependent visibleIf.equals synced when clearing and retyping a non-first controller option, suppresses actionMessage on error, and uses monotonic IDs', async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    const secondOptionControlledForm: Form = {
      ...SAMPLE_MEMBERSHIP_FORM,
      schema_json: {
        version: 1,
        fields: [
          {
            id: 'role_track',
            type: 'single_choice',
            label: 'Preferred Track',
            required: true,
            options: ['Engineering', 'Design'],
          },
          {
            id: 'q2',
            type: 'short_text',
            label: 'Portfolio URL',
            required: true,
            visibleIf: { fieldId: 'role_track', equals: 'Design' },
          },
        ],
      },
    };
    const screen = await render(
      <ConditionalFormBuilder
        formType="membership"
        initialForm={secondOptionControlledForm}
        saving={false}
        actionMessage="Membership form saved."
        onSave={onSave}
      />
    );

    expect(screen.getByText('Membership form saved.')).toBeTruthy();

    // Clear NON-FIRST option 2 ("Design") of Question 1 -> "" -> "Product Design"
    await fireEvent.changeText(
      screen.getByLabelText('Question 1 option 2'),
      ''
    );
    await fireEvent.changeText(
      screen.getByLabelText('Question 1 option 2'),
      'Product Design'
    );

    // Delete q2 and add a new question -> ID must be monotonic (q3, not reusing q2)
    await fireEvent.press(screen.getByTestId('form-builder-remove-field-q2'));
    await fireEvent.press(screen.getByTestId('form-builder-add-field'));
    expect(screen.queryByTestId('form-builder-field-q2')).toBeNull();
    expect(screen.getByTestId('form-builder-field-q3')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText('Question 2 label'),
      'Availability'
    );
    await fireEvent.press(
      screen.getByLabelText('Show question 2 when Preferred Track matches')
    );
    await fireEvent.press(screen.getByLabelText('Condition value Product Design'));

    // Trigger local validation error -> actionMessage banner must be suppressed
    await fireEvent.changeText(screen.getByTestId('form-builder-title'), '   ');
    await fireEvent.press(screen.getByTestId('form-builder-save'));
    expect(screen.getByText('Form title is required.')).toBeTruthy();
    expect(screen.queryByText('Membership form saved.')).toBeNull();

    // Fix title and save -> dependent visibleIf.equals must be "Product Design", NOT "Engineering"
    await fireEvent.changeText(
      screen.getByTestId('form-builder-title'),
      'Dev Society Application'
    );
    await fireEvent.press(screen.getByTestId('form-builder-save'));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    const savedFields = onSave.mock.calls[0][0].schema_json.fields;
    expect(savedFields[0].options).toEqual(['Engineering', 'Product Design']);
    expect(savedFields[1].id).toBe('q3');
    expect(savedFields[1].visibleIf).toEqual({
      fieldId: 'role_track',
      equals: 'Product Design',
    });
  });

  it('ConditionalFormBuilder preserves dependent visibleIf.equals when clearing and retyping the controlled non-first option in place', async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    const secondOptionControlledForm: Form = {
      ...SAMPLE_MEMBERSHIP_FORM,
      schema_json: {
        version: 1,
        fields: [
          {
            id: 'role_track',
            type: 'single_choice',
            label: 'Preferred Track',
            required: true,
            options: ['Engineering', 'Design'],
          },
          {
            id: 'portfolio_url',
            type: 'short_text',
            label: 'Portfolio URL',
            required: true,
            visibleIf: { fieldId: 'role_track', equals: 'Design' },
          },
        ],
      },
    };
    const screen = await render(
      <ConditionalFormBuilder
        formType="membership"
        initialForm={secondOptionControlledForm}
        saving={false}
        onSave={onSave}
      />
    );

    // Clear option 2 ("Design") -> "" -> "Product Design" without re-picking the chip
    await fireEvent.changeText(
      screen.getByLabelText('Question 1 option 2'),
      ''
    );
    await fireEvent.changeText(
      screen.getByLabelText('Question 1 option 2'),
      'Product Design'
    );
    await fireEvent.press(screen.getByTestId('form-builder-save'));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    const savedFields = onSave.mock.calls[0][0].schema_json.fields;
    expect(savedFields[0].options).toEqual(['Engineering', 'Product Design']);
    expect(savedFields[1].visibleIf).toEqual({
      fieldId: 'role_track',
      equals: 'Product Design',
    });
  });

  it('OrgMembershipApplicationsPanel supports Reject button and lazy-loads status tabs', async () => {
    const onReview = jest.fn().mockResolvedValue(true);
    const onLoadApplications = jest.fn().mockResolvedValue(undefined);
    const onRefresh = jest.fn().mockResolvedValue(undefined);
    const applications: OrgMembershipApplication[] = [
      {
        membershipId: MEMBERSHIP_ID,
        organizationId: ORG_ID,
        profileId: STUDENT_ID,
        displayName: 'Maria Clara',
        role: 'member',
        status: 'pending',
        submissionId: '77777777-7777-4777-8777-777777777777',
        answersJson: { role_track: 'Engineering' },
        submittedAt: '2026-12-02T01:00:00.000Z',
        createdAt: '2026-12-02T01:00:00.000Z',
      },
    ];

    const screen = await render(
      <OrgMembershipApplicationsPanel
        applications={applications}
        form={SAMPLE_MEMBERSHIP_FORM}
        loading={false}
        mutating={false}
        onReview={onReview}
        onRefresh={onRefresh}
        onLoadApplications={onLoadApplications}
      />
    );

    await fireEvent.press(
      screen.getByTestId(`reject-application-${MEMBERSHIP_ID}`)
    );
    expect(onReview).toHaveBeenCalledWith(MEMBERSHIP_ID, 'rejected');

    await fireEvent.press(screen.getByTestId('applications-filter-approved'));
    expect(onLoadApplications).toHaveBeenCalledWith('approved');

    await fireEvent.press(screen.getByTestId('applications-filter-all'));
    expect(onLoadApplications).toHaveBeenCalledWith(undefined);

    onLoadApplications.mockClear();
    await fireEvent.press(screen.getByTestId('org-applications-refresh'));
    expect(onLoadApplications).toHaveBeenCalledTimes(1);
    expect(onLoadApplications).toHaveBeenCalledWith(undefined);
  });

  it('OrgDetailView renders pending read-only card, formless org apply submit, and builder loading guard', async () => {
    const studentActor: RbacActor = {
      profileId: STUDENT_ID,
      role: 'student',
      memberships: [],
    };
    const officerActor: RbacActor = {
      profileId: OFFICER_ID,
      role: 'officer',
      memberships: [
        { organization_id: ORG_ID, role: 'officer', status: 'approved' },
      ],
    };
    const onSubmitApplication = jest.fn().mockResolvedValue(true);
    const onChangePanel = jest.fn();
    const onClearMessages = jest.fn();
    const submission: FormSubmission = {
      id: '99999999-9999-4999-8999-999999999999',
      form_id: FORM_ID,
      profile_id: STUDENT_ID,
      answers_json: { role_track: 'Design', enthusiasm: 5 },
      submitted_at: '2026-12-02T02:00:00.000Z',
    };

    // Pending membership shows read-only submission card
    const pendingScreen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[
          {
            id: MEMBERSHIP_ID,
            profile_id: STUDENT_ID,
            organization_id: ORG_ID,
            role: 'member',
            status: 'pending',
            submission_id: submission.id,
            created_at: '2026-12-02T02:00:00.000Z',
          },
        ]}
        announcements={[]}
        actor={studentActor}
        panel="posts"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={onChangePanel}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={{
          form: SAMPLE_MEMBERSHIP_FORM,
          mySubmission: submission,
          applications: [],
          loading: false,
          mutating: false,
          errorMessage: null,
          actionMessage: null,
          fieldErrors: {},
          onReload: jest.fn(),
          onLoadApplications: jest.fn(),
          onSaveForm: jest.fn().mockResolvedValue(true),
          onSubmitApplication,
          onReviewApplication: jest.fn().mockResolvedValue(true),
          onClearMessages,
        }}
      />
    );

    expect(
      pendingScreen.getByTestId('org-application-pending-card')
    ).toBeTruthy();
    expect(pendingScreen.getByText('Read Only')).toBeTruthy();
    expect(pendingScreen.queryByTestId('form-submit-button')).toBeNull();

    // Formless org apply submit
    const formlessScreen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[]}
        announcements={[]}
        actor={studentActor}
        panel="apply"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={onChangePanel}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={{
          form: null,
          mySubmission: null,
          applications: [],
          loading: false,
          mutating: false,
          errorMessage: null,
          actionMessage: null,
          fieldErrors: {},
          onReload: jest.fn(),
          onLoadApplications: jest.fn(),
          onSaveForm: jest.fn().mockResolvedValue(true),
          onSubmitApplication,
          onReviewApplication: jest.fn().mockResolvedValue(true),
          onClearMessages,
        }}
      />
    );

    await fireEvent.press(
      formlessScreen.getByTestId('org-formless-apply-submit')
    );
    await waitFor(() => {
      expect(onSubmitApplication).toHaveBeenCalledWith({});
      expect(onChangePanel).toHaveBeenCalledWith('posts');
    });
    expect(onClearMessages).toHaveBeenCalled();

    // Officer form builder loading guard when loading && form === null
    const loadingBuilderScreen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[]}
        announcements={[]}
        actor={officerActor}
        panel="membership_form"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={onChangePanel}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={{
          form: null,
          mySubmission: null,
          applications: [],
          loading: true,
          mutating: false,
          errorMessage: null,
          actionMessage: null,
          fieldErrors: {},
          onReload: jest.fn(),
          onLoadApplications: jest.fn(),
          onSaveForm: jest.fn().mockResolvedValue(true),
          onSubmitApplication,
          onReviewApplication: jest.fn().mockResolvedValue(true),
          onClearMessages,
        }}
      />
    );

    expect(
      loadingBuilderScreen.getByText('Loading membership form...')
    ).toBeTruthy();
    expect(loadingBuilderScreen.queryByTestId('form-builder')).toBeNull();
  });

  it('EventsAndAttendanceView enables online event evaluation when registered & ongoing, and hides evaluation submit form on archived onsite events', async () => {
    const studentActor: RbacActor = {
      profileId: STUDENT_ID,
      role: 'student',
      memberships: [],
    };
    const evalBinding = {
      form: SAMPLE_EVAL_FORM,
      mySubmission: null,
      metrics: null,
      loading: false,
      mutating: false,
      errorMessage: null,
      actionMessage: null,
      fieldErrors: {},
      onSaveForm: jest.fn().mockResolvedValue(true),
      onSubmitEvaluation: jest.fn().mockResolvedValue(true),
      onRefreshMetrics: jest.fn(),
      onClearMessages: jest.fn(),
    };

    const onlineOngoingEvent: VisibleEvent = {
      ...SAMPLE_EVENT,
      modality: 'online',
      meeting_url: 'https://meet.google.com/abc-defg-hij',
      status: 'ongoing',
      is_registered: true,
    };

    const onlineScreen = await render(
      <EventsAndAttendanceView
        view={{ kind: 'detail', eventId: EVENT_ID }}
        events={[onlineOngoingEvent]}
        organizations={[SAMPLE_ORG]}
        actor={studentActor}
        loading={false}
        mutating={false}
        errorMessage={null}
        actionMessage={null}
        attendanceRecords={[]}
        attendanceLoading={false}
        onNavigate={jest.fn()}
        onRegisterEvent={jest.fn()}
        onCancelRegistration={jest.fn()}
        onCreateEvent={jest.fn()}
        onUpdateEvent={jest.fn()}
        onFinalizeAutoCheckout={jest.fn()}
        evaluationForms={evalBinding}
      />
    );

    expect(
      onlineScreen.getByTestId('event-evaluation-student-section')
    ).toBeTruthy();

    const archivedOnsiteEvent: VisibleEvent = {
      ...SAMPLE_EVENT,
      modality: 'onsite',
      status: 'archived',
    };

    const archivedScreen = await render(
      <EventsAndAttendanceView
        view={{ kind: 'detail', eventId: EVENT_ID }}
        events={[archivedOnsiteEvent]}
        organizations={[SAMPLE_ORG]}
        actor={studentActor}
        loading={false}
        mutating={false}
        errorMessage={null}
        actionMessage={null}
        attendanceRecords={[
          {
            id: '88888888-8888-4888-8888-888888888888',
            event_id: EVENT_ID,
            student_profile_id: STUDENT_ID,
            checked_in_at: '2026-12-01T01:05:00.000Z',
            checked_out_at: '2026-12-01T03:00:00.000Z',
            checkout_source: 'scan',
            status: 'present',
          },
        ]}
        attendanceLoading={false}
        onNavigate={jest.fn()}
        onRegisterEvent={jest.fn()}
        onCancelRegistration={jest.fn()}
        onCreateEvent={jest.fn()}
        onUpdateEvent={jest.fn()}
        onFinalizeAutoCheckout={jest.fn()}
        evaluationForms={evalBinding}
      />
    );

    expect(
      archivedScreen.queryByTestId('event-evaluation-student-section')
    ).toBeNull();
  });

  it('CertificationsAndKeysView labels org_application notifications as Open Organization and MyCcsHubScreen opens OrgDetailView from myccs://orgs/<orgId> deep link', async () => {
    const orgNotification: Notification = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      profile_id: STUDENT_ID,
      type: 'org_application',
      title: 'Membership Approved',
      body: 'Welcome to CCS Dev Society.',
      deep_link: `myccs://orgs/${ORG_ID}`,
      read_at: null,
      created_at: '2026-12-03T01:00:00.000Z',
    };

    const alertsView = await render(
      <CertificationsAndKeysView
        section="notifications"
        certifications={[]}
        keys={[]}
        notifications={[orgNotification]}
        onSelectSection={jest.fn()}
        onMarkKeyViewed={jest.fn()}
        onOpenNotification={jest.fn()}
      />
    );
    expect(alertsView.getByText('Open Organization')).toBeTruthy();
    expect(alertsView.queryByText('Open My Keys')).toBeNull();

    const profile: PublicProfileDto = {
      id: STUDENT_ID,
      email: 'student@lpunetwork.edu.ph',
      fullName: 'Juan Dela Cruz',
      role: 'student',
      qrToken: `v1.${STUDENT_ID}.0123456789abcdef01234567`,
      keyVersion: 1,
    };

    const deptOrgClient: DeptOrgSupabaseClient = {
      from(relation: string) {
        const makeTerminal = (rows: unknown[]) => ({
          eq() {
            return makeTerminal(rows);
          },
          is() {
            return makeTerminal(rows);
          },
          or() {
            return makeTerminal(rows);
          },
          order() {
            return makeTerminal(rows);
          },
          limit() {
            return Promise.resolve({ data: rows, error: null });
          },
          then(
            onfulfilled?: (val: { data: unknown[]; error: null }) => unknown,
            onrejected?: (err: unknown) => unknown
          ) {
            return Promise.resolve({ data: rows, error: null }).then(
              onfulfilled,
              onrejected
            );
          },
        });

        const rowsByRelation: Record<string, unknown[]> = {
          organizations: [SAMPLE_ORG],
          department_info: [],
          org_memberships: [],
          announcements: [],
        };

        return {
          select() {
            return makeTerminal(rowsByRelation[relation] ?? []);
          },
          insert() {
            return {
              select() {
                return {
                  single: () =>
                    Promise.resolve({ data: null, error: { message: 'noop' } }),
                };
              },
            };
          },
          update() {
            return {
              eq() {
                return {
                  select() {
                    return {
                      single: () =>
                        Promise.resolve({
                          data: null,
                          error: { message: 'noop' },
                        }),
                    };
                  },
                };
              },
            };
          },
        } as unknown as ReturnType<DeptOrgSupabaseClient['from']>;
      },
    };

    const hubScreen = await render(
      <HubUnderTest
        profile={profile}
        busy={false}
        errorMessage={null}
        onSignOut={jest.fn()}
        deptOrgClient={deptOrgClient}
        initialDeepLinkUrl={`myccs://orgs/${ORG_ID}`}
      />
    );

    await waitFor(() => {
      expect(hubScreen.getByTestId('org-detail-view')).toBeTruthy();
    });
    expect(hubScreen.getByTestId('org-detail-name').props.children).toBe(
      SAMPLE_ORG.name
    );
  });

  it('MyCcsHubScreen preserves membership submission completed between loadHubSnapshot read and commit', async () => {
    const profile: PublicProfileDto = {
      id: STUDENT_ID,
      email: 'student@lpunetwork.edu.ph',
      fullName: 'Juan Dela Cruz',
      role: 'student',
      qrToken: `v1.${STUDENT_ID}.0123456789abcdef01234567`,
      keyVersion: 1,
    };

    let membershipSelectCount = 0;
    let resolveRefreshMemberships!: (val: {
      data: unknown[];
      error: null;
    }) => void;
    const refreshMembershipsPromise = new Promise<{
      data: unknown[];
      error: null;
    }>((resolve) => {
      resolveRefreshMemberships = resolve;
    });

    const deptOrgClient: DeptOrgSupabaseClient = {
      from(relation: string) {
        const makeTerminal = (rowsPromise: Promise<{ data: unknown[]; error: null }>) => ({
          eq() {
            return makeTerminal(rowsPromise);
          },
          is() {
            return makeTerminal(rowsPromise);
          },
          or() {
            return makeTerminal(rowsPromise);
          },
          order() {
            return makeTerminal(rowsPromise);
          },
          limit() {
            return rowsPromise;
          },
          then(
            onfulfilled?: (val: { data: unknown[]; error: null }) => unknown,
            onrejected?: (err: unknown) => unknown
          ) {
            return rowsPromise.then(onfulfilled, onrejected);
          },
        });

        const rowsByRelation: Record<string, unknown[]> = {
          organizations: [SAMPLE_ORG],
          department_info: [],
          announcements: [],
        };

        return {
          select() {
            if (relation === 'org_memberships') {
              membershipSelectCount += 1;
              if (membershipSelectCount === 2) {
                return makeTerminal(refreshMembershipsPromise);
              }
              return makeTerminal(Promise.resolve({ data: [], error: null }));
            }
            return makeTerminal(
              Promise.resolve({
                data: rowsByRelation[relation] ?? [],
                error: null,
              })
            );
          },
          insert() {
            return {
              select() {
                return {
                  single: () =>
                    Promise.resolve({ data: null, error: { message: 'noop' } }),
                };
              },
            };
          },
          update() {
            return {
              eq() {
                return {
                  select() {
                    return {
                      single: () =>
                        Promise.resolve({
                          data: null,
                          error: { message: 'noop' },
                        }),
                    };
                  },
                };
              },
            };
          },
        } as unknown as ReturnType<DeptOrgSupabaseClient['from']>;
      },
    };

    const pendingMembership = {
      id: MEMBERSHIP_ID,
      profile_id: STUDENT_ID,
      organization_id: ORG_ID,
      role: 'member' as const,
      status: 'pending' as const,
      submission_id: '77777777-7777-4777-8777-777777777777',
      created_at: '2026-12-03T01:00:00.000Z',
    };
    const submittedFormRecord: FormSubmission = {
      id: '77777777-7777-4777-8777-777777777777',
      form_id: FORM_ID,
      profile_id: STUDENT_ID,
      answers_json: {
        role_track: 'Engineering',
        github_handle: '@juan',
        enthusiasm: 5,
      },
      submitted_at: '2026-12-03T01:00:00.000Z',
    };

    const formsClient: FormsSupabaseClient = {
      from(relation: string) {
        const rows = relation === 'forms' ? [SAMPLE_MEMBERSHIP_FORM] : [];
        const terminal = {
          eq() {
            return terminal;
          },
          order() {
            return terminal;
          },
          limit() {
            return Promise.resolve({ data: rows, error: null });
          },
          then(
            onfulfilled?: (val: { data: unknown[]; error: null }) => unknown,
            onrejected?: (err: unknown) => unknown
          ) {
            return Promise.resolve({ data: rows, error: null }).then(
              onfulfilled,
              onrejected
            );
          },
        };
        return {
          select() {
            return terminal;
          },
          insert() {
            return {
              select() {
                return {
                  single: () =>
                    Promise.resolve({ data: null, error: { message: 'noop' } }),
                };
              },
            };
          },
          update() {
            return {
              eq() {
                return {
                  select() {
                    return {
                      single: () =>
                        Promise.resolve({
                          data: null,
                          error: { message: 'noop' },
                        }),
                    };
                  },
                };
              },
            };
          },
        } as unknown as ReturnType<FormsSupabaseClient['from']>;
      },
      rpc(fn: string) {
        if (fn === 'submit_org_membership_application') {
          return Promise.resolve({
            data: {
              membership: pendingMembership,
              submission: submittedFormRecord,
            },
            error: null,
          });
        }
        return Promise.resolve({ data: null, error: { message: 'noop' } });
      },
    };

    const hubScreen = await render(
      <HubUnderTest
        profile={profile}
        busy={false}
        errorMessage={null}
        onSignOut={jest.fn()}
        deptOrgClient={deptOrgClient}
        formsClient={formsClient}
        initialDeepLinkUrl={`myccs://orgs/${ORG_ID}`}
      />
    );

    await waitFor(() => {
      expect(hubScreen.getByTestId('org-apply-button')).toBeTruthy();
    });

    // Start overlapping loadHubSnapshot via pull-to-refresh while student submits application
    await act(async () => {
      hubScreen
        .getByTestId('org-detail-view')
        .props.refreshControl.props.onRefresh();
    });
    await waitFor(() => {
      expect(membershipSelectCount).toBe(2);
    });

    await fireEvent.press(hubScreen.getByTestId('org-apply-button'));
    await waitFor(() => {
      expect(hubScreen.getByTestId('form-renderer')).toBeTruthy();
    });

    await fireEvent.press(hubScreen.getByText('Engineering'));
    await fireEvent.changeText(
      hubScreen.getByLabelText('GitHub Handle'),
      '@juan'
    );
    await fireEvent.press(
      hubScreen.getByLabelText('Interest Level rating 5 of 5')
    );
    await fireEvent.press(hubScreen.getByTestId('form-submit-button'));

    await waitFor(() => {
      expect(hubScreen.getByTestId('org-application-pending-card')).toBeTruthy();
    });

    // Now resolve the stale overlapping loadHubSnapshot with empty memberships
    resolveRefreshMemberships({ data: [], error: null });

    await waitFor(() => {
      expect(
        hubScreen.getByTestId('org-detail-view').props.refreshControl.props
          .refreshing
      ).toBe(false);
    });

    // Newly submitted pending membership must NOT be overwritten
    expect(hubScreen.getByTestId('org-application-pending-card')).toBeTruthy();
    expect(hubScreen.getByTestId('org-detail-membership-badge')).toBeTruthy();
  });

  it('ConditionalFormBuilder preserves pendingOptionIndex across unrelated option deletion and offers Create New Active Form when initialForm is inactive', async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    const inactiveFourOptionForm: Form = {
      ...SAMPLE_MEMBERSHIP_FORM,
      is_active: false,
      schema_json: {
        version: 1,
        fields: [
          {
            id: 'q1',
            type: 'single_choice',
            label: 'Track',
            required: true,
            options: ['A', 'B', 'C', 'D'],
          },
          {
            id: 'q2',
            type: 'short_text',
            label: 'Details for B',
            required: true,
            visibleIf: { fieldId: 'q1', equals: 'B' },
          },
        ],
      },
    };

    const screen = await render(
      <ConditionalFormBuilder
        formType="membership"
        initialForm={inactiveFourOptionForm}
        saving={false}
        onSave={onSave}
      />
    );

    // Clear option B (index 1), delete unrelated option D (index 3 > 1), then delete option A (index 0 < 1), then type B2 -> q2.visibleIf.equals must update to B2
    await fireEvent.changeText(screen.getByLabelText('Question 1 option 2'), '');
    await fireEvent.press(
      screen.getByLabelText('Remove question 1 option 4')
    );
    await fireEvent.press(
      screen.getByLabelText('Remove question 1 option 1')
    );
    await fireEvent.changeText(
      screen.getByLabelText('Question 1 option 1'),
      'B2'
    );

    // Inactive form exposes Create New Active Form button which calls onSave with is_active: true and createNew: true
    const createNewBtn = screen.getByTestId('form-builder-create-new');
    await fireEvent.press(createNewBtn);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    expect(onSave.mock.calls[0][0]).toEqual({
      title: inactiveFourOptionForm.title,
      is_active: true,
      createNew: true,
      schema_json: {
        version: 1,
        fields: [
          {
            id: 'q1',
            type: 'single_choice',
            label: 'Track',
            required: true,
            options: ['B2', 'C'],
          },
          {
            id: 'q2',
            type: 'short_text',
            label: 'Details for B',
            required: true,
            visibleIf: { fieldId: 'q1', equals: 'B2' },
          },
        ],
      },
    });

    // Active form must NOT show Create New Active Form button
    const activeScreen = await render(
      <ConditionalFormBuilder
        formType="membership"
        initialForm={SAMPLE_MEMBERSHIP_FORM}
        saving={false}
        onSave={jest.fn()}
      />
    );
    expect(activeScreen.queryByTestId('form-builder-create-new')).toBeNull();
  });

  it('OrgDetailView hides formless submit when membership form is paused and shows server error when paused org rejects formless submit', async () => {
    const studentActor: RbacActor = {
      profileId: STUDENT_ID,
      role: 'student',
      memberships: [],
    };
    const pausedForm: Form = {
      ...SAMPLE_MEMBERSHIP_FORM,
      is_active: false,
    };

    const pausedScreen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[]}
        announcements={[]}
        actor={studentActor}
        panel="apply"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={jest.fn()}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={{
          form: pausedForm,
          mySubmission: null,
          applications: [],
          loading: false,
          mutating: false,
          errorMessage: null,
          actionMessage: null,
          fieldErrors: {},
          onReload: jest.fn(),
          onLoadApplications: jest.fn(),
          onSaveForm: jest.fn().mockResolvedValue(true),
          onSubmitApplication: jest.fn().mockResolvedValue(true),
          onReviewApplication: jest.fn().mockResolvedValue(true),
          onClearMessages: jest.fn(),
        }}
      />
    );

    expect(pausedScreen.getByTestId('org-apply-paused-notice')).toBeTruthy();
    expect(
      pausedScreen.getByText(
        'Membership applications are currently paused by organization officers.'
      )
    ).toBeTruthy();
    expect(pausedScreen.queryByTestId('org-formless-apply-submit')).toBeNull();

    // When orgForm === null (e.g. student only queries active forms) and server rejects paused org, errorMessage renders clearly
    const rejectedFormlessScreen = await render(
      <OrgDetailView
        organization={SAMPLE_ORG}
        allOrganizations={[SAMPLE_ORG]}
        memberships={[]}
        announcements={[]}
        actor={studentActor}
        panel="apply"
        onBack={jest.fn()}
        onSelectOrg={jest.fn()}
        onChangePanel={jest.fn()}
        onUpdateOrg={jest.fn().mockResolvedValue(undefined)}
        onCreatePost={jest.fn().mockResolvedValue(undefined)}
        membershipForms={{
          form: null,
          mySubmission: null,
          applications: [],
          loading: false,
          mutating: false,
          errorMessage: 'Membership applications are paused for this organization.',
          actionMessage: null,
          fieldErrors: {},
          onReload: jest.fn(),
          onLoadApplications: jest.fn(),
          onSaveForm: jest.fn().mockResolvedValue(true),
          onSubmitApplication: jest.fn().mockResolvedValue(false),
          onReviewApplication: jest.fn().mockResolvedValue(true),
          onClearMessages: jest.fn(),
        }}
      />
    );

    expect(
      rejectedFormlessScreen.getByTestId('org-apply-error')
    ).toBeTruthy();
    expect(
      rejectedFormlessScreen.getByText(
        'Membership applications are paused for this organization.'
      )
    ).toBeTruthy();
  });

  it('EventsAndAttendanceView remounts ConditionalFormRenderer when form.updated_at changes, clearing stale draft answers', async () => {
    const studentActor: RbacActor = {
      profileId: STUDENT_ID,
      role: 'student',
      memberships: [],
    };
    const evalFormV1: Form = {
      ...SAMPLE_EVAL_FORM,
      updated_at: '2026-12-01T00:00:00.000Z',
    };
    const evalFormV2: Form = {
      ...SAMPLE_EVAL_FORM,
      updated_at: '2026-12-02T00:00:00.000Z',
    };
    const onSubmitEvaluation = jest.fn().mockResolvedValue(true);

    const makeProps = (form: Form) => ({
      view: { kind: 'detail' as const, eventId: EVENT_ID },
      events: [SAMPLE_EVENT],
      organizations: [SAMPLE_ORG],
      actor: studentActor,
      loading: false,
      mutating: false,
      errorMessage: null,
      actionMessage: null,
      attendanceRecords: [
        {
          id: '88888888-8888-4888-8888-888888888888',
          event_id: EVENT_ID,
          student_profile_id: STUDENT_ID,
          checked_in_at: '2026-12-01T01:05:00.000Z',
          checked_out_at: '2026-12-01T03:00:00.000Z',
          checkout_source: 'scan' as const,
          status: 'present' as const,
        },
      ],
      attendanceLoading: false,
      onNavigate: jest.fn(),
      onRegisterEvent: jest.fn(),
      onCancelRegistration: jest.fn(),
      onCreateEvent: jest.fn(),
      onUpdateEvent: jest.fn(),
      onFinalizeAutoCheckout: jest.fn(),
      evaluationForms: {
        form,
        mySubmission: null,
        metrics: null,
        loading: false,
        mutating: false,
        errorMessage: null,
        actionMessage: null,
        fieldErrors: {},
        onSaveForm: jest.fn().mockResolvedValue(true),
        onSubmitEvaluation,
        onRefreshMetrics: jest.fn(),
        onClearMessages: jest.fn(),
      },
    });

    const screen = await render(
      <EventsAndAttendanceView {...makeProps(evalFormV1)} />
    );

    await fireEvent.press(
      screen.getByLabelText('Overall Rating rating 2 of 5')
    );
    const textInput = screen.getByLabelText('What can we improve?');
    await fireEvent.changeText(textInput, 'Draft answer from v1');
    expect(textInput.props.value).toBe('Draft answer from v1');

    await screen.rerender(<EventsAndAttendanceView {...makeProps(evalFormV2)} />);

    expect(screen.queryByLabelText('What can we improve?')).toBeNull();
    expect(
      screen.getByLabelText('Overall Rating rating 2 of 5').props
        .accessibilityState.selected
    ).toBe(false);
  });
});

// Hub render wrapper: fresh per-test QueryClient (created in beforeEach) so
// cached state never leaks across tests and 24h gc timers cannot hang jest.
let hubClient: QueryClient | null = null;
function HubUnderTest(props: React.ComponentProps<typeof MyCcsHubScreen>) {
  return (
    <QueryClientProvider client={hubClient ?? createTrackedQueryClient()}>
      <MyCcsHubScreen {...props} />
    </QueryClientProvider>
  );
}
beforeEach(() => {
  hubClient = createTrackedQueryClient();
});