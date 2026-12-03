-- Deferred constraint triggers execute after an RPC's SECURITY DEFINER context
-- has ended. Keep their internal assertion private while allowing commit-time
-- validation under the RPC caller (service_role).
BEGIN;
ALTER FUNCTION public.tl_check_job_participants_from_job() SECURITY DEFINER;
ALTER FUNCTION public.tl_check_job_participants_from_participant() SECURITY DEFINER;
-- Both functions already pin search_path='' and accept no caller arguments.

-- The aggregate writer normally derives provenance from the original acceptance
-- event. A later counterparty transition must preserve the redacted snapshot's
-- UNKNOWN provenance instead of restoring SELF_PROVIDED from retained evidence.
DO $$
DECLARE definition text; anchor text := 'client_status := coalesce(client_status,''UNKNOWN'');';
BEGIN
  definition := pg_get_functiondef('private.tl_commit_job(jsonb,integer)'::regprocedure);
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'privacy_commit_definition_changed'; END IF;
  EXECUTE replace(definition,anchor,anchor || '
    IF EXISTS (SELECT 1 FROM public.job_participants WHERE job_id=j.id
      AND role=''CLIENT_PARTICIPANT'' AND privacy_request_id IS NOT NULL) THEN
      client_status := ''UNKNOWN'';
    END IF;');
END $$;
COMMIT;
