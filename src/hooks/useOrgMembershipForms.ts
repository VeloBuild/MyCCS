import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  OrgMembership,
  OrgMembershipStatus,
} from '../../shared/core-schema';
import type {
  Form,
  FormSchemaJson,
  FormSubmission,
  OrgMembershipApplication,
} from '../../shared/forms';
import {
  createForm,
  fetchMyFormSubmission,
  fetchOrgMembershipForm,
  formatFormServiceError,
  FormValidationError,
  listOrgMembershipApplications,
  reviewOrgMembershipApplication,
  submitOrgMembershipApplication,
  updateForm,
  type FormsSupabaseClient,
} from '../services/forms';

export interface UseOrgMembershipFormsParams {
  client: FormsSupabaseClient | null;
  organizationId: string | null;
  profileId: string;
  canManage: boolean;
  onMembershipChanged?: (membership: OrgMembership) => void;
}

export interface SaveMembershipFormInput {
  title: string;
  schema_json: FormSchemaJson;
  is_active: boolean;
  createNew?: boolean;
}

export interface UseOrgMembershipFormsResult {
  form: Form | null;
  formResolved: boolean;
  mySubmission: FormSubmission | null;
  applications: OrgMembershipApplication[];
  loading: boolean;
  mutating: boolean;
  errorMessage: string | null;
  actionMessage: string | null;
  fieldErrors: Record<string, string>;
  reload: () => Promise<void>;
  loadApplications: (status?: OrgMembershipStatus) => Promise<void>;
  saveForm: (input: SaveMembershipFormInput) => Promise<boolean>;
  submitApplication: (rawAnswers: Record<string, unknown>) => Promise<boolean>;
  reviewApplication: (
    membershipId: string,
    status: 'approved' | 'rejected'
  ) => Promise<boolean>;
  clearMessages: () => void;
}

function isStaleFormErrorMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('form_id') ||
    lower.includes('active membership form') ||
    lower.includes('active evaluation form') ||
    lower.includes('has changed since it was loaded') ||
    lower.includes('updated by another officer')
  );
}

function isStaleReviewErrorMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('was updated') || lower.includes('no longer pending')
  );
}

const APPLICATION_STATUS_FILTERS: ReadonlyArray<OrgMembershipStatus> = [
  'pending',
  'approved',
  'rejected',
];

function getApplicationsStatusKey(
  status: OrgMembershipStatus | undefined
): string {
  return status ?? 'all';
}

function isPendingFetch(
  query: { isPending: boolean; isError?: boolean },
  enabled: boolean
): boolean {
  return enabled && query.isPending && !query.isError;
}

export function useOrgMembershipForms({
  client,
  organizationId,
  profileId,
  canManage,
  onMembershipChanged,
}: UseOrgMembershipFormsParams): UseOrgMembershipFormsResult {
  const [form, setForm] = useState<Form | null>(null);
  const [mySubmission, setMySubmission] = useState<FormSubmission | null>(null);
  const [applications, setApplications] = useState<OrgMembershipApplication[]>(
    []
  );
  const [mutating, setMutating] = useState(false);
  const [mutationFinishedTick, setMutationFinishedTick] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [applicationsStatus, setApplicationsStatus] = useState<
    OrgMembershipStatus | undefined
  >('pending');
  const applicationsStatusRef = useRef<OrgMembershipStatus | undefined>(
    applicationsStatus
  );
  applicationsStatusRef.current = applicationsStatus;

  const mountedRef = useRef(true);
  const mutatingRef = useRef(false);
  const mutationEpochRef = useRef(0);
  const inFlightMutationEpochRef = useRef<number | null>(null);
  // Per-resource mutation commit sequence guards: a fetch only overwrites its
  // own resource state when no mutation for that resource committed after the
  // fetch started.
  const formMutationCommitRef = useRef(0);
  const submissionMutationCommitByFormRef = useRef<Record<string, number>>({});
  const applicationsMutationCommitRef = useRef<Record<string, number>>({});
  const formFetchBaselineRef = useRef(0);
  const submissionFetchBaselineByFormRef = useRef<Record<string, number>>({});
  const applicationsFetchBaselineRef = useRef<Record<string, number>>({});
  const errorSourceRef = useRef<'fetch' | 'mutation' | null>(null);
  const activeOrgIdRef = useRef<string | null>(organizationId);
  activeOrgIdRef.current = organizationId;
  const activeProfileIdRef = useRef<string>(profileId);
  activeProfileIdRef.current = profileId;
  const prevScopeRef = useRef<{
    organizationId: string | null;
    profileId: string;
    client: FormsSupabaseClient | null;
    canManage: boolean;
  }>({ organizationId, profileId, client, canManage });
  const formRef = useRef<Form | null>(form);
  formRef.current = form;
  const applicationsRef = useRef<OrgMembershipApplication[]>(applications);
  applicationsRef.current = applications;
  const onMembershipChangedRef = useRef(onMembershipChanged);
  onMembershipChangedRef.current = onMembershipChanged;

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

  const hasOrgScope = Boolean(organizationId) && Boolean(client);

  const formQuery = useQuery({
    queryKey: ['membership-form', organizationId, canManage],
    queryFn: async () => {
      formFetchBaselineRef.current = formMutationCommitRef.current;
      return fetchOrgMembershipForm(client!, organizationId!, {
        includeInactive: canManage,
      });
    },
    enabled: hasOrgScope,
  });

  const formResolved = hasOrgScope && formQuery.data !== undefined;
  const formResolvedRef = useRef(formResolved);
  formResolvedRef.current = formResolved;

  const activeFormId = formQuery.data?.id ?? null;
  const submissionEnabled =
    hasOrgScope && Boolean(activeFormId) && profileId.trim().length > 0;
  const applicationsEnabled = hasOrgScope && canManage;

  const submissionQuery = useQuery({
    queryKey: ['form-submission', organizationId, profileId, activeFormId],
    queryFn: () => {
      const targetFormId = activeFormId!;
      submissionFetchBaselineByFormRef.current[targetFormId] =
        submissionMutationCommitByFormRef.current[targetFormId] ?? 0;
      return fetchMyFormSubmission(client!, targetFormId, profileId);
    },
    enabled: submissionEnabled,
  });

  const applicationsStatusKey = getApplicationsStatusKey(applicationsStatus);
  const applicationsQuery = useQuery({
    queryKey: [
      'membership-applications',
      organizationId,
      profileId,
      applicationsStatus,
    ],
    queryFn: () => {
      applicationsFetchBaselineRef.current[applicationsStatusKey] =
        applicationsMutationCommitRef.current[applicationsStatusKey] ?? 0;
      return listOrgMembershipApplications(
        client!,
        organizationId!,
        applicationsStatus
      );
    },
    enabled: applicationsEnabled,
  });

  // A mutation in flight owns the states; a fetch that started before a
  // committed mutation for the same resource must not clobber the commit.
  const canApplyFormFetch = (): boolean =>
    mountedRef.current &&
    inFlightMutationEpochRef.current === null &&
    formMutationCommitRef.current <= formFetchBaselineRef.current;

  const canApplySubmissionFetch = (targetFormId: string): boolean =>
    mountedRef.current &&
    inFlightMutationEpochRef.current === null &&
    (submissionMutationCommitByFormRef.current[targetFormId] ?? 0) <=
      (submissionFetchBaselineByFormRef.current[targetFormId] ?? 0);

  const reload = useCallback(async (): Promise<void> => {
    await Promise.all([
      queryClientInstance
        .refetchQueries({
          queryKey: ['membership-form', organizationId, canManage],
          type: 'active',
        })
        .catch(() => undefined),
      queryClientInstance
        .refetchQueries({
          queryKey: ['form-submission', organizationId],
          type: 'active',
        })
        .catch(() => undefined),
      queryClientInstance
        .refetchQueries({
          queryKey: ['membership-applications', organizationId, profileId],
          type: 'active',
        })
        .catch(() => undefined),
    ]);
  }, [canManage, organizationId, profileId, queryClientInstance]);

  useEffect(() => {
    const scopeChanged =
      prevScopeRef.current.organizationId !== organizationId ||
      prevScopeRef.current.profileId !== profileId ||
      prevScopeRef.current.client !== client ||
      prevScopeRef.current.canManage !== canManage;
    if (scopeChanged) {
      prevScopeRef.current = { organizationId, profileId, client, canManage };
      mutationEpochRef.current += 1;
      inFlightMutationEpochRef.current = null;
      mutatingRef.current = false;
      formMutationCommitRef.current = 0;
      submissionMutationCommitByFormRef.current = {};
      applicationsMutationCommitRef.current = {};
      formFetchBaselineRef.current = 0;
      submissionFetchBaselineByFormRef.current = {};
      applicationsFetchBaselineRef.current = {};
      errorSourceRef.current = null;
      applicationsStatusRef.current = 'pending';
      setApplicationsStatus('pending');
      setMutating(false);
      setForm(null);
      setMySubmission(null);
      setApplications([]);
      setErrorMessage(null);
      setActionMessage(null);
      setFieldErrors({});
    }
    void reload();
  }, [canManage, client, organizationId, profileId, reload]);

  const formData = formQuery.data;
  useEffect(() => {
    if (!hasOrgScope || formData === undefined || !canApplyFormFetch()) {
      return;
    }
    setForm(formData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, formQuery.dataUpdatedAt, hasOrgScope, canManage, organizationId, profileId, client, mutationFinishedTick]);

  const submissionData = submissionQuery.data;
  useEffect(() => {
    if (!hasOrgScope || formData === undefined) {
      return;
    }
    if (formData === null) {
      if (canApplyFormFetch()) {
        setMySubmission(null);
      }
      return;
    }
    if (!canApplySubmissionFetch(formData.id)) {
      return;
    }
    setMySubmission(submissionData ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, submissionData, submissionQuery.dataUpdatedAt, hasOrgScope, canManage, organizationId, profileId, client, mutationFinishedTick]);

  const applicationsData = applicationsQuery.data;
  useEffect(() => {
    if (!hasOrgScope || !canManage || applicationsData === undefined) {
      return;
    }
    const commitSeq =
      applicationsMutationCommitRef.current[applicationsStatusKey] ?? 0;
    const fetchBaseline =
      applicationsFetchBaselineRef.current[applicationsStatusKey] ?? 0;
    if (
      inFlightMutationEpochRef.current === null &&
      commitSeq <= fetchBaseline &&
      mountedRef.current
    ) {
      setApplications(applicationsData);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationsData, applicationsQuery.dataUpdatedAt, applicationsStatusKey, hasOrgScope, canManage, organizationId, profileId, client, mutationFinishedTick]);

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
          'Failed to load organization membership form.'
        )
      );
    } else if (!applicationsQuery.error && errorSourceRef.current === 'fetch') {
      errorSourceRef.current = null;
      setErrorMessage(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formQuery.error, submissionQuery.error, applicationsQuery.error]);

  useEffect(() => {
    if (inFlightMutationEpochRef.current !== null || !mountedRef.current) {
      return;
    }
    if (applicationsQuery.error) {
      errorSourceRef.current = 'fetch';
      setActionMessage(null);
      setErrorMessage(
        formatFormServiceError(
          applicationsQuery.error,
          'Failed to load membership applications.'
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
  }, [applicationsQuery.error, formQuery.error, submissionQuery.error]);

  const loadApplications = useCallback(
    async (status?: OrgMembershipStatus): Promise<void> => {
      applicationsStatusRef.current = status;
      setApplicationsStatus(status);
      if (!hasOrgScope || !canManage || !client || !organizationId) {
        return;
      }
      const statusKey = getApplicationsStatusKey(status);
      await queryClientInstance
        .fetchQuery({
          queryKey: [
            'membership-applications',
            organizationId,
            profileId,
            status,
          ],
          queryFn: () => {
            applicationsFetchBaselineRef.current[statusKey] =
              applicationsMutationCommitRef.current[statusKey] ?? 0;
            return listOrgMembershipApplications(
              client,
              organizationId,
              status
            );
          },
          staleTime: 0,
        })
        .catch(() => undefined);
    },
    [canManage, client, hasOrgScope, organizationId, profileId, queryClientInstance]
  );

  const runMutation = useCallback(
    async <T,>(
      targetOrgId: string | null,
      work: (
        orgId: string,
        activeClient: FormsSupabaseClient,
        epoch: number
      ) => Promise<T>
    ): Promise<{ acquired: true; value: T } | { acquired: false }> => {
      if (!targetOrgId || !client || mutatingRef.current) {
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
        return { acquired: true, value: await work(targetOrgId, client, epoch) };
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
    async (input: SaveMembershipFormInput): Promise<boolean> => {
      const outcome = await runMutation(
        organizationId,
        async (targetOrgId, activeClient, epoch) => {
          const currentForm = formRef.current;
          const isCreating = currentForm === null || input.createNew === true;
          try {
            const saved = isCreating
              ? await createForm(activeClient, {
                  organization_id: targetOrgId,
                  event_id: null,
                  form_type: 'membership',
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
              activeOrgIdRef.current === targetOrgId
            ) {
              formMutationCommitRef.current += 1;
              void queryClientInstance.cancelQueries({
                queryKey: ['membership-form', targetOrgId],
              });
              queryClientInstance.setQueryData<Form | null>(
                ['membership-form', targetOrgId, canManage],
                saved
              );
              setForm(saved);
              if (isCreating) {
                submissionMutationCommitByFormRef.current[saved.id] =
                  (submissionMutationCommitByFormRef.current[saved.id] ?? 0) +
                  1;
                setMySubmission(null);
                void queryClientInstance.cancelQueries({
                  queryKey: ['form-submission', targetOrgId, profileId, saved.id],
                });
                queryClientInstance.removeQueries({
                  queryKey: ['form-submission', targetOrgId, profileId, saved.id],
                });
                void queryClientInstance.invalidateQueries({
                  queryKey: ['form-submission', targetOrgId, profileId, saved.id],
                });
              }
              setActionMessage(
                isCreating
                  ? 'Membership form created.'
                  : 'Membership form updated.'
              );
            }
            return true;
          } catch (err) {
            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeOrgIdRef.current === targetOrgId
            ) {
              const message = formatFormServiceError(
                err,
                'Failed to save membership form.'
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
    [canManage, organizationId, profileId, queryClientInstance, reload, runMutation]
  );

  const submitApplication = useCallback(
    async (rawAnswers: Record<string, unknown>): Promise<boolean> => {
      const outcome = await runMutation(
        organizationId,
        async (targetOrgId, activeClient, epoch) => {
          const currentForm = formRef.current;
          const activeForm =
            currentForm && currentForm.is_active ? currentForm : null;

          try {
            if (!formResolvedRef.current) {
              throw new Error(
                'Unable to verify membership application requirements right now. Please try again when connected.'
              );
            }

            const result = await submitOrgMembershipApplication(activeClient, {
              organizationId: targetOrgId,
              form: activeForm,
              rawAnswers,
            });

            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeOrgIdRef.current === targetOrgId
            ) {
              if (activeForm) {
                submissionMutationCommitByFormRef.current[activeForm.id] =
                  (submissionMutationCommitByFormRef.current[activeForm.id] ??
                    0) + 1;
                void queryClientInstance.cancelQueries({
                  queryKey: [
                    'form-submission',
                    targetOrgId,
                    profileId,
                    activeForm.id,
                  ],
                });
                queryClientInstance.setQueryData<FormSubmission | null>(
                  ['form-submission', targetOrgId, profileId, activeForm.id],
                  result.submission
                );
              }
              if ((formRef.current?.id ?? null) === (activeForm?.id ?? null)) {
                setMySubmission(result.submission);
              }
              setFieldErrors({});
              setActionMessage('Membership application submitted.');
              onMembershipChangedRef.current?.(result.membership);
            }
            return true;
          } catch (err) {
            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeOrgIdRef.current === targetOrgId
            ) {
              if (err instanceof FormValidationError) {
                setFieldErrors(err.fieldErrors);
              }
              const message = formatFormServiceError(
                err,
                'Failed to submit organization membership application.'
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
    [organizationId, profileId, queryClientInstance, reload, runMutation]
  );

  const reviewApplication = useCallback(
    async (
      membershipId: string,
      status: 'approved' | 'rejected'
    ): Promise<boolean> => {
      const outcome = await runMutation(
        organizationId,
        async (targetOrgId, activeClient, epoch) => {
          const entry = applicationsRef.current.find(
            (item) => item.membershipId === membershipId
          );
          const expectedCreatedAt = entry?.createdAt ?? null;
          try {
            const result = await reviewOrgMembershipApplication(
              activeClient,
              membershipId,
              status,
              expectedCreatedAt
            );

            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeOrgIdRef.current === targetOrgId
            ) {
              const selectedStatus = applicationsStatusRef.current;
              const nextStatus = result.membership.status;
              const priorStatus = entry?.status ?? 'pending';
              const updateRow = (rows: OrgMembershipApplication[]) =>
                rows.map((item) =>
                  item.membershipId === membershipId
                    ? { ...item, status: nextStatus }
                    : item
                );
              const removeRow = (rows: OrgMembershipApplication[]) =>
                rows.filter((item) => item.membershipId !== membershipId);

              setApplications(updateRow);

              for (const statusFilter of APPLICATION_STATUS_FILTERS) {
                const statusQueryKey = [
                  'membership-applications',
                  targetOrgId,
                  profileId,
                  statusFilter,
                ] as const;
                if (statusFilter === nextStatus) {
                  void queryClientInstance.invalidateQueries({
                    queryKey: statusQueryKey,
                  });
                } else {
                  if (
                    statusFilter !== selectedStatus ||
                    statusFilter === priorStatus ||
                    statusFilter === 'pending'
                  ) {
                    void queryClientInstance.cancelQueries({
                      queryKey: statusQueryKey,
                    });
                  }
                  if (statusFilter === priorStatus) {
                    const key = getApplicationsStatusKey(statusFilter);
                    applicationsMutationCommitRef.current[key] =
                      (applicationsMutationCommitRef.current[key] ?? 0) + 1;
                  }
                  queryClientInstance.setQueryData<OrgMembershipApplication[]>(
                    statusQueryKey,
                    (existing) => (existing ? removeRow(existing) : existing)
                  );
                }
              }

              const allStatusQueryKey = [
                'membership-applications',
                targetOrgId,
                profileId,
                undefined,
              ] as const;
              if (selectedStatus !== undefined) {
                void queryClientInstance.cancelQueries({
                  queryKey: allStatusQueryKey,
                });
              }
              queryClientInstance.setQueryData<OrgMembershipApplication[]>(
                allStatusQueryKey,
                (existing) => (existing ? updateRow(existing) : existing)
              );
              if (
                selectedStatus === undefined &&
                queryClientInstance.isFetching({
                  queryKey: allStatusQueryKey,
                }) > 0
              ) {
                void queryClientInstance.invalidateQueries({
                  queryKey: allStatusQueryKey,
                });
              }

              setActionMessage(
                status === 'approved'
                  ? 'Membership application approved.'
                  : 'Membership application rejected.'
              );
              onMembershipChangedRef.current?.(result.membership);
            }
            return true;
          } catch (err) {
            if (
              mountedRef.current &&
              mutationEpochRef.current === epoch &&
              activeOrgIdRef.current === targetOrgId
            ) {
              const message = formatFormServiceError(
                err,
                'Failed to review membership application.'
              );
              errorSourceRef.current = 'mutation';
              setErrorMessage(message);
              if (isStaleReviewErrorMessage(message)) {
                void loadApplications(applicationsStatusRef.current);
              }
            }
            return false;
          }
        }
      );

      return outcome.acquired ? outcome.value : false;
    },
    [
      loadApplications,
      organizationId,
      profileId,
      queryClientInstance,
      runMutation,
    ]
  );

  return {
    form: hasOrgScope ? form : null,
    formResolved,
    mySubmission:
      hasOrgScope &&
      (form === null ||
        mySubmission === null ||
        mySubmission.form_id === form.id)
        ? mySubmission
        : null,
    applications: hasOrgScope && canManage ? applications : [],
    loading:
      isPendingFetch(formQuery, hasOrgScope) ||
      isPendingFetch(submissionQuery, submissionEnabled) ||
      isPendingFetch(applicationsQuery, applicationsEnabled),
    mutating,
    errorMessage,
    actionMessage,
    fieldErrors,
    reload,
    loadApplications,
    saveForm,
    submitApplication,
    reviewApplication,
    clearMessages,
  };
}
