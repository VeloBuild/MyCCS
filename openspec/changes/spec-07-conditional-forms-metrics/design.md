# Design: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)

## Context

See `proposal.md` for motivation and scope (`SCRUM-16`, `FR-FORM`, `FR-ORG-03`, `ADR-010`).
Existing tables already define `public.organizations`, `public.org_memberships` (with nullable `submission_id uuid` deferred for this spec), `public.events`, `public.event_registrations`, `public.attendance_records`, `public.notifications` (already allowing `type = 'org_application'`), and helper functions `public.is_active_profile()`, `public.is_admin()`, `public.is_org_officer(uuid)`, and `public.get_pii_encryption_key_for_version(integer)`.

## Goals / Non-Goals

**Goals:**
- Provide one single-source-of-truth bounded form model in `shared/forms.ts` mirrored by DB-level PostgreSQL validation.
- Enforce atomic writes, attendance/membership eligibility, and RA 10173 PII minimization via `SECURITY DEFINER` RPCs with `SELECT`-only direct table privileges on `public.form_submissions`.
- Compute post-event evaluation metrics purely inside PostgreSQL (`get_event_evaluation_metrics`), requiring zero extra analytics infrastructure or Edge Functions.
- Keep UI thin and modular: build and test backend/shared/service/hook layers before wiring mobile screens.

**Non-Goals:**
- Multi-condition `AND`/`OR` visibility trees, multi-level chained `visibleIf`, or file uploads (`ADR-010`).
- Web Admin portal form authoring (forms and evaluations are officer/student mobile workflows per `PRD §3`).
- Guest evaluation forms (`spec-06b` / Phase 2).

## Exact Surfaces Touched

- **Shared Contracts (`shared/`):**
  - `shared/forms.ts`: Bounded form schema (`FormSchemaJsonSchema`), field discriminated union (`short_text | single_choice | multi_choice | rating_1_5`), 1-level `visibleIf` validation, pure helpers (`isFieldVisible`, `getVisibleFields`, `validateAndPruneFormAnswers`, `canManageOrgForms`), and DTO schemas for `Form`, `FormSubmission`, `OrgMembershipApplication`, `EventEvaluationMetrics`.
  - `shared/index.ts`: Re-export `./forms`.
- **Backend (`supabase/migrations/`):**
  - `supabase/migrations/20261203000001_spec07_conditional_forms_metrics.sql`: `public.forms`, `public.form_submissions`, FK `org_memberships.submission_id -> public.form_submissions(id) ON DELETE SET NULL`, `SECURITY INVOKER` validation triggers (`set_forms_updated_at`, `guard_forms_mutation`, `guard_org_memberships_submission_fk`), RLS + `FORCE ROW LEVEL SECURITY` + explicit `GRANT`s, and 5 `SECURITY DEFINER` RPCs.
  - No new `supabase/functions/` Edge Functions required (`ADR-010`).
- **Web Admin (`web-admin/`):** Untouched.
- **Mobile App (root `src/`):**
  - `src/services/forms.ts`: Typed PostgREST & RPC service wrappers validating all responses at the boundary with `shared/forms.ts`.
  - `src/hooks/useOrgMembershipForms.ts` & `src/hooks/useEventEvaluationForms.ts`: Request-ID-guarded hooks managing form loading, saving, submission, application review, and evaluation metrics.
  - `src/components/ConditionalFormBuilder.tsx`, `src/components/ConditionalFormRenderer.tsx`, `src/components/OrgMembershipApplicationsPanel.tsx`, `src/components/EventEvaluationMetricsPanel.tsx`: Minimal mobile UI components following CCS Crest design tokens and mobile UX rules (48 dp targets, `accessibilityLabel`, explicit loading/empty/error states).
  - `src/components/OrgDetailView.tsx`, `src/components/EventsAndAttendanceView.tsx`, `src/screens/MyCcsHubScreen.tsx`: Wire panels cleanly into existing Org and Event detail flows without breaking existing tabs or tests.
- **Tests (`tests/`):**
  - `tests/unit/forms-schema-visibility.test.ts`
  - `tests/unit/forms-service.test.ts`
  - `tests/unit/mobile-forms-ui.test.ts`
  - `tests/api/forms-metrics-rls.sql`
  - `tests/api/forms-metrics.postman_collection.json`

## Decisions

### 1. RPC-Owned Submissions vs Direct PostgREST Inserts on `form_submissions`
- **Decision:** Revoke `INSERT`/`UPDATE`/`DELETE` on `public.form_submissions` for `authenticated` (`SELECT` only under RLS) and route all submissions through `submit_org_membership_application` and `submit_post_event_evaluation` (`SECURITY DEFINER`).
- **Alternatives Considered:** Direct PostgREST `INSERT` on `form_submissions` + separate `INSERT` on `org_memberships`.
- **Rationale:** Direct inserts split membership application creation across two round-trips (risking orphaned submissions or bypassed required forms) and prevent rejected applicants from atomically resetting `org_memberships.status` (`rejected -> pending`). RPC-owned writes guarantee atomic validation, hidden-field pruning, attendance checks, and membership linking in one transaction (`principle-boundary-discipline`).

### 2. Bounded Field Model & 1-Level `visibleIf` Enforcement
- **Decision:** Model form fields as a Zod discriminated union over 4 types (`short_text`, `single_choice`, `multi_choice`, `rating_1_5`) capped at 40 fields per form, 2..20 options per choice field, and `visibleIf?: { fieldId: string; equals: string | number }` where `fieldId` MUST reference a distinct field in the same form that does NOT itself declare `visibleIf` (strictly 1-level, acyclic). For `single_choice` / `multi_choice`, `equals` must be one of the target's `options` (for `multi_choice`, visibility holds when the selected array includes `equals`); for `rating_1_5`, `equals` must be an integer 1..5; for `short_text`, `equals` must be a non-empty string matched case-sensitively after trimming.
- **Alternatives Considered:** Arbitrary nested rule trees or client-only visibility enforcement.
- **Rationale:** Enforcing identical 1-level rules in both `shared/forms.ts` and PL/pgSQL (`validate_form_schema_json` + `validate_and_prune_form_answers`) makes illegal schemas and spoofed hidden answers unrepresentable at both client and database boundaries (`principle-model-the-domain`, `principle-type-system-discipline`).

### 3. Post-Event Evaluation Eligibility Across Onsite & Online Modalities
- **Decision:** `submit_post_event_evaluation` gates eligibility by event modality:
  - `onsite`: requires a row in `public.attendance_records` for `(event_id, auth.uid())` with `status IN ('present', 'late')`.
  - `online`: requires a row in `public.event_registrations` for `(event_id, auth.uid())` and event status in `('ongoing', 'completed')` (or `now() >= starts_at` while `published`).
- **Alternatives Considered:** Requiring `attendance_records` for all events.
- **Rationale:** Online events in `spec-06` do not use QR attendance scanning (`attendance_records` is onsite-only); gating online evaluations on `event_registrations` + event started ensures online attendees can evaluate while preventing pre-event or unregistered submissions.

### 4. RLS Policies, Explicit `GRANT`s & RA 10173 Privacy Rules
- **`public.forms`:**
  - `ENABLE` + `FORCE ROW LEVEL SECURITY`; `REVOKE ALL` from `PUBLIC, anon, authenticated`; `GRANT SELECT, INSERT, UPDATE ON TABLE public.forms TO authenticated;` (no direct `DELETE` for `authenticated` so officers deactivate via `is_active = false` instead of cascading existing submissions).
  - `SELECT`: `public.is_admin()` OR `public.is_org_officer(organization_id)` OR (`public.is_active_profile() AND is_active = true` AND active org AND (for `post_event`, active event with `status IN ('published', 'ongoing', 'completed')`)).
  - `INSERT` / `UPDATE`: `public.is_admin()` OR `public.is_org_officer(organization_id)`.
- **`public.form_submissions`:**
  - `ENABLE` + `FORCE ROW LEVEL SECURITY`; `REVOKE ALL` from `PUBLIC, anon, authenticated`; `GRANT SELECT ON TABLE public.form_submissions TO authenticated;`.
  - `SELECT`: `public.is_admin()` OR (`public.is_active_profile() AND profile_id = auth.uid()`) OR (`public.is_active_profile() AND EXISTS (SELECT 1 FROM public.forms f WHERE f.id = form_id AND public.is_org_officer(f.organization_id))`).
- **`public.org_memberships`:**
  - Add FK `fk_org_memberships_submission_id` (`REFERENCES public.form_submissions(id) ON DELETE SET NULL`).
  - Add `SECURITY INVOKER` trigger guard ensuring any non-null `submission_id` supplied on direct `authenticated` insert belongs to `auth.uid()` and a `membership` form of `NEW.organization_id`.
- **PII / Encryption (RA 10173):**
  - Neither `forms` nor `form_submissions` stores encrypted PII columns (`profiles` remains the sole PII store).
  - `list_org_membership_applications` decrypts only `profiles.full_name_enc` as `displayName` using a `MATERIALIZED` `version_keys` CTE via `public.get_pii_encryption_key_for_version(key_version)` (never returning `student_id`, `email`, or `qr_token`).
  - `get_event_evaluation_metrics` returns strictly anonymized aggregates and free-text strings with zero `profile_id` or PII attribution.

### 5. Per-Form Evaluation Metrics Scope (`get_event_evaluation_metrics`)
- **Decision:** `get_event_evaluation_metrics` selects one `post_event` form for the event (the active `post_event` form, or the latest deactivated `post_event` form if none is active) and computes `totalResponses` and per-question metrics exclusively from `form_submissions` rows for that selected form.
- **Alternatives Considered:** Counting `totalResponses` across all historical `post_event` forms for an event while displaying questions from only one form.
- **Rationale:** Counting submissions from superseded forms in `totalResponses` causes denominator mismatches against the reported form's question `answeredCount` and percentages. Scoping both `totalResponses` and per-question metrics to the selected form keeps every reported count and percentage consistent (`principle-boundary-discipline`).

## Risks / Trade-offs

- **Form edited after submissions exist** → `get_event_evaluation_metrics` aggregates over the current `schema_json` fields and safely ignores missing/mismatched legacy answer keys; existing `answers_json` rows remain untouched and immutable.
- **Large `short_text` response volume** → `get_event_evaluation_metrics` caps returned `responses` per `short_text` field to the 200 most recent non-empty entries alongside `totalTextCount` to bound JSON payload size.
- **Officer double-review race on pending application** → `review_org_membership_application` locks the `org_memberships` row `FOR UPDATE` and requires `status = 'pending'`, rejecting stale concurrent reviews cleanly with `23514` without double notifications.

## Migration Plan

1. Apply `supabase/migrations/20261203000001_spec07_conditional_forms_metrics.sql` cleanly on top of `20261202000001_spec06_events_and_offline_qr.sql`.
2. Nullify any orphaned `org_memberships.submission_id` (none expected in prod) before adding `fk_org_memberships_submission_id`.
3. Rollback (if ever needed prior to data accumulation): drop RPCs, drop FK `fk_org_memberships_submission_id`, drop `public.form_submissions` and `public.forms`.
