import {
  FORM_FIELD_ID_REGEX,
  FormAnswersRecordSchema,
  FormCreateInputSchema,
  FormSchema,
  FormSchemaJsonSchema,
  FormSubmissionSchema,
  FormUpdateInputSchema,
  MAX_CHOICE_OPTIONS,
  MAX_FORM_FIELDS,
  MAX_METRICS_TEXT_RESPONSES,
  MAX_SHORT_TEXT_LENGTH,
  OrgMembershipApplicationSchema,
  ReviewMembershipApplicationResultSchema,
  SubmitMembershipApplicationResultSchema,
  EventEvaluationMetricsSchema,
  canManageOrganization,
  canManageOrgForms,
  getVisibleFields,
  isFieldVisible,
  validateAndPruneFormAnswers,
  type FormField,
  type FormSchemaJson,
  type RbacActor,
} from '../../shared';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';
const UUID_5 = '55555555-5555-4555-8555-555555555555';
const ISO_NOW = '2026-12-03T10:00:00Z';

function buildAllControllerTypesSchema(): FormSchemaJson {
  return FormSchemaJsonSchema.parse({
    fields: [
      {
        id: 'role_choice',
        type: 'single_choice',
        label: 'Preferred Track',
        required: true,
        options: ['Member', 'Volunteer'],
      },
      {
        id: 'volunteer_hours',
        type: 'short_text',
        label: 'Volunteer Availability',
        required: true,
        placeholder: 'Weekends',
        visibleIf: { fieldId: 'role_choice', equals: 'Volunteer' },
      },
      {
        id: 'topics',
        type: 'multi_choice',
        label: 'Interest Areas',
        required: true,
        options: ['Web', 'AI', 'Security'],
      },
      {
        id: 'ai_experience',
        type: 'short_text',
        label: 'AI Background',
        required: true,
        visibleIf: { fieldId: 'topics', equals: 'AI' },
      },
      {
        id: 'satisfaction',
        type: 'rating_1_5',
        label: 'Overall Rating',
        required: true,
      },
      {
        id: 'perfect_note',
        type: 'short_text',
        label: 'What stood out?',
        required: true,
        visibleIf: { fieldId: 'satisfaction', equals: 5 },
      },
      {
        id: 'keyword',
        type: 'short_text',
        label: 'Referral Code',
        required: false,
      },
      {
        id: 'mentor_name',
        type: 'short_text',
        label: 'Mentor Name',
        required: true,
        visibleIf: { fieldId: 'keyword', equals: 'MENTOR' },
      },
    ],
  });
}

describe('shared/forms schema validation', () => {
  it('accepts all four field types, defaults version to 1, and preserves case-sensitive distinct options', () => {
    const parsed = FormSchemaJsonSchema.parse({
      fields: [
        {
          id: 'q_text',
          type: 'short_text',
          label: '  Tell us why you want to join  ',
          required: true,
          placeholder: '  Share briefly  ',
        },
        {
          id: 'q_single',
          type: 'single_choice',
          label: 'Year Level',
          required: true,
          options: ['Yes', 'yes'],
        },
        {
          id: 'q_multi',
          type: 'multi_choice',
          label: 'Committees',
          required: false,
          options: ['  Logistics  ', 'Creatives'],
        },
        {
          id: 'q_rating',
          type: 'rating_1_5',
          label: 'Excitement',
          required: true,
        },
      ],
    });

    expect(parsed.version).toBe(1);
    expect(parsed.fields[0]).toMatchObject({
      label: 'Tell us why you want to join',
      placeholder: 'Share briefly',
    });
    expect(parsed.fields[2]).toMatchObject({
      options: ['Logistics', 'Creatives'],
    });
    expect(FORM_FIELD_ID_REGEX.test('q_text-1')).toBe(true);
    expect(FORM_FIELD_ID_REGEX.test('1invalid')).toBe(false);
  });

  it('rejects unknown field types, duplicate field IDs, and schema boundary violations', () => {
    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'resume',
            type: 'file_upload',
            label: 'Upload Resume',
            required: true,
          },
        ],
      }).success
    ).toBe(false);

    expect(FormSchemaJsonSchema.safeParse({ fields: [] }).success).toBe(false);

    const tooManyFields = Array.from({ length: MAX_FORM_FIELDS + 1 }, (_, index) => ({
      id: `q_${index}`,
      type: 'short_text' as const,
      label: `Question ${index}`,
      required: false,
    }));
    expect(FormSchemaJsonSchema.safeParse({ fields: tooManyFields }).success).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          { id: 'dup', type: 'short_text', label: 'First', required: true },
          { id: 'dup', type: 'rating_1_5', label: 'Second', required: false },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          { id: 'q1', type: 'short_text', label: 'Q1', required: false, extraProp: true },
        ],
      }).success
    ).toBe(false);
  });

  it('rejects choice fields with <2 options, >20 options, blank options, or duplicate options', () => {
    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          { id: 'q1', type: 'single_choice', label: 'Only One', required: true, options: ['A'] },
        ],
      }).success
    ).toBe(false);

    const tooManyOptions = Array.from(
      { length: MAX_CHOICE_OPTIONS + 1 },
      (_, index) => `Option ${index}`
    );
    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'q1',
            type: 'multi_choice',
            label: 'Too Many',
            required: false,
            options: tooManyOptions,
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'q1',
            type: 'single_choice',
            label: 'Blank Option',
            required: true,
            options: ['Valid', '   '],
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'q1',
            type: 'multi_choice',
            label: 'Duplicate After Trim',
            required: false,
            options: ['Web', '  Web  '],
          },
        ],
      }).success
    ).toBe(false);
  });

  it('rejects self-referencing, missing-target, chained 2-level, cyclic, and type-mismatched visibleIf rules', () => {
    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'self_ref',
            type: 'short_text',
            label: 'Self',
            required: false,
            visibleIf: { fieldId: 'self_ref', equals: 'yes' },
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'dangling',
            type: 'short_text',
            label: 'Missing Target',
            required: false,
            visibleIf: { fieldId: 'nonexistent', equals: 'yes' },
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'root',
            type: 'single_choice',
            label: 'Root',
            required: true,
            options: ['Yes', 'No'],
          },
          {
            id: 'level1',
            type: 'single_choice',
            label: 'Level 1',
            required: false,
            options: ['Alpha', 'Beta'],
            visibleIf: { fieldId: 'root', equals: 'Yes' },
          },
          {
            id: 'level2',
            type: 'short_text',
            label: 'Level 2',
            required: false,
            visibleIf: { fieldId: 'level1', equals: 'Alpha' },
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'a',
            type: 'short_text',
            label: 'A',
            required: false,
            visibleIf: { fieldId: 'b', equals: 'x' },
          },
          {
            id: 'b',
            type: 'short_text',
            label: 'B',
            required: false,
            visibleIf: { fieldId: 'a', equals: 'y' },
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'choice',
            type: 'single_choice',
            label: 'Choice',
            required: true,
            options: ['A', 'B'],
          },
          {
            id: 'dep_bad_opt',
            type: 'short_text',
            label: 'Bad Option',
            required: false,
            visibleIf: { fieldId: 'choice', equals: 'C' },
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          {
            id: 'multi',
            type: 'multi_choice',
            label: 'Multi',
            required: false,
            options: ['One', 'Two'],
          },
          {
            id: 'dep_bad_num',
            type: 'short_text',
            label: 'Bad Numeric Equals',
            required: false,
            visibleIf: { fieldId: 'multi', equals: 1 },
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          { id: 'rate', type: 'rating_1_5', label: 'Rate', required: true },
          {
            id: 'dep_bad_str',
            type: 'short_text',
            label: 'Bad Rating Equals',
            required: false,
            visibleIf: { fieldId: 'rate', equals: '5' },
          },
        ],
      }).success
    ).toBe(false);

    expect(
      FormSchemaJsonSchema.safeParse({
        fields: [
          { id: 'txt', type: 'short_text', label: 'Text', required: true },
          {
            id: 'dep_bad_num_for_text',
            type: 'short_text',
            label: 'Bad Text Equals',
            required: false,
            visibleIf: { fieldId: 'txt', equals: 3 },
          },
        ],
      }).success
    ).toBe(false);
  });

  it('supports forward-referenced 1-level visibleIf targets in schema validation', () => {
    const parsed = FormSchemaJsonSchema.parse({
      fields: [
        {
          id: 'dependent_first',
          type: 'short_text',
          label: 'Why low rating?',
          required: true,
          visibleIf: { fieldId: 'rating_later', equals: 1 },
        },
        {
          id: 'rating_later',
          type: 'rating_1_5',
          label: 'Event Score',
          required: true,
        },
      ],
    });
    expect(parsed.fields).toHaveLength(2);
  });
});

describe('shared/forms DTOs and scope invariants', () => {
  it('enforces membership vs post_event event_id scope invariants and update non-empty constraint', () => {
    const schemaJson = FormSchemaJsonSchema.parse({
      fields: [{ id: 'why', type: 'short_text', label: 'Motivation', required: true }],
    });

    const createMembership = FormCreateInputSchema.parse({
      organization_id: UUID_1,
      form_type: 'membership',
      title: '  CCS Robotics Application  ',
      schema_json: { fields: schemaJson.fields },
    });
    expect(createMembership.event_id).toBeNull();
    expect(createMembership.is_active).toBe(true);
    expect(createMembership.schema_json.version).toBe(1);
    expect(createMembership.title).toBe('CCS Robotics Application');

    expect(
      FormCreateInputSchema.safeParse({
        organization_id: UUID_1,
        event_id: UUID_2,
        form_type: 'membership',
        title: 'Invalid Membership',
        schema_json: schemaJson,
      }).success
    ).toBe(false);

    expect(
      FormCreateInputSchema.safeParse({
        organization_id: UUID_1,
        form_type: 'post_event',
        title: 'Missing Event ID',
        schema_json: schemaJson,
      }).success
    ).toBe(false);

    const validForm = FormSchema.parse({
      id: UUID_3,
      organization_id: UUID_1,
      event_id: UUID_2,
      form_type: 'post_event',
      title: 'Hackathon Feedback',
      schema_json: schemaJson,
      is_active: true,
      created_at: ISO_NOW,
      updated_at: ISO_NOW,
    });
    expect(validForm.event_id).toBe(UUID_2);

    expect(FormUpdateInputSchema.safeParse({ is_active: false }).success).toBe(true);
    expect(FormUpdateInputSchema.safeParse({}).success).toBe(false);
    expect(FormUpdateInputSchema.safeParse({ title: undefined }).success).toBe(false);

    const updateWithoutVersion = FormUpdateInputSchema.parse({
      schema_json: {
        fields: [{ id: 'why', type: 'short_text', label: '  Motivation  ', required: true }],
      },
    });
    expect(updateWithoutVersion.schema_json?.version).toBe(1);
    expect(updateWithoutVersion.schema_json?.fields[0]?.label).toBe('Motivation');
  });

  it('validates submission, membership application, review, and evaluation metrics schemas', () => {
    const answers = FormAnswersRecordSchema.parse({
      rating_q: 5,
      choice_q: 'Yes',
      multi_q: ['Web', 'AI'],
      text_q: 'Great session!',
    });
    expect(answers.rating_q).toBe(5);
    expect(FormAnswersRecordSchema.safeParse({ '1bad_key': 'nope' }).success).toBe(false);
    expect(FormAnswersRecordSchema.safeParse({ rating_q: 6 }).success).toBe(false);

    const submission = FormSubmissionSchema.parse({
      id: UUID_1,
      form_id: UUID_2,
      profile_id: UUID_3,
      answers_json: answers,
      submitted_at: ISO_NOW,
    });

    const membership = {
      id: UUID_4,
      profile_id: UUID_3,
      organization_id: UUID_5,
      role: 'member' as const,
      status: 'pending' as const,
      submission_id: submission.id,
      created_at: ISO_NOW,
    };

    expect(
      SubmitMembershipApplicationResultSchema.parse({ membership, submission }).submission?.id
    ).toBe(submission.id);
    expect(
      SubmitMembershipApplicationResultSchema.parse({
        membership: { ...membership, submission_id: null },
        submission: null,
      }).submission
    ).toBeNull();

    expect(
      ReviewMembershipApplicationResultSchema.parse({
        membership: { ...membership, status: 'approved' },
        notificationId: UUID_2,
      }).notificationId
    ).toBe(UUID_2);

    const app = OrgMembershipApplicationSchema.parse({
      membershipId: UUID_4,
      organizationId: UUID_5,
      profileId: UUID_3,
      displayName: 'Juan Dela Cruz',
      role: 'member',
      status: 'pending',
      submissionId: submission.id,
      answersJson: answers,
      submittedAt: ISO_NOW,
      createdAt: ISO_NOW,
    });
    expect(app.displayName).toBe('Juan Dela Cruz');

    const metrics = EventEvaluationMetricsSchema.parse({
      eventId: UUID_2,
      formId: UUID_1,
      formTitle: 'Post-Event Evaluation',
      isActive: true,
      totalResponses: 2,
      fields: [
        {
          fieldId: 'q_rate',
          label: 'Score',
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
          fieldId: 'q_single',
          label: 'Recommend',
          type: 'single_choice',
          answeredCount: 2,
          options: [
            { option: 'Yes', count: 2, percentage: 100 },
            { option: 'No', count: 0, percentage: 0 },
          ],
        },
        {
          fieldId: 'q_multi',
          label: 'Highlights',
          type: 'multi_choice',
          answeredCount: 1,
          options: [
            { option: 'Speakers', count: 1, percentage: 100 },
            { option: 'Food', count: 0, percentage: 0 },
          ],
        },
        {
          fieldId: 'q_text',
          label: 'Comments',
          type: 'short_text',
          answeredCount: 1,
          totalTextCount: 1,
          responses: ['Very informative'],
        },
      ],
    });
    expect(metrics.totalResponses).toBe(2);

    const validCappedMetrics = {
      eventId: UUID_2,
      formId: UUID_1,
      formTitle: 'Post-Event Evaluation',
      isActive: true,
      totalResponses: MAX_METRICS_TEXT_RESPONSES + 1,
      fields: [
        {
          fieldId: 'q_text',
          label: 'Comments',
          type: 'short_text' as const,
          answeredCount: MAX_METRICS_TEXT_RESPONSES + 1,
          totalTextCount: MAX_METRICS_TEXT_RESPONSES + 1,
          responses: Array.from(
            { length: MAX_METRICS_TEXT_RESPONSES },
            (_, i) => `Reply ${i}`
          ),
        },
      ],
    };
    expect(EventEvaluationMetricsSchema.safeParse(validCappedMetrics).success).toBe(true);
    expect(
      EventEvaluationMetricsSchema.safeParse({
        ...validCappedMetrics,
        fields: [
          {
            ...validCappedMetrics.fields[0],
            responses: Array.from(
              { length: MAX_METRICS_TEXT_RESPONSES + 1 },
              (_, i) => `Reply ${i}`
            ),
          },
        ],
      }).success
    ).toBe(false);
  });
});

describe('shared/forms visibility, answer pruning, and RBAC helpers', () => {
  it('evaluates 1-level visibleIf across all four controller field types and handles missing/invalid controllers', () => {
    const schema = buildAllControllerTypesSchema();
    const fieldsById = new Map(schema.fields.map((field) => [field.id, field]));

    const noneVisible = getVisibleFields(schema, {});
    expect(noneVisible.map((field) => field.id)).toEqual([
      'role_choice',
      'topics',
      'satisfaction',
      'keyword',
    ]);

    const allVisible = getVisibleFields(schema, {
      role_choice: 'Volunteer',
      topics: ['Web', 'AI'],
      satisfaction: 5,
      keyword: '  MENTOR  ',
    });
    expect(allVisible.map((field) => field.id)).toEqual([
      'role_choice',
      'volunteer_hours',
      'topics',
      'ai_experience',
      'satisfaction',
      'perfect_note',
      'keyword',
      'mentor_name',
    ]);

    const ratingDep = schema.fields.find((f) => f.id === 'perfect_note')!;
    expect(isFieldVisible(ratingDep, { satisfaction: '5' }, fieldsById)).toBe(false);
    expect(isFieldVisible(ratingDep, { satisfaction: 4.5 }, fieldsById)).toBe(false);
    expect(isFieldVisible(ratingDep, { satisfaction: 5 }, fieldsById)).toBe(true);

    const orphanedField: FormField = {
      id: 'orphan',
      type: 'short_text',
      label: 'Orphan',
      required: false,
      visibleIf: { fieldId: 'missing_ctrl', equals: 'Yes' },
    };
    expect(isFieldVisible(orphanedField, { missing_ctrl: 'Yes' }, fieldsById)).toBe(false);

    const selfField: FormField = {
      id: 'self',
      type: 'short_text',
      label: 'Self',
      required: false,
      visibleIf: { fieldId: 'self', equals: 'Yes' },
    };
    const selfMap = new Map<string, FormField>([['self', selfField]]);
    expect(isFieldVisible(selfField, { self: 'Yes' }, selfMap)).toBe(false);
  });

  it('skips hidden required fields, prunes hidden and unknown answers, trims text, and deduplicates multi-choice', () => {
    const schema = buildAllControllerTypesSchema();

    const result = validateAndPruneFormAnswers(schema, {
      role_choice: 'Member',
      volunteer_hours: 'Stale hidden value that must be pruned',
      topics: ['Security', 'AI', 'Security'],
      ai_experience: '  Built small classifiers  ',
      satisfaction: 4,
      perfect_note: 'Should also be pruned',
      keyword: '   ',
      mentor_name: 'Pruned mentor',
      unexpected_extra_key: 'drop me',
      toString: 'prototype key',
    });

    expect(result).toEqual({
      ok: true,
      prunedAnswers: {
        role_choice: 'Member',
        topics: ['Security', 'AI'],
        ai_experience: 'Built small classifiers',
        satisfaction: 4,
      },
    });

    const tooManyMultiChoice = validateAndPruneFormAnswers(schema, {
      role_choice: 'Member',
      topics: Array.from({ length: 21 }, () => 'Security'),
    });
    expect(tooManyMultiChoice.ok).toBe(false);
    if (!tooManyMultiChoice.ok) {
      expect(tooManyMultiChoice.fieldErrors.topics).toMatch(/at most 20/i);
    }
  });

  it('validates forward-referenced controllers using normalized controller values in two passes', () => {
    const schema = FormSchemaJsonSchema.parse({
      fields: [
        {
          id: 'mentor_note',
          type: 'short_text',
          label: 'Mentor Notes',
          required: true,
          visibleIf: { fieldId: 'code', equals: 'MENTOR' },
        },
        {
          id: 'code',
          type: 'short_text',
          label: 'Code',
          required: false,
        },
      ],
    });

    const visiblePass = validateAndPruneFormAnswers(schema, {
      code: '  MENTOR  ',
      mentor_note: '  Cohort Lead  ',
    });
    expect(visiblePass).toEqual({
      ok: true,
      prunedAnswers: {
        mentor_note: 'Cohort Lead',
        code: 'MENTOR',
      },
    });

    const hiddenPass = validateAndPruneFormAnswers(schema, {
      code: '   ',
    });
    expect(hiddenPass).toEqual({
      ok: true,
      prunedAnswers: {},
    });
  });

  it('reports field-level errors for missing required values, bad types, out-of-range ratings, and invalid options', () => {
    const schema = FormSchemaJsonSchema.parse({
      fields: [
        { id: 'txt_req', type: 'short_text', label: 'Required Text', required: true },
        { id: 'txt_opt', type: 'short_text', label: 'Optional Text', required: false },
        {
          id: 'single_req',
          type: 'single_choice',
          label: 'Single',
          required: true,
          options: ['A', 'B'],
        },
        {
          id: 'multi_req',
          type: 'multi_choice',
          label: 'Multi',
          required: true,
          options: ['X', 'Y'],
        },
        { id: 'rate_req', type: 'rating_1_5', label: 'Rate', required: true },
      ],
    });

    const missingErrors = validateAndPruneFormAnswers(schema, {
      txt_req: '   ',
      txt_opt: null,
      single_req: '   ',
      multi_req: [],
      rate_req: undefined,
    });
    expect(missingErrors.ok).toBe(false);
    if (!missingErrors.ok) {
      expect(Object.keys(missingErrors.fieldErrors).sort()).toEqual([
        'multi_req',
        'rate_req',
        'single_req',
        'txt_req',
      ]);
    }

    const undefinedMissing = validateAndPruneFormAnswers(schema, {
      txt_req: 'Valid',
      single_req: 'A',
      multi_req: null,
      rate_req: 4,
    });
    expect(undefinedMissing.ok).toBe(false);
    if (!undefinedMissing.ok) {
      expect(Object.keys(undefinedMissing.fieldErrors)).toEqual(['multi_req']);
    }

    const typeAndRangeErrors = validateAndPruneFormAnswers(schema, {
      txt_req: 'a'.repeat(MAX_SHORT_TEXT_LENGTH + 1),
      txt_opt: 123,
      single_req: 'Z',
      multi_req: ['X', 'INVALID'],
      rate_req: 6,
    });
    expect(typeAndRangeErrors.ok).toBe(false);
    if (!typeAndRangeErrors.ok) {
      expect(Object.keys(typeAndRangeErrors.fieldErrors).sort()).toEqual([
        'multi_req',
        'rate_req',
        'single_req',
        'txt_opt',
        'txt_req',
      ]);
    }

    const wrongContainerErrors = validateAndPruneFormAnswers(schema, {
      txt_req: 'Valid',
      single_req: 1,
      multi_req: 'X',
      rate_req: 3.5,
    });
    expect(wrongContainerErrors.ok).toBe(false);
    if (!wrongContainerErrors.ok) {
      expect(Object.keys(wrongContainerErrors.fieldErrors).sort()).toEqual([
        'multi_req',
        'rate_req',
        'single_req',
      ]);
    }

    const optionalFieldsSchema = FormSchemaJsonSchema.parse({
      fields: [
        { id: 'opt_single', type: 'single_choice', label: 'S', required: false, options: ['A', 'B'] },
        { id: 'opt_multi', type: 'multi_choice', label: 'M', required: false, options: ['X', 'Y'] },
        { id: 'opt_rate', type: 'rating_1_5', label: 'R', required: false },
      ],
    });
    expect(
      validateAndPruneFormAnswers(optionalFieldsSchema, {
        opt_single: '',
        opt_multi: [],
        opt_rate: null,
      })
    ).toEqual({
      ok: true,
      prunedAnswers: {},
    });
  });

  it('enforces canManageOrgForms RBAC for active admins and approved org officers only', () => {
    const adminActor: RbacActor = {
      profileId: UUID_1,
      role: 'admin',
      memberships: [],
    };
    const inactiveAdmin: RbacActor = {
      profileId: UUID_1,
      role: 'admin',
      isActive: false,
      memberships: [],
    };
    const officerActor: RbacActor = {
      profileId: UUID_2,
      role: 'officer',
      memberships: [
        { organization_id: UUID_3, role: 'officer', status: 'approved' },
        { organization_id: UUID_4, role: 'officer', status: 'pending' },
        { organization_id: UUID_5, role: 'member', status: 'approved' },
      ],
    };
    const inactiveOfficer: RbacActor = {
      ...officerActor,
      isActive: false,
    };
    const studentActor: RbacActor = {
      profileId: UUID_3,
      role: 'student',
      memberships: [{ organization_id: UUID_3, role: 'member', status: 'approved' }],
    };

    expect(canManageOrgForms(adminActor, UUID_3)).toBe(true);
    expect(canManageOrgForms(inactiveAdmin, UUID_3)).toBe(false);
    expect(canManageOrgForms(officerActor, UUID_3)).toBe(true);
    expect(canManageOrgForms(officerActor, UUID_4)).toBe(false);
    expect(canManageOrgForms(officerActor, UUID_5)).toBe(false);
    expect(canManageOrgForms(officerActor, UUID_1)).toBe(false);
    expect(canManageOrgForms(inactiveOfficer, UUID_3)).toBe(false);
    expect(canManageOrgForms(studentActor, UUID_3)).toBe(false);
    expect(canManageOrgForms(officerActor, { id: UUID_3, deleted_at: null })).toBe(true);
    expect(canManageOrgForms(officerActor, { id: UUID_3, deleted_at: ISO_NOW })).toBe(false);
    expect(canManageOrgForms(adminActor, { id: UUID_3, deleted_at: ISO_NOW })).toBe(true);
  });

  it('trims untrimmed visibleIf.equals on short_text, single_choice, and multi_choice and delegates canManageOrgForms cleanly', () => {
    const keywordField: FormField = {
      id: 'keyword',
      type: 'short_text',
      label: 'Code',
      required: false,
    };
    const trackField: FormField = {
      id: 'track',
      type: 'single_choice',
      label: 'Track',
      required: true,
      options: ['Member', 'Volunteer'],
    };
    const topicsField: FormField = {
      id: 'topics',
      type: 'multi_choice',
      label: 'Topics',
      required: false,
      options: ['Web', 'AI'],
    };

    const depShortText: FormField = {
      id: 'dep_short_text',
      type: 'short_text',
      label: 'Keyword Match',
      required: false,
      visibleIf: { fieldId: 'keyword', equals: '  MENTOR  ' },
    };
    const depSingleChoice: FormField = {
      id: 'dep_single_choice',
      type: 'short_text',
      label: 'Volunteer Hours',
      required: false,
      visibleIf: { fieldId: 'track', equals: '  Volunteer  ' },
    };
    const depMultiChoice: FormField = {
      id: 'dep_multi_choice',
      type: 'short_text',
      label: 'AI Track',
      required: false,
      visibleIf: { fieldId: 'topics', equals: '  AI  ' },
    };

    const fieldsById = new Map<string, FormField>([
      [keywordField.id, keywordField],
      [trackField.id, trackField],
      [topicsField.id, topicsField],
      [depShortText.id, depShortText],
      [depSingleChoice.id, depSingleChoice],
      [depMultiChoice.id, depMultiChoice],
    ]);

    expect(isFieldVisible(depShortText, { keyword: '  MENTOR  ' }, fieldsById)).toBe(true);
    expect(isFieldVisible(depShortText, { keyword: 'MENTOR' }, fieldsById)).toBe(true);
    expect(isFieldVisible(depShortText, { keyword: 'OTHER' }, fieldsById)).toBe(false);

    expect(isFieldVisible(depSingleChoice, { track: 'Volunteer' }, fieldsById)).toBe(true);
    expect(isFieldVisible(depSingleChoice, { track: 'Member' }, fieldsById)).toBe(false);

    expect(isFieldVisible(depMultiChoice, { topics: ['Web', 'AI'] }, fieldsById)).toBe(true);
    expect(isFieldVisible(depMultiChoice, { topics: ['Web'] }, fieldsById)).toBe(false);

    const actors: RbacActor[] = [
      { profileId: UUID_1, role: 'admin', memberships: [] },
      { profileId: UUID_1, role: 'admin', isActive: false, memberships: [] },
      {
        profileId: UUID_2,
        role: 'student',
        memberships: [{ organization_id: UUID_3, role: 'officer', status: 'approved' }],
      },
      {
        profileId: UUID_2,
        role: 'officer',
        memberships: [{ organization_id: UUID_3, role: 'officer', status: 'rejected' }],
      },
      {
        profileId: UUID_2,
        role: 'officer',
        memberships: [{ organization_id: UUID_4, role: 'officer', status: 'approved' }],
      },
    ];

    for (const actor of actors) {
      expect(canManageOrgForms(actor, UUID_3)).toBe(
        canManageOrganization(actor, { id: UUID_3, deleted_at: null }, 'update')
      );
    }
  });
});
