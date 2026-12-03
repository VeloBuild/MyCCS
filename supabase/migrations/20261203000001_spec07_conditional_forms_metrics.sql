-- spec-07-conditional-forms-metrics (SCRUM-16): Conditional form builder
-- (4 field types + 1-level visibleIf), form submissions with UNIQUE(form_id, profile_id),
-- deferred org_memberships.submission_id FK, RLS + FORCE RLS + explicit GRANTs,
-- SECURITY INVOKER schema/mutation guards, atomic membership application & review RPCs,
-- attendance-gated post-event evaluation submission RPC, and PostgreSQL metrics RPC.

-- 1. Tables, indexes, and deferred org_memberships FK upgrade.

CREATE TABLE IF NOT EXISTS public.forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  event_id uuid NULL REFERENCES public.events(id) ON DELETE CASCADE,
  form_type text NOT NULL CHECK (form_type IN ('membership', 'post_event')),
  title text NOT NULL CHECK (length(btrim(title, E' \t\r\n\f\v')) >= 1 AND length(btrim(title, E' \t\r\n\f\v')) <= 200),
  schema_json jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_forms_scope CHECK (
    (form_type = 'membership' AND event_id IS NULL)
    OR (form_type = 'post_event' AND event_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_forms_active_membership
  ON public.forms (organization_id)
  WHERE form_type = 'membership' AND is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_forms_active_post_event
  ON public.forms (event_id)
  WHERE form_type = 'post_event' AND is_active = true;

CREATE INDEX IF NOT EXISTS idx_forms_org_type_updated
  ON public.forms (organization_id, form_type, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_forms_event_updated
  ON public.forms (event_id, updated_at DESC)
  WHERE event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.form_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id uuid NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answers_json jsonb NOT NULL CHECK (jsonb_typeof(answers_json) = 'object'),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_form_submissions_form_profile UNIQUE (form_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_form_submissions_form_submitted
  ON public.form_submissions (form_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_form_submissions_profile_submitted
  ON public.form_submissions (profile_id, submitted_at DESC);

-- Clean up any dangling submission_id values before adding the deferred spec-02 FK.
UPDATE public.org_memberships m
SET submission_id = NULL
WHERE m.submission_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.form_submissions s
    WHERE s.id = m.submission_id
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'org_memberships'
      AND c.conname = 'fk_org_memberships_submission_id'
  ) THEN
    ALTER TABLE public.org_memberships
      ADD CONSTRAINT fk_org_memberships_submission_id
      FOREIGN KEY (submission_id)
      REFERENCES public.form_submissions(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_org_memberships_submission_id
  ON public.org_memberships (submission_id)
  WHERE submission_id IS NOT NULL;

-- 2. Internal schema + pure server-side schema & answer validation helpers (mirrors shared/forms.ts 1:1).

CREATE SCHEMA IF NOT EXISTS myccs_internal;
REVOKE ALL ON SCHEMA myccs_internal FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA myccs_internal TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.validate_form_schema_json(jsonb);
DROP FUNCTION IF EXISTS public.normalize_form_schema_json(jsonb);

CREATE OR REPLACE FUNCTION myccs_internal.validate_form_schema_json(p_schema jsonb)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = myccs_internal, public
AS $$
DECLARE
  v_version_text text;
  v_version_num numeric;
  v_fields jsonb;
  v_field_count integer;
  v_field jsonb;
  v_field_id text;
  v_field_type text;
  v_fields_map jsonb := '{}'::jsonb;
  v_options jsonb;
  v_opt_count integer;
  v_distinct_opts integer;
  v_opt_elem jsonb;
  v_opt_text text;
  v_vis jsonb;
  v_vis_field_id text;
  v_equals jsonb;
  v_equals_text text;
  v_equals_num numeric;
  v_target jsonb;
  v_target_type text;
  v_idx integer;
BEGIN
  IF p_schema IS NULL OR jsonb_typeof(p_schema) <> 'object' THEN
    RAISE EXCEPTION 'schema_json must be a JSON object'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_schema) AS k(key_name)
    WHERE k.key_name NOT IN ('version', 'fields')
  ) THEN
    RAISE EXCEPTION 'schema_json contains unsupported top-level keys'
      USING ERRCODE = '23514';
  END IF;

  IF NOT (p_schema ? 'version') OR jsonb_typeof(p_schema -> 'version') <> 'number' THEN
    RAISE EXCEPTION 'schema_json.version must be integer 1'
      USING ERRCODE = '23514';
  END IF;

  v_version_text := p_schema ->> 'version';
  IF length(v_version_text) > 20 OR v_version_text !~ '\A-?[0-9]+(\.[0-9]+)?\Z' THEN
    RAISE EXCEPTION 'schema_json.version must be integer 1'
      USING ERRCODE = '23514';
  END IF;

  v_version_num := v_version_text::numeric;
  IF v_version_num <> trunc(v_version_num) OR v_version_num <> 1 THEN
    RAISE EXCEPTION 'schema_json.version must be 1'
      USING ERRCODE = '23514';
  END IF;

  IF NOT (p_schema ? 'fields') OR jsonb_typeof(p_schema -> 'fields') <> 'array' THEN
    RAISE EXCEPTION 'schema_json.fields must be an array'
      USING ERRCODE = '23514';
  END IF;

  v_fields := p_schema -> 'fields';
  v_field_count := jsonb_array_length(v_fields);
  IF v_field_count < 1 OR v_field_count > 40 THEN
    RAISE EXCEPTION 'schema_json.fields must contain between 1 and 40 fields'
      USING ERRCODE = '23514';
  END IF;

  -- Pass 1: validate individual fields, strict per-type keys, and collect fields by id.
  FOR v_idx IN 0..(v_field_count - 1) LOOP
    v_field := v_fields -> v_idx;
    IF v_field IS NULL OR jsonb_typeof(v_field) <> 'object' THEN
      RAISE EXCEPTION 'Each form field must be a JSON object'
        USING ERRCODE = '23514';
    END IF;

    IF NOT (v_field ? 'id') OR jsonb_typeof(v_field -> 'id') <> 'string' THEN
      RAISE EXCEPTION 'Form field id must be a string'
        USING ERRCODE = '23514';
    END IF;

    v_field_id := v_field ->> 'id';
    IF v_field_id !~ '\A[a-zA-Z][a-zA-Z0-9_-]{0,63}\Z' THEN
      RAISE EXCEPTION 'Invalid form field id: %', v_field_id
        USING ERRCODE = '23514';
    END IF;

    IF v_fields_map ? v_field_id THEN
      RAISE EXCEPTION 'Duplicate form field id: %', v_field_id
        USING ERRCODE = '23514';
    END IF;

    IF NOT (v_field ? 'type') OR jsonb_typeof(v_field -> 'type') <> 'string' THEN
      RAISE EXCEPTION 'Form field % must define a string type', v_field_id
        USING ERRCODE = '23514';
    END IF;

    v_field_type := v_field ->> 'type';
    IF v_field_type NOT IN ('short_text', 'single_choice', 'multi_choice', 'rating_1_5') THEN
      RAISE EXCEPTION 'Unsupported form field type: %', v_field_type
        USING ERRCODE = '23514';
    END IF;

    IF NOT (v_field ? 'label') OR jsonb_typeof(v_field -> 'label') <> 'string' THEN
      RAISE EXCEPTION 'Form field % label must be a string', v_field_id
        USING ERRCODE = '23514';
    END IF;

    IF length(btrim(v_field ->> 'label', E' \t\r\n\f\v')) < 1 OR length(btrim(v_field ->> 'label', E' \t\r\n\f\v')) > 200 THEN
      RAISE EXCEPTION 'Form field % label must be 1..200 trimmed characters', v_field_id
        USING ERRCODE = '23514';
    END IF;

    IF NOT (v_field ? 'required') OR jsonb_typeof(v_field -> 'required') <> 'boolean' THEN
      RAISE EXCEPTION 'Form field % required must be a boolean', v_field_id
        USING ERRCODE = '23514';
    END IF;

    IF v_field_type = 'short_text' THEN
      IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(v_field) AS k(key_name)
        WHERE k.key_name NOT IN ('id', 'type', 'label', 'required', 'visibleIf', 'placeholder')
      ) THEN
        RAISE EXCEPTION 'short_text field % contains unsupported keys', v_field_id
          USING ERRCODE = '23514';
      END IF;

      IF v_field ? 'placeholder' THEN
        IF jsonb_typeof(v_field -> 'placeholder') <> 'string'
           OR length(btrim(v_field ->> 'placeholder', E' \t\r\n\f\v')) > 120 THEN
          RAISE EXCEPTION 'short_text field % placeholder must be a string <= 120 chars', v_field_id
            USING ERRCODE = '23514';
        END IF;
      END IF;
    ELSIF v_field_type IN ('single_choice', 'multi_choice') THEN
      IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(v_field) AS k(key_name)
        WHERE k.key_name NOT IN ('id', 'type', 'label', 'required', 'visibleIf', 'options')
      ) THEN
        RAISE EXCEPTION '% field % contains unsupported keys', v_field_type, v_field_id
          USING ERRCODE = '23514';
      END IF;

      IF NOT (v_field ? 'options') OR jsonb_typeof(v_field -> 'options') <> 'array' THEN
        RAISE EXCEPTION 'Choice field % must define an options array', v_field_id
          USING ERRCODE = '23514';
      END IF;

      v_options := v_field -> 'options';
      v_opt_count := jsonb_array_length(v_options);
      IF v_opt_count < 2 OR v_opt_count > 20 THEN
        RAISE EXCEPTION 'Choice field % must have 2..20 options', v_field_id
          USING ERRCODE = '23514';
      END IF;

      FOR v_opt_elem IN SELECT elem FROM jsonb_array_elements(v_options) AS elem LOOP
        IF jsonb_typeof(v_opt_elem) <> 'string' THEN
          RAISE EXCEPTION 'Choice field % options must all be strings', v_field_id
            USING ERRCODE = '23514';
        END IF;

        v_opt_text := btrim(v_opt_elem #>> '{}', E' \t\r\n\f\v');
        IF length(v_opt_text) < 1 OR length(v_opt_text) > 120 THEN
          RAISE EXCEPTION 'Choice field % options must be 1..120 trimmed characters', v_field_id
            USING ERRCODE = '23514';
        END IF;
      END LOOP;

      SELECT count(DISTINCT btrim(opt_text, E' \t\r\n\f\v'))::integer
        INTO v_distinct_opts
      FROM jsonb_array_elements_text(v_options) AS opt(opt_text);

      IF v_distinct_opts <> v_opt_count THEN
        RAISE EXCEPTION 'Choice field % options must be unique', v_field_id
          USING ERRCODE = '23514';
      END IF;
    ELSE
      IF EXISTS (
        SELECT 1
        FROM jsonb_object_keys(v_field) AS k(key_name)
        WHERE k.key_name NOT IN ('id', 'type', 'label', 'required', 'visibleIf')
      ) THEN
        RAISE EXCEPTION 'rating_1_5 field % contains unsupported keys', v_field_id
          USING ERRCODE = '23514';
      END IF;
    END IF;

    IF v_field ? 'visibleIf' THEN
      v_vis := v_field -> 'visibleIf';
      IF jsonb_typeof(v_vis) <> 'object' THEN
        RAISE EXCEPTION 'Field % visibleIf must be an object', v_field_id
          USING ERRCODE = '23514';
      END IF;

      IF NOT (v_vis ? 'fieldId') OR NOT (v_vis ? 'equals') OR EXISTS (
        SELECT 1
        FROM jsonb_object_keys(v_vis) AS k(key_name)
        WHERE k.key_name NOT IN ('fieldId', 'equals')
      ) THEN
        RAISE EXCEPTION 'Field % visibleIf must contain exact keys (fieldId, equals)', v_field_id
          USING ERRCODE = '23514';
      END IF;

      IF jsonb_typeof(v_vis -> 'fieldId') <> 'string'
         OR (v_vis ->> 'fieldId') !~ '\A[a-zA-Z][a-zA-Z0-9_-]{0,63}\Z' THEN
        RAISE EXCEPTION 'Field % visibleIf.fieldId is invalid', v_field_id
          USING ERRCODE = '23514';
      END IF;

      v_equals := v_vis -> 'equals';
      IF jsonb_typeof(v_equals) = 'string' THEN
        v_equals_text := btrim(v_equals #>> '{}', E' \t\r\n\f\v');
        IF length(v_equals_text) < 1 OR length(v_equals_text) > 1000 THEN
          RAISE EXCEPTION 'Field % visibleIf.equals string must be 1..1000 trimmed chars', v_field_id
            USING ERRCODE = '23514';
        END IF;
      ELSIF jsonb_typeof(v_equals) = 'number' THEN
        v_equals_text := v_equals #>> '{}';
        IF length(v_equals_text) > 20 OR v_equals_text !~ '\A-?[0-9]+(\.[0-9]+)?\Z' THEN
          RAISE EXCEPTION 'Field % visibleIf.equals numeric value must be integer 1..5', v_field_id
            USING ERRCODE = '23514';
        END IF;
        v_equals_num := v_equals_text::numeric;
        IF v_equals_num <> trunc(v_equals_num) OR v_equals_num < 1 OR v_equals_num > 5 THEN
          RAISE EXCEPTION 'Field % visibleIf.equals numeric value must be integer 1..5', v_field_id
            USING ERRCODE = '23514';
        END IF;
      ELSE
        RAISE EXCEPTION 'Field % visibleIf.equals must be a string or integer 1..5', v_field_id
          USING ERRCODE = '23514';
      END IF;
    END IF;

    v_fields_map := v_fields_map || jsonb_build_object(v_field_id, v_field);
  END LOOP;

  -- Pass 2: enforce strict 1-level visibleIf cross-field integrity (no self/missing/chained/type mismatch).
  FOR v_idx IN 0..(v_field_count - 1) LOOP
    v_field := v_fields -> v_idx;
    CONTINUE WHEN NOT (v_field ? 'visibleIf');

    v_field_id := v_field ->> 'id';
    v_vis := v_field -> 'visibleIf';
    v_vis_field_id := v_vis ->> 'fieldId';
    v_equals := v_vis -> 'equals';

    IF v_vis_field_id = v_field_id THEN
      RAISE EXCEPTION 'Field % cannot reference itself in visibleIf', v_field_id
        USING ERRCODE = '23514';
    END IF;

    IF NOT (v_fields_map ? v_vis_field_id) THEN
      RAISE EXCEPTION 'Field % visibleIf.fieldId "%" does not exist in form', v_field_id, v_vis_field_id
        USING ERRCODE = '23514';
    END IF;

    v_target := v_fields_map -> v_vis_field_id;
    IF v_target ? 'visibleIf' THEN
      RAISE EXCEPTION 'Chained visibleIf rules are not allowed (target "%" has visibleIf)', v_vis_field_id
        USING ERRCODE = '23514';
    END IF;

    v_target_type := v_target ->> 'type';
    IF v_target_type IN ('single_choice', 'multi_choice') THEN
      IF jsonb_typeof(v_equals) <> 'string' OR NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(v_target -> 'options') AS opt(opt_text)
        WHERE btrim(opt.opt_text, E' \t\r\n\f\v') = btrim(v_equals #>> '{}', E' \t\r\n\f\v')
      ) THEN
        RAISE EXCEPTION 'Field % visibleIf.equals must match one of target "%" options', v_field_id, v_vis_field_id
          USING ERRCODE = '23514';
      END IF;
    ELSIF v_target_type = 'rating_1_5' THEN
      IF jsonb_typeof(v_equals) <> 'number' THEN
        RAISE EXCEPTION 'Field % visibleIf.equals must be integer 1..5 for rating target "%"', v_field_id, v_vis_field_id
          USING ERRCODE = '23514';
      END IF;
    ELSIF v_target_type = 'short_text' THEN
      IF jsonb_typeof(v_equals) <> 'string' OR length(btrim(v_equals #>> '{}', E' \t\r\n\f\v')) < 1 THEN
        RAISE EXCEPTION 'Field % visibleIf.equals must be a non-empty string for short_text target "%"', v_field_id, v_vis_field_id
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION myccs_internal.validate_form_schema_json(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION myccs_internal.validate_form_schema_json(jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION myccs_internal.normalize_form_schema_json(p_schema jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = myccs_internal, public
AS $$
  SELECT jsonb_build_object(
    'version', 1,
    'fields', COALESCE(
      (
        SELECT jsonb_agg(
          (
            jsonb_build_object(
              'id', f.val -> 'id',
              'type', f.val -> 'type',
              'label', to_jsonb(btrim(f.val ->> 'label', E' \t\r\n\f\v')),
              'required', f.val -> 'required'
            )
            || CASE
              WHEN f.val ->> 'type' = 'short_text' AND (f.val ? 'placeholder') THEN
                jsonb_build_object('placeholder', to_jsonb(btrim(f.val ->> 'placeholder', E' \t\r\n\f\v')))
              WHEN f.val ->> 'type' IN ('single_choice', 'multi_choice') THEN
                jsonb_build_object(
                  'options',
                  COALESCE(
                    (
                      SELECT jsonb_agg(to_jsonb(btrim(opt.val, E' \t\r\n\f\v')) ORDER BY opt.ord)
                      FROM jsonb_array_elements_text(f.val -> 'options') WITH ORDINALITY AS opt(val, ord)
                    ),
                    '[]'::jsonb
                  )
                )
              ELSE '{}'::jsonb
            END
            || CASE
              WHEN f.val ? 'visibleIf' THEN
                jsonb_build_object(
                  'visibleIf',
                  jsonb_build_object(
                    'fieldId', (f.val -> 'visibleIf') -> 'fieldId',
                    'equals', CASE
                      WHEN jsonb_typeof((f.val -> 'visibleIf') -> 'equals') = 'string' THEN
                        to_jsonb(btrim((f.val -> 'visibleIf') ->> 'equals', E' \t\r\n\f\v'))
                      ELSE
                        (f.val -> 'visibleIf') -> 'equals'
                    END
                  )
                )
              ELSE '{}'::jsonb
            END
          )
          ORDER BY f.ord
        )
        FROM jsonb_array_elements(p_schema -> 'fields') WITH ORDINALITY AS f(val, ord)
      ),
      '[]'::jsonb
    )
  );
$$;

REVOKE ALL ON FUNCTION myccs_internal.normalize_form_schema_json(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION myccs_internal.normalize_form_schema_json(jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION myccs_internal.org_has_membership_form(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_org_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.forms f
      WHERE f.organization_id = p_org_id
        AND f.form_type = 'membership'
    );
$$;

REVOKE ALL ON FUNCTION myccs_internal.org_has_membership_form(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION myccs_internal.org_has_membership_form(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_and_prune_form_answers(
  p_schema jsonb,
  p_raw_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, myccs_internal
AS $$
DECLARE
  v_fields jsonb;
  v_field_count integer;
  v_fields_map jsonb := '{}'::jsonb;
  v_validated jsonb := '{}'::jsonb;
  v_controllers jsonb := '{}'::jsonb;
  v_pruned jsonb := '{}'::jsonb;
  v_pass integer;
  v_idx integer;
  v_field jsonb;
  v_field_id text;
  v_field_type text;
  v_required boolean;
  v_has_key boolean;
  v_raw_val jsonb;
  v_trimmed text;
  v_str text;
  v_elem jsonb;
  v_elem_text text;
  v_dedup jsonb;
  v_num_text text;
  v_num numeric;
  v_answer_jsonb jsonb;
  v_has_answer boolean;
  v_vis jsonb;
  v_ctrl_id text;
  v_ctrl_field jsonb;
  v_ctrl_type text;
  v_ctrl_val jsonb;
  v_equals jsonb;
  v_is_visible boolean;
BEGIN
  PERFORM myccs_internal.validate_form_schema_json(p_schema);

  IF p_raw_answers IS NULL OR jsonb_typeof(p_raw_answers) <> 'object' THEN
    RAISE EXCEPTION 'Form answers must be a JSON object'
      USING ERRCODE = '22023';
  END IF;

  v_fields := p_schema -> 'fields';
  v_field_count := jsonb_array_length(v_fields);

  FOR v_idx IN 0..(v_field_count - 1) LOOP
    v_field := v_fields -> v_idx;
    v_fields_map := v_fields_map || jsonb_build_object(v_field ->> 'id', v_field);
  END LOOP;

  -- Pass 1: validate non-conditional controllers; Pass 2: evaluate 1-level visibleIf and validate visible dependents.
  FOR v_pass IN 1..2 LOOP
    FOR v_idx IN 0..(v_field_count - 1) LOOP
      v_field := v_fields -> v_idx;
      IF v_pass = 1 AND (v_field ? 'visibleIf') THEN
        CONTINUE;
      END IF;
      IF v_pass = 2 THEN
        CONTINUE WHEN NOT (v_field ? 'visibleIf');

        v_vis := v_field -> 'visibleIf';
        v_ctrl_id := v_vis ->> 'fieldId';
        v_ctrl_field := v_fields_map -> v_ctrl_id;
        v_equals := v_vis -> 'equals';
        v_is_visible := false;

        IF v_ctrl_field IS NOT NULL
           AND (v_ctrl_field ->> 'id') <> (v_field ->> 'id')
           AND NOT (v_ctrl_field ? 'visibleIf')
           AND (v_controllers ? v_ctrl_id) THEN
          v_ctrl_type := v_ctrl_field ->> 'type';
          v_ctrl_val := v_controllers -> v_ctrl_id;

          IF v_ctrl_type = 'short_text' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'string'
              AND jsonb_typeof(v_equals) = 'string'
              AND (v_ctrl_val #>> '{}') = btrim(v_equals #>> '{}', E' \t\r\n\f\v')
            );
          ELSIF v_ctrl_type = 'single_choice' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'string'
              AND jsonb_typeof(v_equals) = 'string'
              AND (v_ctrl_val #>> '{}') = btrim(v_equals #>> '{}', E' \t\r\n\f\v')
            );
          ELSIF v_ctrl_type = 'multi_choice' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'array'
              AND jsonb_typeof(v_equals) = 'string'
              AND EXISTS (
                SELECT 1
                FROM jsonb_array_elements_text(v_ctrl_val) AS e(val)
                WHERE e.val = btrim(v_equals #>> '{}', E' \t\r\n\f\v')
              )
            );
          ELSIF v_ctrl_type = 'rating_1_5' THEN
            v_is_visible := (
              jsonb_typeof(v_ctrl_val) = 'number'
              AND jsonb_typeof(v_equals) = 'number'
              AND (v_ctrl_val #>> '{}')::integer = ((v_equals #>> '{}')::numeric)::integer
            );
          END IF;
        END IF;

        CONTINUE WHEN NOT v_is_visible;
      END IF;

      v_field_id := v_field ->> 'id';
      v_field_type := v_field ->> 'type';
      v_required := (v_field ->> 'required')::boolean;
      v_has_key := p_raw_answers ? v_field_id;
      v_raw_val := p_raw_answers -> v_field_id;
      v_has_answer := false;
      v_answer_jsonb := NULL;

      IF v_field_type = 'short_text' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required answer for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'string' THEN
          RAISE EXCEPTION 'Answer for short_text field % must be a string', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_trimmed := btrim(v_raw_val #>> '{}', E' \t\r\n\f\v');
          IF length(v_trimmed) = 0 THEN
            IF v_required THEN
              RAISE EXCEPTION 'Missing required answer for field %', v_field_id
                USING ERRCODE = '22023';
            END IF;
          ELSIF length(v_trimmed) > 1000 THEN
            RAISE EXCEPTION 'Answer for short_text field % exceeds 1000 characters', v_field_id
              USING ERRCODE = '22023';
          ELSE
            v_has_answer := true;
            v_answer_jsonb := to_jsonb(v_trimmed);
          END IF;
        END IF;

      ELSIF v_field_type = 'single_choice' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required answer for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'string' THEN
          RAISE EXCEPTION 'Answer for single_choice field % must be a string', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_str := v_raw_val #>> '{}';
          IF length(btrim(v_str, E' \t\r\n\f\v')) = 0 THEN
            IF v_required THEN
              RAISE EXCEPTION 'Missing required answer for field %', v_field_id
                USING ERRCODE = '22023';
            END IF;
          ELSIF NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(v_field -> 'options') AS opt(opt_text)
            WHERE btrim(opt.opt_text, E' \t\r\n\f\v') = v_str
          ) THEN
            RAISE EXCEPTION 'Invalid option selected for field %', v_field_id
              USING ERRCODE = '22023';
          ELSE
            v_has_answer := true;
            v_answer_jsonb := to_jsonb(v_str);
          END IF;
        END IF;

      ELSIF v_field_type = 'multi_choice' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required answer for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'array' THEN
          RAISE EXCEPTION 'Answer for multi_choice field % must be an array', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_dedup := '[]'::jsonb;
          FOR v_elem IN SELECT elem FROM jsonb_array_elements(v_raw_val) AS elem LOOP
            IF jsonb_typeof(v_elem) <> 'string' THEN
              RAISE EXCEPTION 'Selected multi_choice values for field % must be strings', v_field_id
                USING ERRCODE = '22023';
            END IF;
            v_elem_text := v_elem #>> '{}';
            IF NOT EXISTS (
              SELECT 1
              FROM jsonb_array_elements_text(v_field -> 'options') AS opt(opt_text)
              WHERE btrim(opt.opt_text, E' \t\r\n\f\v') = v_elem_text
            ) THEN
              RAISE EXCEPTION 'Invalid option "%" for multi_choice field %', v_elem_text, v_field_id
                USING ERRCODE = '22023';
            END IF;
            IF NOT EXISTS (
              SELECT 1
              FROM jsonb_array_elements_text(v_dedup) AS seen(val)
              WHERE seen.val = v_elem_text
            ) THEN
              v_dedup := v_dedup || jsonb_build_array(v_elem_text);
            END IF;
          END LOOP;

          IF jsonb_array_length(v_dedup) = 0 THEN
            IF v_required THEN
              RAISE EXCEPTION 'Missing required selection for field %', v_field_id
                USING ERRCODE = '22023';
            END IF;
          ELSE
            v_has_answer := true;
            v_answer_jsonb := v_dedup;
          END IF;
        END IF;

      ELSIF v_field_type = 'rating_1_5' THEN
        IF NOT v_has_key OR jsonb_typeof(v_raw_val) = 'null' THEN
          IF v_required THEN
            RAISE EXCEPTION 'Missing required rating for field %', v_field_id
              USING ERRCODE = '22023';
          END IF;
        ELSIF jsonb_typeof(v_raw_val) <> 'number' THEN
          RAISE EXCEPTION 'Rating for field % must be an integer from 1 to 5', v_field_id
            USING ERRCODE = '22023';
        ELSE
          v_num_text := v_raw_val #>> '{}';
          IF length(v_num_text) > 20 OR v_num_text !~ '\A-?[0-9]+(\.[0-9]+)?\Z' THEN
            RAISE EXCEPTION 'Rating for field % must be an integer from 1 to 5', v_field_id
              USING ERRCODE = '22023';
          END IF;
          v_num := v_num_text::numeric;
          IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 5 THEN
            RAISE EXCEPTION 'Rating for field % must be an integer from 1 to 5', v_field_id
              USING ERRCODE = '22023';
          END IF;
          v_has_answer := true;
          v_answer_jsonb := to_jsonb(v_num::integer);
        END IF;
      END IF;

      IF v_has_answer THEN
        v_validated := v_validated || jsonb_build_object(v_field_id, v_answer_jsonb);
        IF v_pass = 1 THEN
          v_controllers := v_controllers || jsonb_build_object(v_field_id, v_answer_jsonb);
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  FOR v_idx IN 0..(v_field_count - 1) LOOP
    v_field_id := (v_fields -> v_idx) ->> 'id';
    IF v_validated ? v_field_id THEN
      v_pruned := v_pruned || jsonb_build_object(v_field_id, v_validated -> v_field_id);
    END IF;
  END LOOP;

  RETURN v_pruned;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_and_prune_form_answers(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- 3. SECURITY INVOKER timestamp, schema/scope, and submission FK guard triggers.

CREATE OR REPLACE FUNCTION public.set_forms_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_forms_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_forms_a_set_updated_at ON public.forms;
CREATE TRIGGER trg_forms_a_set_updated_at
BEFORE INSERT OR UPDATE ON public.forms
FOR EACH ROW
EXECUTE FUNCTION public.set_forms_updated_at();

CREATE OR REPLACE FUNCTION public.guard_forms_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, myccs_internal
AS $$
DECLARE
  v_event_org_id uuid;
  v_event_deleted_at timestamptz;
BEGIN
  PERFORM myccs_internal.validate_form_schema_json(NEW.schema_json);
  IF NEW.title IS NOT NULL THEN
    NEW.title := btrim(NEW.title, E' \t\r\n\f\v');
    IF length(NEW.title) < 1 OR length(NEW.title) > 200 THEN
      RAISE EXCEPTION 'Form title must be 1..200 trimmed characters'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  NEW.schema_json := myccs_internal.normalize_form_schema_json(NEW.schema_json);

  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = NEW.organization_id
        AND o.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Target organization not found or soft-deleted'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.form_type = 'post_event' THEN
      SELECT e.organization_id, e.deleted_at
        INTO v_event_org_id, v_event_deleted_at
      FROM public.events e
      WHERE e.id = NEW.event_id;

      IF NOT FOUND OR v_event_deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Target event not found or soft-deleted'
          USING ERRCODE = '23514';
      END IF;

      IF v_event_org_id IS DISTINCT FROM NEW.organization_id THEN
        RAISE EXCEPTION 'Post-event form organization_id must match event organization_id'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    IF current_user = 'authenticated'
       AND NOT public.is_admin()
       AND NOT public.is_org_officer(NEW.organization_id) THEN
      RAISE EXCEPTION 'Only Department Admins or approved host organization officers may create forms'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF current_user = 'authenticated' THEN
      IF NEW.id IS DISTINCT FROM OLD.id
         OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
         OR NEW.event_id IS DISTINCT FROM OLD.event_id
         OR NEW.form_type IS DISTINCT FROM OLD.form_type
         OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Cannot modify immutable form columns'
          USING ERRCODE = '42501';
      END IF;

      IF NOT public.is_admin()
         AND NOT public.is_org_officer(OLD.organization_id) THEN
        RAISE EXCEPTION 'Only Department Admins or approved host organization officers may update forms'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF NEW.schema_json IS DISTINCT FROM OLD.schema_json
       AND EXISTS (
         SELECT 1
         FROM public.form_submissions s
         WHERE s.form_id = OLD.id
       ) THEN
      RAISE EXCEPTION 'Cannot modify form questions after responses have been submitted; deactivate this form and create a new one instead'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_forms_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_forms_b_guard_mutation ON public.forms;
CREATE TRIGGER trg_forms_b_guard_mutation
BEFORE INSERT OR UPDATE ON public.forms
FOR EACH ROW
EXECUTE FUNCTION public.guard_forms_mutation();

CREATE OR REPLACE FUNCTION public.guard_org_memberships_submission_fk()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, myccs_internal
AS $$
BEGIN
  IF NEW.submission_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.submission_id IS DISTINCT FROM OLD.submission_id) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.form_submissions s
      JOIN public.forms f
        ON f.id = s.form_id
      WHERE s.id = NEW.submission_id
        AND s.profile_id = NEW.profile_id
        AND f.form_type = 'membership'
        AND f.organization_id = NEW.organization_id
        AND (
          TG_OP <> 'INSERT'
          OR current_user <> 'authenticated'
          OR public.is_admin()
          OR f.is_active = true
        )
    ) THEN
      RAISE EXCEPTION 'Invalid or unauthorized membership form submission reference'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF current_user = 'authenticated' AND NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' AND NEW.submission_id IS NULL THEN
      IF myccs_internal.org_has_membership_form(NEW.organization_id) THEN
        RAISE EXCEPTION 'This organization requires completing its membership application form while intake is open'
          USING ERRCODE = '42501';
      END IF;
    ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status <> 'pending'
         OR OLD.submission_id IS NOT NULL
         OR myccs_internal.org_has_membership_form(OLD.organization_id) THEN
        RAISE EXCEPTION 'Membership status changes must use review_org_membership_application'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_org_memberships_submission_fk() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_org_memberships_guard_submission_fk ON public.org_memberships;
CREATE TRIGGER trg_org_memberships_guard_submission_fk
BEFORE INSERT OR UPDATE ON public.org_memberships
FOR EACH ROW
EXECUTE FUNCTION public.guard_org_memberships_submission_fk();

-- 4. Mandatory Row Level Security, FORCE RLS, and explicit GRANT statements.

ALTER TABLE public.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forms FORCE ROW LEVEL SECURITY;

ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_submissions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.forms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.form_submissions FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.forms TO authenticated;
GRANT SELECT ON TABLE public.form_submissions TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.forms TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.form_submissions TO service_role;

-- 4a. forms RLS policies.

DROP POLICY IF EXISTS forms_select_authenticated ON public.forms;
CREATE POLICY forms_select_authenticated
  ON public.forms
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.is_org_officer(organization_id)
    OR (
      public.is_active_profile()
      AND is_active = true
      AND EXISTS (
        SELECT 1
        FROM public.organizations o
        WHERE o.id = organization_id
          AND o.deleted_at IS NULL
      )
      AND (
        form_type = 'membership'
        OR (
          form_type = 'post_event'
          AND event_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.events e
            WHERE e.id = event_id
              AND e.deleted_at IS NULL
              AND e.status IN ('published', 'ongoing', 'completed')
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS forms_insert_officer_or_admin ON public.forms;
CREATE POLICY forms_insert_officer_or_admin
  ON public.forms
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = organization_id
        AND o.deleted_at IS NULL
    )
    AND (
      public.is_admin()
      OR public.is_org_officer(organization_id)
    )
  );

DROP POLICY IF EXISTS forms_update_officer_or_admin ON public.forms;
CREATE POLICY forms_update_officer_or_admin
  ON public.forms
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = organization_id
        AND o.deleted_at IS NULL
    )
    AND (
      public.is_admin()
      OR public.is_org_officer(organization_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = organization_id
        AND o.deleted_at IS NULL
    )
    AND (
      public.is_admin()
      OR public.is_org_officer(organization_id)
    )
  );

-- 4b. form_submissions RLS policies (SELECT only for authenticated; writes are RPC-owned).

DROP POLICY IF EXISTS form_submissions_select_authenticated ON public.form_submissions;
CREATE POLICY form_submissions_select_authenticated
  ON public.form_submissions
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_active_profile()
      AND (
        profile_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.forms f
          WHERE f.id = form_id
            AND public.is_org_officer(f.organization_id)
        )
      )
    )
  );

-- 5. SECURITY DEFINER RPCs.

DROP FUNCTION IF EXISTS public.submit_org_membership_application(uuid, uuid, jsonb);

CREATE OR REPLACE FUNCTION public.submit_org_membership_application(
  p_organization_id uuid,
  p_form_id uuid DEFAULT NULL,
  p_answers_json jsonb DEFAULT '{}'::jsonb,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org public.organizations%ROWTYPE;
  v_existing_membership public.org_memberships%ROWTYPE;
  v_active_form public.forms%ROWTYPE;
  v_pruned_answers jsonb;
  v_submission_row public.form_submissions%ROWTYPE;
  v_submission_id uuid := NULL;
  v_membership_row public.org_memberships%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  IF p_organization_id IS NULL THEN
    RAISE EXCEPTION 'Organization ID is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT o.*
    INTO v_org
  FROM public.organizations o
  WHERE o.id = p_organization_id
    AND o.deleted_at IS NULL
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_answers_json IS NULL OR jsonb_typeof(p_answers_json) <> 'object' THEN
    RAISE EXCEPTION 'Application answers must be a JSON object'
      USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent applications for the same (profile_id, organization_id), including first-time inserts.
  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text), hashtext(p_organization_id::text));

  SELECT m.*
    INTO v_existing_membership
  FROM public.org_memberships m
  WHERE m.profile_id = v_uid
    AND m.organization_id = p_organization_id
  FOR UPDATE;

  IF FOUND AND v_existing_membership.status IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'Membership application already exists or user is already an approved member'
      USING ERRCODE = '23505';
  END IF;

  SELECT f.*
    INTO v_active_form
  FROM public.forms f
  WHERE f.organization_id = p_organization_id
    AND f.form_type = 'membership'
    AND f.is_active = true
  FOR SHARE;

  IF v_active_form.id IS NOT NULL THEN
    IF p_form_id IS NULL OR p_form_id IS DISTINCT FROM v_active_form.id THEN
      RAISE EXCEPTION 'An active membership form must be completed for this organization; reload the form and try again'
        USING ERRCODE = '22023';
    END IF;

    IF p_expected_updated_at IS NOT NULL
       AND v_active_form.updated_at IS DISTINCT FROM p_expected_updated_at THEN
      RAISE EXCEPTION 'Membership form has changed since it was loaded; reload the form and try again'
        USING ERRCODE = '22023';
    END IF;

    v_pruned_answers := public.validate_and_prune_form_answers(
      v_active_form.schema_json,
      p_answers_json
    );

    INSERT INTO public.form_submissions (form_id, profile_id, answers_json)
    VALUES (v_active_form.id, v_uid, v_pruned_answers)
    ON CONFLICT (form_id, profile_id) DO UPDATE
    SET answers_json = EXCLUDED.answers_json,
        submitted_at = now()
    RETURNING * INTO v_submission_row;

    v_submission_id := v_submission_row.id;
  ELSE
    IF EXISTS (
      SELECT 1
      FROM public.forms f
      WHERE f.organization_id = p_organization_id
        AND f.form_type = 'membership'
    ) THEN
      RAISE EXCEPTION 'Membership applications are currently paused for this organization'
        USING ERRCODE = '42501';
    END IF;

    IF p_form_id IS NOT NULL THEN
      RAISE EXCEPTION 'No active membership form exists for this organization'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_existing_membership.id IS NOT NULL THEN
    UPDATE public.org_memberships
    SET role = 'member',
        status = 'pending',
        submission_id = v_submission_id,
        created_at = now()
    WHERE id = v_existing_membership.id
    RETURNING * INTO v_membership_row;
  ELSE
    INSERT INTO public.org_memberships (profile_id, organization_id, role, status, submission_id)
    VALUES (v_uid, p_organization_id, 'member', 'pending', v_submission_id)
    RETURNING * INTO v_membership_row;
  END IF;

  RETURN jsonb_build_object(
    'membership', jsonb_build_object(
      'id', v_membership_row.id,
      'profile_id', v_membership_row.profile_id,
      'organization_id', v_membership_row.organization_id,
      'role', v_membership_row.role,
      'status', v_membership_row.status,
      'submission_id', v_membership_row.submission_id,
      'created_at', v_membership_row.created_at
    ),
    'submission', CASE
      WHEN v_submission_row.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', v_submission_row.id,
        'form_id', v_submission_row.form_id,
        'profile_id', v_submission_row.profile_id,
        'answers_json', v_submission_row.answers_json,
        'submitted_at', v_submission_row.submitted_at
      )
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_org_membership_application(uuid, uuid, jsonb, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_org_membership_application(uuid, uuid, jsonb, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_org_membership_applications(
  p_organization_id uuid,
  p_status text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_applications jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  -- Check RBAC before probing organization existence so non-officers cannot enumerate org IDs.
  IF NOT (public.is_admin() OR public.is_org_officer(p_organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may list membership applications'
      USING ERRCODE = '42501';
  END IF;

  IF p_organization_id IS NULL THEN
    RAISE EXCEPTION 'Organization ID is required'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_organization_id
      AND o.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Organization not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid membership status filter: %', p_status
      USING ERRCODE = '22023';
  END IF;

  WITH version_keys AS MATERIALIZED (
    SELECT
      kv.key_version,
      public.get_pii_encryption_key_for_version(kv.key_version) AS pii_key
    FROM (
      SELECT DISTINCT p.key_version
      FROM public.org_memberships m
      JOIN public.profiles p ON p.id = m.profile_id
      WHERE m.organization_id = p_organization_id
        AND m.role = 'member'
        AND p.deleted_at IS NULL
        AND (p_status IS NULL OR m.status = p_status)
    ) kv
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'membershipId', m.id,
        'organizationId', m.organization_id,
        'profileId', m.profile_id,
        'displayName', btrim(extensions.pgp_sym_decrypt(p.full_name_enc, vk.pii_key), E' \t\r\n\f\v'),
        'role', m.role,
        'status', m.status,
        'submissionId', s.id,
        'answersJson', s.answers_json,
        'submittedAt', s.submitted_at,
        'createdAt', m.created_at
      )
      ORDER BY (m.status = 'pending') DESC, COALESCE(s.submitted_at, m.created_at) DESC, m.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_applications
  FROM public.org_memberships m
  JOIN public.profiles p
    ON p.id = m.profile_id
   AND p.deleted_at IS NULL
  JOIN version_keys vk
    ON vk.key_version IS NOT DISTINCT FROM p.key_version
  LEFT JOIN public.form_submissions s
    ON s.id = m.submission_id
  WHERE m.organization_id = p_organization_id
    AND m.role = 'member'
    AND (p_status IS NULL OR m.status = p_status);

  RETURN v_applications;
END;
$$;

REVOKE ALL ON FUNCTION public.list_org_membership_applications(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_org_membership_applications(uuid, text) TO authenticated;

DROP FUNCTION IF EXISTS public.review_org_membership_application(uuid, text);

CREATE OR REPLACE FUNCTION public.review_org_membership_application(
  p_membership_id uuid,
  p_status text,
  p_expected_created_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_membership record;
  v_updated_membership public.org_memberships%ROWTYPE;
  v_notification_title text;
  v_notification_body text;
  v_notification_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  SELECT m.*, o.name AS organization_name
    INTO v_membership
  FROM public.org_memberships m
  JOIN public.organizations o
    ON o.id = m.organization_id
   AND o.deleted_at IS NULL
  JOIN public.profiles p
    ON p.id = m.profile_id
   AND p.deleted_at IS NULL
  WHERE m.id = p_membership_id
  FOR UPDATE OF m;

  IF NOT FOUND THEN
    IF NOT public.is_admin() AND NOT EXISTS (
      SELECT 1
      FROM public.org_memberships om
      JOIN public.organizations o ON o.id = om.organization_id
      WHERE om.profile_id = v_uid
        AND om.role = 'officer'
        AND om.status = 'approved'
        AND o.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Only Department Admins or approved organization officers may review membership applications'
        USING ERRCODE = '42501';
    END IF;

    RAISE EXCEPTION 'Membership application not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_membership.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may review membership applications'
      USING ERRCODE = '42501';
  END IF;

  IF v_membership.role <> 'member' THEN
    RAISE EXCEPTION 'Only member applications can be reviewed'
      USING ERRCODE = '42501';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Review decision must be approved or rejected'
      USING ERRCODE = '22023';
  END IF;

  IF v_membership.status <> 'pending' THEN
    RAISE EXCEPTION 'Membership application is no longer pending (current status: %)', v_membership.status
      USING ERRCODE = '23514';
  END IF;

  IF p_expected_created_at IS NOT NULL
     AND v_membership.created_at IS DISTINCT FROM p_expected_created_at THEN
    RAISE EXCEPTION 'Membership application was updated; reload and review the latest submission'
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.org_memberships
  SET status = p_status
  WHERE id = v_membership.id
    AND status = 'pending'
  RETURNING * INTO v_updated_membership;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership application is no longer pending'
      USING ERRCODE = '23514';
  END IF;

  IF p_status = 'approved' THEN
    v_notification_title := 'Organization Application Approved';
    v_notification_body := 'Your membership application for ' || v_membership.organization_name || ' has been approved.';
  ELSE
    v_notification_title := 'Organization Application Update';
    v_notification_body := 'Your membership application for ' || v_membership.organization_name || ' was not approved.';
  END IF;

  INSERT INTO public.notifications (profile_id, type, title, body, deep_link)
  VALUES (
    v_membership.profile_id,
    'org_application',
    v_notification_title,
    v_notification_body,
    'myccs://orgs/' || v_membership.organization_id::text
  )
  RETURNING id INTO v_notification_id;

  RETURN jsonb_build_object(
    'membership', jsonb_build_object(
      'id', v_updated_membership.id,
      'profile_id', v_updated_membership.profile_id,
      'organization_id', v_updated_membership.organization_id,
      'role', v_updated_membership.role,
      'status', v_updated_membership.status,
      'submission_id', v_updated_membership.submission_id,
      'created_at', v_updated_membership.created_at
    ),
    'notificationId', v_notification_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.review_org_membership_application(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_org_membership_application(uuid, text, timestamptz) TO authenticated;

DROP FUNCTION IF EXISTS public.submit_post_event_evaluation(uuid, jsonb);
DROP FUNCTION IF EXISTS public.submit_post_event_evaluation(uuid, jsonb, uuid);

CREATE OR REPLACE FUNCTION public.submit_post_event_evaluation(
  p_event_id uuid,
  p_answers_json jsonb,
  p_form_id uuid DEFAULT NULL,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_form public.forms%ROWTYPE;
  v_eligible boolean := false;
  v_pruned_answers jsonb;
  v_submission_row public.form_submissions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'Event ID is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT e.*
    INTO v_event
  FROM public.events e
  JOIN public.organizations o
    ON o.id = e.organization_id
   AND o.deleted_at IS NULL
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL
  FOR SHARE OF e;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT f.*
    INTO v_form
  FROM public.forms f
  WHERE f.event_id = p_event_id
    AND f.form_type = 'post_event'
    AND f.is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active post-event evaluation form found for this event'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event.status IN ('published', 'ongoing', 'completed') THEN
    IF v_event.modality = 'onsite' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.attendance_records ar
        WHERE ar.event_id = p_event_id
          AND ar.student_profile_id = v_uid
          AND ar.status IN ('present', 'late')
      ) INTO v_eligible;
    ELSIF v_event.modality = 'online' THEN
      SELECT (
        v_event.status IN ('ongoing', 'completed')
        OR (v_event.status = 'published' AND now() >= v_event.starts_at)
      ) AND EXISTS (
        SELECT 1
        FROM public.event_registrations er
        WHERE er.event_id = p_event_id
          AND er.profile_id = v_uid
      ) INTO v_eligible;
    END IF;
  END IF;

  IF NOT v_eligible THEN
    RAISE EXCEPTION 'Verified event attendance or started online registration is required before evaluating this event'
      USING ERRCODE = '42501';
  END IF;

  IF p_form_id IS NOT NULL AND p_form_id IS DISTINCT FROM v_form.id THEN
    RAISE EXCEPTION 'Provided form_id does not match the event active evaluation form; reload the form and try again'
      USING ERRCODE = '22023';
  END IF;

  IF p_expected_updated_at IS NOT NULL
     AND v_form.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Event evaluation form has changed since it was loaded; reload the form and try again'
      USING ERRCODE = '22023';
  END IF;

  v_pruned_answers := public.validate_and_prune_form_answers(
    v_form.schema_json,
    p_answers_json
  );

  INSERT INTO public.form_submissions (form_id, profile_id, answers_json)
  VALUES (v_form.id, v_uid, v_pruned_answers)
  RETURNING * INTO v_submission_row;

  RETURN jsonb_build_object(
    'id', v_submission_row.id,
    'form_id', v_submission_row.form_id,
    'profile_id', v_submission_row.profile_id,
    'answers_json', v_submission_row.answers_json,
    'submitted_at', v_submission_row.submitted_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_post_event_evaluation(uuid, jsonb, uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_post_event_evaluation(uuid, jsonb, uuid, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_event_evaluation_metrics(
  p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_form public.forms%ROWTYPE;
  v_total_responses integer := 0;
  v_fields_metrics jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_active_profile() THEN
    RAISE EXCEPTION 'Active authenticated profile required'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.*
    INTO v_event
  FROM public.events e
  JOIN public.organizations o
    ON o.id = e.organization_id
   AND o.deleted_at IS NULL
  WHERE e.id = p_event_id
    AND e.deleted_at IS NULL;

  IF NOT FOUND THEN
    IF NOT public.is_admin() AND NOT EXISTS (
      SELECT 1
      FROM public.org_memberships m
      JOIN public.organizations o ON o.id = m.organization_id
      WHERE m.profile_id = v_uid
        AND m.role = 'officer'
        AND m.status = 'approved'
        AND o.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Only Department Admins or approved host organization officers may view event evaluation metrics'
        USING ERRCODE = '42501';
    END IF;

    RAISE EXCEPTION 'Event not found or soft-deleted'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (public.is_admin() OR public.is_org_officer(v_event.organization_id)) THEN
    RAISE EXCEPTION 'Only Department Admins or approved host organization officers may view event evaluation metrics'
      USING ERRCODE = '42501';
  END IF;

  WITH selected_form AS MATERIALIZED (
    SELECT
      f.id,
      btrim(f.title, E' \t\r\n\f\v') AS title,
      f.is_active,
      f.schema_json
    FROM public.forms f
    WHERE f.event_id = p_event_id
      AND f.form_type = 'post_event'
    ORDER BY f.is_active DESC, f.updated_at DESC, f.created_at DESC
    LIMIT 1
  ),
  form_fields AS (
    SELECT
      f.ordinality::integer AS field_ord,
      f.val ->> 'id' AS field_id,
      f.val ->> 'type' AS field_type,
      btrim(f.val ->> 'label', E' \t\r\n\f\v') AS field_label,
      f.val -> 'options' AS field_options
    FROM selected_form sf
    CROSS JOIN LATERAL jsonb_array_elements(sf.schema_json -> 'fields') WITH ORDINALITY AS f(val, ordinality)
  ),
  submissions AS MATERIALIZED (
    SELECT s.id, s.answers_json, s.submitted_at
    FROM selected_form sf
    JOIN public.form_submissions s ON s.form_id = sf.id
  ),
  rating_answers AS (
    SELECT
      ff.field_id,
      s.id AS submission_id,
      ((s.answers_json ->> ff.field_id)::numeric)::integer AS rating_val
    FROM form_fields ff
    JOIN submissions s ON s.answers_json ? ff.field_id
    WHERE ff.field_type = 'rating_1_5'
      AND jsonb_typeof(s.answers_json -> ff.field_id) = 'number'
      AND (s.answers_json ->> ff.field_id) ~ '\A[1-5](\.0+)?\Z'
  ),
  rating_stats AS (
    SELECT
      ra.field_id,
      count(*)::integer AS answered_count,
      round(avg(ra.rating_val)::numeric, 2)::double precision AS avg_rating
    FROM rating_answers ra
    GROUP BY ra.field_id
  ),
  rating_buckets AS (
    SELECT
      ff.field_id,
      g.rating,
      count(ra.submission_id)::integer AS bucket_count,
      COALESCE(rs.answered_count, 0) AS answered_count
    FROM form_fields ff
    CROSS JOIN generate_series(1, 5) AS g(rating)
    LEFT JOIN rating_stats rs ON rs.field_id = ff.field_id
    LEFT JOIN rating_answers ra
      ON ra.field_id = ff.field_id
     AND ra.rating_val = g.rating
    WHERE ff.field_type = 'rating_1_5'
    GROUP BY ff.field_id, g.rating, rs.answered_count
  ),
  rating_distributions AS (
    SELECT
      rb.field_id,
      jsonb_agg(
        jsonb_build_object(
          'rating', rb.rating,
          'count', rb.bucket_count,
          'percentage', CASE
            WHEN rb.answered_count = 0 THEN 0::double precision
            ELSE round((rb.bucket_count::numeric * 100.0) / rb.answered_count, 1)::double precision
          END
        )
        ORDER BY rb.rating ASC
      ) AS distribution
    FROM rating_buckets rb
    GROUP BY rb.field_id
  ),
  choice_options AS (
    SELECT
      ff.field_id,
      ff.field_type,
      opt.ordinality::integer AS opt_ord,
      btrim(opt.val, E' \t\r\n\f\v') AS option_label
    FROM form_fields ff
    CROSS JOIN LATERAL jsonb_array_elements_text(ff.field_options) WITH ORDINALITY AS opt(val, ordinality)
    WHERE ff.field_type IN ('single_choice', 'multi_choice')
  ),
  choice_hits AS (
    SELECT
      co.field_id,
      s.id AS submission_id,
      co.opt_ord
    FROM choice_options co
    JOIN submissions s ON s.answers_json ? co.field_id
    WHERE (
      co.field_type = 'single_choice'
      AND jsonb_typeof(s.answers_json -> co.field_id) = 'string'
      AND (s.answers_json ->> co.field_id) = co.option_label
    ) OR (
      co.field_type = 'multi_choice'
      AND jsonb_typeof(s.answers_json -> co.field_id) = 'array'
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(s.answers_json -> co.field_id) AS elem
        WHERE jsonb_typeof(elem) = 'string'
          AND (elem #>> '{}') = co.option_label
      )
    )
  ),
  choice_answered AS (
    SELECT
      ch.field_id,
      count(DISTINCT ch.submission_id)::integer AS answered_count
    FROM choice_hits ch
    GROUP BY ch.field_id
  ),
  choice_bucket_counts AS (
    SELECT
      co.field_id,
      co.opt_ord,
      co.option_label,
      count(ch.submission_id)::integer AS opt_count,
      COALESCE(ca.answered_count, 0) AS answered_count
    FROM choice_options co
    LEFT JOIN choice_answered ca ON ca.field_id = co.field_id
    LEFT JOIN choice_hits ch
      ON ch.field_id = co.field_id
     AND ch.opt_ord = co.opt_ord
    GROUP BY co.field_id, co.opt_ord, co.option_label, ca.answered_count
  ),
  choice_options_agg AS (
    SELECT
      cbc.field_id,
      jsonb_agg(
        jsonb_build_object(
          'option', cbc.option_label,
          'count', cbc.opt_count,
          'percentage', CASE
            WHEN cbc.answered_count = 0 THEN 0::double precision
            ELSE round((cbc.opt_count::numeric * 100.0) / cbc.answered_count, 1)::double precision
          END
        )
        ORDER BY cbc.opt_ord ASC
      ) AS options_json
    FROM choice_bucket_counts cbc
    GROUP BY cbc.field_id
  ),
  text_answers AS (
    SELECT
      ff.field_id,
      btrim(s.answers_json ->> ff.field_id, E' \t\r\n\f\v') AS text_val,
      row_number() OVER (
        PARTITION BY ff.field_id
        ORDER BY s.submitted_at DESC, s.id DESC
      ) AS rn,
      count(*) OVER (PARTITION BY ff.field_id)::integer AS total_text_count
    FROM form_fields ff
    JOIN submissions s ON s.answers_json ? ff.field_id
    WHERE ff.field_type = 'short_text'
      AND jsonb_typeof(s.answers_json -> ff.field_id) = 'string'
      AND length(btrim(s.answers_json ->> ff.field_id, E' \t\r\n\f\v')) > 0
  ),
  text_stats AS (
    SELECT
      ta.field_id,
      max(ta.total_text_count)::integer AS total_text_count,
      COALESCE(jsonb_agg(ta.text_val ORDER BY ta.rn ASC) FILTER (WHERE ta.rn <= 200), '[]'::jsonb) AS responses
    FROM text_answers ta
    GROUP BY ta.field_id
  ),
  field_metrics AS (
    SELECT COALESCE(
      jsonb_agg(
        CASE ff.field_type
          WHEN 'rating_1_5' THEN jsonb_build_object(
            'fieldId', ff.field_id,
            'label', ff.field_label,
            'type', ff.field_type,
            'answeredCount', COALESCE(rs.answered_count, 0),
            'averageRating', rs.avg_rating,
            'distribution', rd.distribution
          )
          WHEN 'single_choice' THEN jsonb_build_object(
            'fieldId', ff.field_id,
            'label', ff.field_label,
            'type', ff.field_type,
            'answeredCount', COALESCE(ca.answered_count, 0),
            'options', coa.options_json
          )
          WHEN 'multi_choice' THEN jsonb_build_object(
            'fieldId', ff.field_id,
            'label', ff.field_label,
            'type', ff.field_type,
            'answeredCount', COALESCE(ca.answered_count, 0),
            'options', coa.options_json
          )
          WHEN 'short_text' THEN jsonb_build_object(
            'fieldId', ff.field_id,
            'label', ff.field_label,
            'type', ff.field_type,
            'answeredCount', COALESCE(ts.total_text_count, 0),
            'totalTextCount', COALESCE(ts.total_text_count, 0),
            'responses', COALESCE(ts.responses, '[]'::jsonb)
          )
        END
        ORDER BY ff.field_ord ASC
      ),
      '[]'::jsonb
    ) AS fields
    FROM form_fields ff
    LEFT JOIN rating_stats rs ON rs.field_id = ff.field_id
    LEFT JOIN rating_distributions rd ON rd.field_id = ff.field_id
    LEFT JOIN choice_answered ca ON ca.field_id = ff.field_id
    LEFT JOIN choice_options_agg coa ON coa.field_id = ff.field_id
    LEFT JOIN text_stats ts ON ts.field_id = ff.field_id
  )
  SELECT
    sf.id,
    sf.title,
    sf.is_active,
    (SELECT count(*)::integer FROM submissions),
    fm.fields
    INTO v_form.id, v_form.title, v_form.is_active, v_total_responses, v_fields_metrics
  FROM selected_form sf
  CROSS JOIN field_metrics fm;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'eventId', p_event_id,
      'formId', NULL,
      'formTitle', NULL,
      'isActive', NULL,
      'totalResponses', 0,
      'fields', '[]'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'eventId', p_event_id,
    'formId', v_form.id,
    'formTitle', v_form.title,
    'isActive', v_form.is_active,
    'totalResponses', v_total_responses,
    'fields', v_fields_metrics
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_event_evaluation_metrics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_event_evaluation_metrics(uuid) TO authenticated;
