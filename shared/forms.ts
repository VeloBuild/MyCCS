import { z } from 'zod';
import {
  canManageOrganization,
  IsoTimestampSchema,
  OrgMembershipRoleSchema,
  OrgMembershipSchema,
  OrgMembershipStatusSchema,
  type Organization,
  type RbacActor,
} from './core-schema';

export const MAX_FORM_FIELDS = 40;
export const MIN_CHOICE_OPTIONS = 2;
export const MAX_CHOICE_OPTIONS = 20;
export const MAX_OPTION_LENGTH = 120;
export const MAX_SHORT_TEXT_LENGTH = 1000;
export const MAX_FIELD_LABEL_LENGTH = 200;
export const MAX_FORM_TITLE_LENGTH = 200;
export const MAX_METRICS_TEXT_RESPONSES = 200;
export const FORM_FIELD_ID_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;

export const FormTypeSchema = z.enum(['membership', 'post_event']);
export type FormType = z.infer<typeof FormTypeSchema>;

// shortcut: Form builder capped at 4 field types + 1-level visibleIf equality (no AND/OR trees or file uploads), Phase 2 if complex multi-branch evaluations are required
export const FormFieldTypeSchema = z.enum([
  'short_text',
  'single_choice',
  'multi_choice',
  'rating_1_5',
]);
export type FormFieldType = z.infer<typeof FormFieldTypeSchema>;

const FormFieldIdSchema = z
  .string()
  .regex(
    FORM_FIELD_ID_REGEX,
    'Field ID must start with a letter and contain at most 64 letters, digits, underscores, or hyphens.'
  );

const FormFieldLabelSchema = z
  .string()
  .trim()
  .min(1, 'Field label is required.')
  .max(
    MAX_FIELD_LABEL_LENGTH,
    `Field label must be at most ${MAX_FIELD_LABEL_LENGTH} characters.`
  );

const FormTitleSchema = z
  .string()
  .trim()
  .min(1, 'Form title is required.')
  .max(
    MAX_FORM_TITLE_LENGTH,
    `Form title must be at most ${MAX_FORM_TITLE_LENGTH} characters.`
  );

const ChoiceOptionSchema = z
  .string()
  .trim()
  .min(1, 'Choice option cannot be empty.')
  .max(
    MAX_OPTION_LENGTH,
    `Choice option must be at most ${MAX_OPTION_LENGTH} characters.`
  );

const ChoiceOptionsSchema = z
  .array(ChoiceOptionSchema)
  .min(
    MIN_CHOICE_OPTIONS,
    `Choice fields require at least ${MIN_CHOICE_OPTIONS} options.`
  )
  .max(
    MAX_CHOICE_OPTIONS,
    `Choice fields can have at most ${MAX_CHOICE_OPTIONS} options.`
  )
  .refine((options) => new Set(options).size === options.length, {
    message: 'Choice options must be unique.',
  });

export const FormVisibleIfSchema = z
  .object({
    fieldId: FormFieldIdSchema,
    equals: z.union([
      z
        .string()
        .trim()
        .min(1, 'Condition value cannot be empty.')
        .max(MAX_SHORT_TEXT_LENGTH),
      z.number().int().min(1).max(5),
    ]),
  })
  .strict();
export type FormVisibleIf = z.infer<typeof FormVisibleIfSchema>;

const BaseFormFieldShape = {
  id: FormFieldIdSchema,
  label: FormFieldLabelSchema,
  required: z.boolean(),
  visibleIf: FormVisibleIfSchema.optional(),
};

export const ShortTextFieldSchema = z
  .object({
    ...BaseFormFieldShape,
    type: z.literal('short_text'),
    placeholder: z
      .string()
      .trim()
      .max(
        MAX_OPTION_LENGTH,
        `Placeholder must be at most ${MAX_OPTION_LENGTH} characters.`
      )
      .optional(),
  })
  .strict();
export type ShortTextField = z.infer<typeof ShortTextFieldSchema>;

export const SingleChoiceFieldSchema = z
  .object({
    ...BaseFormFieldShape,
    type: z.literal('single_choice'),
    options: ChoiceOptionsSchema,
  })
  .strict();
export type SingleChoiceField = z.infer<typeof SingleChoiceFieldSchema>;

export const MultiChoiceFieldSchema = z
  .object({
    ...BaseFormFieldShape,
    type: z.literal('multi_choice'),
    options: ChoiceOptionsSchema,
  })
  .strict();
export type MultiChoiceField = z.infer<typeof MultiChoiceFieldSchema>;

export const RatingFieldSchema = z
  .object({
    ...BaseFormFieldShape,
    type: z.literal('rating_1_5'),
  })
  .strict();
export type RatingField = z.infer<typeof RatingFieldSchema>;

export const FormFieldSchema = z.discriminatedUnion('type', [
  ShortTextFieldSchema,
  SingleChoiceFieldSchema,
  MultiChoiceFieldSchema,
  RatingFieldSchema,
]);
export type FormField = z.infer<typeof FormFieldSchema>;

function assertNever(value: never): never {
  throw new Error(`Unhandled form field variant: ${JSON.stringify(value)}`);
}

function validateVisibleIfAgainstTarget(
  fieldIndex: number,
  field: FormField,
  fieldsById: ReadonlyMap<string, FormField>,
  ctx: z.RefinementCtx
): void {
  const rule = field.visibleIf;
  if (!rule) {
    return;
  }

  if (rule.fieldId === field.id) {
    ctx.addIssue({
      code: 'custom',
      path: ['fields', fieldIndex, 'visibleIf', 'fieldId'],
      message: 'A field cannot reference itself in visibleIf.',
    });
    return;
  }

  const target = fieldsById.get(rule.fieldId);
  if (!target) {
    ctx.addIssue({
      code: 'custom',
      path: ['fields', fieldIndex, 'visibleIf', 'fieldId'],
      message: `visibleIf.fieldId "${rule.fieldId}" must reference an existing field in this form.`,
    });
    return;
  }

  if (target.visibleIf !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['fields', fieldIndex, 'visibleIf', 'fieldId'],
      message:
        'Chained visibleIf rules are not allowed; target field must not itself have visibleIf.',
    });
    return;
  }

  switch (target.type) {
    case 'single_choice':
    case 'multi_choice':
      if (typeof rule.equals !== 'string' || !target.options.includes(rule.equals)) {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', fieldIndex, 'visibleIf', 'equals'],
          message: `visibleIf.equals must match one of the target field's options.`,
        });
      }
      return;
    case 'rating_1_5':
      if (
        typeof rule.equals !== 'number' ||
        !Number.isInteger(rule.equals) ||
        rule.equals < 1 ||
        rule.equals > 5
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', fieldIndex, 'visibleIf', 'equals'],
          message: 'visibleIf.equals must be an integer from 1 to 5 for a rating field.',
        });
      }
      return;
    case 'short_text':
      if (typeof rule.equals !== 'string' || rule.equals.trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', fieldIndex, 'visibleIf', 'equals'],
          message: 'visibleIf.equals must be a non-empty string for a short_text field.',
        });
      }
      return;
    default:
      assertNever(target);
  }
}

export const FormSchemaJsonSchema = z
  .object({
    version: z.literal(1).default(1),
    fields: z
      .array(FormFieldSchema)
      .min(1, 'Form must define at least one field.')
      .max(MAX_FORM_FIELDS, `Form can define at most ${MAX_FORM_FIELDS} fields.`),
  })
  .strict()
  .superRefine((schema, ctx) => {
    const fieldsById = new Map<string, FormField>();

    schema.fields.forEach((field, index) => {
      if (fieldsById.has(field.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', index, 'id'],
          message: `Duplicate field ID "${field.id}".`,
        });
        return;
      }
      fieldsById.set(field.id, field);
    });

    schema.fields.forEach((field, index) => {
      validateVisibleIfAgainstTarget(index, field, fieldsById, ctx);
    });
  });
export type FormSchemaJson = z.infer<typeof FormSchemaJsonSchema>;

export const FormAnswerValueSchema = z.union([
  z.string().max(MAX_SHORT_TEXT_LENGTH),
  z
    .array(z.string().trim().min(1).max(MAX_OPTION_LENGTH))
    .max(MAX_CHOICE_OPTIONS),
  z.number().int().min(1).max(5),
]);
export type FormAnswerValue = z.infer<typeof FormAnswerValueSchema>;

export const FormAnswersRecordSchema = z.record(
  FormFieldIdSchema,
  FormAnswerValueSchema
);
export type FormAnswersRecord = z.infer<typeof FormAnswersRecordSchema>;

function validateFormScopeInvariant(
  data: { form_type: FormType; event_id: string | null },
  ctx: z.RefinementCtx
): void {
  if (data.form_type === 'membership' && data.event_id !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['event_id'],
      message: 'Membership forms must have event_id = null.',
    });
  }

  if (data.form_type === 'post_event' && data.event_id === null) {
    ctx.addIssue({
      code: 'custom',
      path: ['event_id'],
      message: 'Post-event evaluation forms require a non-null event_id.',
    });
  }
}

export const FormSchema = z
  .object({
    id: z.string().uuid(),
    organization_id: z.string().uuid(),
    event_id: z.string().uuid().nullable(),
    form_type: FormTypeSchema,
    title: FormTitleSchema,
    schema_json: FormSchemaJsonSchema,
    is_active: z.boolean(),
    created_at: IsoTimestampSchema,
    updated_at: IsoTimestampSchema,
  })
  .strict()
  .superRefine(validateFormScopeInvariant);
export type Form = z.infer<typeof FormSchema>;

export const FormCreateInputSchema = z
  .object({
    organization_id: z.string().uuid(),
    event_id: z.string().uuid().nullable().default(null),
    form_type: FormTypeSchema,
    title: FormTitleSchema,
    schema_json: FormSchemaJsonSchema,
    is_active: z.boolean().default(true),
  })
  .strict()
  .superRefine(validateFormScopeInvariant);
export type FormCreateInput = z.input<typeof FormCreateInputSchema>;

export const FormUpdateInputSchema = z
  .object({
    title: FormTitleSchema.optional(),
    schema_json: FormSchemaJsonSchema.optional(),
    is_active: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
    message: 'At least one form field is required for update.',
  });
export type FormUpdateInput = z.input<typeof FormUpdateInputSchema>;

export const FormSubmissionSchema = z
  .object({
    id: z.string().uuid(),
    form_id: z.string().uuid(),
    profile_id: z.string().uuid(),
    answers_json: FormAnswersRecordSchema,
    submitted_at: IsoTimestampSchema,
  })
  .strict();
export type FormSubmission = z.infer<typeof FormSubmissionSchema>;

export const OrgMembershipApplicationSchema = z
  .object({
    membershipId: z.string().uuid(),
    organizationId: z.string().uuid(),
    profileId: z.string().uuid(),
    displayName: z.string().trim().min(1),
    role: OrgMembershipRoleSchema,
    status: OrgMembershipStatusSchema,
    submissionId: z.string().uuid().nullable(),
    answersJson: FormAnswersRecordSchema.nullable(),
    submittedAt: IsoTimestampSchema.nullable(),
    createdAt: IsoTimestampSchema,
  })
  .strict();
export type OrgMembershipApplication = z.infer<typeof OrgMembershipApplicationSchema>;

export const SubmitMembershipApplicationResultSchema = z
  .object({
    membership: OrgMembershipSchema,
    submission: FormSubmissionSchema.nullable(),
  })
  .strict();
export type SubmitMembershipApplicationResult = z.infer<
  typeof SubmitMembershipApplicationResultSchema
>;

export const ReviewMembershipApplicationResultSchema = z
  .object({
    membership: OrgMembershipSchema,
    notificationId: z.string().uuid(),
  })
  .strict();
export type ReviewMembershipApplicationResult = z.infer<
  typeof ReviewMembershipApplicationResultSchema
>;

export const EventEvaluationRatingBucketSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    count: z.number().int().min(0),
    percentage: z.number().min(0).max(100),
  })
  .strict();
export type EventEvaluationRatingBucket = z.infer<typeof EventEvaluationRatingBucketSchema>;

export const EventEvaluationOptionBucketSchema = z
  .object({
    option: z.string(),
    count: z.number().int().min(0),
    percentage: z.number().min(0).max(100),
  })
  .strict();
export type EventEvaluationOptionBucket = z.infer<typeof EventEvaluationOptionBucketSchema>;

const BaseEvaluationFieldMetricShape = {
  fieldId: FormFieldIdSchema,
  label: FormFieldLabelSchema,
  answeredCount: z.number().int().min(0),
};

export const EventEvaluationFieldMetricSchema = z.discriminatedUnion('type', [
  z
    .object({
      ...BaseEvaluationFieldMetricShape,
      type: z.literal('rating_1_5'),
      averageRating: z.number().min(1).max(5).nullable(),
      distribution: z.array(EventEvaluationRatingBucketSchema).length(5),
    })
    .strict(),
  z
    .object({
      ...BaseEvaluationFieldMetricShape,
      type: z.literal('single_choice'),
      options: z.array(EventEvaluationOptionBucketSchema),
    })
    .strict(),
  z
    .object({
      ...BaseEvaluationFieldMetricShape,
      type: z.literal('multi_choice'),
      options: z.array(EventEvaluationOptionBucketSchema),
    })
    .strict(),
  z
    .object({
      ...BaseEvaluationFieldMetricShape,
      type: z.literal('short_text'),
      totalTextCount: z.number().int().min(0),
      responses: z.array(z.string()).max(MAX_METRICS_TEXT_RESPONSES),
    })
    .strict(),
]);
export type EventEvaluationFieldMetric = z.infer<typeof EventEvaluationFieldMetricSchema>;

export const EventEvaluationMetricsSchema = z
  .object({
    eventId: z.string().uuid(),
    formId: z.string().uuid().nullable(),
    formTitle: z.string().nullable(),
    isActive: z.boolean().nullable(),
    totalResponses: z.number().int().min(0),
    fields: z.array(EventEvaluationFieldMetricSchema),
  })
  .strict();
export type EventEvaluationMetrics = z.infer<typeof EventEvaluationMetricsSchema>;

function buildFieldsByIdMap(fields: readonly FormField[]): Map<string, FormField> {
  const fieldsById = new Map<string, FormField>();
  for (const field of fields) {
    fieldsById.set(field.id, field);
  }
  return fieldsById;
}

export function isFieldVisible(
  field: FormField,
  answers: Record<string, unknown>,
  fieldsById: ReadonlyMap<string, FormField>
): boolean {
  if (!field.visibleIf) {
    return true;
  }

  const controller = fieldsById.get(field.visibleIf.fieldId);
  if (!controller || controller.id === field.id || controller.visibleIf !== undefined) {
    return false;
  }

  const val = Object.prototype.hasOwnProperty.call(answers, controller.id)
    ? answers[controller.id]
    : undefined;

  switch (controller.type) {
    case 'short_text':
      return (
        typeof val === 'string' &&
        typeof field.visibleIf.equals === 'string' &&
        val.trim() === field.visibleIf.equals.trim()
      );
    case 'single_choice':
      return (
        typeof val === 'string' &&
        typeof field.visibleIf.equals === 'string' &&
        val === field.visibleIf.equals.trim()
      );
    case 'multi_choice':
      return (
        Array.isArray(val) &&
        typeof field.visibleIf.equals === 'string' &&
        val.includes(field.visibleIf.equals.trim())
      );
    case 'rating_1_5':
      return (
        typeof val === 'number' &&
        Number.isInteger(val) &&
        val === field.visibleIf.equals
      );
    default:
      return assertNever(controller);
  }
}

export function getVisibleFields(
  schema: FormSchemaJson,
  answers: Record<string, unknown>
): FormField[] {
  const fieldsById = buildFieldsByIdMap(schema.fields);
  return schema.fields.filter((field) => isFieldVisible(field, answers, fieldsById));
}

type FieldAnswerValidationResult =
  | { ok: true; value?: FormAnswerValue }
  | { ok: false; error: string };

function validateSingleFieldAnswer(
  field: FormField,
  rawValue: unknown
): FieldAnswerValidationResult {
  switch (field.type) {
    case 'short_text': {
      if (rawValue === undefined || rawValue === null) {
        return field.required
          ? { ok: false, error: 'This field is required.' }
          : { ok: true };
      }
      if (typeof rawValue !== 'string') {
        return { ok: false, error: 'Answer must be text.' };
      }
      const trimmed = rawValue.trim();
      if (trimmed.length === 0) {
        return field.required
          ? { ok: false, error: 'This field is required.' }
          : { ok: true };
      }
      if (trimmed.length > MAX_SHORT_TEXT_LENGTH) {
        return {
          ok: false,
          error: `Answer must be at most ${MAX_SHORT_TEXT_LENGTH} characters.`,
        };
      }
      return { ok: true, value: trimmed };
    }

    case 'single_choice': {
      if (
        rawValue === undefined ||
        rawValue === null ||
        (typeof rawValue === 'string' && rawValue.trim().length === 0)
      ) {
        return field.required
          ? { ok: false, error: 'Please select an option.' }
          : { ok: true };
      }
      if (typeof rawValue !== 'string') {
        return { ok: false, error: 'Please select a valid option.' };
      }
      if (!field.options.includes(rawValue)) {
        return { ok: false, error: 'Selected option is not valid for this field.' };
      }
      return { ok: true, value: rawValue };
    }

    case 'multi_choice': {
      if (rawValue === undefined || rawValue === null) {
        return field.required
          ? { ok: false, error: 'Please select at least one option.' }
          : { ok: true };
      }
      if (!Array.isArray(rawValue)) {
        return { ok: false, error: 'Answer must be a list of selected options.' };
      }
      if (rawValue.length > MAX_CHOICE_OPTIONS) {
        return {
          ok: false,
          error: `You can select at most ${MAX_CHOICE_OPTIONS} options for this field.`,
        };
      }
      const deduped: string[] = [];
      const seen = new Set<string>();
      for (const item of rawValue) {
        if (typeof item !== 'string' || !field.options.includes(item)) {
          return {
            ok: false,
            error: 'One or more selected options are not valid for this field.',
          };
        }
        if (!seen.has(item)) {
          seen.add(item);
          deduped.push(item);
        }
      }
      if (deduped.length === 0) {
        return field.required
          ? { ok: false, error: 'Please select at least one option.' }
          : { ok: true };
      }
      return { ok: true, value: deduped };
    }

    case 'rating_1_5': {
      if (rawValue === undefined || rawValue === null) {
        return field.required
          ? { ok: false, error: 'Please select a rating from 1 to 5.' }
          : { ok: true };
      }
      if (
        typeof rawValue !== 'number' ||
        !Number.isInteger(rawValue) ||
        rawValue < 1 ||
        rawValue > 5
      ) {
        return { ok: false, error: 'Rating must be a whole number from 1 to 5.' };
      }
      return { ok: true, value: rawValue };
    }

    default:
      return assertNever(field);
  }
}

export type ValidateAndPruneFormAnswersResult =
  | { ok: true; prunedAnswers: FormAnswersRecord }
  | { ok: false; fieldErrors: Record<string, string> };

export function validateAndPruneFormAnswers(
  schema: FormSchemaJson,
  rawAnswers: Record<string, unknown>
): ValidateAndPruneFormAnswersResult {
  const fieldsById = buildFieldsByIdMap(schema.fields);
  const fieldErrors: Record<string, string> = {};
  const validatedByFieldId = new Map<string, FormAnswerValue>();
  const normalizedControllers: Record<string, FormAnswerValue> = {};

  const recordFieldValidation = (field: FormField): void => {
    const rawValue = Object.prototype.hasOwnProperty.call(rawAnswers, field.id)
      ? rawAnswers[field.id]
      : undefined;
    const result = validateSingleFieldAnswer(field, rawValue);
    if (!result.ok) {
      fieldErrors[field.id] = result.error;
      return;
    }
    if (result.value !== undefined) {
      validatedByFieldId.set(field.id, result.value);
      if (!field.visibleIf) {
        normalizedControllers[field.id] = result.value;
      }
    }
  };

  for (const field of schema.fields) {
    if (!field.visibleIf) {
      recordFieldValidation(field);
    }
  }

  for (const field of schema.fields) {
    if (field.visibleIf && isFieldVisible(field, normalizedControllers, fieldsById)) {
      recordFieldValidation(field);
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }

  const prunedAnswers: FormAnswersRecord = {};
  for (const field of schema.fields) {
    const value = validatedByFieldId.get(field.id);
    if (value !== undefined) {
      prunedAnswers[field.id] = value;
    }
  }

  return { ok: true, prunedAnswers };
}

export function canManageOrgForms(
  actor: RbacActor,
  organization: string | Pick<Organization, 'id' | 'deleted_at'>
): boolean {
  const target =
    typeof organization === 'string'
      ? { id: organization, deleted_at: null }
      : organization;
  return canManageOrganization(actor, target, 'update');
}
