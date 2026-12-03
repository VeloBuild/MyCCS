import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const mountedRef = useRef(true);
  const loadReqIdRef = useRef(0);
  const applicationsReqIdRef = useRef(0);
  const mutatingRef = useRef(false);
  const mutationEpochRef = useRef(0);
  const inFlightMutationEpochRef = useRef<number | null>(null);
  const activeOrgIdRef = useRef<string | null>(organizationId);
  const activeProfileIdRef = useRef<string>(profileId);
  const activeClientRef = useRef<FormsSupabaseClient | null>(client);
  const prevScopeRef = useRef<{
    organizationId: string | null;
    profileId: string;
    client: FormsSupabaseClient | null;
  }>({ organizationId, profileId, client });
  const formRef = useRef<Form | null>(form);
  formRef.current = form;
  const applicationsRef = useRef<OrgMembershipApplication[]>(applications);
  applicationsRef.current = applications;
  const lastApplicationsStatusRef = useRef<OrgMembershipStatus | undefined>(
    'pending'
  );
  const onMembershipChangedRef = useRef(onMembershipChanged);
  onMembershipChangedRef.current = onMembershipChanged;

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
      const appsRequestId = ++applicationsReqIdRef.current;
      const targetOrgId = organizationId;
      const targetProfileId = profileId;
      const activeClient = client;
      lastApplicationsStatusRef.current = 'pending';

      const isStaleLoad = () =>
        !mountedRef.current ||
        loadReqIdRef.current !== requestId ||
        activeOrgIdRef.current !== targetOrgId ||
        activeProfileIdRef.current !== targetProfileId ||
        activeClientRef.current !== activeClient;

      if (!targetOrgId || !activeClient) {
        if (mountedRef.current) {
          setForm(null);
          setMySubmission(null);
          setApplications([]);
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
        const [formResult, appsResult] = await Promise.allSettled([
          fetchOrgMembershipForm(activeClient, targetOrgId, {
            includeInactive: canManage,
          }),
          canManage
            ? listOrgMembershipApplications(
                activeClient,
                targetOrgId,
                'pending'
              )
            : Promise.resolve<OrgMembershipApplication[]>([]),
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
          appsResult.status === 'fulfilled' &&
          applicationsReqIdRef.current === appsRequestId
        ) {
          setApplications(appsResult.value);
        }

        if (formResult.status === 'rejected') {
          setErrorMessage(
            formatFormServiceError(
              formResult.reason,
              'Failed to load organization membership form.'
            )
          );
        } else if (submissionErr !== null) {
          setErrorMessage(
            formatFormServiceError(
              submissionErr,
              'Failed to load organization membership form.'
            )
          );
        } else if (appsResult.status === 'rejected') {
          setErrorMessage(
            formatFormServiceError(
              appsResult.reason,
              'Failed to load membership applications.'
            )
          );
        }
      } finally {
        if (mountedRef.current && loadReqIdRef.current === requestId) {
          setLoading(false);
        }
      }
    },
    [canManage, client, organizationId, profileId]
  );

  const reload = useCallback(async (): Promise<void> => {
    await runReload();
  }, [runReload]);

  const runLoadApplications = useCallback(
    async (
      status?: OrgMembershipStatus,
      options?: { preserveError?: boolean }
    ): Promise<void> => {
      const requestId = ++applicationsReqIdRef.current;
      const targetOrgId = organizationId;
      const targetProfileId = profileId;
      const activeClient = client;
      lastApplicationsStatusRef.current = status;

      if (!targetOrgId || !activeClient) {
        if (mountedRef.current) {
          setApplications([]);
          setLoading(false);
        }
        return;
      }

      if (!canManage) {
        return;
      }

      if (mountedRef.current) {
        setLoading(true);
        if (!options?.preserveError) {
          setErrorMessage(null);
        }
      }

      try {
        const fetchedApplications = await listOrgMembershipApplications(
          activeClient,
          targetOrgId,
          status
        );
        if (
          !mountedRef.current ||
          applicationsReqIdRef.current !== requestId ||
          activeOrgIdRef.current !== targetOrgId ||
          activeProfileIdRef.current !== targetProfileId ||
          activeClientRef.current !== activeClient
        ) {
          return;
        }
        setApplications(fetchedApplications);
      } catch (err) {
        if (
          mountedRef.current &&
          applicationsReqIdRef.current === requestId &&
          activeOrgIdRef.current === targetOrgId &&
          activeProfileIdRef.current === targetProfileId &&
          activeClientRef.current === activeClient
        ) {
          setActionMessage(null);
          setErrorMessage(
            formatFormServiceError(
              err,
              'Failed to load membership applications.'
            )
          );
        }
      } finally {
        if (mountedRef.current && applicationsReqIdRef.current === requestId) {
          setLoading(false);
        }
      }
    },
    [canManage, client, organizationId, profileId]
  );

  const loadApplications = useCallback(
    async (status?: OrgMembershipStatus): Promise<void> => {
      await runLoadApplications(status);
    },
    [runLoadApplications]
  );

  useEffect(() => {
    activeOrgIdRef.current = organizationId;
    activeProfileIdRef.current = profileId;
    activeClientRef.current = client;
    const prevScope = prevScopeRef.current;
    if (
      prevScope.organizationId !== organizationId ||
      prevScope.profileId !== profileId ||
      prevScope.client !== client
    ) {
      prevScopeRef.current = { organizationId, profileId, client };
      lastApplicationsStatusRef.current = 'pending';
      mutationEpochRef.current += 1;
      inFlightMutationEpochRef.current = null;
      mutatingRef.current = false;
      setMutating(false);
      setForm(null);
      setMySubmission(null);
      setApplications([]);
      setErrorMessage(null);
      setActionMessage(null);
      setFieldErrors({});
    }
    void reload();
    return () => {
      loadReqIdRef.current += 1;
      applicationsReqIdRef.current += 1;
      if (mountedRef.current) {
        setLoading(false);
      }
    };
  }, [client, organizationId, profileId, reload]);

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
              loadReqIdRef.current += 1;
              setForm(saved);
              if (isCreating) {
                setMySubmission(null);
              }
              setLoading(false);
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
    [organizationId, runMutation, runReload]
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
              loadReqIdRef.current += 1;
              setMySubmission(result.submission);
              setLoading(false);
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
    [organizationId, runMutation, runReload]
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
              loadReqIdRef.current += 1;
              applicationsReqIdRef.current += 1;
              setApplications((current) =>
                current.map((item) =>
                  item.membershipId === membershipId
                    ? { ...item, status: result.membership.status }
                    : item
                )
              );
              setLoading(false);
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
              setErrorMessage(message);
              if (isStaleReviewErrorMessage(message)) {
                void runLoadApplications(lastApplicationsStatusRef.current, {
                  preserveError: true,
                });
              }
            }
            return false;
          }
        }
      );

      return outcome.acquired ? outcome.value : false;
    },
    [organizationId, runLoadApplications, runMutation]
  );

  return {
    form,
    mySubmission,
    applications,
    loading,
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
