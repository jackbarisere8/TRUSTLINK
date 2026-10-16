BEGIN;

-- Phase 7 hardens request creation against the live published service, area,
-- schedule and capacity state. A REQUESTED row does not itself reserve a slot.
CREATE OR REPLACE FUNCTION public.tl_create_booking(
  p_record jsonb,p_actor_id uuid,p_request_id uuid,p_command_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  booking public.booking_requests%ROWTYPE;
  existing_event public.booking_events%ROWTYPE;
  service public.provider_services%ROWTYPE;
  provider public.provider_profiles%ROWTYPE;
  ttl interval;
  v_local_start timestamp;
  v_local_end timestamp;
BEGIN
  booking:=jsonb_populate_record(NULL::public.booking_requests,p_record);
  SELECT * INTO existing_event FROM public.booking_events
    WHERE booking_id=booking.id AND request_id=p_request_id;
  IF FOUND THEN
    IF existing_event.actor_type<>'CUSTOMER' OR existing_event.actor_id<>p_actor_id::text OR
       existing_event.command_hash IS DISTINCT FROM p_command_hash OR existing_event.expected_version<>0 THEN
      RAISE EXCEPTION 'Booking request identifier was reused for different input';
    END IF;
    SELECT * INTO booking FROM public.booking_requests WHERE id=booking.id;
    RETURN jsonb_build_object('booking',to_jsonb(booking),'replayed',true);
  END IF;

  SELECT booking_request_ttl INTO ttl FROM public.marketplace_settings WHERE singleton;
  IF booking.customer_id<>p_actor_id OR booking.status<>'REQUESTED' OR booking.version<>0 OR
     booking.created_at<>booking.updated_at OR booking.expires_at<>booking.created_at+ttl OR
     booking.linked_job_id IS NOT NULL OR booking.hold_expires_at IS NOT NULL OR
     p_command_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'A new booking requires canonical customer-owned request data';
  END IF;
  IF booking.provider_id=p_actor_id THEN
    RAISE EXCEPTION 'You cannot request your own provider service';
  END IF;
  IF booking.requested_start<=clock_timestamp() OR
     booking.requested_end<>booking.requested_start+(booking.duration_minutes*interval '1 minute') THEN
    RAISE EXCEPTION 'Choose an available future date and time';
  END IF;

  SELECT * INTO service FROM public.provider_services
    WHERE id=booking.provider_service_id AND provider_id=booking.provider_id FOR SHARE;
  SELECT * INTO provider FROM public.provider_profiles WHERE user_id=booking.provider_id FOR SHARE;
  IF service.id IS NULL OR provider.user_id IS NULL OR service.status<>'PUBLISHED' OR
     provider.marketplace_status<>'PUBLISHED' OR provider.moderation_status<>'APPROVED' OR
     NOT EXISTS (
       SELECT 1 FROM public.service_definitions definition
       JOIN public.service_categories category ON category.id=definition.category_id
       WHERE definition.id=service.service_definition_id AND definition.active
         AND definition.moderation_status='APPROVED' AND category.active
     ) THEN
    RAISE EXCEPTION 'The selected provider service is not bookable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.provider_service_durations duration
    WHERE duration.provider_service_id=service.id AND duration.duration_minutes=booking.duration_minutes
  ) THEN
    RAISE EXCEPTION 'That duration is no longer offered';
  END IF;
  IF (booking.location_mode='REMOTE' AND NOT service.supports_remote) OR
     (booking.location_mode<>'REMOTE' AND NOT service.supports_onsite) THEN
    RAISE EXCEPTION 'That delivery option is no longer offered';
  END IF;
  IF booking.location_mode='REMOTE' AND NOT EXISTS (
    SELECT 1 FROM public.provider_service_areas area
    WHERE area.provider_service_id=service.id AND area.remote_service
  ) THEN
    RAISE EXCEPTION 'That delivery option is no longer offered';
  END IF;
  IF booking.location_mode<>'REMOTE' AND NOT EXISTS (
    SELECT 1 FROM public.provider_service_areas area
    WHERE area.provider_service_id=service.id AND NOT area.remote_service
      AND area.state_code=booking.state_code
      AND (area.lga_code IS NULL OR area.lga_code=booking.lga_code)
  ) THEN
    RAISE EXCEPTION 'That broad location is outside this service area';
  END IF;

  v_local_start:=booking.requested_start AT TIME ZONE 'Africa/Lagos';
  v_local_end:=booking.requested_end AT TIME ZONE 'Africa/Lagos';
  IF v_local_start::date<>v_local_end::date OR NOT EXISTS (
    SELECT 1 FROM public.provider_availability_rules rule
    WHERE rule.provider_id=booking.provider_id
      AND (rule.provider_service_id IS NULL OR rule.provider_service_id=service.id)
      AND rule.day_of_week=extract(dow FROM v_local_start)::integer
      AND (rule.effective_from IS NULL OR rule.effective_from<=v_local_start::date)
      AND (rule.effective_to IS NULL OR rule.effective_to>=v_local_start::date)
      AND rule.local_start<=v_local_start::time AND rule.local_end>=v_local_end::time
  ) THEN
    RAISE EXCEPTION 'The requested time is outside current availability';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.provider_unavailability unavailable
    WHERE unavailable.provider_id=booking.provider_id
      AND unavailable.starts_at<booking.requested_end AND unavailable.ends_at>booking.requested_start
  ) THEN
    RAISE EXCEPTION 'The requested time is no longer available';
  END IF;

  INSERT INTO public.booking_requests SELECT booking.*;
  PERFORM private.tl_append_booking_event(booking.id,p_actor_id::text,'CUSTOMER','REQUEST_CREATED',booking.created_at,p_request_id,p_command_hash,0,'{}');
  RETURN jsonb_build_object('booking',to_jsonb(booking),'replayed',false);
END $$;

CREATE OR REPLACE FUNCTION public.tl_read_booking_confirmation(p_public_id text,p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE output jsonb;
BEGIN
  IF p_public_id !~ '^[a-f0-9]{24}$' THEN RETURN NULL; END IF;
  SELECT jsonb_build_object(
    'booking',to_jsonb(booking),
    'provider_username',profile.username,
    'provider_name',coalesce(provider.business_name,profile.display_name),
    'service_title',service.public_title,
    'service_name',definition.name,
    'category_name',category.name,
    'state_name',state.name,
    'lga_name',lga.name
  ) INTO output
  FROM public.booking_requests booking
  JOIN public.provider_profiles provider ON provider.user_id=booking.provider_id
  JOIN public.profiles profile ON profile.user_id=booking.provider_id
  JOIN public.provider_services service ON service.id=booking.provider_service_id AND service.provider_id=booking.provider_id
  JOIN public.service_definitions definition ON definition.id=service.service_definition_id
  JOIN public.service_categories category ON category.id=definition.category_id
  LEFT JOIN public.nigeria_states state ON state.code=booking.state_code
  LEFT JOIN public.nigeria_lgas lga ON lga.code=booking.lga_code
  WHERE booking.public_id=p_public_id AND booking.customer_id=p_customer_id;
  RETURN output;
END $$;

REVOKE ALL ON FUNCTION public.tl_create_booking(jsonb,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_create_booking(jsonb,uuid,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.tl_read_booking_confirmation(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_read_booking_confirmation(text,uuid) TO service_role;

COMMENT ON FUNCTION public.tl_read_booking_confirmation(text,uuid) IS
  'Customer-owned persisted request confirmation. Not a public or provider booking projection.';

COMMIT;
