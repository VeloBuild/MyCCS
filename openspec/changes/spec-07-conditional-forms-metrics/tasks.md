# Tasks: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)

## 1. Shared Contracts & Pure Conditional Form Engine

- [x] 1.1 Implement `shared/forms.ts` (4 field types, 1-level `visibleIf`, form/submission/application/metrics Zod schemas, pure visibility evaluator, answer validator/pruner, and RBAC helpers) and re-export from `shared/index.ts`; verify with `tests/unit/forms-schema-visibility.test.ts` and `npx tsc --noEmit`.

## 2. Database Schema, RLS, Grants & PostgreSQL RPCs

- [x] 2.1 Implement `supabase/migrations/20261203000001_spec07_conditional_forms_metrics.sql` creating `public.forms`, `public.form_submissions` (`UNIQUE(form_id, profile_id)`), `org_memberships.submission_id` FK (`ON DELETE SET NULL`), RLS + `FORCE ROW LEVEL SECURITY` + explicit `GRANT`s, `SECURITY INVOKER` schema/mutation guards, and the 5 `SECURITY DEFINER` RPCs (`submit_org_membership_application`, `list_org_membership_applications`, `review_org_membership_application`, `submit_post_event_evaluation`, `get_event_evaluation_metrics`); verify schema SQL syntax and contract alignment.
- [x] 2.2 Add SQL/RLS contract verification (`tests/api/forms-metrics-rls.sql`) and Postman/Newman RPC aggregation & RBAC test collection (`tests/api/forms-metrics.postman_collection.json`); verify JSON validity and run SQL contract assertions against PostgreSQL if local DB is running.

## 3. Mobile Data Services & Hooks (Feature-First)

- [x] 3.1 Implement `src/services/forms.ts`, `src/hooks/useOrgMembershipForms.ts`, and `src/hooks/useEventEvaluationForms.ts` covering form CRUD, atomic org membership application submit & officer review, post-event evaluation submit, and host metrics fetch; verify with `tests/unit/forms-service.test.ts` and `npx tsc --noEmit`.

## 4. Minimal Mobile UI Integration

- [x] 4.1 Implement `src/components/ConditionalFormBuilder.tsx`, `src/components/ConditionalFormRenderer.tsx`, `src/components/OrgMembershipApplicationsPanel.tsx`, and `src/components/EventEvaluationMetricsPanel.tsx` and wire them into `OrgDetailView.tsx`, `EventsAndAttendanceView.tsx`, and `MyCcsHubScreen.tsx`; verify with `tests/unit/mobile-forms-ui.test.tsx`, full `npm test -- --ci`, and `npx tsc --noEmit`.

## 5. Quality Gates, Audits & Emulator Verification

- [x] 5.1 Run `ponytail-audit` across the `spec-07` implementation, log any discovered bugs in `openspec/ROADMAP.md`, apply validated fixes, and re-run `bash .agents/skills/myccs-workflow/scripts/gates.sh`.
- [x] 5.2 Run local CodeRabbit agent-driven review via `wsl` following `.agents/skills/coderabbit-review/`, evaluate findings on their merits, apply validated fixes, and re-verify gates.
- [x] 5.3 Verify the implemented mobile forms/org/events experience on the headless Android emulator via `agent-device` (`boot`, `open`, `snapshot -i`, `screenshot`, `close`), refresh `graphify update .`, and confirm clean state before commit.

## Workflow follow-up

- Check off `spec-07-conditional-forms-metrics` and update the `spec-02` shortcut ledger row in `openspec/ROADMAP.md` when ready to archive.
- Create atomic `SCRUM-16` commit(s) after emulator verification passes.
