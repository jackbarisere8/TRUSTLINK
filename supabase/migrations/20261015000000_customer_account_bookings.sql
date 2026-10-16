BEGIN;

-- Phase 9: Customer account and booking status experience.

CREATE OR REPLACE FUNCTION public.tl_list_customer_bookings(p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'booking', to_jsonb(booking),
        'provider_name', provider_profile.display_name,
        'provider_username', provider_profile.username,
        'service_title', service.public_title,
        'service_name', definition.name,
        'category_name', category.name,
        'state_name', state.name,
        'lga_name', lga.name,
        'hold_status', hold.status,
        'hold_expires_at', hold.expires_at,
        'linked_job_status', job.status,
        'linked_job_public_id', job.public_id
      )
      ORDER BY booking.created_at DESC
    )
    FROM public.booking_requests booking
    JOIN public.profiles provider_profile ON provider_profile.user_id = booking.provider_id
    JOIN public.provider_services service ON service.id = booking.provider_service_id AND service.provider_id = booking.provider_id
    JOIN public.service_definitions definition ON definition.id = service.service_definition_id
    JOIN public.service_categories category ON category.id = definition.category_id
    LEFT JOIN public.nigeria_states state ON state.code = booking.state_code
    LEFT JOIN public.nigeria_lgas lga ON lga.code = booking.lga_code
    LEFT JOIN public.booking_slot_holds hold ON hold.booking_id = booking.id
    LEFT JOIN public.jobs job ON job.id = booking.linked_job_id
    WHERE booking.customer_id = p_customer_id
  ),'[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.tl_read_customer_booking(p_booking_id uuid, p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE output jsonb;
BEGIN
  SELECT jsonb_build_object(
    'booking', to_jsonb(booking),
    'provider_name', provider_profile.display_name,
    'provider_username', provider_profile.username,
    'service_title', service.public_title,
    'service_name', definition.name,
    'category_name', category.name,
    'state_name', state.name,
    'lga_name', lga.name,
    'hold_status', hold.status,
    'hold_expires_at', hold.expires_at,
    'linked_job_status', job.status,
    'linked_job_public_id', job.public_id,
    'events', coalesce((
      SELECT jsonb_agg(to_jsonb(event) ORDER BY event.event_sequence ASC)
      FROM public.booking_events event WHERE event.booking_id = booking.id
    ),'[]'::jsonb),
    'linked_job_terms', CASE
      WHEN terms.id IS NOT NULL THEN jsonb_build_object(
        'service', terms.service,
        'scope', terms.scope,
        'deliverables', terms.deliverables,
        'price', terms.price,
        'currency', terms.currency,
        'deadline', terms.deadline,
        'revisions_included', terms.revisions_included,
        'cancellation_terms', terms.cancellation_terms
      )
      ELSE NULL
    END
  ) INTO output
  FROM public.booking_requests booking
  JOIN public.profiles provider_profile ON provider_profile.user_id = booking.provider_id
  JOIN public.provider_services service ON service.id = booking.provider_service_id AND service.provider_id = booking.provider_id
  JOIN public.service_definitions definition ON definition.id = service.service_definition_id
  JOIN public.service_categories category ON category.id = definition.category_id
  LEFT JOIN public.nigeria_states state ON state.code = booking.state_code
  LEFT JOIN public.nigeria_lgas lga ON lga.code = booking.lga_code
  LEFT JOIN public.booking_slot_holds hold ON hold.booking_id = booking.id
  LEFT JOIN public.jobs job ON job.id = booking.linked_job_id
  LEFT JOIN public.job_terms terms ON terms.job_id = job.id
  WHERE booking.id = p_booking_id AND booking.customer_id = p_customer_id;

  RETURN output;
END $$;

CREATE OR REPLACE FUNCTION public.tl_list_customer_transactions(p_customer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', job.id,
        'public_id', job.public_id,
        'provider_id', job.provider_id,
        'provider_name', coalesce(provider_profile.display_name, 'Provider'),
        'provider_username', coalesce(provider_profile.username, ''),
        'service', coalesce(terms.service, 'Service agreement'),
        'price', coalesce(terms.price, '0'),
        'currency', coalesce(terms.currency, 'NGN'),
        'status', job.status,
        'created_at', job.created_at,
        'updated_at', job.updated_at
      )
      ORDER BY job.created_at DESC
    )
    FROM public.jobs job
    LEFT JOIN public.booking_requests booking
      ON booking.linked_job_id = job.id
    LEFT JOIN public.job_participants participant
      ON participant.job_id = job.id
      AND participant.role = 'CLIENT_PARTICIPANT'
    LEFT JOIN public.profiles provider_profile
      ON provider_profile.user_id = job.provider_id
    LEFT JOIN public.job_terms terms
      ON terms.job_id = job.id
    WHERE booking.customer_id = p_customer_id
       OR participant.user_id = p_customer_id
  ),'[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.tl_list_customer_bookings(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_list_customer_bookings(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.tl_read_customer_booking(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_read_customer_booking(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.tl_list_customer_transactions(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_list_customer_transactions(uuid) TO service_role;

COMMENT ON FUNCTION public.tl_list_customer_bookings(uuid) IS
  'Customer booking requests list with provider profile, service definitions, hold status, and linked transaction status.';
COMMENT ON FUNCTION public.tl_read_customer_booking(uuid,uuid) IS
  'Customer booking detail view with ownership isolation, lifecycle event timeline, and linked job terms review.';
COMMENT ON FUNCTION public.tl_list_customer_transactions(uuid) IS
  'Customer transaction list for authenticated customers, linking directly to transaction views.';

COMMIT;
