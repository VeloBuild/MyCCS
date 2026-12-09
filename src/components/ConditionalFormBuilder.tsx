import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  FormSchemaJsonSchema,
  MAX_CHOICE_OPTIONS,
  MAX_FIELD_LABEL_LENGTH,
  MAX_FORM_FIELDS,
  MAX_FORM_TITLE_LENGTH,
  MAX_OPTION_LENGTH,
  MAX_SHORT_TEXT_LENGTH,
  MIN_CHOICE_OPTIONS,
  type Form,
  type FormField,
  type FormFieldType,
  type FormSchemaJson,
  type FormType,
  type FormVisibleIf,
} from '../../shared/forms';
import {
  type CcsCrestPalette,
  useAppPreferences,
} from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface ConditionalFormBuilderProps {
  formType: FormType;
  initialForm: Form | null;
  saving: boolean;
  errorMessage?: string | null;
  actionMessage?: string | null;
  onSave: (input: {
    title: string;
    schema_json: FormSchemaJson;
    is_active: boolean;
    createNew?: boolean;
  }) => Promise<boolean> | Promise<void> | void;
  onCancel?: () => void;
}

interface DraftField {
  id: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  placeholder: string;
  options: string[];
  visibleIf: FormVisibleIf | null;
  pendingOptionIndex?: number | null;
}

const FIELD_TYPE_OPTIONS: ReadonlyArray<{
  type: FormFieldType;
  label: string;
}> = [
  { type: 'short_text', label: 'Short Text' },
  { type: 'single_choice', label: 'Single Choice' },
  { type: 'multi_choice', label: 'Multi Choice' },
  { type: 'rating_1_5', label: 'Rating 1-5' },
];

const RATING_SCALE = [1, 2, 3, 4, 5] as const;

function createDefaultDraftField(id: string): DraftField {
  return {
    id,
    label: '',
    type: 'short_text',
    required: true,
    placeholder: '',
    options: ['Option 1', 'Option 2'],
    visibleIf: null,
  };
}

function toDraftField(field: FormField): DraftField {
  return {
    id: field.id,
    label: field.label,
    type: field.type,
    required: field.required,
    placeholder: field.type === 'short_text' ? field.placeholder ?? '' : '',
    options:
      field.type === 'single_choice' || field.type === 'multi_choice'
        ? [...field.options]
        : ['Option 1', 'Option 2'],
    visibleIf: field.visibleIf ? { ...field.visibleIf } : null,
  };
}

function getMaxNumericQId(fields: readonly DraftField[]): number {
  let maxId = 0;
  for (const field of fields) {
    const match = /^q(\d+)$/.exec(field.id);
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (num > maxId) {
        maxId = num;
      }
    }
  }
  return maxId;
}

function defaultEqualsForController(
  controller: DraftField
): string | number {
  switch (controller.type) {
    case 'single_choice':
    case 'multi_choice': {
      const firstOption = controller.options
        .map((opt) => opt.trim())
        .find((opt) => opt.length > 0);
      return firstOption ?? '';
    }
    case 'rating_1_5':
      return 5;
    case 'short_text':
      return '';
  }
}

function reconcileChoiceDependent(
  field: DraftField,
  controller: DraftField
): DraftField {
  if (!field.visibleIf || field.visibleIf.fieldId !== controller.id) {
    return field;
  }
  const trimmedOptions = controller.options
    .map((opt) => opt.trim())
    .filter((opt) => opt.length > 0);
  const currentEquals = field.visibleIf.equals;
  if (
    typeof currentEquals === 'string' &&
    trimmedOptions.includes(currentEquals)
  ) {
    return { ...field, pendingOptionIndex: null };
  }
  return {
    ...field,
    visibleIf:
      trimmedOptions.length > 0
        ? {
            fieldId: controller.id,
            equals: trimmedOptions[0],
          }
        : null,
    pendingOptionIndex: null,
  };
}

function reconcileDependentVisibleIf(
  fields: readonly DraftField[],
  changedController: DraftField
): DraftField[] {
  return fields.map((field) => {
    if (!field.visibleIf || field.visibleIf.fieldId !== changedController.id) {
      return field;
    }

    if (changedController.visibleIf !== null) {
      return { ...field, visibleIf: null, pendingOptionIndex: null };
    }

    switch (changedController.type) {
      case 'single_choice':
      case 'multi_choice':
        return reconcileChoiceDependent(field, changedController);
      case 'rating_1_5': {
        const currentEquals = field.visibleIf.equals;
        if (
          typeof currentEquals === 'number' &&
          Number.isInteger(currentEquals) &&
          currentEquals >= 1 &&
          currentEquals <= 5
        ) {
          return field;
        }
        return {
          ...field,
          visibleIf: {
            fieldId: changedController.id,
            equals: 5,
          },
          pendingOptionIndex: null,
        };
      }
      case 'short_text': {
        const currentEquals = field.visibleIf.equals;
        return {
          ...field,
          visibleIf: {
            fieldId: changedController.id,
            equals: typeof currentEquals === 'string' ? currentEquals : '',
          },
          pendingOptionIndex: null,
        };
      }
    }
  });
}

function toSchemaField(field: DraftField): FormField {
  const base = {
    id: field.id,
    label: field.label.trim(),
    required: field.required,
    ...(field.visibleIf
      ? {
          visibleIf: {
            fieldId: field.visibleIf.fieldId,
            equals:
              typeof field.visibleIf.equals === 'string'
                ? field.visibleIf.equals.trim()
                : field.visibleIf.equals,
          },
        }
      : {}),
  };

  switch (field.type) {
    case 'short_text': {
      const trimmedPlaceholder = field.placeholder.trim();
      return {
        ...base,
        type: 'short_text',
        ...(trimmedPlaceholder.length > 0
          ? { placeholder: trimmedPlaceholder }
          : {}),
      };
    }
    case 'single_choice':
      return {
        ...base,
        type: 'single_choice',
        options: field.options.map((opt) => opt.trim()),
      };
    case 'multi_choice':
      return {
        ...base,
        type: 'multi_choice',
        options: field.options.map((opt) => opt.trim()),
      };
    case 'rating_1_5':
      return {
        ...base,
        type: 'rating_1_5',
      };
  }
}

export function ConditionalFormBuilder({
  formType,
  initialForm,
  saving,
  errorMessage,
  actionMessage,
  onSave,
  onCancel,
}: ConditionalFormBuilderProps) {
  const { colors, isDark } = useAppPreferences();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const primaryInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const [title, setTitle] = useState(initialForm?.title ?? '');
  const [isActive, setIsActive] = useState(initialForm?.is_active ?? true);
  const [fields, setFields] = useState<DraftField[]>(() => {
    if (initialForm && initialForm.schema_json.fields.length > 0) {
      return initialForm.schema_json.fields.map(toDraftField);
    }
    return [createDefaultDraftField('q1')];
  });
  const nextFieldNumRef = useRef<number | null>(null);
  if (nextFieldNumRef.current === null) {
    nextFieldNumRef.current =
      Math.max(fields.length, getMaxNumericQId(fields)) + 1;
  }
  const [validationError, setValidationError] = useState<string | null>(null);

  const titlePlaceholder =
    formType === 'membership'
      ? 'e.g. Organization Membership Application'
      : 'e.g. Post-Event Evaluation';

  const updateField = (
    fieldId: string,
    updater: (field: DraftField) => DraftField,
    options?: { reconcile?: boolean }
  ) => {
    setValidationError(null);
    setFields((prev) => {
      let updatedTarget: DraftField | null = null;
      const nextFields = prev.map((field) => {
        if (field.id !== fieldId) {
          return field;
        }
        updatedTarget = updater(field);
        return updatedTarget;
      });
      if (!updatedTarget) {
        return prev;
      }
      return options?.reconcile
        ? reconcileDependentVisibleIf(nextFields, updatedTarget)
        : nextFields;
    });
  };

  const handleEditOption = (
    fieldId: string,
    optIndex: number,
    nextText: string
  ) => {
    setValidationError(null);
    setFields((prev) => {
      const target = prev.find((field) => field.id === fieldId);
      if (!target) {
        return prev;
      }
      const prevTrimmed = (target.options[optIndex] ?? '').trim();
      const nextTrimmed = nextText.trim();

      return prev.map((field) => {
        if (field.id === fieldId) {
          return {
            ...field,
            options: field.options.map((item, itemIdx) =>
              itemIdx === optIndex ? nextText : item
            ),
          };
        }
        if (field.visibleIf?.fieldId !== fieldId) {
          return field;
        }

        if (nextTrimmed.length === 0) {
          if (
            prevTrimmed.length > 0 &&
            field.visibleIf.equals === prevTrimmed
          ) {
            return {
              ...field,
              pendingOptionIndex: optIndex,
            };
          }
          return field;
        }

        const matchesPrevValue =
          prevTrimmed.length > 0 && field.visibleIf.equals === prevTrimmed;
        const matchesPendingIndex = field.pendingOptionIndex === optIndex;

        if (matchesPrevValue || matchesPendingIndex) {
          return {
            ...field,
            visibleIf: {
              ...field.visibleIf,
              equals: nextTrimmed,
            },
            pendingOptionIndex: null,
          };
        }
        return field;
      });
    });
  };

  const handleRemoveOption = (fieldId: string, optIndex: number) => {
    setValidationError(null);
    setFields((prev) => {
      const target = prev.find((field) => field.id === fieldId);
      if (!target) {
        return prev;
      }
      const removedTrimmed = (target.options[optIndex] ?? '').trim();
      const updatedTarget: DraftField = {
        ...target,
        options: target.options.filter((_, itemIdx) => itemIdx !== optIndex),
      };

      return prev.map((field) => {
        if (field.id === fieldId) {
          return updatedTarget;
        }
        if (field.visibleIf?.fieldId !== fieldId) {
          return field;
        }

        const pendingIdx = field.pendingOptionIndex;
        if (pendingIdx !== null && pendingIdx !== undefined) {
          if (optIndex === pendingIdx) {
            return reconcileChoiceDependent(
              { ...field, pendingOptionIndex: null },
              updatedTarget
            );
          }
          if (optIndex < pendingIdx) {
            return {
              ...field,
              pendingOptionIndex: pendingIdx - 1,
            };
          }
          return field;
        }

        if (
          removedTrimmed.length > 0 &&
          field.visibleIf.equals === removedTrimmed
        ) {
          return reconcileChoiceDependent(field, updatedTarget);
        }
        return field;
      });
    });
  };

  const handleAddField = () => {
    if (saving || fields.length >= MAX_FORM_FIELDS) {
      return;
    }
    setValidationError(null);
    const existing = new Set(fields.map((field) => field.id));
    let candidate = nextFieldNumRef.current ?? fields.length + 1;
    while (existing.has(`q${candidate}`)) {
      candidate += 1;
    }
    nextFieldNumRef.current = candidate + 1;
    const nextId = `q${candidate}`;
    setFields((prev) => [...prev, createDefaultDraftField(nextId)]);
  };

  const handleRemoveField = (fieldId: string) => {
    if (saving || fields.length <= 1) {
      return;
    }
    setValidationError(null);
    setFields((prev) =>
      prev
        .filter((field) => field.id !== fieldId)
        .map((field) =>
          field.visibleIf?.fieldId === fieldId
            ? { ...field, visibleIf: null, pendingOptionIndex: null }
            : field
        )
    );
  };

  const handleSelectController = (
    fieldId: string,
    controllerId: string | null
  ) => {
    if (controllerId === null) {
      updateField(fieldId, (field) => ({
        ...field,
        visibleIf: null,
        pendingOptionIndex: null,
      }));
      return;
    }
    const controller = fields.find((item) => item.id === controllerId);
    if (!controller || controller.visibleIf !== null) {
      return;
    }
    updateField(
      fieldId,
      (field) => ({
        ...field,
        visibleIf: {
          fieldId: controller.id,
          equals: defaultEqualsForController(controller),
        },
        pendingOptionIndex: null,
      }),
      { reconcile: true }
    );
  };

  const validateDraft = (): {
    title: string;
    schema_json: FormSchemaJson;
  } | null => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      setValidationError('Form title is required.');
      return null;
    }
    if (trimmedTitle.length > MAX_FORM_TITLE_LENGTH) {
      setValidationError(
        `Form title must be at most ${MAX_FORM_TITLE_LENGTH} characters.`
      );
      return null;
    }

    const candidateSchema = {
      version: 1 as const,
      fields: fields.map(toSchemaField),
    };
    const parsed = FormSchemaJsonSchema.safeParse(candidateSchema);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const fieldIndex =
        issue && issue.path[0] === 'fields' && typeof issue.path[1] === 'number'
          ? issue.path[1]
          : null;
      const prefix = fieldIndex !== null ? `Question ${fieldIndex + 1}: ` : '';
      setValidationError(
        `${prefix}${issue?.message ?? 'Form definition is invalid.'}`
      );
      return null;
    }

    setValidationError(null);
    return {
      title: trimmedTitle,
      schema_json: parsed.data,
    };
  };

  const handleSave = (createNew = false) => {
    if (saving) {
      return;
    }
    const validated = validateDraft();
    if (!validated) {
      return;
    }

    void onSave({
      title: validated.title,
      schema_json: validated.schema_json,
      is_active: createNew ? true : isActive,
      ...(createNew ? { createNew: true } : {}),
    });
  };

  return (
    <View style={styles.container} testID="form-builder">
      <View style={styles.headerCard}>
        <Text style={styles.sectionHeading}>
          {initialForm ? 'Edit Form' : 'Create Form'}
        </Text>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Form Title</Text>
          <TextInput
            style={styles.textInput}
            value={title}
            onChangeText={(value) => {
              setValidationError(null);
              setTitle(value);
            }}
            placeholder={titlePlaceholder}
            placeholderTextColor={colors.inkMuted}
            maxLength={MAX_FORM_TITLE_LENGTH}
            editable={!saving}
            accessibilityLabel="Form title"
            testID="form-builder-title"
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <Text style={styles.inputLabel}>Form Availability</Text>
            <Text style={styles.helperText}>
              {isActive
                ? 'Active: members and attendees can submit responses.'
                : 'Paused: submissions are temporarily closed.'}
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.statusSwitch,
              isActive ? styles.statusSwitchActive : styles.statusSwitchPaused,
              pressed && !saving && styles.pressed,
              saving && styles.disabledControl,
            ]}
            disabled={saving}
            onPress={() => setIsActive((prev) => !prev)}
            accessibilityRole="switch"
            accessibilityState={{ checked: isActive, disabled: saving }}
            accessibilityLabel="Form active status"
            testID="form-builder-active-toggle"
          >
            <Text
              style={[
                styles.statusSwitchText,
                isActive
                  ? styles.statusSwitchTextActive
                  : styles.statusSwitchTextPaused,
              ]}
            >
              {isActive ? 'Active' : 'Paused'}
            </Text>
          </Pressable>
        </View>
      </View>

      {validationError ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.errorBannerText}>{validationError}</Text>
        </View>
      ) : null}

      {errorMessage ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      {!validationError && !errorMessage && actionMessage ? (
        <View
          style={styles.actionBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.actionBannerText}>{actionMessage}</Text>
        </View>
      ) : null}

      <View style={styles.fieldsList}>
        {fields.map((field, index) => {
          const isChoiceField =
            field.type === 'single_choice' || field.type === 'multi_choice';
          const eligibleControllers = fields.filter(
            (candidate) =>
              candidate.id !== field.id && candidate.visibleIf === null
          );
          const selectedController = field.visibleIf
            ? eligibleControllers.find(
                (candidate) => candidate.id === field.visibleIf?.fieldId
              ) ?? null
            : null;
          const hasDependents = fields.some(
            (other) => other.visibleIf?.fieldId === field.id
          );

          return (
            <View
              key={field.id}
              style={styles.fieldCard}
              testID={`form-builder-field-${field.id}`}
            >
              <View style={styles.fieldCardHeader}>
                <Text style={styles.questionBadge}>{`Question ${index + 1}`}</Text>
                <View style={styles.fieldHeaderActions}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.chipButton,
                      field.required && styles.chipButtonActive,
                      pressed && !saving && styles.pressed,
                      saving && styles.disabledControl,
                    ]}
                    disabled={saving}
                    onPress={() =>
                      updateField(field.id, (current) => ({
                        ...current,
                        required: !current.required,
                      }))
                    }
                    accessibilityRole="switch"
                    accessibilityState={{
                      checked: field.required,
                      disabled: saving,
                    }}
                    accessibilityLabel={`Question ${index + 1} required`}
                  >
                    <Text
                      style={[
                        styles.chipButtonText,
                        field.required && styles.chipButtonTextActive,
                      ]}
                    >
                      {field.required ? 'Required' : 'Optional'}
                    </Text>
                  </Pressable>

                  {fields.length > 1 ? (
                    <Pressable
                      style={({ pressed }) => [
                        styles.removeButton,
                        pressed && !saving && styles.pressed,
                        saving && styles.disabledControl,
                      ]}
                      disabled={saving}
                      onPress={() => handleRemoveField(field.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove question ${index + 1}`}
                      testID={`form-builder-remove-field-${field.id}`}
                    >
                      <Text style={styles.removeButtonText}>Remove</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Question Label</Text>
                <TextInput
                  style={styles.textInput}
                  value={field.label}
                  onChangeText={(text) =>
                    updateField(field.id, (current) => ({
                      ...current,
                      label: text,
                    }))
                  }
                  placeholder="Enter question prompt"
                  placeholderTextColor={colors.inkMuted}
                  maxLength={MAX_FIELD_LABEL_LENGTH}
                  editable={!saving}
                  accessibilityLabel={`Question ${index + 1} label`}
                  testID={`form-builder-field-label-${field.id}`}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Answer Type</Text>
                <View style={styles.chipsWrap}>
                  {FIELD_TYPE_OPTIONS.map((option) => {
                    const selected = field.type === option.type;
                    return (
                      <Pressable
                        key={option.type}
                        style={({ pressed }) => [
                          styles.chipButton,
                          selected && styles.chipButtonActive,
                          pressed && !saving && styles.pressed,
                          saving && styles.disabledControl,
                        ]}
                        disabled={saving}
                        onPress={() =>
                          updateField(
                            field.id,
                            (current) => ({
                              ...current,
                              type: option.type,
                            }),
                            { reconcile: true }
                          )
                        }
                        accessibilityRole="radio"
                        accessibilityState={{ selected, disabled: saving }}
                        accessibilityLabel={`Question ${index + 1} type ${option.label}`}
                      >
                        <Text
                          style={[
                            styles.chipButtonText,
                            selected && styles.chipButtonTextActive,
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {field.type === 'short_text' ? (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>
                    Placeholder (Optional)
                  </Text>
                  <TextInput
                    style={styles.textInput}
                    value={field.placeholder}
                    onChangeText={(text) =>
                      updateField(field.id, (current) => ({
                        ...current,
                        placeholder: text,
                      }))
                    }
                    placeholder="e.g. Type your response here"
                    placeholderTextColor={colors.inkMuted}
                    maxLength={MAX_OPTION_LENGTH}
                    editable={!saving}
                    accessibilityLabel={`Question ${index + 1} placeholder`}
                  />
                </View>
              ) : null}

              {isChoiceField ? (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Options</Text>
                  <View style={styles.optionsEditorList}>
                    {field.options.map((optValue, optIndex) => (
                      <View
                        key={`${field.id}-opt-${optIndex}`}
                        style={styles.optionEditorRow}
                      >
                        <TextInput
                          style={[styles.textInput, styles.optionTextInput]}
                          value={optValue}
                          onChangeText={(text) =>
                            handleEditOption(field.id, optIndex, text)
                          }
                          placeholder={`Option ${optIndex + 1}`}
                          placeholderTextColor={colors.inkMuted}
                          maxLength={MAX_OPTION_LENGTH}
                          editable={!saving}
                          accessibilityLabel={`Question ${index + 1} option ${optIndex + 1}`}
                        />
                        {field.options.length > MIN_CHOICE_OPTIONS ? (
                          <Pressable
                            style={({ pressed }) => [
                              styles.removeButton,
                              pressed && !saving && styles.pressed,
                              saving && styles.disabledControl,
                            ]}
                            disabled={saving}
                            onPress={() => handleRemoveOption(field.id, optIndex)}
                            accessibilityRole="button"
                            accessibilityLabel={`Remove question ${index + 1} option ${optIndex + 1}`}
                          >
                            <Text style={styles.removeButtonText}>Delete</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ))}
                    {field.options.length < MAX_CHOICE_OPTIONS ? (
                      <Pressable
                        style={({ pressed }) => [
                          styles.secondaryButton,
                          pressed && !saving && styles.pressed,
                          saving && styles.disabledControl,
                        ]}
                        disabled={saving}
                        onPress={() =>
                          updateField(field.id, (current) => ({
                            ...current,
                            options: [
                              ...current.options,
                              `Option ${current.options.length + 1}`,
                            ],
                          }))
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Add option to question ${index + 1}`}
                      >
                        <Text style={styles.secondaryButtonText}>
                          + Add Option
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ) : null}

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Conditional Display</Text>
                {hasDependents ? (
                  <Text style={styles.helperText}>
                    Other questions depend on this question, so it is always
                    shown.
                  </Text>
                ) : eligibleControllers.length === 0 ? (
                  <Text style={styles.helperText}>
                    Add another non-conditional question to enable conditional
                    logic.
                  </Text>
                ) : (
                  <View style={styles.conditionalBox}>
                    <View style={styles.chipsWrap}>
                      <Pressable
                        style={({ pressed }) => [
                          styles.chipButton,
                          field.visibleIf === null && styles.chipButtonActive,
                          pressed && !saving && styles.pressed,
                          saving && styles.disabledControl,
                        ]}
                        disabled={saving}
                        onPress={() => handleSelectController(field.id, null)}
                        accessibilityRole="radio"
                        accessibilityState={{
                          selected: field.visibleIf === null,
                          disabled: saving,
                        }}
                        accessibilityLabel={`Question ${index + 1} always visible`}
                      >
                        <Text
                          style={[
                            styles.chipButtonText,
                            field.visibleIf === null &&
                              styles.chipButtonTextActive,
                          ]}
                        >
                          Always Show
                        </Text>
                      </Pressable>

                      {eligibleControllers.map((controller) => {
                        const selected =
                          field.visibleIf?.fieldId === controller.id;
                        const controllerLabel =
                          controller.label.trim().length > 0
                            ? controller.label.trim()
                            : controller.id;
                        return (
                          <Pressable
                            key={controller.id}
                            style={({ pressed }) => [
                              styles.chipButton,
                              selected && styles.chipButtonActive,
                              pressed && !saving && styles.pressed,
                              saving && styles.disabledControl,
                            ]}
                            disabled={saving}
                            onPress={() =>
                              handleSelectController(field.id, controller.id)
                            }
                            accessibilityRole="radio"
                            accessibilityState={{ selected, disabled: saving }}
                            accessibilityLabel={`Show question ${index + 1} when ${controllerLabel} matches`}
                          >
                            <Text
                              style={[
                                styles.chipButtonText,
                                selected && styles.chipButtonTextActive,
                              ]}
                            >
                              {`If "${controllerLabel}"`}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    {selectedController && field.visibleIf ? (
                      <View style={styles.equalsSection}>
                        <Text style={styles.equalsLabel}>Equals:</Text>
                        {selectedController.type === 'single_choice' ||
                        selectedController.type === 'multi_choice' ? (
                          <View style={styles.chipsWrap}>
                            {selectedController.options
                              .map((opt) => opt.trim())
                              .filter((opt) => opt.length > 0)
                              .map((opt) => {
                                const selected = field.visibleIf?.equals === opt;
                                return (
                                  <Pressable
                                    key={opt}
                                    style={({ pressed }) => [
                                      styles.chipButton,
                                      selected && styles.chipButtonActive,
                                      pressed && !saving && styles.pressed,
                                      saving && styles.disabledControl,
                                    ]}
                                    disabled={saving}
                                    onPress={() =>
                                      updateField(field.id, (current) =>
                                        current.visibleIf
                                          ? {
                                              ...current,
                                              visibleIf: {
                                                ...current.visibleIf,
                                                equals: opt,
                                              },
                                              pendingOptionIndex: null,
                                            }
                                          : current
                                      )
                                    }
                                    accessibilityRole="radio"
                                    accessibilityState={{
                                      selected,
                                      disabled: saving,
                                    }}
                                    accessibilityLabel={`Condition value ${opt}`}
                                  >
                                    <Text
                                      style={[
                                        styles.chipButtonText,
                                        selected && styles.chipButtonTextActive,
                                      ]}
                                    >
                                      {opt}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                          </View>
                        ) : selectedController.type === 'rating_1_5' ? (
                          <View style={styles.chipsWrap}>
                            {RATING_SCALE.map((n) => {
                              const selected = field.visibleIf?.equals === n;
                              return (
                                <Pressable
                                  key={n}
                                  style={({ pressed }) => [
                                    styles.ratingChip,
                                    selected && styles.chipButtonActive,
                                    pressed && !saving && styles.pressed,
                                    saving && styles.disabledControl,
                                  ]}
                                  disabled={saving}
                                  onPress={() =>
                                    updateField(field.id, (current) =>
                                      current.visibleIf
                                        ? {
                                            ...current,
                                            visibleIf: {
                                              ...current.visibleIf,
                                              equals: n,
                                            },
                                          }
                                        : current
                                    )
                                  }
                                  accessibilityRole="radio"
                                  accessibilityState={{
                                    selected,
                                    disabled: saving,
                                  }}
                                  accessibilityLabel={`Condition rating ${n}`}
                                >
                                  <Text
                                    style={[
                                      styles.chipButtonText,
                                      selected && styles.chipButtonTextActive,
                                    ]}
                                  >
                                    {n}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        ) : (
                          <TextInput
                            style={styles.textInput}
                            value={
                              typeof field.visibleIf.equals === 'string'
                                ? field.visibleIf.equals
                                : ''
                            }
                            onChangeText={(text) =>
                              updateField(field.id, (current) =>
                                current.visibleIf
                                  ? {
                                      ...current,
                                      visibleIf: {
                                        ...current.visibleIf,
                                        equals: text,
                                      },
                                    }
                                  : current
                              )
                            }
                            placeholder="Exact text match"
                            placeholderTextColor={colors.inkMuted}
                            maxLength={MAX_SHORT_TEXT_LENGTH}
                            editable={!saving}
                            accessibilityLabel={`Question ${index + 1} condition match text`}
                          />
                        )}
                      </View>
                    ) : null}
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.secondaryButton,
          pressed &&
            !saving &&
            fields.length < MAX_FORM_FIELDS &&
            styles.pressed,
          (saving || fields.length >= MAX_FORM_FIELDS) &&
            styles.disabledControl,
        ]}
        disabled={saving || fields.length >= MAX_FORM_FIELDS}
        onPress={handleAddField}
        accessibilityRole="button"
        accessibilityLabel="Add question"
        accessibilityState={{
          disabled: saving || fields.length >= MAX_FORM_FIELDS,
        }}
        testID="form-builder-add-field"
      >
        <Text style={styles.secondaryButtonText}>
          {fields.length >= MAX_FORM_FIELDS
            ? `Maximum ${MAX_FORM_FIELDS} Questions Reached`
            : '+ Add Question'}
        </Text>
      </Pressable>

      <View style={styles.footerActions}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && !saving && styles.pressed,
            saving && styles.disabledControl,
          ]}
          disabled={saving}
          onPress={() => handleSave(false)}
          accessibilityRole="button"
          accessibilityLabel="Save Form"
          accessibilityState={{ disabled: saving }}
          testID="form-builder-save"
        >
          {saving ? (
            <View style={styles.savingRow}>
              <ActivityIndicator
                size="small"
                color={primaryInk}
              />
              <Text style={styles.primaryButtonText}>Saving...</Text>
            </View>
          ) : (
            <Text style={styles.primaryButtonText}>Save Form</Text>
          )}
        </Pressable>

        {initialForm !== null && !initialForm.is_active ? (
          <Pressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && !saving && styles.pressed,
              saving && styles.disabledControl,
            ]}
            disabled={saving}
            onPress={() => handleSave(true)}
            accessibilityRole="button"
            accessibilityLabel="Create New Active Form"
            accessibilityState={{ disabled: saving }}
            testID="form-builder-create-new"
          >
            <Text style={styles.secondaryButtonText}>
              Create New Active Form
            </Text>
          </Pressable>
        ) : null}

        {onCancel ? (
          <Pressable
            style={({ pressed }) => [
              styles.cancelButton,
              pressed && !saving && styles.pressed,
              saving && styles.disabledControl,
            ]}
            disabled={saving}
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel="Cancel form editing"
            accessibilityState={{ disabled: saving }}
            testID="form-builder-cancel"
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function createStyles(colors: CcsCrestPalette, isDark: boolean) {
  const cardBg = isDark ? colors.slateWell : colors.paperWhite;
  const primaryBg = isDark ? colors.circuitBlue : colors.crestNavy;
  const primaryInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const activeBlueInk = isDark ? colors.circuitBlue : colors.circuitBlueDeep;
  const nestedWellBg = isDark ? colors.inputBg : colors.slateWell;

  return StyleSheet.create({
    container: {
      width: '100%',
      gap: CCS_CREST_SPACING.lg,
    },
    headerCard: {
      backgroundColor: cardBg,
      borderWidth: 0,
      borderColor: colors.crestRule,
      borderRadius: CCS_CREST_RADII.lg,
      padding: CCS_CREST_SPACING.lg,
      gap: CCS_CREST_SPACING.md,
      ...CCS_CREST_SHADOWS.card,
    },
    sectionHeading: {
      ...CCS_CREST_TYPOGRAPHY.headline,
      color: colors.inkPrimary,
    },
    inputGroup: {
      gap: CCS_CREST_SPACING.sm,
    },
    inputLabel: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.inkSecondary,
    },
    helperText: {
      ...CCS_CREST_TYPOGRAPHY.body,
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
    },
    textInput: {
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      borderColor: colors.crestRuleStrong,
      borderRadius: CCS_CREST_RADII.md,
      paddingHorizontal: CCS_CREST_SPACING.md,
      paddingVertical: CCS_CREST_SPACING.md,
      minHeight: CCS_CREST_SIZES.inputHeight,
      ...CCS_CREST_TYPOGRAPHY.body,
      color: colors.inkPrimary,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: CCS_CREST_SPACING.md,
    },
    toggleCopy: {
      flex: 1,
      gap: 2,
    },
    statusSwitch: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      minWidth: 88,
      borderRadius: CCS_CREST_RADII.pill,
      borderWidth: 0,
      paddingHorizontal: CCS_CREST_SPACING.lg,
      paddingVertical: CCS_CREST_SPACING.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusSwitchActive: {
      backgroundColor: colors.presentEmeraldSoft,
      borderColor: colors.presentEmeraldBorder,
    },
    statusSwitchPaused: {
      backgroundColor: colors.laurelGoldSoft,
      borderColor: colors.laurelGoldBorder,
    },
    statusSwitchText: {
      ...CCS_CREST_TYPOGRAPHY.label,
      fontWeight: '700',
    },
    statusSwitchTextActive: {
      color: colors.presentEmerald,
    },
    statusSwitchTextPaused: {
      color: colors.laurelGoldInk,
    },
    errorBanner: {
      backgroundColor: colors.absentCrimsonSoft,
      borderWidth: 1,
      borderColor: colors.absentCrimsonBorder,
      borderRadius: CCS_CREST_RADII.md,
      padding: CCS_CREST_SPACING.md,
    },
    errorBannerText: {
      ...CCS_CREST_TYPOGRAPHY.body,
      color: colors.absentCrimson,
      fontWeight: '600',
    },
    actionBanner: {
      backgroundColor: colors.presentEmeraldSoft,
      borderWidth: 0,
      borderColor: colors.presentEmeraldBorder,
      borderRadius: CCS_CREST_RADII.md,
      padding: CCS_CREST_SPACING.md,
    },
    actionBannerText: {
      ...CCS_CREST_TYPOGRAPHY.body,
      color: colors.presentEmerald,
      fontWeight: '600',
    },
    fieldsList: {
      gap: CCS_CREST_SPACING.md,
    },
    fieldCard: {
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: colors.crestRule,
      borderRadius: CCS_CREST_RADII.lg,
      padding: CCS_CREST_SPACING.lg,
      gap: CCS_CREST_SPACING.md,
      ...CCS_CREST_SHADOWS.card,
    },
    fieldCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: CCS_CREST_SPACING.sm,
    },
    questionBadge: {
      ...CCS_CREST_TYPOGRAPHY.microLabel,
      color: isDark ? colors.circuitBlue : colors.crestNavy,
    },
    fieldHeaderActions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: CCS_CREST_SPACING.sm,
    },
    chipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: CCS_CREST_SPACING.sm,
    },
    chipButton: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      paddingHorizontal: CCS_CREST_SPACING.md,
      paddingVertical: CCS_CREST_SPACING.sm,
      borderRadius: CCS_CREST_RADII.md,
      borderWidth: 0,
      borderColor: colors.crestRuleStrong,
      backgroundColor: colors.inputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ratingChip: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      minWidth: 48,
      paddingHorizontal: CCS_CREST_SPACING.md,
      paddingVertical: CCS_CREST_SPACING.sm,
      borderRadius: CCS_CREST_RADII.md,
      borderWidth: 0,
      borderColor: colors.crestRuleStrong,
      backgroundColor: colors.inputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipButtonActive: {
      backgroundColor: colors.circuitTint,
      borderColor: colors.circuitBlue,
    },
    chipButtonText: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.inkSecondary,
    },
    chipButtonTextActive: {
      color: activeBlueInk,
      fontWeight: '700',
    },
    removeButton: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      paddingHorizontal: CCS_CREST_SPACING.md,
      paddingVertical: CCS_CREST_SPACING.sm,
      borderRadius: CCS_CREST_RADII.md,
      borderWidth: 0,
      borderColor: colors.absentCrimsonBorder,
      backgroundColor: colors.absentCrimsonSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    removeButtonText: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.absentCrimson,
      fontWeight: '700',
    },
    optionsEditorList: {
      gap: CCS_CREST_SPACING.sm,
    },
    optionEditorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: CCS_CREST_SPACING.sm,
    },
    optionTextInput: {
      flex: 1,
    },
    conditionalBox: {
      backgroundColor: nestedWellBg,
      borderRadius: CCS_CREST_RADII.md,
      padding: CCS_CREST_SPACING.md,
      gap: CCS_CREST_SPACING.sm,
    },
    equalsSection: {
      gap: CCS_CREST_SPACING.sm,
      paddingTop: CCS_CREST_SPACING.xs,
    },
    equalsLabel: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.inkPrimary,
    },
    secondaryButton: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      borderRadius: CCS_CREST_RADII.md,
      borderWidth: 0,
      borderColor: colors.circuitBorder,
      backgroundColor: colors.circuitTint,
      paddingHorizontal: CCS_CREST_SPACING.lg,
      paddingVertical: CCS_CREST_SPACING.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryButtonText: {
      ...CCS_CREST_TYPOGRAPHY.title,
      color: activeBlueInk,
    },
    footerActions: {
      gap: CCS_CREST_SPACING.sm,
    },
    primaryButton: {
      minHeight: CCS_CREST_SIZES.primaryButtonHeight,
      borderRadius: CCS_CREST_RADII.md,
      backgroundColor: primaryBg,
      paddingHorizontal: CCS_CREST_SPACING.xl,
      paddingVertical: CCS_CREST_SPACING.md,
      alignItems: 'center',
      justifyContent: 'center',
      ...CCS_CREST_SHADOWS.primaryButton,
    },
    savingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: CCS_CREST_SPACING.sm,
    },
    primaryButtonText: {
      ...CCS_CREST_TYPOGRAPHY.title,
      color: primaryInk,
    },
    cancelButton: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      borderRadius: CCS_CREST_RADII.md,
      borderWidth: 0,
      borderColor: colors.crestRuleStrong,
      backgroundColor: cardBg,
      paddingHorizontal: CCS_CREST_SPACING.xl,
      paddingVertical: CCS_CREST_SPACING.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelButtonText: {
      ...CCS_CREST_TYPOGRAPHY.title,
      color: colors.inkSecondary,
    },
    pressed: {
      opacity: CCS_CREST_INTERACTION.pressedOpacity,
    },
    disabledControl: {
      opacity: CCS_CREST_INTERACTION.disabledOpacity,
    },
  });
}
