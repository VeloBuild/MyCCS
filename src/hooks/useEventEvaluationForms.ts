import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const mountedRef = useRef(true);
  const loadReqIdRef = useRef(0);
  const metricsReqIdRef = useRef(0);
  const mutatingRef = useRef(false);
  const mutationEpochRef = useRef(0);
  const inFlightMutationEpochRef = useRef<number | null>(null);
  const activeEventIdRef = useRef<string | null>(eventId);
  const activeProfileIdRef = useRef<string>(profileId);
  const activeClientRef = useRef<FormsSupabaseClient | null>(client);
  const prevScopeRef = useRef<{
    eventId: string | null;
    profileId: string;
    client: FormsSupabaseClient | null;
  }>({ eventId, profileId, client });
  const formRef = useRef<Form | null>(form);
  formRef.current = form;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearMessages = useCallback((): void => {
    setErrorMessage(null);
    setActionMessage(null);
    setFieldErrors({});
  }, []);

  const runReload = useCallback(
    async (options?: { preserveError?: boolean }): Promise<void> => {
      const requestId = ++loadReqIdRef.current;
      const metricsRequestId = ++metricsReqIdRef.current;
      const targetEventId = eventId;
      const targetProfileId = profileId;
      const activeClient = client;

      const isStaleLoad = () =>
        !mountedRef.current ||
        loadReqIdRef.current !== requestId ||
        activeEventIdRef.current !== targetEventId ||
        activeProfileIdRef.current !== targetProfileId ||
        activeClientRef.current !== activeClient;

      if (!targetEventId || !activeClient) {
        if (mountedRef.current) {
          setForm(null);
          setMySubmission(null);
          setMetrics(null);
          setLoading(false);
          if (!options?.preserveError) {
            setErrorMessage(null);
          }
          setActionMessage(null);
          setFieldErrors({});
        }
        return;
      }

      if (mountedRef.current) {
        setLoading(true);
        if (!options?.preserveError) {
          setErrorMessage(null);
        }
      }

      try {
        const [formResult, metricsResult] = await Promise.allSettled([
          fetchEventEvaluationForm(activeClient, targetEventId, {
            includeInactive: canManage,
          }),
          canManage
            ? fetchEventEvaluationMetrics(activeClient, targetEventId)
            : Promise.resolve<EventEvaluationMetrics | null>(null),
        ]);

        if (isStaleLoad()) {
          return;
        }

        let submissionErr: unknown = null;
        if (formResult.status === 'fulfilled') {
          const fetchedForm = formResult.value;
          let fetchedSubmission: FormSubmission | null = null;
          if (fetchedForm && targetProfileId.trim().length > 0) {
            try {
              fetchedSubmission = await fetchMyFormSubmission(
                activeClient,
                fetchedForm.id,
                targetProfileId
              );
            } catch (err) {
              submissionErr = err;
            }
          }

          if (isStaleLoad()) {
            return;
          }

          setForm(fetchedForm);
          setMySubmission(fetchedSubmission);
        }

        if (
          metricsResult.status === 'fulfilled' &&
          metricsReqIdRef.current === metricsRequestId
        ) {
          setMetrics(metricsResult.value);
        }

        if (formResult.status === 'rejected') {
          setErrorMessage(
            formatFormServiceError(
              formResult.reason,
              'Failed to load event evaluation form.'
            )
          );
        } else if (submissionErr !== null) {
          setErrorMessage(
            formatFormServiceError(
              submissionErr,
              'Failed to load event evaluation form.'
            )
          );
        } else if (metricsResult.status === 'rejected') {
          setErrorMessage(
            formatFormServiceError(
              metricsResult.reason,
              'Failed to load event evaluation metrics.'
            )
          );
        }
      } finally {
        if (mountedRef.current && loadReqIdRef.current === requestId) {
          setLoading(false);
        }
      }
    },
    [canManage, client, eventId, profileId]
  );

  const reload = useCallback(async (): Promise<void> => {
    await runReload();
  }, [runReload]);

  useEffect(() => {
    activeEventIdRef.current = eventId;
    activeProfileIdRef.current = profileId;
    activeClientRef.current = client;
    const prevScope = prevScopeRef.current;
    if (
      prevScope.eventId !== eventId ||
      prevScope.profileId !== profileId ||
      prevScope.client !== client
    ) {
      prevScopeRef.current = { eventId, profileId, client };
      mutationEpochRef.current += 1;
      inFlightMutationEpochRef.current = null;
      mutatingRef.current = false;
      setMutating(false);
      setForm(null);
      setMySubmission(null);
      setMetrics(null);
      setErrorMessage(null);
      setActionMessage(null);
      setFieldErrors({});
    }
    void reload();
    return () => {
      loadReqIdRef.current += 1;
      metricsReqIdRef.current += 1;
      if (mountedRef.current) {
        setLoading(false);
      }
    };
  }, [client, eventId, profileId, reload]);

  const refreshMetrics = useCallback(async (): Promise<void> => {
    const requestId = ++metricsReqIdRef.current;
    const targetEventId = eventId;
    const targetProfileId = profileId;
    const activeClient = client;

    if (!targetEventId || !activeClient) {
      if (mountedRef.current) {
        setMetrics(null);
      }
      return;
    }

    try {
      const fetchedMetrics = await fetchEventEvaluationMetrics(
        activeClient,
        targetEventId
      );
      if (
        !mountedRef.current ||
        metricsReqIdRef.current !== requestId ||
        activeEventIdRef.current !== targetEventId ||
        activeProfileIdRef.current !== targetProfileId ||
        activeClientRef.current !== activeClient
      ) {
        return;
      }
      setMetrics(fetchedMetrics);
    } catch (err) {
      if (
        mountedRef.current &&
        metricsReqIdRef.current === requestId &&
        activeEventIdRef.current === targetEventId &&
        activeProfileIdRef.current === targetProfileId &&
        activeClientRef.current === activeClient
      ) {
        setActionMessage(null);
        setErrorMessage(
          formatFormServiceError(
            err,
            'Failed to load event evaluation metrics.'
          )
        );
      }
    }
  }, [client, eventId, profileId]);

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
              loadReqIdRef.current += 1;
              setForm(saved);
              if (isCreating) {
                setMySubmission(null);
              }
              setLoading(false);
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
              setErrorMessage(message);
              if (isStaleFormErrorMessage(message)) {
                void runReload({ preserveError: true });
              }
            }
            return false;
          }
        }
      );

      return outcome.acquired ? outcome.value : false;
    },
    [canManage, eventId, organizationId, refreshMetrics, runMutation, runReload]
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
              loadReqIdRef.current += 1;
              setMySubmission(submission);
              setLoading(false);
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
              setErrorMessage(message);
              if (isStaleFormErrorMessage(message)) {
                void runReload({ preserveError: true });
              }
            }
            return false;
          }
        }
      );

      return outcome.acquired ? outcome.value : false;
    },
    [eventId, runMutation, runReload]
  );

  return {
    form,
    mySubmission,
    metrics,
    loading,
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
