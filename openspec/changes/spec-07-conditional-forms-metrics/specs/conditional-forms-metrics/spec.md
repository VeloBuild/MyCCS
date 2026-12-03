# conditional-forms-metrics Specification

## Purpose

Defines the database schema, RLS and explicit GRANT controls, bounded conditional form schema (4 field types and 1-level `visibleIf` equality), atomic org membership application and officer review workflow, attendance-gated single-submission post-event evaluations, and PostgreSQL host evaluation metrics aggregation (`FR-FORM-01`, `FR-FORM-02`, `FR-FORM-03`, `FR-ORG-03`, `ADR-010`, `SAB §6`, `SAB §7.4`).

## ADDED Requirements

### Requirement: Forms and Form Submissions Schema with RLS and Grants (`FR-FORM-01`, `SAB §6`)
The database MUST provide `public.forms` and `public.form_submissions` (`UNIQUE(form_id, profile_id)`) with RLS enabled and forced, explicit `GRANT`s for `authenticated`, zero `anon`/`PUBLIC` privileges, and the `org_memberships.submission_id` foreign key referencing `public.form_submissions(id) ON DELETE SET NULL`.

#### Scenario: Active student reads active forms and own submissions without cross-user leakage
- **WHEN** an authenticated `student` queries `public.forms` and `public.form_submissions`
- **THEN** the student reads active forms for non-deleted organizations/events and only their own `form_submissions` rows, cannot read inactive forms or another student's submissions, and cannot directly insert, update, or delete `form_submissions`

#### Scenario: Host organization officer or admin manages org forms while unrelated officers are blocked
- **WHEN** an approved `officer` of an active organization or an `admin` creates or updates a `membership` or `post_event` form for that organization, while an officer of a different organization attempts the same write
- **THEN** the host officer and `admin` writes succeed with validated scope and schema invariants, while the unrelated officer's write is rejected by RLS

### Requirement: Bounded Conditional Form Schema and 1-Level Visibility (`FR-FORM-01`, `ADR-010`)
Form schemas MUST be validated by shared Zod contracts and server-side checks limited to four field types (`short_text`, `single_choice`, `multi_choice`, `rating_1_5`), per-field `required` toggles, and optional single-level `visibleIf: { fieldId, equals }` rules referencing another non-chained field in the same form.

#### Scenario: Valid 4-type conditional form evaluates dynamic visibility and prunes hidden answers
- **WHEN** a form defines `short_text`, `single_choice`, `multi_choice`, and `rating_1_5` fields with a `visibleIf: { fieldId, equals }` rule and a respondent toggles the controlling field answer
- **THEN** dependent fields become visible only when the controlling field matches `equals`, hidden required fields do not block submission, and submitted payloads prune answers for hidden fields

#### Scenario: Unsupported field types, multi-level visibleIf chains, or invalid option references are rejected
- **WHEN** a caller submits a form schema containing an unknown field type, duplicate field IDs, fewer than 2 options on a choice field, self-referencing `visibleIf`, chained `visibleIf` (a target field that itself has `visibleIf`), or an invalid `equals` value for the controlling field
- **THEN** both the shared Zod validator and PostgreSQL mutation guard reject the schema

### Requirement: Org Membership Application Submission and Officer Review (`FR-ORG-03`, `FR-FORM-01`)
Students MUST be able to apply to an active organization (answering its active `membership` form when one exists), and approved organization officers or admins MUST be able to view pending applications with privacy-minimized applicant display names and approve or reject them (`pending` -> `approved | rejected`).

#### Scenario: Student submits org membership application with conditional form and officer approves it
- **WHEN** an active student submits a valid membership application for an organization with an active `membership` form, and an approved officer of that organization lists applications and approves the pending membership
- **THEN** `form_submissions` and `org_memberships` (`status = 'pending'`, linked `submission_id`) are created atomically, the officer sees the applicant's decrypted `displayName` and answers without `student_id` or `email`, approval updates `org_memberships.status` to `'approved'`, and an in-app `org_application` notification is created for the student

#### Scenario: Rejected applicant re-applies while pending or approved members cannot duplicate applications
- **WHEN** a student whose membership is `rejected` re-submits an application, while another student with a `pending` or `approved` membership attempts to apply again
- **THEN** the rejected applicant's submission updates and resets membership status to `'pending'`, while the pending or approved student's duplicate application is rejected

#### Scenario: Non-host officer or student attempts to list or review another organization's applications
- **WHEN** a `student` or an officer of a different organization calls the membership application list or review RPC
- **THEN** the database rejects the request with privilege error `42501`

### Requirement: Attendance-Gated Single-Submission Post-Event Evaluation (`FR-FORM-02`)
Students MUST be able to submit an event's active `post_event` evaluation form at most once (`UNIQUE(form_id, profile_id)`), gated on verified attendance (`present` or `late` in `attendance_records` for `onsite` events, or event registration once started/completed for `online` events).

#### Scenario: Eligible attendee submits post-event evaluation once and duplicate submit is rejected
- **WHEN** an active student with `present` or `late` attendance on an onsite event (or registration on a started/completed online event) submits valid evaluation answers twice
- **THEN** the first submission stores pruned validated `answers_json` in `form_submissions`, and the second submission fails with a uniqueness conflict

#### Scenario: Unattended or absent student attempts to submit post-event evaluation
- **WHEN** a student with no attendance record (or `status = 'absent'`) on an onsite event, or an unregistered student on an online event, submits the post-event evaluation
- **THEN** the database rejects the submission with privilege error `42501`

### Requirement: PostgreSQL Host Evaluation Metrics Aggregation (`FR-FORM-03`, `ADR-010`)
Host organization officers and admins MUST be able to retrieve aggregated post-event evaluation metrics via `get_event_evaluation_metrics` scoped to the event's active `post_event` form (or latest deactivated `post_event` form if none is active), so `totalResponses` always matches the reported form's question `answeredCount`, percentages, rating distributions, and `short_text` responses.

#### Scenario: Host officer fetches aggregated post-event evaluation metrics
- **WHEN** an approved host organization officer or `admin` calls `get_event_evaluation_metrics` after multiple students submit evaluations for the event's active `post_event` form (or latest deactivated `post_event` form if none is active), including conditional fields skipped by some respondents
- **THEN** PostgreSQL returns `totalResponses` and per-question metrics scoped to that selected form, with accurate `answeredCount`, `averageRating` and 1-5 counts/percentages for `rating_1_5` fields, option counts and percentages for `single_choice`/`multi_choice` fields, and non-empty `short_text` responses matching the reported form's `answeredCount` and percentages

#### Scenario: Student or unrelated officer attempts to read host evaluation metrics
- **WHEN** a `student` or an officer of an unrelated organization calls the event evaluation metrics RPC
- **THEN** the database rejects the call with privilege error `42501`

### Requirement: Mobile Conditional Forms, Applications Review, and Metrics UI (`FR-FORM-01`, `FR-FORM-02`, `FR-FORM-03`, `FR-ORG-03`)
The mobile app MUST expose organization membership form building, student application submission, and officer pending-application review inside Organization detail flows, and post-event evaluation form building, student evaluation submission, and host metrics viewing inside Event detail flows.

#### Scenario: Officer builds a conditional form and reviews submissions while students fill forms on mobile
- **WHEN** an officer creates a conditional membership or post-event form from an organization or event detail screen, a student submits answers respecting `visibleIf` rules, and the officer views applicants or evaluation metrics
- **THEN** conditional fields toggle immediately in the mobile form renderer, hidden fields do not block submission, officers can approve/reject pending applicants, and hosts see aggregated ratings and option distributions
