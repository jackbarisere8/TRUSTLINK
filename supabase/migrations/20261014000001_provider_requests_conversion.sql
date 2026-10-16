BEGIN;

-- Phase 8: Provider request inbox, decline with bounded reason, and transaction conversion.

ALTER TABLE public.booking_requests
  ADD COLUMN IF NOT EXISTS decline_reason text
    CHECK (decline_reason IS NULL OR (btrim(decline_reason)<>'' AND char_length(decline_reason)<=500)),
  ADD COLUMN IF NOT EXISTS provider_read_at timestamptz;

DROP FUNCTION IF EXISTS public.tl_transition_booking(uuid,uuid,text,text,integer,uuid,text,timestamptz);

CREATE OR REPLACE FUNCTION public.tl_transition_booking(
  p_booking_id uuid,p_actor_id uuid,p_actor_type text,p_next_status text,
  p_expected_version integer,p_request_id uuid,p_command_hash text,p_occurred_at timestamptz,
  p_reason text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  booking public.booking_requests%ROWTYPE;
  previous public.booking_events%ROWTYPE;
  event_type text;
  v_metadata jsonb := '{}'::jsonb;
BEGIN
  SELECT * INTO previous FROM public.booking_events WHERE booking_id=p_booking_id AND request_id=p_request_id;
  IF FOUND THEN
    IF previous.actor_id<>p_actor_id::text OR previous.actor_type<>p_actor_type OR
       previous.command_hash IS DISTINCT FROM p_command_hash OR previous.expected_version<>p_expected_version THEN
      RAISE EXCEPTION 'Booking request identifier was reused for a different action';
    END IF;
    SELECT * INTO booking FROM public.booking_requests WHERE id=p_booking_id;
    RETURN jsonb_build_object('booking',to_jsonb(booking),'replayed',true);
  END IF;
  SELECT * INTO booking FROM public.booking_requests WHERE id=p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF booking.version<>p_expected_version THEN RAISE EXCEPTION 'Concurrent change' USING ERRCODE='40001'; END IF;
  IF p_command_hash !~ '^[a-f0-9]{64}$' OR p_occurred_at<booking.updated_at THEN RAISE EXCEPTION 'Invalid booking command'; END IF;
  IF booking.status='REQUESTED' AND p_next_status='DECLINED' AND p_actor_type='PROVIDER' AND booking.provider_id=p_actor_id THEN
    event_type:='PROVIDER_DECLINED';
    IF p_reason IS NOT NULL AND btrim(p_reason)<>'' THEN
      IF char_length(btrim(p_reason))>500 THEN RAISE EXCEPTION 'Decline reason must not exceed 500 characters'; END IF;
      v_metadata:=jsonb_build_object('reason',btrim(p_reason));
    END IF;
  ELSIF booking.status IN ('REQUESTED','TERMS_SENT') AND p_next_status='CANCELLED' AND p_actor_type='CUSTOMER' AND booking.customer_id=p_actor_id THEN
    event_type:='CUSTOMER_CANCELLED';
    IF p_reason IS NOT NULL AND btrim(p_reason)<>'' THEN
      IF char_length(btrim(p_reason))>500 THEN RAISE EXCEPTION 'Cancellation reason must not exceed 500 characters'; END IF;
      v_metadata:=jsonb_build_object('reason',btrim(p_reason));
    END IF;
  ELSE RAISE EXCEPTION 'Illegal or unauthorized booking transition'; END IF;

  UPDATE public.booking_requests
    SET status=p_next_status,version=version+1,hold_expires_at=NULL,updated_at=p_occurred_at,
        decline_reason=CASE WHEN p_next_status='DECLINED' THEN nullif(btrim(p_reason),'') ELSE decline_reason END
  WHERE id=booking.id RETURNING * INTO booking;

  PERFORM private.tl_append_booking_event(booking.id,p_actor_id::text,p_actor_type,event_type,p_occurred_at,p_request_id,p_command_hash,p_expected_version,v_metadata);
  PERFORM private.tl_release_booking_hold(booking.id,'RELEASED',p_occurred_at);
  RETURN jsonb_build_object('booking',to_jsonb(booking),'replayed',false);
END $$;


CREATE OR REPLACE FUNCTION public.tl_list_provider_requests(p_provider_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'booking', CASE
          WHEN booking.status<>'CONFIRMED' THEN jsonb_set(to_jsonb(booking),'{private_address}','null'::jsonb)
          ELSE to_jsonb(booking)
        END,
        'customer_name', customer_profile.display_name,
        'customer_username', customer_profile.username,
        'service_title', service.public_title,
        'service_name', definition.name,
        'category_name', category.name,
        'state_name', state.name,
        'lga_name', lga.name,
        'hold_status', hold.status,
        'hold_expires_at', hold.expires_at,
        'linked_job_status', job.status,
        'linked_job_public_id', job.public_id,
        'is_unread', (booking.provider_read_at IS NULL AND booking.status='REQUESTED')
      )
      ORDER BY booking.created_at DESC
    )
    FROM public.booking_requests booking
    JOIN public.profiles customer_profile ON customer_profile.user_id=booking.customer_id
    JOIN public.provider_services service ON service.id=booking.provider_service_id AND service.provider_id=booking.provider_id
    JOIN public.service_definitions definition ON definition.id=service.service_definition_id
    JOIN public.service_categories category ON category.id=definition.category_id
    LEFT JOIN public.nigeria_states state ON state.code=booking.state_code
    LEFT JOIN public.nigeria_lgas lga ON lga.code=booking.lga_code
    LEFT JOIN public.booking_slot_holds hold ON hold.booking_id=booking.id
    LEFT JOIN public.jobs job ON job.id=booking.linked_job_id
    WHERE booking.provider_id=p_provider_id
  ),'[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.tl_read_provider_request(p_booking_id uuid, p_provider_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE output jsonb;
BEGIN
  UPDATE public.booking_requests
    SET provider_read_at = coalesce(provider_read_at, clock_timestamp())
    WHERE id=p_booking_id AND provider_id=p_provider_id;

  SELECT jsonb_build_object(
    'booking', CASE
      WHEN booking.status<>'CONFIRMED' THEN jsonb_set(to_jsonb(booking),'{private_address}','null'::jsonb)
      ELSE to_jsonb(booking)
    END,
    'customer_name', customer_profile.display_name,
    'customer_username', customer_profile.username,
    'service_title', service.public_title,
    'service_name', definition.name,
    'category_name', category.name,
    'state_name', state.name,
    'lga_name', lga.name,
    'hold_status', hold.status,
    'hold_expires_at', hold.expires_at,
    'linked_job_status', job.status,
    'linked_job_public_id', job.public_id,
    'is_unread', false,
    'events', coalesce((
      SELECT jsonb_agg(to_jsonb(event) ORDER BY event.event_sequence ASC)
      FROM public.booking_events event WHERE event.booking_id=booking.id
    ),'[]'::jsonb)
  ) INTO output
  FROM public.booking_requests booking
  JOIN public.profiles customer_profile ON customer_profile.user_id=booking.customer_id
  JOIN public.provider_services service ON service.id=booking.provider_service_id AND service.provider_id=booking.provider_id
  JOIN public.service_definitions definition ON definition.id=service.service_definition_id
  JOIN public.service_categories category ON category.id=definition.category_id
  LEFT JOIN public.nigeria_states state ON state.code=booking.state_code
  LEFT JOIN public.nigeria_lgas lga ON lga.code=booking.lga_code
  LEFT JOIN public.booking_slot_holds hold ON hold.booking_id=booking.id
  LEFT JOIN public.jobs job ON job.id=booking.linked_job_id
  WHERE booking.id=p_booking_id AND booking.provider_id=p_provider_id;

  RETURN output;
END $$;

CREATE OR REPLACE FUNCTION public.tl_mark_booking_read(p_booking_id uuid, p_provider_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.booking_requests
    SET provider_read_at = clock_timestamp()
    WHERE id=p_booking_id AND provider_id=p_provider_id AND provider_read_at IS NULL;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.tl_transition_booking(uuid,uuid,text,text,integer,uuid,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_transition_booking(uuid,uuid,text,text,integer,uuid,text,timestamptz,text) TO service_role;
REVOKE ALL ON FUNCTION public.tl_list_provider_requests(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_list_provider_requests(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.tl_read_provider_request(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_read_provider_request(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.tl_mark_booking_read(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_mark_booking_read(uuid,uuid) TO service_role;

COMMENT ON FUNCTION public.tl_list_provider_requests(uuid) IS
  'Provider request inbox listing with truthful states, customer details, and hold/transaction status.';
COMMENT ON FUNCTION public.tl_read_provider_request(uuid,uuid) IS
  'Provider request detail view with lifecycle timeline events, automatic read state, and redacted private address until confirmed.';

COMMIT;

