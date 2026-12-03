-- Account erasure is an approved-request operation, not a general exception to
-- acceptance/capability integrity. Never disable transaction evidence triggers.
BEGIN;

ALTER TABLE public.job_participants
  ADD COLUMN privacy_request_id uuid REFERENCES public.privacy_requests(id) ON DELETE RESTRICT;

CREATE FUNCTION private.tl_is_privacy_participant_redaction(
  p_old public.job_participants, p_new public.job_participants
) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT
    -- A retained redacted snapshot can be projected again, but never rewritten.
    (p_old.privacy_request_id IS NOT NULL AND
      to_jsonb(p_old)-'updated_at' = to_jsonb(p_new)-'updated_at')
    OR (
      p_old.privacy_request_id IS NULL AND p_new.privacy_request_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.privacy_requests r
        WHERE r.id=p_new.privacy_request_id AND r.request_type='DELETION'
          AND r.status='PROCESSING' AND r.reviewed_at IS NOT NULL
          AND r.user_id IS NOT NULL AND (
            r.user_id=p_old.user_id OR (
              p_old.role='CLIENT_PARTICIPANT' AND EXISTS (
                SELECT 1 FROM public.booking_requests b
                WHERE b.linked_job_id=p_old.job_id AND b.customer_id=r.user_id
              )
            )
          )
      )
      AND to_jsonb(p_old)-ARRAY['privacy_request_id','display_name','email','phone',
            'detail_status','action_token_hash','token_expires_at','token_used','updated_at']
        = to_jsonb(p_new)-ARRAY['privacy_request_id','display_name','email','phone',
            'detail_status','action_token_hash','token_expires_at','token_used','updated_at']
      AND p_new.email IS NOT DISTINCT FROM
        CASE WHEN p_old.role='CLIENT_PARTICIPANT' THEN 'deleted@privacy.invalid'::text END
      AND p_new.display_name=CASE WHEN p_old.role='PROVIDER' THEN 'Former provider' ELSE 'Former client' END
      AND p_new.phone IS NULL AND p_new.action_token_hash IS NULL AND p_new.token_expires_at IS NULL
      AND p_new.token_used=(p_old.role='CLIENT_PARTICIPANT')
      AND p_new.detail_status=CASE WHEN p_old.role='PROVIDER' THEN 'SELF_PROVIDED' ELSE 'UNKNOWN' END
    );
$$;

-- Keep the established validators intact, with exactly one narrow early return.
-- Fail migration rather than silently omitting the exception if a definition drifts.
DO $$
DECLARE fn regprocedure; definition text; anchor text := 'IF NEW.role <> ''CLIENT_PARTICIPANT'' THEN RETURN NEW; END IF;';
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'private.tl_validate_client_acceptance()'::regprocedure,
    'private.tl_validate_client_capability()'::regprocedure
  ] LOOP
    definition := pg_get_functiondef(fn);
    IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'privacy_validator_definition_changed'; END IF;
    EXECUTE replace(definition,anchor,
      'IF TG_OP=''UPDATE'' AND private.tl_is_privacy_participant_redaction(OLD,NEW) THEN RETURN NEW; END IF; ' || anchor);
  END LOOP;
END $$;

CREATE FUNCTION private.tl_protect_privacy_participant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.privacy_request_id IS NOT NULL THEN RAISE EXCEPTION 'privacy_redaction_requires_existing_participant'; END IF;
  ELSIF OLD.privacy_request_id IS NOT NULL OR NEW.privacy_request_id IS NOT NULL THEN
    IF NOT coalesce(private.tl_is_privacy_participant_redaction(OLD,NEW),false) THEN
      RAISE EXCEPTION 'privacy_participant_redaction_not_authorized';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_protect_privacy_participant BEFORE INSERT OR UPDATE ON public.job_participants
FOR EACH ROW EXECUTE FUNCTION private.tl_protect_privacy_participant();

CREATE FUNCTION public.tl_execute_privacy_deletion_database(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  request public.privacy_requests;
  subject uuid;
  retained integer;
  cancelled integer := 0;
  occurred timestamptz := clock_timestamp();
  booking public.booking_requests;
  output jsonb;
BEGIN
  SELECT * INTO request FROM public.privacy_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR request.request_type<>'DELETION' OR request.status<>'PROCESSING'
    OR request.reviewed_at IS NULL THEN
    RAISE EXCEPTION 'privacy_request_not_processing';
  END IF;

  -- The checkpoint commits with the cleanup. An Auth error or lost response may
  -- be retried even after full Auth deletion has set request.user_id to NULL.
  IF request.result ? 'databaseDeletion' THEN
    RETURN request.result->'databaseDeletion' || jsonb_build_object('userId',request.user_id);
  END IF;
  subject := request.user_id;
  IF subject IS NULL THEN RAISE EXCEPTION 'privacy_request_subject_missing'; END IF;
  -- Prevent concurrent FK-backed transactions from racing a full deletion.
  PERFORM 1 FROM public.profiles WHERE user_id=subject FOR UPDATE;

  SELECT count(*)::integer INTO retained FROM public.jobs j
  WHERE j.provider_id=subject
    OR EXISTS (SELECT 1 FROM public.job_participants p WHERE p.job_id=j.id AND p.user_id=subject)
    OR EXISTS (SELECT 1 FROM public.booking_requests b WHERE b.linked_job_id=j.id AND b.customer_id=subject);

  IF retained=0 THEN
    DELETE FROM public.booking_requests WHERE customer_id=subject OR provider_id=subject;
    GET DIAGNOSTICS cancelled=ROW_COUNT;
    -- Booking events, holds, queued email, service areas, durations, availability
    -- and blackouts use their declared ON DELETE CASCADE relationships.
    DELETE FROM public.provider_services WHERE provider_id=subject;
    DELETE FROM public.provider_profiles WHERE user_id=subject;
    DELETE FROM public.profiles WHERE user_id=subject;
  ELSE
    UPDATE public.profiles SET
      username='deleted-' || replace(subject::text,'-',''), display_name='Former participant',
      avatar_url=NULL,state=NULL,city=NULL,updated_at=occurred WHERE user_id=subject;
    UPDATE public.provider_profiles SET
      headline='Former provider',bio=NULL,business_name=NULL,service_area='Not provided',booking_policy=NULL,
      verification_status='UNVERIFIED',marketplace_status='NOT_LISTED',moderation_status='SUSPENDED',
      updated_at=occurred WHERE user_id=subject;
    UPDATE public.provider_services SET status='ARCHIVED',updated_at=occurred WHERE provider_id=subject;
    DELETE FROM public.provider_service_areas WHERE provider_id=subject;
    DELETE FROM public.provider_availability_rules WHERE provider_id=subject;
    DELETE FROM public.provider_unavailability WHERE provider_id=subject;

    UPDATE public.job_participants p SET
      display_name=CASE WHEN role='PROVIDER' THEN 'Former provider' ELSE 'Former client' END,
      email=CASE WHEN role='CLIENT_PARTICIPANT' THEN 'deleted@privacy.invalid' END,
      phone=NULL,action_token_hash=NULL,token_expires_at=NULL,
      token_used=(role='CLIENT_PARTICIPANT'),
      detail_status=CASE WHEN role='PROVIDER' THEN 'SELF_PROVIDED' ELSE 'UNKNOWN' END,
      privacy_request_id=request.id,updated_at=occurred
    WHERE p.user_id=subject OR (p.role='CLIENT_PARTICIPANT' AND EXISTS (
      SELECT 1 FROM public.booking_requests b WHERE b.linked_job_id=p.job_id AND b.customer_id=subject
    ));

    FOR booking IN SELECT * FROM public.booking_requests
      WHERE (customer_id=subject OR provider_id=subject) AND status IN ('REQUESTED','TERMS_SENT')
      ORDER BY id FOR UPDATE
    LOOP
      UPDATE public.booking_requests SET status='CANCELLED',hold_expires_at=NULL,
        version=version+1,updated_at=occurred WHERE id=booking.id;
      PERFORM private.tl_release_booking_hold(booking.id,'RELEASED',occurred);
      PERFORM private.tl_append_booking_event(booking.id,'privacy:' || request.id::text,'SYSTEM',
        'TRANSACTION_CANCELLED',occurred,NULL,NULL,NULL,jsonb_build_object('reason','ACCOUNT_DELETION'));
      cancelled := cancelled+1;
    END LOOP;
    UPDATE public.booking_requests SET private_address=NULL,
      request_text='Redacted after account deletion.',updated_at=occurred WHERE customer_id=subject;
  END IF;

  DELETE FROM public.in_app_notifications WHERE recipient_user_id=subject;
  DELETE FROM public.notification_preferences WHERE user_id=subject;
  output := jsonb_build_object('mode',CASE WHEN retained=0 THEN 'FULL_DELETE' ELSE 'PSEUDONYMIZE' END,
    'retainedTransactions',retained,'cancelledBookings',cancelled,'completedAt',occurred,
    'subjectHash',left(encode(sha256(convert_to(subject::text,'UTF8')),'hex'),16));
  UPDATE public.privacy_requests SET result=result || jsonb_build_object('databaseDeletion',output),updated_at=occurred
    WHERE id=request.id;
  RETURN output || jsonb_build_object('userId',subject);
END $$;

-- Preserve the database checkpoint across a failed Auth attempt. Claims can be
-- resumed when Auth deletion has already unlinked the subject from the request.
CREATE OR REPLACE FUNCTION public.tl_claim_privacy_deletion_execution(p_request_id uuid,p_admin_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE request public.privacy_requests;
BEGIN
  UPDATE public.privacy_requests SET status='PROCESSING',updated_at=now()
  WHERE id=p_request_id AND request_type='DELETION' AND status='APPROVED'
  RETURNING * INTO request;
  IF NOT FOUND THEN RAISE EXCEPTION 'privacy_request_not_approved'; END IF;
  INSERT INTO public.admin_audit_logs(admin_user_id,action,target_type,target_id,reason,metadata)
  VALUES (p_admin_id,'PRIVACY_DELETION_EXECUTION_STARTED','PRIVACY',request.id::text,
    'Approved deletion request execution started.',jsonb_build_object('requestType',request.request_type));
  RETURN jsonb_build_object('id',request.id,'userId',request.user_id,'status',request.status);
END $$;

CREATE OR REPLACE FUNCTION public.tl_finish_privacy_deletion(
  p_request_id uuid,p_admin_id uuid,p_succeeded boolean,p_result jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE request public.privacy_requests;
BEGIN
  UPDATE public.privacy_requests SET
    status=CASE WHEN p_succeeded THEN 'COMPLETED' ELSE 'APPROVED' END,
    completed_at=CASE WHEN p_succeeded THEN now() ELSE NULL END,
    result=result || (coalesce(p_result,'{}'::jsonb)-'databaseDeletion'),updated_at=now()
  WHERE id=p_request_id AND request_type='DELETION' AND status='PROCESSING'
  RETURNING * INTO request;
  IF NOT FOUND THEN RAISE EXCEPTION 'privacy_request_not_processing'; END IF;
  INSERT INTO public.admin_audit_logs(admin_user_id,action,target_type,target_id,reason,metadata)
  VALUES (p_admin_id,CASE WHEN p_succeeded THEN 'PRIVACY_DELETION_COMPLETED' ELSE 'PRIVACY_DELETION_FAILED' END,
    'PRIVACY',request.id::text,
    CASE WHEN p_succeeded THEN 'Account deletion completed.'
      ELSE 'Account deletion attempt failed; request returned to approved state.' END,
    jsonb_build_object('requestType',request.request_type,'succeeded',p_succeeded));
  RETURN jsonb_build_object('id',request.id,'status',request.status);
END $$;

REVOKE ALL ON FUNCTION private.tl_is_privacy_participant_redaction(public.job_participants,public.job_participants) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.tl_protect_privacy_participant() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.tl_execute_privacy_deletion_database(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_execute_privacy_deletion_database(uuid) TO service_role;

COMMIT;
