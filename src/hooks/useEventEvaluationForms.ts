import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EventEvaluationMetrics,
  Form,
  FormSchemaJson,
  FormSubmission,
} from '../../shared/forms';
import {
  createForm,
  fetchEventEvaluationForm,
  fetchEventEvaluationMetrics,
  fetchMyFormSubmission,
  formatFormServiceError,
  FormValidationError,
  submitPostEventEvaluation,
  updateForm,
  type FormsSupabaseClient,
} from '../services/forms';

export interface UseEventEvaluationFormsParams {
  client: FormsSupabaseClient | null;
  eventId: string | null;
  organizationId: string | null;
  profileId: string;
  canManage: boolean;
}

export interface SaveEvaluationFormInput {
  title: string;
  schema_json: FormSchemaJson;
  is_active: boolean;
  createNew?: boolean;
}

export interface UseEventEvaluationFormsResult {
  form: Form | null;
  mySubmission: FormSubmission | null;
  metrics: EventEvaluationMetrics | null;
  loading: boolean;
  mutating: boolean;
  errorMessage: string | null;
  actionMessage: string | null;
  fieldErrors: Record<string, string>;
  reload: () => Promise<void>;
  saveForm: (input: SaveEvaluationFormInput) => Promise<boolean>;
  submitEvaluation: (rawAnswers: Record<string, unknown>) => Promise<boolean>;
  refreshMetrics: () => Promise<void>;
  clearMessages: () => void;
}

function isStaleFormErrorMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('form_id') ||
    lower.includes('active membership form') ||
    lower.includes('active evaluation form') ||
    lower.includes('active post-event evaluation form') ||
    lower.includes('has changed since it was loaded') ||
    lower.includes('updated by another officer')
  );
}

function isPendingFetch(
  query: { isPending: boolean; fetchStatus: string }
): boolean {
  return query.isPending && query.fetchStatus === 'fetching';
}

export function useEventEvaluationForms({
  client,
  eventId,
  organizationId,
  profileId,
  canManage,
}: UseEventEvaluationFormsParams): UseEventEvaluationFormsResult {
  const [form, setForm] = useState<Form | null>(null);
  const [mySubmission, setMySubmission] = useState<FormSubmission | null>(null);
  const [metrics, setMetrics] = useState<EventEvaluationMetrics | null>(null);
  const [mutating, setMutating] = useState(false);
  const [mutationFinishedTick, setMutationFinishedTick] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const mountedRef = useRef(true);
  const mutatingRef = useRef(false);
  const mutationEpochRef = useRef(0);
  const inFlightMutationEpochRef = useRef<number | null>(null);
  const activeEventIdRef = useRef<string | null>(eventId);
  activeEventIdRef.current = eventId;
  const activeProfileIdRef = useRef<string>(profileId);
  activeProfileIdRef.current = profileId;
  // Mutation commit sequence guard: a fetch only overwrites state when no
  // mutation committed after the fetch started (its data predates the commit).
  const lastMutationCommitRef = useRef(0);
  const formFetchBaselineRef = useRef(0);
  const submissionFetchBaselineRef = useRef(0);
  const metricsFetchBaselineRef = useRef(0);
  const errorSourceRef = useRef<'fetch' | 'mutation' | null>(null);
  const prevScopeRef = useRef<{
    eventId: string | null;
    profileId: string;
    client: FormsSupabaseClient | null;
    canManage: boolean;
  }>({ eventId, profileId, client, canManage });
  const formRef = useRef<Form | null>(form);
  formRef.current = form;

  const queryClientInstance = useQueryClient();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearMessages = useCallback((): void => {
    errorSourceRef.current = null;
    setErrorMessage(null);
    setActionMessage(null);
    setFieldErrors({});
  }, []);

  const hasEventScope = Boolean(eventId) && Boolean(client);

  const formQuery = useQuery({
    queryKey: ['evaluation-form', eventId, canManage],
    queryFn: async () => {
      formFetchBaselineRef.current = lastMutationCommitRef.current;
      return fetchEventEvaluationForm(client!, eventId!, {
        includeInactive: canManage,
      });
    },
    enabled: hasEventScope,
  });

  const activeFormId = formQuery.data?.id ?? null;

  const submissionQuery = useQuery({
    queryKey: ['evaluation-submission', eventId, profileId, activeFormId],
    queryFn: () => {
      submissionFetchBaselineRef.current = lastMutationCommitRef.current;
      return fetchMyFormSubmission(client!, activeFormId!, profileId);
    },
    enabled:
      hasEventScope && Boolean(activeFormId) && profileId.trim().length > 0,
  });

  const metricsQuery = useQuery({
    queryKey: ['evaluation-metrics', eventId],
    queryFn: () => {
      metricsFetchBaselineRef.current = lastMutationCommitRef.current;
      return fetchEventEvaluationMetrics(client!, eventId!);
    },
    enabled: hasEventScope && canManage,
  });

  const reload = useCallback(async (): Promise<void> => {
    await Promise.all([
      queryClientInstance
        .refetchQueries({ queryKey: ['evaluation-form', eventId] })
        .catch(() => undefined),
      queryClientInstance
        .refetchQueries({ queryKey: ['evaluation-submission', eventId] })
        .catch(() => undefined),
      queryClientInstance
        .refetchQueries({ queryKey: ['evaluation-metrics', eventId] })
        .catch(() => undefined),
    ]);
  }, [eventId, queryClientInstance]);

  const refreshMetrics = useCallback(async (): Promise<void> => {
    await queryClientInstance
      .refetchQueries({ queryKey: ['evaluation-metrics', eventId] })
      .catch(() => undefined);
  }, [eventId, queryClientInstance]);

  useEffect(() => {
    activeEventIdRef.current = eventId;
    activeProfileIdRef.current = profileId;
    const scopeChanged =
      prevScopeRef.current.eventId !== eventId ||
      prevScopeRef.current.profileId !== profileId ||
      prevScopeRef.current.client !== client ||
      prevScopeRef.current.canManage !== canManage;
    if (scopeChanged) {
      prevScopeRef.current = { eventId, profileId, client, canManage };
      mutationEpochRef.current += 1;
      inFlightMutationEpochRef.current = null;
      mutatingRef.current = false;
      lastMutationCommitRef.current = 0;
      formFetchBaselineRef.current = 0;
      submissionFetchBaselineRef.current = 0;
      metricsFetchBaselineRef.current = 0;
      errorSourceRef.current = null;
      setMutating(false);
      setForm(null);
      setMySubmission(null);
      setMetrics(null);
      setErrorMessage(null);
      setActionMessage(null);
      setFieldErrors({});
    }
    void reload();
  }, [canManage, client, eventId, profileId, reload]);

  // A mutation in flight owns the states; a fetch that started before a
  // committed mutation predates it and must not clobber the committed value.
  const canApplyFormFetch = (): boolean =>
    mountedRef.current &&
    hasEventScope &&
    inFlightMutationEpochRef.current === null &&
    lastMutationCommitRef.current <= formFetchBaselineRef.current;

  const canApplySubmissionFetch = (): boolean =>
    mountedRef.current &&
    hasEventScope &&
    inFlightMutationEpochRef.current === null &&
    lastMutationCommitRef.current <= submissionFetchBaselineRef.current;

  const formData = formQuery.data;
  useEffect(() => {
    if (!hasEventScope || formData === undefined || !canApplyFormFetch()) {
      return;
    }
    setForm(formData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, hasEventScope, canManage, eventId, profileId, client, mutationFinishedTick]);

  const submissionData = submissionQuery.data;
  useEffect(() => {
    if (!hasEventScope || formData === undefined) {
      return;
    }
    if (formData === null) {
      if (canApplyFormFetch()) {
        setMySubmission(null);
      }
      return;
    }
    if (!canApplySubmissionFetch()) {
      return;
    }
    setMySubmission(submissionData ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, submissionData, hasEventScope, canManage, eventId, profileId, client, mutationFinishedTick]);

  const metricsData = metricsQuery.data;
  useEffect(() => {
    if (!hasEventScope || !canManage || metricsData === undefined) {
      return;
    }
    if (
      inFlightMutationEpochRef.current === null &&
      lastMutationCommitRef.current <= metricsFetchBaselineRef.current &&
      mountedRef.current
    ) {
      setMetrics(metricsData);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metricsData, hasEventScope, canManage, eventId, profileId, client, mutationFinishedTick]);

  // Query load failures surface as recoverable errors; mutation errors are set
  // by the mutations themselves and are never overwritten mid-flight.
  useEffect(() => {
    if (inFlightMutationEpochRef.current !== null || !mountedRef.current) {
      return;
    }
    const loadError = formQuery.error ?? submissionQuery.error;
    if (loadError) {
      errorSourceRef.current = 'fetch';
      setErrorMessage(
        formatFormServiceError(
          loadError,
          'Failed to load event evaluation form.'
        )
      );
    } else if (!metricsQuery.error && errorSourceRef.current === 'fetch') {
      errorSourceRef.current = null;
      setErrorMessage(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formQuery.error, submissionQuery.error, metricsQuery.error]);

  useEffect(() => {
    if (inFlightMutationEpochRef.current !== null || !mountedRef.current) {
      return;
    }
    if (metricsQuery.error) {
      errorSourceRef.current = 'fetch';
      setActionMessage(null);
      setErrorMessage(
        formatFormServiceError(
          metricsQuery.error,
          'Failed to load event evaluation metrics.'
        )
      );
    } else if (
      !formQuery.error &&
      !submissionQuery.error &&
      errorSourceRef.current === 'fetch'
    ) {
      errorSourceRef.current = null;
      setErrorMessage(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metricsQuery.error, formQuery.error, submissionQuery.error]);

  const runMutation = useCallback(
    async <T,>(
      targetEventId: string | null,
      work: (
        id: string,
        activeClient: FormsSupabaseClient,
        epoch: number
      ) => Promise<T>
    ): Promise<{ acquired: true; value: T } | { acquired: false }> => {
      if (!targetEventId || !client || mutatingRef.current) {
        return { acquired: false };
      }
      const epoch = mutationEpochRef.current;
      inFlightMutationEpochRef.current = epoch;
      mutatingRef.current = true;
      errorSourceRef.current = null;
      if (mountedRef.current) {
        setMutating(true);
        setErrorMessage(null);
        setActionMessage(null);
        setFieldErrors({});
      }
      try {
        return { acquired: true, value: await work(targetEventId, client, epoch) };
      } finally {
        if (
          mutationEpochRef.current === epoch &&
          inFlightMutationEpochRef.current === epoch
        ) {
          inFlightMutationEpochRef.current = null;
          mutatingRef.current = false;
          if (mountedRef.current) {
            setMutating(false);
            setMutationFinishedTick((tick) => tick + 1);
          }
        }
      }
    },
    [client]
  );

  const saveForm = useCallback(
    async (input: SaveEvaluationFormInput): Promise<boolean> => {
      const outcome = await runMutation(
        eventId,
        async (targetEventId, activeClient, epoch) => {
          const currentForm = formRef.current;
          const isCreating = currentForm === null || input.createNew === true;
          try {
            if (isCreating && !organizationId) {
              throw new Error(
                'Organization ID is required to create an evaluation form.'
              );
            }

            const saved = isCreating
              ? await createForm(activeClient, {
                  organization_id: organizationId as string,
                  event_id: targetEventId,
                  form_type: 'post_event',
                  title: input.title,
                  schema_json: input.schema_json,
                  is_active: input.is_active,
                })
              : await updateForm(
                  activeClient,
                  currentForm.id,
                  {
                    title: input.title,
                    schema_json: input.schema_json,
                    is_active: input.is_active,
                  },
                  { expectedUpdatedAt: currentForm.updated_at }
                );

            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeEventIdRef.current === targetEventId
            ) {
              lastMutationCommitRef.current += 1;
              void queryClientInstance.cancelQueries({
                queryKey: ['evaluation-form', targetEventId],
              });
              queryClientInstance.setQueryData<Form | null>(
                ['evaluation-form', targetEventId, canManage],
                saved
              );
              setForm(saved);
              if (isCreating) {
                setMySubmission(null);
                void queryClientInstance.invalidateQueries({
                  queryKey: ['evaluation-submission', targetEventId, profileId],
                });
              }
              setActionMessage(
                isCreating
                  ? 'Evaluation form created.'
                  : 'Evaluation form updated.'
              );
              if (canManage) {
                void refreshMetrics();
              }
            }
            return true;
          } catch (err) {
            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeEventIdRef.current === targetEventId
            ) {
              const message = formatFormServiceError(
                err,
                'Failed to save evaluation form.'
              );
              errorSourceRef.current = 'mutation';
              setErrorMessage(message);
              if (isStaleFormErrorMessage(message)) {
                void reload();
              }
            }
            return false;
          }
        }
      );

      return outcome.acquired ? outcome.value : false;
    },
    [
      canManage,
      eventId,
      organizationId,
      profileId,
      queryClientInstance,
      refreshMetrics,
      reload,
      runMutation,
    ]
  );

  const submitEvaluation = useCallback(
    async (rawAnswers: Record<string, unknown>): Promise<boolean> => {
      const outcome = await runMutation(
        eventId,
        async (targetEventId, activeClient, epoch) => {
          const currentForm = formRef.current;
          try {
            if (!currentForm || !currentForm.is_active) {
              throw new Error(
                'No active evaluation form is available for this event.'
              );
            }

            const submission = await submitPostEventEvaluation(activeClient, {
              eventId: targetEventId,
              form: currentForm,
              rawAnswers,
            });

            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeEventIdRef.current === targetEventId
            ) {
              lastMutationCommitRef.current += 1;
              void queryClientInstance.cancelQueries({
                queryKey: [
                  'evaluation-submission',
                  targetEventId,
                  profileId,
                  currentForm.id,
                ],
              });
              queryClientInstance.setQueryData<FormSubmission | null>(
                [
                  'evaluation-submission',
                  targetEventId,
                  profileId,
                  currentForm.id,
                ],
                submission
              );
              setMySubmission(submission);
              setFieldErrors({});
              setActionMessage('Event evaluation submitted.');
            }
            return true;
          } catch (err) {
            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeEventIdRef.current === targetEventId
            ) {
              if (err instanceof FormValidationError) {
                setFieldErrors(err.fieldErrors);
              }
              const message = formatFormServiceError(
                err,
                'Failed to submit event evaluation.'
              );
              errorSourceRef.current = 'mutation';
              setErrorMessage(message);
              if (isStaleFormErrorMessage(message)) {
                void reload();
              }
            }
            return false;
          }
        }
      );

      return outcome.acquired ? outcome.value : false;
    },
    [eventId, profileId, queryClientInstance, reload, runMutation]
  );

  return {
    form: hasEventScope ? form : null,
    mySubmission: hasEventScope ? mySubmission : null,
    metrics: hasEventScope && canManage ? metrics : null,
    loading:
      isPendingFetch(formQuery) ||
      isPendingFetch(submissionQuery) ||
      isPendingFetch(metricsQuery),
    mutating,
    errorMessage,
    actionMessage,
    fieldErrors,
    reload,
    saveForm,
    submitEvaluation,
    refreshMetrics,
    clearMessages,
  };
}
