import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getVisibleFields,
  MAX_SHORT_TEXT_LENGTH,
  type FormField,
  type FormSchemaJson,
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

export interface ConditionalFormRendererProps {
  title: string;
  schema: FormSchemaJson;
  initialAnswers?: Record<string, unknown>;
  submitting: boolean;
  submitLabel: string;
  fieldErrors?: Record<string, string>;
  errorMessage?: string | null;
  actionMessage?: string | null;
  readOnly?: boolean;
  onSubmit: (
    rawAnswers: Record<string, unknown>
  ) => Promise<boolean> | Promise<void> | void;
}

const RATING_SCALE = [1, 2, 3, 4, 5] as const;

function assertNever(value: never): never {
  throw new Error(`Unhandled form field type: ${JSON.stringify(value)}`);
}

export function ConditionalFormRenderer({
  title,
  schema,
  initialAnswers,
  submitting,
  submitLabel,
  fieldErrors,
  errorMessage,
  actionMessage,
  readOnly = false,
  onSubmit,
}: ConditionalFormRendererProps) {
  const { colors, isDark } = useAppPreferences();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const primaryInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const [answers, setAnswers] = useState<Record<string, unknown>>(() => ({
    ...(initialAnswers ?? {}),
  }));

  const controlsDisabled = readOnly || submitting;
  const visibleFields = getVisibleFields(schema, answers);

  const setFieldAnswer = (fieldId: string, value: unknown) => {
    if (controlsDisabled) {
      return;
    }
    setAnswers((prev) => ({
      ...prev,
      [fieldId]: value,
    }));
  };

  const selectSingleValue = (field: FormField, value: string | number) => {
    if (controlsDisabled) {
      return;
    }
    setAnswers((prev) => {
      if (!field.required && prev[field.id] === value) {
        const next = { ...prev };
        delete next[field.id];
        return next;
      }
      return {
        ...prev,
        [field.id]: value,
      };
    });
  };

  const toggleMultiChoiceOption = (fieldId: string, option: string) => {
    if (controlsDisabled) {
      return;
    }
    setAnswers((prev) => {
      const current = Array.isArray(prev[fieldId])
        ? (prev[fieldId] as unknown[]).filter(
            (item): item is string => typeof item === 'string'
          )
        : [];
      const exists = current.includes(option);
      const next = exists
        ? current.filter((item) => item !== option)
        : [...current, option];
      return {
        ...prev,
        [fieldId]: next,
      };
    });
  };

  const handleSubmit = () => {
    if (controlsDisabled) {
      return;
    }
    void onSubmit({ ...answers });
  };

  const renderFieldInput = (field: FormField) => {
    const currentValue = answers[field.id];

    switch (field.type) {
      case 'short_text': {
        const textValue = typeof currentValue === 'string' ? currentValue : '';
        return (
          <TextInput
            style={[styles.textInput, controlsDisabled && styles.inputReadOnly]}
            value={textValue}
            onChangeText={(text) => setFieldAnswer(field.id, text)}
            placeholder={field.placeholder ?? 'Enter your answer'}
            placeholderTextColor={colors.inkMuted}
            maxLength={MAX_SHORT_TEXT_LENGTH}
            editable={!controlsDisabled}
            multiline
            textAlignVertical="top"
            accessibilityLabel={field.label}
            testID={`form-input-${field.id}`}
          />
        );
      }

      case 'single_choice': {
        const selectedOption =
          typeof currentValue === 'string' ? currentValue : null;
        return (
          <View style={styles.optionsList} accessibilityRole="radiogroup">
            {field.options.map((option) => {
              const selected = selectedOption === option;
              return (
                <Pressable
                  key={option}
                  style={({ pressed }) => [
                    styles.choiceRow,
                    selected && styles.choiceRowSelected,
                    pressed && !controlsDisabled && styles.pressed,
                    controlsDisabled && styles.disabledControl,
                  ]}
                  disabled={controlsDisabled}
                  onPress={() => selectSingleValue(field, option)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: controlsDisabled }}
                  accessibilityLabel={`${field.label}: ${option}`}
                >
                  <View
                    style={[
                      styles.radioOuter,
                      selected && styles.radioOuterSelected,
                    ]}
                    accessibilityElementsHidden
                  >
                    {selected ? <View style={styles.radioInner} /> : null}
                  </View>
                  <Text
                    style={[
                      styles.choiceLabel,
                      selected && styles.choiceLabelSelected,
                    ]}
                  >
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      }

      case 'multi_choice': {
        const selectedOptions = Array.isArray(currentValue)
          ? (currentValue as unknown[]).filter(
              (item): item is string => typeof item === 'string'
            )
          : [];
        return (
          <View style={styles.optionsList}>
            {field.options.map((option) => {
              const checked = selectedOptions.includes(option);
              return (
                <Pressable
                  key={option}
                  style={({ pressed }) => [
                    styles.choiceRow,
                    checked && styles.choiceRowSelected,
                    pressed && !controlsDisabled && styles.pressed,
                    controlsDisabled && styles.disabledControl,
                  ]}
                  disabled={controlsDisabled}
                  onPress={() => toggleMultiChoiceOption(field.id, option)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: controlsDisabled }}
                  accessibilityLabel={`${field.label}: ${option}`}
                >
                  <View
                    style={[
                      styles.checkboxBox,
                      checked && styles.checkboxBoxChecked,
                    ]}
                    accessibilityElementsHidden
                  >
                    {checked ? (
                      <Text style={styles.checkboxMark}>✓</Text>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.choiceLabel,
                      checked && styles.choiceLabelSelected,
                    ]}
                  >
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      }

      case 'rating_1_5': {
        const selectedRating =
          typeof currentValue === 'number' && Number.isInteger(currentValue)
            ? currentValue
            : null;
        return (
          <View style={styles.ratingRow} accessibilityRole="radiogroup">
            {RATING_SCALE.map((n) => {
              const selected = selectedRating === n;
              return (
                <Pressable
                  key={n}
                  style={({ pressed }) => [
                    styles.ratingButton,
                    selected && styles.ratingButtonSelected,
                    pressed && !controlsDisabled && styles.pressed,
                    controlsDisabled && styles.disabledControl,
                  ]}
                  disabled={controlsDisabled}
                  onPress={() => selectSingleValue(field, n)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: controlsDisabled }}
                  accessibilityLabel={`${field.label} rating ${n} of 5`}
                >
                  <Text
                    style={[
                      styles.ratingText,
                      selected && styles.ratingTextSelected,
                    ]}
                  >
                    {n}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      }

      default:
        return assertNever(field);
    }
  };

  return (
    <View style={styles.container} testID="form-renderer">
      <View style={styles.headerRow}>
        <Text style={styles.title}>{title}</Text>
        {readOnly ? (
          <View style={styles.readOnlyBadge}>
            <Text style={styles.readOnlyBadgeText}>Read Only</Text>
          </View>
        ) : null}
      </View>

      {errorMessage ? (
        <View
          style={styles.errorBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
        </View>
      ) : null}

      {actionMessage ? (
        <View
          style={styles.actionBanner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.actionBannerText}>{actionMessage}</Text>
        </View>
      ) : null}

      {visibleFields.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No questions to display.</Text>
        </View>
      ) : (
        <View style={styles.fieldsStack}>
          {visibleFields.map((field) => {
            const fieldError = fieldErrors?.[field.id];
            return (
              <View
                key={field.id}
                style={[
                  styles.fieldCard,
                  fieldError ? styles.fieldCardError : null,
                ]}
                testID={`form-field-${field.id}`}
              >
                <View style={styles.labelRow}>
                  <Text style={styles.fieldLabel}>
                    {field.label}
                    {field.required ? (
                      <Text
                        style={styles.requiredMark}
                        accessibilityLabel="required"
                      >
                        {' *'}
                      </Text>
                    ) : null}
                  </Text>
                </View>

                {renderFieldInput(field)}

                {fieldError ? (
                  <Text
                    style={styles.fieldErrorText}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                  >
                    {fieldError}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {!readOnly ? (
        <Pressable
          style={({ pressed }) => [
            styles.submitButton,
            pressed && !submitting && styles.pressed,
            submitting && styles.disabledControl,
          ]}
          disabled={submitting}
          onPress={handleSubmit}
          accessibilityRole="button"
          accessibilityLabel={submitLabel}
          accessibilityState={{ disabled: submitting }}
          testID="form-submit-button"
        >
          {submitting ? (
            <View style={styles.submitLoadingRow}>
              <ActivityIndicator
                size="small"
                color={primaryInk}
              />
              <Text style={styles.submitButtonText}>Submitting...</Text>
            </View>
          ) : (
            <Text style={styles.submitButtonText}>{submitLabel}</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

function createStyles(colors: CcsCrestPalette, isDark: boolean) {
  const cardBg = isDark ? colors.slateWell : colors.paperWhite;
  const primaryBg = isDark ? colors.circuitBlue : colors.crestNavy;
  const primaryInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;

  return StyleSheet.create({
    container: {
      width: '100%',
      gap: CCS_CREST_SPACING.lg,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: CCS_CREST_SPACING.sm,
    },
    title: {
      ...CCS_CREST_TYPOGRAPHY.headline,
      color: colors.inkPrimary,
      flexShrink: 1,
    },
    readOnlyBadge: {
      backgroundColor: colors.slateWell,
      borderWidth: 0,
      borderColor: colors.crestRuleStrong,
      borderRadius: CCS_CREST_RADII.pill,
      paddingHorizontal: CCS_CREST_SPACING.md,
      paddingVertical: CCS_CREST_SPACING.xs,
    },
    readOnlyBadgeText: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.inkSecondary,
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
    emptyCard: {
      backgroundColor: cardBg,
      borderWidth: 0,
      borderColor: colors.crestRule,
      borderRadius: CCS_CREST_RADII.lg,
      padding: CCS_CREST_SPACING.xl,
      alignItems: 'center',
    },
    emptyText: {
      ...CCS_CREST_TYPOGRAPHY.body,
      color: colors.inkMuted,
    },
    fieldsStack: {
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
    fieldCardError: {
      borderColor: colors.absentCrimson,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    fieldLabel: {
      ...CCS_CREST_TYPOGRAPHY.title,
      color: colors.inkPrimary,
      flexShrink: 1,
    },
    requiredMark: {
      color: colors.absentCrimson,
      fontWeight: '700',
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
    inputReadOnly: {
      backgroundColor: colors.slateWell,
      color: colors.inkSecondary,
    },
    optionsList: {
      gap: CCS_CREST_SPACING.sm,
    },
    choiceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      paddingHorizontal: CCS_CREST_SPACING.md,
      paddingVertical: CCS_CREST_SPACING.sm,
      borderRadius: CCS_CREST_RADII.md,
      borderWidth: 1,
      borderColor: colors.crestRule,
      backgroundColor: colors.inputBg,
      gap: CCS_CREST_SPACING.md,
    },
    choiceRowSelected: {
      backgroundColor: colors.circuitTint,
      borderColor: colors.circuitBlue,
    },
    radioOuter: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: colors.inkMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOuterSelected: {
      borderColor: colors.circuitBlue,
    },
    radioInner: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.circuitBlue,
    },
    checkboxBox: {
      width: 20,
      height: 20,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.inkMuted,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.inputBg,
    },
    checkboxBoxChecked: {
      borderColor: colors.circuitBlue,
      backgroundColor: colors.circuitBlue,
    },
    checkboxMark: {
      color: primaryInk,
      fontSize: 12,
      fontWeight: '800',
    },
    choiceLabel: {
      ...CCS_CREST_TYPOGRAPHY.body,
      color: colors.inkPrimary,
      flex: 1,
    },
    choiceLabelSelected: {
      color: isDark ? colors.circuitBlue : colors.crestNavy,
      fontWeight: '600',
    },
    ratingRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: CCS_CREST_SPACING.sm,
    },
    ratingButton: {
      minWidth: 48,
      minHeight: 48,
      paddingHorizontal: CCS_CREST_SPACING.md,
      paddingVertical: CCS_CREST_SPACING.sm,
      borderRadius: CCS_CREST_RADII.md,
      borderWidth: 0,
      borderColor: colors.crestRuleStrong,
      backgroundColor: colors.inputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ratingButtonSelected: {
      backgroundColor: primaryBg,
      borderColor: primaryBg,
    },
    ratingText: {
      ...CCS_CREST_TYPOGRAPHY.title,
      color: colors.inkPrimary,
      fontVariant: ['tabular-nums'],
    },
    ratingTextSelected: {
      color: primaryInk,
    },
    fieldErrorText: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.absentCrimson,
    },
    submitButton: {
      minHeight: CCS_CREST_SIZES.primaryButtonHeight,
      borderRadius: CCS_CREST_RADII.md,
      backgroundColor: primaryBg,
      paddingHorizontal: CCS_CREST_SPACING.xl,
      paddingVertical: CCS_CREST_SPACING.md,
      alignItems: 'center',
      justifyContent: 'center',
      ...CCS_CREST_SHADOWS.primaryButton,
    },
    submitLoadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: CCS_CREST_SPACING.sm,
    },
    submitButtonText: {
      ...CCS_CREST_TYPOGRAPHY.title,
      color: primaryInk,
    },
    pressed: {
      opacity: CCS_CREST_INTERACTION.pressedOpacity,
    },
    disabledControl: {
      opacity: CCS_CREST_INTERACTION.disabledOpacity,
    },
  });
}
