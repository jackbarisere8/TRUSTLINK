-- Phase 12: Admin, moderation, abuse prevention, failure queues, and operations
BEGIN;

-- 1. Admin Audit Logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('PROVIDER', 'SERVICE', 'REPORT', 'JOB', 'DISPUTE', 'BOOKING', 'QUEUE', 'SYSTEM')),
  target_id text NOT NULL,
  reason text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action ON public.admin_audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target ON public.admin_audit_logs(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin ON public.admin_audit_logs(admin_user_id, created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.admin_audit_logs TO service_role;

-- 2. Evidence Cleanup Tracking Table
CREATE TABLE IF NOT EXISTS public.evidence_cleanups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cleaned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  file_count integer NOT NULL DEFAULT 0,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.evidence_cleanups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_cleanups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.evidence_cleanups FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.evidence_cleanups TO service_role;

-- 3. RPC: Moderate Provider (Suspend, Reinstate, Reject)
CREATE OR REPLACE FUNCTION public.tl_admin_moderate_provider(
  p_admin_id uuid,
  p_provider_id uuid,
  p_action text,
  p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_new_status text;
  v_updated integer;
  v_provider public.provider_profiles%ROWTYPE;
BEGIN
  IF p_action = 'SUSPEND' THEN
    v_new_status := 'SUSPENDED';
  ELSIF p_action = 'REINSTATE' THEN
    v_new_status := 'APPROVED';
  ELSIF p_action = 'REJECT' THEN
    v_new_status := 'REJECTED';
  ELSE
    RAISE EXCEPTION 'Invalid provider moderation action: %', p_action;
  END IF;

  UPDATE public.provider_profiles
  SET moderation_status = v_new_status,
      updated_at = now()
  WHERE user_id = p_provider_id
  RETURNING * INTO v_provider;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Provider profile not found for user: %', p_provider_id;
  END IF;

  -- Record audit log
  INSERT INTO public.admin_audit_logs (
    admin_user_id, action, target_type, target_id, reason, metadata
  ) VALUES (
    p_admin_id,
    'MODERATE_PROVIDER_' || p_action,
    'PROVIDER',
    p_provider_id::text,
    p_reason,
    jsonb_build_object('previousStatus', v_provider.moderation_status, 'newStatus', v_new_status)
  );

  RETURN jsonb_build_object(
    'providerId', p_provider_id,
    'moderationStatus', v_new_status,
    'action', p_action,
    'reason', p_reason
  );
END $$;

-- 4. RPC: Moderate Service (Flag, Remove, Approve)
CREATE OR REPLACE FUNCTION public.tl_admin_moderate_service(
  p_admin_id uuid,
  p_service_id uuid,
  p_action text,
  p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_service public.provider_services%ROWTYPE;
  v_new_status text;
BEGIN
  SELECT * INTO v_service FROM public.provider_services WHERE id = p_service_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provider service not found: %', p_service_id;
  END IF;

  IF p_action = 'REMOVE' OR p_action = 'FLAG' THEN
    v_new_status := 'ARCHIVED';
  ELSIF p_action = 'APPROVE' THEN
    v_new_status := 'PUBLISHED';
  ELSE
    RAISE EXCEPTION 'Invalid service moderation action: %', p_action;
  END IF;

  UPDATE public.provider_services
  SET status = v_new_status,
      updated_at = now()
  WHERE id = p_service_id;

  -- Record audit log
  INSERT INTO public.admin_audit_logs (
    admin_user_id, action, target_type, target_id, reason, metadata
  ) VALUES (
    p_admin_id,
    'MODERATE_SERVICE_' || p_action,
    'SERVICE',
    p_service_id::text,
    p_reason,
    jsonb_build_object('providerId', v_service.provider_id, 'previousStatus', v_service.status, 'newStatus', v_new_status)
  );

  RETURN jsonb_build_object(
    'serviceId', p_service_id,
    'status', v_new_status,
    'action', p_action,
    'reason', p_reason
  );
END $$;

-- 5. RPC: Triage Marketplace Content Report
CREATE OR REPLACE FUNCTION public.tl_admin_triage_report(
  p_admin_id uuid,
  p_report_id uuid,
  p_status text,
  p_action_taken text,
  p_notes text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_report public.marketplace_reports%ROWTYPE;
BEGIN
  IF p_status NOT IN ('INVESTIGATING', 'ACTIONED', 'DISMISSED') THEN
    RAISE EXCEPTION 'Invalid report status: %', p_status;
  END IF;

  SELECT * INTO v_report FROM public.marketplace_reports WHERE id = p_report_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Marketplace report not found: %', p_report_id;
  END IF;

  UPDATE public.marketplace_reports
  SET status = p_status,
      action_taken = p_action_taken,
      resolved_by = p_admin_id,
      updated_at = now()
  WHERE id = p_report_id
  RETURNING * INTO v_report;

  -- Record audit log
  INSERT INTO public.admin_audit_logs (
    admin_user_id, action, target_type, target_id, reason, metadata
  ) VALUES (
    p_admin_id,
    'TRIAGE_REPORT_' || p_status,
    'REPORT',
    p_report_id::text,
    coalesce(p_notes, p_action_taken),
    jsonb_build_object(
      'targetType', v_report.target_type,
      'targetId', v_report.target_id,
      'reportReason', v_report.reason,
      'status', p_status,
      'actionTaken', p_action_taken
    )
  );

  RETURN jsonb_build_object(
    'reportId', p_report_id,
    'status', p_status,
    'actionTaken', p_action_taken,
    'resolvedBy', p_admin_id
  );
END $$;

-- 6. RPC: Booking Expiry Worker (Expire Stale Requests & Release Slot Holds)
CREATE OR REPLACE FUNCTION public.tl_expire_stale_bookings(
  p_expiry_interval interval DEFAULT interval '72 hours'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_expired_requests_count integer := 0;
  v_released_holds_count integer := 0;
  v_booking record;
  v_hold record;
BEGIN
  -- 1. Expire REQUESTED bookings older than threshold without provider response
  FOR v_booking IN
    SELECT id, customer_id, provider_id, version
    FROM public.booking_requests
    WHERE status = 'REQUESTED'
      AND created_at < (now() - p_expiry_interval)
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.booking_requests
    SET status = 'EXPIRED',
        version = v_booking.version + 1,
        updated_at = now()
    WHERE id = v_booking.id;

    -- Record booking event
    INSERT INTO public.booking_events (
      booking_id, actor_id, actor_type, event_type, metadata
    ) VALUES (
      v_booking.id, 'SYSTEM', 'SYSTEM', 'REQUEST_EXPIRED',
      jsonb_build_object('reason', 'Automatic expiration after no provider response')
    );

    v_expired_requests_count := v_expired_requests_count + 1;
  END LOOP;

  -- 2. Expire TERMS_SENT bookings where slot hold has expired
  FOR v_hold IN
    SELECT h.id AS hold_id, h.booking_id, b.customer_id, b.provider_id, b.version
    FROM public.booking_slot_holds h
    JOIN public.booking_requests b ON b.id = h.booking_id
    WHERE h.status = 'HELD'
      AND h.expires_at < now()
      AND b.status = 'TERMS_SENT'
    FOR UPDATE OF h, b SKIP LOCKED
  LOOP
    -- Release hold
    UPDATE public.booking_slot_holds
    SET status = 'RELEASED',
        released_at = now()
    WHERE id = v_hold.hold_id;

    -- Update booking status to EXPIRED
    UPDATE public.booking_requests
    SET status = 'EXPIRED',
        version = v_hold.version + 1,
        updated_at = now()
    WHERE id = v_hold.booking_id;

    -- Record booking event
    INSERT INTO public.booking_events (
      booking_id, actor_id, actor_type, event_type, metadata
    ) VALUES (
      v_hold.booking_id, 'SYSTEM', 'SYSTEM', 'REQUEST_EXPIRED',
      jsonb_build_object('reason', '24-hour slot hold expired without client acceptance')
    );

    v_released_holds_count := v_released_holds_count + 1;
    v_expired_requests_count := v_expired_requests_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'expiredRequestsCount', v_expired_requests_count,
    'releasedHoldsCount', v_released_holds_count,
    'timestamp', now()
  );
END $$;

-- 7. RPC: Orphan Evidence Cleanup
CREATE OR REPLACE FUNCTION public.tl_cleanup_orphan_evidence(
  p_admin_id uuid DEFAULT NULL,
  p_dry_run boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_cleaned_count integer := 0;
  v_details jsonb;
BEGIN
  -- Search for evidence files not referenced by deliveries or disputes
  WITH unreferenced AS (
    SELECT e.id, e.job_id, e.file_path, e.created_at
    FROM public.evidence_files e
    LEFT JOIN public.deliveries d ON d.job_id = e.job_id
    LEFT JOIN public.disputes disp ON disp.job_id = e.job_id
    WHERE e.created_at < (now() - interval '24 hours')
      AND d.id IS NULL
      AND disp.id IS NULL
    LIMIT 100
  )
  SELECT count(*)::integer, coalesce(jsonb_agg(file_path), '[]'::jsonb)
  INTO v_cleaned_count, v_details
  FROM unreferenced;

  IF NOT p_dry_run AND v_cleaned_count > 0 THEN
    -- Delete unreferenced records
    DELETE FROM public.evidence_files
    WHERE id IN (
      SELECT e.id
      FROM public.evidence_files e
      LEFT JOIN public.deliveries d ON d.job_id = e.job_id
      LEFT JOIN public.disputes disp ON disp.job_id = e.job_id
      WHERE e.created_at < (now() - interval '24 hours')
        AND d.id IS NULL
        AND disp.id IS NULL
      LIMIT 100
    );

    INSERT INTO public.evidence_cleanups (cleaned_by, file_count, details)
    VALUES (p_admin_id, v_cleaned_count, v_details);

    IF p_admin_id IS NOT NULL THEN
      INSERT INTO public.admin_audit_logs (
        admin_user_id, action, target_type, target_id, reason, metadata
      ) VALUES (
        p_admin_id, 'CLEANUP_ORPHAN_EVIDENCE', 'SYSTEM', 'EVIDENCE',
        'Cleaned up unreferenced evidence files',
        jsonb_build_object('fileCount', v_cleaned_count)
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'cleanedCount', v_cleaned_count,
    'dryRun', p_dry_run,
    'details', v_details
  );
END $$;

-- 8. RPC: System Health & Queue Observability
CREATE OR REPLACE FUNCTION public.tl_get_system_health()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_db_status text := 'HEALTHY';
  v_email_pending integer;
  v_email_failed integer;
  v_email_sent integer;
  v_open_disputes integer;
  v_pending_reports integer;
  v_pending_bookings integer;
  v_active_slot_holds integer;
  v_suspended_providers integer;
  v_recent_audit_count integer;
  v_overall_status text := 'HEALTHY';
BEGIN
  -- Email queue metrics
  SELECT
    count(*) FILTER (WHERE status = 'PENDING')::integer,
    count(*) FILTER (WHERE status = 'FAILED')::integer,
    count(*) FILTER (WHERE status = 'SENT')::integer
  INTO v_email_pending, v_email_failed, v_email_sent
  FROM public.email_deliveries;

  -- Operational metrics
  SELECT count(*)::integer INTO v_open_disputes
  FROM public.disputes
  WHERE dispute_status NOT IN ('RESOLVED', 'CLOSED');

  SELECT count(*)::integer INTO v_pending_reports
  FROM public.marketplace_reports
  WHERE status = 'PENDING';

  SELECT count(*)::integer INTO v_pending_bookings
  FROM public.booking_requests
  WHERE status IN ('REQUESTED', 'TERMS_SENT');

  SELECT count(*)::integer INTO v_active_slot_holds
  FROM public.booking_slot_holds
  WHERE status = 'HELD' AND expires_at > now();

  SELECT count(*)::integer INTO v_suspended_providers
  FROM public.provider_profiles
  WHERE moderation_status = 'SUSPENDED';

  SELECT count(*)::integer INTO v_recent_audit_count
  FROM public.admin_audit_logs
  WHERE created_at > (now() - interval '24 hours');

  -- Evaluate overall status
  IF coalesce(v_email_failed, 0) > 10 OR coalesce(v_open_disputes, 0) > 10 THEN
    v_overall_status := 'DEGRADED';
  ELSIF coalesce(v_email_pending, 0) > 20 OR coalesce(v_pending_reports, 0) > 5 THEN
    v_overall_status := 'WARNING';
  ELSE
    v_overall_status := 'HEALTHY';
  END IF;

  RETURN jsonb_build_object(
    'overallStatus', v_overall_status,
    'databaseStatus', v_db_status,
    'emailQueue', jsonb_build_object(
      'pending', coalesce(v_email_pending, 0),
      'failed', coalesce(v_email_failed, 0),
      'sent', coalesce(v_email_sent, 0)
    ),
    'operations', jsonb_build_object(
      'openDisputes', coalesce(v_open_disputes, 0),
      'pendingReports', coalesce(v_pending_reports, 0),
      'pendingBookings', coalesce(v_pending_bookings, 0),
      'activeSlotHolds', coalesce(v_active_slot_holds, 0),
      'suspendedProviders', coalesce(v_suspended_providers, 0),
      'recentAuditLogs', coalesce(v_recent_audit_count, 0)
    ),
    'timestamp', now()
  );
END $$;

-- 9. RPC: Paginated Search Across Admin Entities
CREATE OR REPLACE FUNCTION public.tl_admin_search_records(
  p_entity_type text,
  p_query text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_limit integer DEFAULT 20
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_offset integer;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_q text;
BEGIN
  v_offset := (greatest(p_page, 1) - 1) * p_limit;
  v_q := lower(coalesce(btrim(p_query), ''));

  IF p_entity_type = 'PROVIDERS' THEN
    SELECT count(*)::integer INTO v_total
    FROM public.provider_profiles pp
    JOIN public.profiles p ON p.user_id = pp.user_id
    WHERE (v_q = '' OR lower(p.display_name) LIKE '%' || v_q || '%' OR lower(p.username) LIKE '%' || v_q || '%')
      AND (p_status IS NULL OR pp.moderation_status = p_status OR pp.marketplace_status = p_status);

    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'userId', pp.user_id,
        'displayName', p.display_name,
        'username', p.username,
        'city', p.city,
        'state', p.state,
        'marketplaceStatus', pp.marketplace_status,
        'moderationStatus', pp.moderation_status,
        'verificationStatus', pp.verification_status,
        'headline', pp.headline,
        'createdAt', pp.created_at
      ) ORDER BY pp.created_at DESC
    ), '[]'::jsonb) INTO v_items
    FROM (
      SELECT pp.*, p.display_name, p.username, p.city, p.state
      FROM public.provider_profiles pp
      JOIN public.profiles p ON p.user_id = pp.user_id
      WHERE (v_q = '' OR lower(p.display_name) LIKE '%' || v_q || '%' OR lower(p.username) LIKE '%' || v_q || '%')
        AND (p_status IS NULL OR pp.moderation_status = p_status OR pp.marketplace_status = p_status)
      ORDER BY pp.created_at DESC
      LIMIT p_limit OFFSET v_offset
    ) sub;

  ELSIF p_entity_type = 'CUSTOMERS' THEN
    SELECT count(*)::integer INTO v_total
    FROM public.profiles p
    WHERE (v_q = '' OR lower(p.display_name) LIKE '%' || v_q || '%' OR lower(p.username) LIKE '%' || v_q || '%');

    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'userId', p.user_id,
        'displayName', p.display_name,
        'username', p.username,
        'city', p.city,
        'state', p.state,
        'country', p.country,
        'bookingCount', (SELECT count(*)::integer FROM public.booking_requests b WHERE b.customer_id = p.user_id),
        'createdAt', p.created_at
      ) ORDER BY p.created_at DESC
    ), '[]'::jsonb) INTO v_items
    FROM (
      SELECT p.*
      FROM public.profiles p
      WHERE (v_q = '' OR lower(p.display_name) LIKE '%' || v_q || '%' OR lower(p.username) LIKE '%' || v_q || '%')
      ORDER BY p.created_at DESC
      LIMIT p_limit OFFSET v_offset
    ) sub;

  ELSIF p_entity_type = 'BOOKINGS' THEN
    SELECT count(*)::integer INTO v_total
    FROM public.booking_requests b
    WHERE (v_q = '' OR b.public_id LIKE '%' || v_q || '%' OR b.id::text LIKE '%' || v_q || '%')
      AND (p_status IS NULL OR b.status = p_status);

    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'publicId', b.public_id,
        'customerId', b.customer_id,
        'providerId', b.provider_id,
        'status', b.status,
        'requestedStart', b.requested_start,
        'durationMinutes', b.duration_minutes,
        'linkedJobId', b.linked_job_id,
        'createdAt', b.created_at,
        'updatedAt', b.updated_at
      ) ORDER BY b.created_at DESC
    ), '[]'::jsonb) INTO v_items
    FROM (
      SELECT * FROM public.booking_requests b
      WHERE (v_q = '' OR b.public_id LIKE '%' || v_q || '%' OR b.id::text LIKE '%' || v_q || '%')
        AND (p_status IS NULL OR b.status = p_status)
      ORDER BY b.created_at DESC
      LIMIT p_limit OFFSET v_offset
    ) b;

  ELSIF p_entity_type = 'REPORTS' THEN
    SELECT count(*)::integer INTO v_total
    FROM public.marketplace_reports r
    WHERE (v_q = '' OR r.target_id LIKE '%' || v_q || '%' OR lower(r.reason) LIKE '%' || v_q || '%')
      AND (p_status IS NULL OR r.status = p_status);

    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'reporterId', r.reporter_id,
        'targetType', r.target_type,
        'targetId', r.target_id,
        'reason', r.reason,
        'details', r.details,
        'status', r.status,
        'actionTaken', r.action_taken,
        'resolvedBy', r.resolved_by,
        'createdAt', r.created_at,
        'updatedAt', r.updated_at
      ) ORDER BY r.created_at DESC
    ), '[]'::jsonb) INTO v_items
    FROM (
      SELECT * FROM public.marketplace_reports r
      WHERE (v_q = '' OR r.target_id LIKE '%' || v_q || '%' OR lower(r.reason) LIKE '%' || v_q || '%')
        AND (p_status IS NULL OR r.status = p_status)
      ORDER BY r.created_at DESC
      LIMIT p_limit OFFSET v_offset
    ) r;

  ELSIF p_entity_type = 'AUDIT_LOGS' THEN
    SELECT count(*)::integer INTO v_total
    FROM public.admin_audit_logs a
    WHERE (v_q = '' OR lower(a.action) LIKE '%' || v_q || '%' OR lower(a.target_id) LIKE '%' || v_q || '%')
      AND (p_status IS NULL OR a.target_type = p_status);

    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'adminUserId', a.admin_user_id,
        'action', a.action,
        'targetType', a.target_type,
        'targetId', a.target_id,
        'reason', a.reason,
        'metadata', a.metadata,
        'createdAt', a.created_at
      ) ORDER BY a.created_at DESC
    ), '[]'::jsonb) INTO v_items
    FROM (
      SELECT * FROM public.admin_audit_logs a
      WHERE (v_q = '' OR lower(a.action) LIKE '%' || v_q || '%' OR lower(a.target_id) LIKE '%' || v_q || '%')
        AND (p_status IS NULL OR a.target_type = p_status)
      ORDER BY a.created_at DESC
      LIMIT p_limit OFFSET v_offset
    ) a;

  ELSE
    RAISE EXCEPTION 'Unsupported entity type for admin search: %', p_entity_type;
  END IF;

  RETURN jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', p_page,
    'limit', p_limit,
    'totalPages', ceil(v_total::numeric / p_limit::numeric)::integer
  );
END $$;

COMMIT;

