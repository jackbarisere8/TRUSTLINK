-- Privacy access and erasure workflow. Requests are created with the server
-- key; only administrators may review or execute deletion requests.
BEGIN;

CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Nullable so a completed request survives a full auth-account deletion.
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  request_type text NOT NULL CHECK (request_type IN ('EXPORT','DELETION')),
  status text NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED','APPROVED','PROCESSING','COMPLETED','REJECTED')),
  reason text CHECK (reason IS NULL OR (btrim(reason) <> '' AND char_length(reason) <= 2000)),
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 2000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  completed_at timestamptz,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_privacy_requests_status_created
  ON public.privacy_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_privacy_requests_user
  ON public.privacy_requests(user_id, created_at DESC);

-- Only one open deletion request per account.
CREATE UNIQUE INDEX IF NOT EXISTS idx_privacy_requests_open_deletion
  ON public.privacy_requests(user_id)
  WHERE request_type = 'DELETION' AND status IN ('REQUESTED','APPROVED','PROCESSING');

ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.privacy_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.privacy_requests TO service_role;

-- Privacy decisions share the append-only administrative audit log.
ALTER TABLE public.admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_target_type_check;
ALTER TABLE public.admin_audit_logs ADD CONSTRAINT admin_audit_logs_target_type_check
  CHECK (target_type IN ('PROVIDER','SERVICE','REPORT','JOB','DISPUTE','BOOKING','QUEUE','SYSTEM','PRIVACY'));

-- Approve or reject a pending deletion request and write the audit entry in
-- one transaction, so a decision can never exist without its audit record.
CREATE OR REPLACE FUNCTION public.tl_review_privacy_request(
  p_request_id uuid,
  p_admin_id uuid,
  p_status text,
  p_note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.privacy_requests;
  v_action text;
BEGIN
  IF p_status NOT IN ('APPROVED','REJECTED') THEN
    RAISE EXCEPTION 'invalid_privacy_status';
  END IF;

  UPDATE public.privacy_requests
     SET status = p_status,
         reviewed_by = p_admin_id,
         reviewed_at = now(),
         decision_note = NULLIF(btrim(COALESCE(p_note, '')), ''),
         updated_at = now()
   WHERE id = p_request_id
     AND request_type = 'DELETION'
     AND status = 'REQUESTED'
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'privacy_request_not_pending';
  END IF;

  v_action := CASE WHEN p_status = 'APPROVED'
    THEN 'PRIVACY_DELETION_APPROVED'
    ELSE 'PRIVACY_DELETION_REJECTED'
  END;

  INSERT INTO public.admin_audit_logs(admin_user_id, action, target_type, target_id, reason, metadata)
  VALUES (
    p_admin_id,
    v_action,
    'PRIVACY',
    v_request.id::text,
    COALESCE(NULLIF(btrim(COALESCE(p_note, '')), ''), v_action),
    jsonb_build_object('requestType', v_request.request_type, 'status', p_status)
  );

  RETURN jsonb_build_object('id', v_request.id, 'status', v_request.status);
END;
$$;

-- Claim an approved request for execution. The caller receives the account id
-- only after the request has moved atomically to PROCESSING.
CREATE OR REPLACE FUNCTION public.tl_claim_privacy_deletion_execution(
  p_request_id uuid,
  p_admin_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.privacy_requests;
BEGIN
  UPDATE public.privacy_requests
     SET status = 'PROCESSING',
         updated_at = now()
   WHERE id = p_request_id
     AND request_type = 'DELETION'
     AND status = 'APPROVED'
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'privacy_request_not_approved';
  END IF;

  INSERT INTO public.admin_audit_logs(admin_user_id, action, target_type, target_id, reason, metadata)
  VALUES (
    p_admin_id,
    'PRIVACY_DELETION_EXECUTION_STARTED',
    'PRIVACY',
    v_request.id::text,
    'Approved deletion request execution started.',
    jsonb_build_object('requestType', v_request.request_type)
  );

  RETURN jsonb_build_object('id', v_request.id, 'userId', v_request.user_id, 'status', v_request.status);
END;
$$;

-- Complete an execution, or return a failed attempt to APPROVED so an operator
-- can inspect the error and retry without asking the person to reapply.
CREATE OR REPLACE FUNCTION public.tl_finish_privacy_deletion(
  p_request_id uuid,
  p_admin_id uuid,
  p_succeeded boolean,
  p_result jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.privacy_requests;
  v_action text;
  v_reason text;
BEGIN
  UPDATE public.privacy_requests
     SET status = CASE WHEN p_succeeded THEN 'COMPLETED' ELSE 'APPROVED' END,
         completed_at = CASE WHEN p_succeeded THEN now() ELSE NULL END,
         result = COALESCE(p_result, '{}'::jsonb),
         updated_at = now()
   WHERE id = p_request_id
     AND status = 'PROCESSING'
  RETURNING * INTO v_request;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'privacy_request_not_processing';
  END IF;

  v_action := CASE WHEN p_succeeded
    THEN 'PRIVACY_DELETION_COMPLETED'
    ELSE 'PRIVACY_DELETION_FAILED'
  END;
  v_reason := CASE WHEN p_succeeded
    THEN 'Account deletion completed.'
    ELSE 'Account deletion attempt failed; request returned to approved state.'
  END;

  INSERT INTO public.admin_audit_logs(admin_user_id, action, target_type, target_id, reason, metadata)
  VALUES (
    p_admin_id,
    v_action,
    'PRIVACY',
    v_request.id::text,
    v_reason,
    jsonb_build_object('requestType', v_request.request_type, 'succeeded', p_succeeded)
  );

  RETURN jsonb_build_object('id', v_request.id, 'status', v_request.status);
END;
$$;

REVOKE ALL ON FUNCTION public.tl_review_privacy_request(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tl_claim_privacy_deletion_execution(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tl_finish_privacy_deletion(uuid, uuid, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tl_review_privacy_request(uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.tl_claim_privacy_deletion_execution(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.tl_finish_privacy_deletion(uuid, uuid, boolean, jsonb) TO service_role;

COMMIT;
