-- Phase 10: Notification inbox, unread state, preferences, and idempotent delivery worker
BEGIN;

DO $$
BEGIN
  ALTER TABLE IF EXISTS auth.users ADD COLUMN IF NOT EXISTS email text;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 1. User Notification Preferences
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email_notifications_enabled boolean NOT NULL DEFAULT true,
  marketing_emails_enabled boolean NOT NULL DEFAULT false,
  booking_updates_email boolean NOT NULL DEFAULT true,
  transaction_updates_email boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Unified In-App Notifications
CREATE TABLE IF NOT EXISTS public.in_app_notifications (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id text,
  actor_type text CHECK (actor_type IN ('CUSTOMER','PROVIDER','CLIENT_PARTICIPANT','SYSTEM','ADMIN')),
  source_type text NOT NULL CHECK (source_type IN ('BOOKING','TRANSACTION','SYSTEM')),
  booking_id uuid REFERENCES public.booking_requests(id) ON DELETE CASCADE,
  job_id uuid REFERENCES public.jobs(id) ON DELETE CASCADE,
  booking_event_id uuid REFERENCES public.booking_events(id) ON DELETE CASCADE,
  trust_event_id uuid REFERENCES public.trust_events(id) ON DELETE CASCADE,
  notification_kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  deep_link text NOT NULL,
  is_operational boolean NOT NULL DEFAULT true,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS in_app_notifications_booking_event_recipient_idx
  ON public.in_app_notifications(booking_event_id, recipient_user_id)
  WHERE booking_event_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS in_app_notifications_trust_event_recipient_idx
  ON public.in_app_notifications(trust_event_id, recipient_user_id)
  WHERE trust_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS in_app_notifications_recipient_read_idx
  ON public.in_app_notifications(recipient_user_id, read_at, created_at DESC);

-- 3. Email Delivery Queue and Failure Records
CREATE TABLE IF NOT EXISTS public.email_deliveries (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  notification_id uuid NOT NULL UNIQUE REFERENCES public.in_app_notifications(id) ON DELETE CASCADE,
  recipient_email text NOT NULL,
  recipient_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  body_text text NOT NULL,
  status text NOT NULL CHECK (status IN ('PENDING','SENDING','SENT','FAILED','SUPPRESSED_BY_PREFERENCE')),
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_deliveries_status_attempts_idx
  ON public.email_deliveries(status, attempt_count, created_at);

-- 4. Enable RLS and enforce server-only access
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_preferences FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.notification_preferences TO service_role;

ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.in_app_notifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.in_app_notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.in_app_notifications TO service_role;

ALTER TABLE public.email_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_deliveries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.email_deliveries TO service_role;

-- 5. Helper Function to generate in-app notification & queue email delivery atomically
CREATE OR REPLACE FUNCTION private.tl_dispatch_notification(
  p_recipient_user_id uuid,
  p_actor_id text,
  p_actor_type text,
  p_source_type text,
  p_booking_id uuid,
  p_job_id uuid,
  p_booking_event_id uuid,
  p_trust_event_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_deep_link text,
  p_is_operational boolean,
  p_category text DEFAULT 'TRANSACTION_UPDATES'
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_notification_id uuid;
  v_user_email text;
  v_prefs public.notification_preferences%ROWTYPE;
  v_suppress boolean := false;
  v_status text;
BEGIN
  -- 1. Insert in-app notification
  INSERT INTO public.in_app_notifications(
    recipient_user_id, actor_id, actor_type, source_type,
    booking_id, job_id, booking_event_id, trust_event_id,
    notification_kind, title, body, deep_link, is_operational, created_at
  ) VALUES (
    p_recipient_user_id, p_actor_id, p_actor_type, p_source_type,
    p_booking_id, p_job_id, p_booking_event_id, p_trust_event_id,
    p_kind, p_title, p_body, p_deep_link, p_is_operational, now()
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notification_id;

  -- If conflict occurred (already dispatched), look up existing id
  IF v_notification_id IS NULL THEN
    IF p_booking_event_id IS NOT NULL THEN
      SELECT id INTO v_notification_id FROM public.in_app_notifications
        WHERE booking_event_id = p_booking_event_id AND recipient_user_id = p_recipient_user_id;
    ELSIF p_trust_event_id IS NOT NULL THEN
      SELECT id INTO v_notification_id FROM public.in_app_notifications
        WHERE trust_event_id = p_trust_event_id AND recipient_user_id = p_recipient_user_id;
    END IF;
    RETURN v_notification_id;
  END IF;

  -- 2. Lookup recipient email from auth.users or fallback
  BEGIN
    EXECUTE 'SELECT email FROM auth.users WHERE id = $1' INTO v_user_email USING p_recipient_user_id;
  EXCEPTION WHEN OTHERS THEN
    v_user_email := NULL;
  END;
  IF v_user_email IS NULL THEN
    v_user_email := p_recipient_user_id::text || '@trustlink.internal';
  END IF;

  -- 3. Check user preferences for optional notifications
  SELECT * INTO v_prefs FROM public.notification_preferences WHERE user_id = p_recipient_user_id;
  IF NOT FOUND THEN
    -- default: email notifications enabled, marketing disabled
    IF NOT p_is_operational AND p_category = 'MARKETING' THEN
      v_suppress := true;
    END IF;
  ELSE
    IF NOT p_is_operational THEN
      IF NOT v_prefs.email_notifications_enabled THEN
        v_suppress := true;
      ELSIF p_category = 'MARKETING' AND NOT v_prefs.marketing_emails_enabled THEN
        v_suppress := true;
      ELSIF p_category = 'BOOKING_UPDATES' AND NOT v_prefs.booking_updates_email THEN
        v_suppress := true;
      ELSIF p_category = 'TRANSACTION_UPDATES' AND NOT v_prefs.transaction_updates_email THEN
        v_suppress := true;
      END IF;
    END IF;
  END IF;

  IF v_suppress THEN
    v_status := 'SUPPRESSED_BY_PREFERENCE';
  ELSE
    v_status := 'PENDING';
  END IF;

  -- 4. Queue email delivery
  IF v_user_email IS NOT NULL THEN
    INSERT INTO public.email_deliveries(
      notification_id, recipient_email, recipient_user_id,
      subject, body_text, status, created_at, updated_at
    ) VALUES (
      v_notification_id, v_user_email, p_recipient_user_id,
      p_title, p_body, v_status, now(), now()
    )
    ON CONFLICT (notification_id) DO NOTHING;
  END IF;

  RETURN v_notification_id;
END $$;

-- 6. Booking Events Trigger to create notifications
CREATE OR REPLACE FUNCTION private.tl_create_booking_notifications() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_booking public.booking_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_booking FROM public.booking_requests WHERE id = NEW.booking_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  CASE NEW.event_type
    WHEN 'REQUEST_CREATED' THEN
      -- Notify Provider
      PERFORM private.tl_dispatch_notification(
        v_booking.provider_id, NEW.actor_id, NEW.actor_type, 'BOOKING',
        v_booking.id, NULL, NEW.id, NULL,
        'BOOKING_REQUEST_RECEIVED',
        'New booking request received',
        'A customer placed a booking request for your service.',
        '/dashboard/requests/' || v_booking.id,
        true, 'BOOKING_UPDATES'
      );

    WHEN 'TERMS_SENT' THEN
      -- Notify Customer
      PERFORM private.tl_dispatch_notification(
        v_booking.customer_id, NEW.actor_id, NEW.actor_type, 'BOOKING',
        v_booking.id, v_booking.linked_job_id, NEW.id, NULL,
        'BOOKING_TERMS_SENT',
        'Agreement terms prepared',
        'The provider prepared agreement terms for your booking request. Review the terms to proceed.',
        '/account/bookings/' || v_booking.id,
        true, 'BOOKING_UPDATES'
      );

    WHEN 'CLIENT_ACCEPTED_TRANSACTION' THEN
      -- Notify Provider
      PERFORM private.tl_dispatch_notification(
        v_booking.provider_id, NEW.actor_id, NEW.actor_type, 'BOOKING',
        v_booking.id, v_booking.linked_job_id, NEW.id, NULL,
        'BOOKING_CONFIRMED',
        'Booking confirmed',
        'The customer accepted the agreement terms and confirmed the booking.',
        CASE WHEN v_booking.linked_job_id IS NOT NULL THEN '/dashboard/jobs/' || v_booking.linked_job_id ELSE '/dashboard/requests/' || v_booking.id END,
        true, 'BOOKING_UPDATES'
      );

    WHEN 'PROVIDER_DECLINED' THEN
      -- Notify Customer
      PERFORM private.tl_dispatch_notification(
        v_booking.customer_id, NEW.actor_id, NEW.actor_type, 'BOOKING',
        v_booking.id, NULL, NEW.id, NULL,
        'BOOKING_DECLINED',
        'Booking request declined',
        'The provider declined your booking request.',
        '/account/bookings/' || v_booking.id,
        true, 'BOOKING_UPDATES'
      );

    WHEN 'CUSTOMER_CANCELLED' THEN
      -- Notify Provider
      PERFORM private.tl_dispatch_notification(
        v_booking.provider_id, NEW.actor_id, NEW.actor_type, 'BOOKING',
        v_booking.id, NULL, NEW.id, NULL,
        'BOOKING_CANCELLED',
        'Booking request cancelled',
        'The customer cancelled their booking request. Any reserved slot has been released.',
        '/dashboard/requests/' || v_booking.id,
        true, 'BOOKING_UPDATES'
      );

    WHEN 'REQUEST_EXPIRED' THEN
      -- Notify Customer
      PERFORM private.tl_dispatch_notification(
        v_booking.customer_id, NEW.actor_id, NEW.actor_type, 'BOOKING',
        v_booking.id, NULL, NEW.id, NULL,
        'BOOKING_EXPIRED',
        'Booking request expired',
        'Your booking request reached its expiration window without confirmation.',
        '/account/bookings/' || v_booking.id,
        true, 'BOOKING_UPDATES'
      );

    ELSE
      -- Other booking events do not trigger direct user notifications
      NULL;
  END CASE;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS create_booking_notifications ON public.booking_events;
CREATE TRIGGER create_booking_notifications
AFTER INSERT ON public.booking_events
FOR EACH ROW EXECUTE FUNCTION private.tl_create_booking_notifications();

-- 7. Trust Events Trigger extension for in-app notifications & email deliveries
CREATE OR REPLACE FUNCTION private.tl_create_transaction_notifications_v2() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_job public.jobs%ROWTYPE;
  v_provider_user_id uuid;
  v_client_user_id uuid;
BEGIN
  SELECT * INTO v_job FROM public.jobs WHERE id = NEW.job_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_provider_user_id := v_job.provider_id::uuid;
  SELECT user_id INTO v_client_user_id FROM public.job_participants
  WHERE job_id = v_job.id AND role = 'CLIENT_PARTICIPANT';

  CASE NEW.event_type
    WHEN 'JOB_ACCEPTED' THEN
      -- Notify Provider
      PERFORM private.tl_dispatch_notification(
        v_provider_user_id, NEW.actor_id, NEW.actor_type, 'TRANSACTION',
        NULL, v_job.id, NULL, NEW.id,
        'TRANSACTION_ACCEPTED',
        'Transaction accepted',
        'The client accepted the recorded agreement.',
        '/dashboard/jobs/' || v_job.id,
        true, 'TRANSACTION_UPDATES'
      );

    WHEN 'PAYMENT_RECORDED' THEN
      -- Notify Client
      IF v_client_user_id IS NOT NULL THEN
        PERFORM private.tl_dispatch_notification(
          v_client_user_id, NEW.actor_id, NEW.actor_type, 'TRANSACTION',
          NULL, v_job.id, NULL, NEW.id,
          'PAYMENT_RECORDED',
          'Payment recorded',
          'The provider recorded direct receipt. TrustLink has not verified the transfer.',
          '/j/' || v_job.public_id,
          true, 'TRANSACTION_UPDATES'
        );
      END IF;

    WHEN 'DELIVERY_SUBMITTED' THEN
      -- Notify Client
      IF v_client_user_id IS NOT NULL THEN
        PERFORM private.tl_dispatch_notification(
          v_client_user_id, NEW.actor_id, NEW.actor_type, 'TRANSACTION',
          NULL, v_job.id, NULL, NEW.id,
          'DELIVERY_SUBMITTED',
          'Delivery submitted',
          'The provider submitted work for the client to review.',
          '/j/' || v_job.public_id,
          true, 'TRANSACTION_UPDATES'
        );
      END IF;

    WHEN 'REVISION_REQUESTED' THEN
      -- Notify Provider
      PERFORM private.tl_dispatch_notification(
        v_provider_user_id, NEW.actor_id, NEW.actor_type, 'TRANSACTION',
        NULL, v_job.id, NULL, NEW.id,
        'REVISION_REQUESTED',
        'Revision requested',
        'The client requested a revision to the submitted work.',
        '/dashboard/jobs/' || v_job.id,
        true, 'TRANSACTION_UPDATES'
      );

    WHEN 'DISPUTE_OPENED' THEN
      -- Notify counterpart
      IF NEW.actor_type = 'PROVIDER' AND v_client_user_id IS NOT NULL THEN
        PERFORM private.tl_dispatch_notification(
          v_client_user_id, NEW.actor_id, NEW.actor_type, 'TRANSACTION',
          NULL, v_job.id, NULL, NEW.id,
          'DISPUTE_RAISED',
          'Transaction dispute opened',
          'A participant opened a dispute and the transaction is paused for review.',
          '/j/' || v_job.public_id,
          true, 'TRANSACTION_UPDATES'
        );
      ELSIF NEW.actor_type = 'CLIENT_PARTICIPANT' THEN
        PERFORM private.tl_dispatch_notification(
          v_provider_user_id, NEW.actor_id, NEW.actor_type, 'TRANSACTION',
          NULL, v_job.id, NULL, NEW.id,
          'DISPUTE_RAISED',
          'Transaction dispute opened',
          'A participant opened a dispute and the transaction is paused for review.',
          '/dashboard/jobs/' || v_job.id,
          true, 'TRANSACTION_UPDATES'
        );
      END IF;

    WHEN 'JOB_COMPLETED' THEN
      -- Notify Client
      IF v_client_user_id IS NOT NULL THEN
        PERFORM private.tl_dispatch_notification(
          v_client_user_id, NEW.actor_id, NEW.actor_type, 'TRANSACTION',
          NULL, v_job.id, NULL, NEW.id,
          'TRANSACTION_COMPLETED',
          'Transaction completed',
          'The provider marked the approved transaction complete.',
          '/j/' || v_job.public_id,
          true, 'TRANSACTION_UPDATES'
        );
      END IF;

    ELSE
      NULL;
  END CASE;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS create_transaction_notifications_v2 ON public.trust_events;
CREATE TRIGGER create_transaction_notifications_v2
AFTER INSERT ON public.trust_events
FOR EACH ROW EXECUTE FUNCTION private.tl_create_transaction_notifications_v2();

-- 8. RPC: List In-App Notifications for authenticated user
CREATE OR REPLACE FUNCTION public.tl_list_in_app_notifications(
  p_user_id uuid,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_unread_only boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_notifications jsonb;
  v_total integer;
  v_unread integer;
BEGIN
  SELECT count(*)::integer, count(*) FILTER (WHERE read_at IS NULL)::integer
    INTO v_total, v_unread
    FROM public.in_app_notifications
    WHERE recipient_user_id = p_user_id;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', n.id,
      'recipientUserId', n.recipient_user_id,
      'actorId', n.actor_id,
      'actorType', n.actor_type,
      'sourceType', n.source_type,
      'bookingId', n.booking_id,
      'jobId', n.job_id,
      'notificationKind', n.notification_kind,
      'title', n.title,
      'body', n.body,
      'deepLink', n.deep_link,
      'isOperational', n.is_operational,
      'readAt', n.read_at,
      'createdAt', n.created_at
    ) ORDER BY n.created_at DESC
  ), '[]'::jsonb) INTO v_notifications
  FROM (
    SELECT * FROM public.in_app_notifications
    WHERE recipient_user_id = p_user_id
      AND (NOT p_unread_only OR read_at IS NULL)
    ORDER BY created_at DESC
    LIMIT p_limit OFFSET p_offset
  ) n;

  RETURN jsonb_build_object(
    'notifications', v_notifications,
    'totalCount', v_total,
    'unreadCount', v_unread
  );
END $$;

-- 9. RPC: Unread Notification Count
CREATE OR REPLACE FUNCTION public.tl_get_unread_notification_count(
  p_user_id uuid
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*)::integer INTO v_count
  FROM public.in_app_notifications
  WHERE recipient_user_id = p_user_id AND read_at IS NULL;
  RETURN coalesce(v_count, 0);
END $$;

-- 10. RPC: Mark Single Notification Read
CREATE OR REPLACE FUNCTION public.tl_mark_notification_read(
  p_notification_id uuid,
  p_user_id uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.in_app_notifications
    SET read_at = now()
    WHERE id = p_notification_id AND recipient_user_id = p_user_id AND read_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END $$;

-- 11. RPC: Mark All Notifications Read
CREATE OR REPLACE FUNCTION public.tl_mark_all_notifications_read(
  p_user_id uuid
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.in_app_notifications
    SET read_at = now()
    WHERE recipient_user_id = p_user_id AND read_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END $$;

-- 12. RPC: Get Notification Preferences
CREATE OR REPLACE FUNCTION public.tl_get_notification_preferences(
  p_user_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_prefs public.notification_preferences%ROWTYPE;
BEGIN
  SELECT * INTO v_prefs FROM public.notification_preferences WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    INSERT INTO public.notification_preferences(user_id)
      VALUES (p_user_id)
      RETURNING * INTO v_prefs;
  END IF;

  RETURN jsonb_build_object(
    'userId', v_prefs.user_id,
    'emailNotificationsEnabled', v_prefs.email_notifications_enabled,
    'marketingEmailsEnabled', v_prefs.marketing_emails_enabled,
    'bookingUpdatesEmail', v_prefs.booking_updates_email,
    'transactionUpdatesEmail', v_prefs.transaction_updates_email,
    'createdAt', v_prefs.created_at,
    'updatedAt', v_prefs.updated_at
  );
END $$;

-- 13. RPC: Update Notification Preferences
CREATE OR REPLACE FUNCTION public.tl_update_notification_preferences(
  p_user_id uuid,
  p_email_notifications boolean,
  p_marketing_emails boolean,
  p_booking_updates boolean,
  p_transaction_updates boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_prefs public.notification_preferences%ROWTYPE;
BEGIN
  INSERT INTO public.notification_preferences(
    user_id, email_notifications_enabled, marketing_emails_enabled,
    booking_updates_email, transaction_updates_email, updated_at
  ) VALUES (
    p_user_id, p_email_notifications, p_marketing_emails,
    p_booking_updates, p_transaction_updates, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    email_notifications_enabled = EXCLUDED.email_notifications_enabled,
    marketing_emails_enabled = EXCLUDED.marketing_emails_enabled,
    booking_updates_email = EXCLUDED.booking_updates_email,
    transaction_updates_email = EXCLUDED.transaction_updates_email,
    updated_at = now()
  RETURNING * INTO v_prefs;

  RETURN jsonb_build_object(
    'userId', v_prefs.user_id,
    'emailNotificationsEnabled', v_prefs.email_notifications_enabled,
    'marketingEmailsEnabled', v_prefs.marketing_emails_enabled,
    'bookingUpdatesEmail', v_prefs.booking_updates_email,
    'transactionUpdatesEmail', v_prefs.transaction_updates_email,
    'createdAt', v_prefs.created_at,
    'updatedAt', v_prefs.updated_at
  );
END $$;

-- 14. Worker RPC: Atomically Claim Pending Email Deliveries
CREATE OR REPLACE FUNCTION public.tl_claim_pending_email_deliveries(
  p_batch_size integer DEFAULT 10
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_claimed jsonb;
BEGIN
  WITH claimed AS (
    SELECT id
    FROM public.email_deliveries
    WHERE status = 'PENDING' AND attempt_count < max_attempts
    ORDER BY created_at ASC
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  ),
  updated AS (
    UPDATE public.email_deliveries d
    SET status = 'SENDING', updated_at = now()
    FROM claimed
    WHERE d.id = claimed.id
    RETURNING d.*
  )
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', u.id,
      'notificationId', u.notification_id,
      'recipientEmail', u.recipient_email,
      'recipientUserId', u.recipient_user_id,
      'subject', u.subject,
      'bodyText', u.body_text,
      'status', u.status,
      'attemptCount', u.attempt_count,
      'maxAttempts', u.max_attempts,
      'lastError', u.last_error,
      'sentAt', u.sent_at,
      'createdAt', u.created_at,
      'updatedAt', u.updated_at
    )
  ), '[]'::jsonb) INTO v_claimed
  FROM updated u;

  RETURN v_claimed;
END $$;

-- 15. Worker RPC: Complete Email Delivery
CREATE OR REPLACE FUNCTION public.tl_complete_email_delivery(
  p_delivery_id uuid,
  p_success boolean,
  p_error text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_delivery public.email_deliveries%ROWTYPE;
  v_next_status text;
  v_new_attempts integer;
BEGIN
  SELECT * INTO v_delivery FROM public.email_deliveries WHERE id = p_delivery_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Email delivery record not found';
  END IF;

  IF p_success THEN
    UPDATE public.email_deliveries
    SET status = 'SENT',
        sent_at = now(),
        attempt_count = attempt_count + 1,
        last_error = NULL,
        updated_at = now()
    WHERE id = p_delivery_id
    RETURNING * INTO v_delivery;
  ELSE
    v_new_attempts := v_delivery.attempt_count + 1;
    IF v_new_attempts >= v_delivery.max_attempts THEN
      v_next_status := 'FAILED';
    ELSE
      v_next_status := 'PENDING';
    END IF;

    UPDATE public.email_deliveries
    SET status = v_next_status,
        attempt_count = v_new_attempts,
        last_error = p_error,
        updated_at = now()
    WHERE id = p_delivery_id
    RETURNING * INTO v_delivery;
  END IF;

  RETURN jsonb_build_object(
    'id', v_delivery.id,
    'status', v_delivery.status,
    'attemptCount', v_delivery.attempt_count,
    'lastError', v_delivery.last_error,
    'sentAt', v_delivery.sent_at
  );
END $$;

-- 16. Observability RPC: Report In-App Delivery and Email Delivery Separately
CREATE OR REPLACE FUNCTION public.tl_get_delivery_observability()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_in_app_total integer;
  v_in_app_unread integer;
  v_email_pending integer;
  v_email_sending integer;
  v_email_sent integer;
  v_email_failed integer;
  v_email_suppressed integer;
  v_failures jsonb;
BEGIN
  SELECT count(*)::integer, count(*) FILTER (WHERE read_at IS NULL)::integer
    INTO v_in_app_total, v_in_app_unread
    FROM public.in_app_notifications;

  SELECT
    count(*) FILTER (WHERE status = 'PENDING')::integer,
    count(*) FILTER (WHERE status = 'SENDING')::integer,
    count(*) FILTER (WHERE status = 'SENT')::integer,
    count(*) FILTER (WHERE status = 'FAILED')::integer,
    count(*) FILTER (WHERE status = 'SUPPRESSED_BY_PREFERENCE')::integer
  INTO v_email_pending, v_email_sending, v_email_sent, v_email_failed, v_email_suppressed
  FROM public.email_deliveries;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', f.id,
      'notificationId', f.notification_id,
      'recipientEmail', f.recipient_email,
      'subject', f.subject,
      'attemptCount', f.attempt_count,
      'lastError', f.last_error,
      'createdAt', f.created_at,
      'updatedAt', f.updated_at
    ) ORDER BY f.updated_at DESC
  ), '[]'::jsonb) INTO v_failures
  FROM (
    SELECT * FROM public.email_deliveries
    WHERE status = 'FAILED'
    ORDER BY updated_at DESC
    LIMIT 20
  ) f;

  RETURN jsonb_build_object(
    'inAppTotal', coalesce(v_in_app_total, 0),
    'inAppUnread', coalesce(v_in_app_unread, 0),
    'emailPending', coalesce(v_email_pending, 0),
    'emailSending', coalesce(v_email_sending, 0),
    'emailSent', coalesce(v_email_sent, 0),
    'emailFailed', coalesce(v_email_failed, 0),
    'emailSuppressed', coalesce(v_email_suppressed, 0),
    'recentFailures', v_failures
  );
END $$;

COMMIT;
