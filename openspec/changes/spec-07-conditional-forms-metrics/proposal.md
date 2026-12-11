# Proposal: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)

- **Jira Reference:** `SCRUM-16`
- **Roadmap Spec:** `spec-07-conditional-forms-metrics` (Milestone 3, Events, Offline Attendance & Conditional Forms, `openspec/ROADMAP.md`)
- **Owning Requirements:** `FR-FORM` (`FR-FORM-01`, `FR-FORM-02`, `FR-FORM-03`), `FR-ORG-03`, `SAB §6`, `SAB §7.4`, `SAB §8`, `ADR-010`

## Why

Organizations currently cannot attach structured conditional membership questionnaires or review pending applicants inside MyCCS, and event hosts lack an in-app post-event evaluation workflow with aggregated metrics. Implementing bounded conditional forms (4 field types + 1-level `visibleIf`), atomic org membership application and officer review flows, attendance-gated post-event evaluation submissions, and PostgreSQL host evaluation metrics completes Milestone 3's `spec-07` slice without adding a separate analytics stack.

## What Changes

- Add shared bounded form contracts, Zod validation schemas, and pure deterministic conditional-visibility, answer-validation/pruning, and metrics formatting helpers in `shared/forms.ts` (re-exported via `shared/index.ts`).
- Add a PostgreSQL migration (`supabase/migrations/20261203000001_spec07_conditional_forms_metrics.sql`) creating `public.forms` and `public.form_submissions` (`UNIQUE(form_id, profile_id)`), adding the deferred `org_memberships.submission_id` foreign key (`REFERENCES public.form_submissions(id) ON DELETE SET NULL`), enforcing mandatory RLS + `FORCE ROW LEVEL SECURITY` + explicit `GRANT`s + `SECURITY INVOKER` schema/mutation guards, and adding atomic RPCs:
  - `submit_org_membership_application(p_organization_id, p_form_id, p_answers_json)`
  - `list_org_membership_applications(p_organization_id, p_status)` (RA 10173 privacy-minimized decrypted `displayName` only; zero `student_id`/`email`)
  - `review_org_membership_application(p_membership_id, p_status)` (updates `pending` -> `approved | rejected` and creates an `org_application` in-app notification)
  - `submit_post_event_evaluation(p_event_id, p_answers_json)` (enforces attendance/registration eligibility and single submission per `(form_id, profile_id)`)
  - `get_event_evaluation_metrics(p_event_id)` (PostgreSQL aggregation of response count, `rating_1_5` averages and distributions, `single_choice`/`multi_choice` option counts/percentages, and bounded `short_text` responses)
- Add mobile forms data services (`src/services/forms.ts`) and hooks (`src/hooks/useOrgMembershipForms.ts`, `src/hooks/useEventEvaluationForms.ts`) first, verified with Jest unit tests, SQL/RLS contract tests (`tests/api/forms-metrics-rls.sql`), and a Postman/Newman API collection (`tests/api/forms-metrics.postman_collection.json`).
- Wire minimal mobile UI components (`src/components/ConditionalFormBuilder.tsx`, `src/components/ConditionalFormRenderer.tsx`, `src/components/EventEvaluationMetricsPanel.tsx`, `src/components/OrgMembershipApplicationsPanel.tsx`) into `OrgDetailView.tsx`, `EventsAndAttendanceView.tsx`, and `MyCcsHubScreen.tsx`, verified on the Android emulator.

## Capabilities

### New Capabilities
- `conditional-forms-metrics`: Bounded conditional JSONB form builder (4 field types + 1-level `visibleIf`), org membership application submission and officer approve/reject review workflow, attendance-gated single-submission post-event evaluations, and PostgreSQL host evaluation metrics aggregation.

### Modified Capabilities
None. Existing `auth-identity`, `core-schema-rls`, `web-admin-scaffold`, `dept-and-org-pages`, `gmetrix-csv-and-push`, and `events-and-offline-qr` requirements remain intact (and `org_memberships.submission_id` gains its planned FK constraint without breaking `submission_id = NULL` compatibility).

## Out of Scope

Per the MVP cutline (`docs/jira/PRD_MyCCS.md` §6) and `ADR-010`:
- Multi-condition `AND`/`OR` branching trees, nested multi-level `visibleIf` chains, or file-upload form fields (`shortcut: Form builder capped at 4 field types + 1-level visibleIf equality, Phase 2 if complex multi-branch evaluations are required`).
- Guest post-event evaluation forms or guest org memberships (`spec-06b-guest-passes` / Phase 2).
- CSV/PDF export of evaluation metrics, cross-event BI dashboards, or external analytics engines.
- Expo Push delivery for `org_application` decisions (in-app `notifications` row is written; push dispatch stays scoped to GMetrix keys per `FR-CERT-05`).

## Impact

- **Shared Contracts (`shared/`):** New `shared/forms.ts`; updated `shared/index.ts`.
- **Backend (`supabase/`):** New `supabase/migrations/20261203000001_spec07_conditional_forms_metrics.sql`.
- **Mobile App (root):** New `src/services/forms.ts`, `src/hooks/{useOrgMembershipForms,useEventEvaluationForms}.ts`, `src/components/{ConditionalFormBuilder,ConditionalFormRenderer,EventEvaluationMetricsPanel,OrgMembershipApplicationsPanel}.tsx`; updated `src/components/{OrgDetailView,EventsAndAttendanceView}.tsx` and `src/screens/MyCcsHubScreen.tsx`.
- **Tests (`tests/`):** New `tests/api/forms-metrics-rls.sql`, `tests/api/forms-metrics.postman_collection.json`, `tests/unit/{forms-schema-visibility,forms-service,mobile-forms-ui}.test.ts`.
