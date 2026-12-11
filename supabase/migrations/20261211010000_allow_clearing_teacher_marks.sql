-- Allow teachers to clear a previously recorded CA mark.
-- A JSON null score means "not recorded"; only non-null scores need range validation.

CREATE OR REPLACE FUNCTION public.teacher_push_entity(
  p_id uuid,
  p_table_name text,
  p_record_id text,
  p_operation text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claims record;
  v_payload jsonb;
  v_class_id text;
  v_subject_id text;
  v_session_id text;
  v_student_id text;
  v_assessment_id text;
  v_score numeric;
  v_max numeric;
  v_sess_class text;
BEGIN
  SELECT * INTO v_claims FROM public._teacher_jwt_claims();

  IF p_table_name IS NULL OR p_table_name NOT IN (
    'attendance_sessions', 'attendance_records', 'ca_scores'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'UNSUPPORTED_TABLE',
      'error', 'Teacher cannot write table: ' || COALESCE(p_table_name, 'null')
    );
  END IF;

  IF p_operation IS NULL OR p_operation NOT IN ('INSERT', 'UPDATE', 'DELETE') THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'VALIDATION_ERROR',
      'error', 'Unsupported operation'
    );
  END IF;

  v_payload := COALESCE(p_payload, '{}'::jsonb)
    || jsonb_build_object(
      'id', COALESCE(p_payload->>'id', p_record_id),
      'school_id', v_claims.school_id::text
    );

  IF p_table_name = 'attendance_sessions' THEN
    v_class_id := NULLIF(v_payload ->> 'class_id', '');
    IF v_class_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public._teacher_assigned_class_ids(v_claims.school_id, v_claims.staff_id) x
      WHERE x.class_id = v_class_id
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'FORBIDDEN_ASSIGNMENT',
        'error', 'Class not assigned to teacher'
      );
    END IF;
  ELSIF p_table_name = 'attendance_records' THEN
    v_session_id := NULLIF(v_payload ->> 'session_id', '');
    v_student_id := NULLIF(v_payload ->> 'student_id', '');
    SELECT NULLIF(sess.payload ->> 'class_id', '') INTO v_sess_class
    FROM public.synced_entities sess
    WHERE sess.school_id = v_claims.school_id
      AND sess.table_name = 'attendance_sessions'
      AND sess.record_id = v_session_id
      AND sess.deleted_at IS NULL;
    IF v_sess_class IS NULL OR NOT EXISTS (
      SELECT 1 FROM public._teacher_assigned_class_ids(v_claims.school_id, v_claims.staff_id) x
      WHERE x.class_id = v_sess_class
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'FORBIDDEN_ASSIGNMENT',
        'error', 'Attendance session class not assigned to teacher'
      );
    END IF;
    IF v_student_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.students st
      WHERE st.id::text = v_student_id
        AND st.school_id = v_claims.school_id
        AND st.deleted_at IS NULL
        AND st.class_id = v_sess_class
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'FORBIDDEN_ASSIGNMENT',
        'error', 'Student not in assigned class roster'
      );
    END IF;
  ELSIF p_table_name = 'ca_scores' THEN
    v_assessment_id := NULLIF(v_payload ->> 'assessment_id', '');
    v_student_id := NULLIF(v_payload ->> 'student_id', '');
    SELECT
      NULLIF(a.payload ->> 'class_id', ''),
      NULLIF(a.payload ->> 'subject_id', ''),
      NULLIF(a.payload ->> 'max_score', '')::numeric
    INTO v_class_id, v_subject_id, v_max
    FROM public.synced_entities a
    WHERE a.school_id = v_claims.school_id
      AND a.table_name = 'ca_assessments'
      AND a.record_id = v_assessment_id
      AND a.deleted_at IS NULL;
    IF v_class_id IS NULL OR NOT public._teacher_owns_class_subject(
      v_claims.school_id, v_claims.staff_id, v_class_id, v_subject_id
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'FORBIDDEN_ASSIGNMENT',
        'error', 'Assessment not assigned to teacher'
      );
    END IF;
    IF v_student_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.students st
      WHERE st.id::text = v_student_id
        AND st.school_id = v_claims.school_id
        AND st.deleted_at IS NULL
        AND st.class_id = v_class_id
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'FORBIDDEN_ASSIGNMENT',
        'error', 'Student not in assessment class'
      );
    END IF;
    IF p_operation <> 'DELETE' AND v_payload ? 'score' THEN
      v_score := NULLIF(v_payload ->> 'score', '')::numeric;
      IF v_score IS NOT NULL AND (v_score < 0 OR (v_max IS NOT NULL AND v_score > v_max)) THEN
        RETURN jsonb_build_object(
          'success', false,
          'code', 'MARK_OUT_OF_RANGE',
          'error', 'Score out of allowed range',
          'max_score', v_max
        );
      END IF;
    END IF;
  END IF;

  RETURN public.process_synced_entity(
    p_id,
    v_claims.school_id,
    NULL,
    p_table_name,
    p_record_id,
    p_operation,
    v_payload
  );
END;
$$;
