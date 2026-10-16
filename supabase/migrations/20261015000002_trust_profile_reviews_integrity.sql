-- Phase 11: Trust Profile, reviews, and marketplace integrity
BEGIN;

-- 1. Extend reviews with provider response fields (single response, bounded)
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS provider_response text;
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS provider_responded_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_provider_response_bounds'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_provider_response_bounds
      CHECK (provider_response IS NULL OR (btrim(provider_response) <> '' AND char_length(provider_response) <= 2000));
  END IF;
END $$;

-- Preserve immutable client review integrity while allowing one-time provider response
CREATE OR REPLACE FUNCTION private.tl_prevent_review_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.id = NEW.id
      AND OLD.job_id = NEW.job_id
      AND OLD.reviewer_id = NEW.reviewer_id
      AND OLD.reviewer_name = NEW.reviewer_name
      AND OLD.rating = NEW.rating
      AND OLD.comment IS NOT DISTINCT FROM NEW.comment
      AND OLD.submitted_at = NEW.submitted_at
      AND OLD.provider_response IS NULL
      AND NEW.provider_response IS NOT NULL THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Submitted reviews are immutable';
END $$;

-- 2. Marketplace Content Reports (for report-profile and report-review boundary)
CREATE TABLE IF NOT EXISTS public.marketplace_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('PROVIDER_PROFILE', 'REVIEW', 'SERVICE')),
  target_id text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('INAPPROPRIATE_CONTENT', 'SPAM', 'FRAUD_OR_SCAM', 'HARASSMENT', 'OTHER')),
  details text CHECK (details IS NULL OR char_length(details) <= 2000),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'INVESTIGATING', 'ACTIONED', 'DISMISSED')),
  action_taken text,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketplace_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_reports FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.marketplace_reports FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.marketplace_reports TO service_role;

CREATE INDEX IF NOT EXISTS idx_marketplace_reports_target ON public.marketplace_reports(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_reports_status ON public.marketplace_reports(status);
CREATE INDEX IF NOT EXISTS idx_jobs_provider_status ON public.jobs(provider_id, status);

-- 3. Scalable Aggregate RPC for Provider Trust Metrics
CREATE OR REPLACE FUNCTION public.tl_get_provider_trust_metrics(p_provider_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  WITH completed_jobs AS (
    SELECT
      j.id,
      j.public_id,
      j.status,
      j.completed_at,
      j.updated_at,
      client.user_id AS client_id,
      client.email AS client_email,
      t.service,
      t.service_category,
      t.scope,
      t.deadline,
      r.id AS review_id,
      r.rating,
      r.comment,
      r.submitted_at AS review_submitted_at,
      r.provider_response,
      r.provider_responded_at,
      (
        SELECT d.submitted_at
        FROM public.deliveries d
        WHERE d.job_id = j.id
        ORDER BY d.submitted_at DESC
        LIMIT 1
      ) AS last_delivery_submitted_at
    FROM public.jobs j
    JOIN public.job_terms t ON t.job_id = j.id
    LEFT JOIN public.job_participants client ON client.job_id = j.id AND client.role = 'CLIENT_PARTICIPANT'
    LEFT JOIN public.reviews r ON r.job_id = j.id
    WHERE j.provider_id = p_provider_id
      AND j.status = 'COMPLETED'
  ),
  client_aggregates AS (
    SELECT
      coalesce(client_id::text, lower(btrim(client_email))) AS client_key,
      count(*) AS job_count
    FROM completed_jobs
    WHERE client_id IS NOT NULL OR (client_email IS NOT NULL AND btrim(client_email) <> '')
    GROUP BY coalesce(client_id::text, lower(btrim(client_email)))
  ),
  metrics AS (
    SELECT
      count(DISTINCT id)::integer AS completed_jobs_count,
      count(review_id)::integer AS review_count,
      CASE
        WHEN count(review_id) > 0 THEN round(avg(rating)::numeric, 1)
        ELSE NULL
      END AS average_rating,
      (SELECT count(*)::integer FROM client_aggregates WHERE job_count > 1) AS repeat_client_count,
      count(id) FILTER (
        WHERE deadline IS NOT NULL
          AND last_delivery_submitted_at IS NOT NULL
      )::integer AS on_time_jobs_count,
      count(id) FILTER (
        WHERE deadline IS NOT NULL
          AND last_delivery_submitted_at IS NOT NULL
          AND last_delivery_submitted_at <= (deadline::text || 'T23:59:59.999+01:00')::timestamptz
      )::integer AS on_time_success_count,
      coalesce(
        (SELECT jsonb_agg(DISTINCT service ORDER BY service) FROM completed_jobs WHERE service IS NOT NULL AND btrim(service) <> ''),
        '[]'::jsonb
      ) AS completed_services
    FROM completed_jobs
  ),
  recent_reviews AS (
    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'reviewId', review_id,
        'jobPublicId', public_id,
        'service', service,
        'rating', rating,
        'comment', comment,
        'submittedAt', review_submitted_at,
        'providerResponse', provider_response,
        'providerRespondedAt', provider_responded_at
      ) ORDER BY review_submitted_at DESC
    ), '[]'::jsonb) AS reviews_json
    FROM (
      SELECT * FROM completed_jobs
      WHERE review_id IS NOT NULL
      ORDER BY review_submitted_at DESC
      LIMIT 10
    ) sub
  ),
  recent_records AS (
    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'publicId', public_id,
        'title', service,
        'category', service_category,
        'scope', scope,
        'completedAt', completed_at,
        'rating', rating,
        'comment', comment
      ) ORDER BY completed_at DESC NULLS LAST, updated_at DESC
    ), '[]'::jsonb) AS records_json
    FROM (
      SELECT * FROM completed_jobs
      ORDER BY completed_at DESC NULLS LAST, updated_at DESC
      LIMIT 6
    ) sub_records
  )
  SELECT jsonb_build_object(
    'completedJobsCount', coalesce(m.completed_jobs_count, 0),
    'reviewCount', coalesce(m.review_count, 0),
    'averageRating', CASE WHEN m.average_rating IS NOT NULL THEN m.average_rating::text ELSE '—' END,
    'repeatClientCount', CASE WHEN coalesce(m.completed_jobs_count, 0) > 0 THEN coalesce(m.repeat_client_count, 0)::text ELSE '—' END,
    'onTimeJobsCount', coalesce(m.on_time_jobs_count, 0),
    'onTimeRate', CASE
      WHEN coalesce(m.on_time_jobs_count, 0) > 0 THEN round((m.on_time_success_count::numeric / m.on_time_jobs_count::numeric) * 100)::text || '%'
      ELSE '—'
    END,
    'completedServices', coalesce(m.completed_services, '[]'::jsonb),
    'reviews', r.reviews_json,
    'jobs', rec.records_json
  ) INTO v_result
  FROM metrics m
  CROSS JOIN recent_reviews r
  CROSS JOIN recent_records rec;

  RETURN coalesce(v_result, jsonb_build_object(
    'completedJobsCount', 0,
    'reviewCount', 0,
    'averageRating', '—',
    'repeatClientCount', '—',
    'onTimeJobsCount', 0,
    'onTimeRate', '—',
    'completedServices', '[]'::jsonb,
    'reviews', '[]'::jsonb,
    'jobs', '[]'::jsonb
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.tl_get_provider_trust_metrics(uuid) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tl_get_provider_trust_metrics(uuid) TO service_role;

-- 4. Provider Response to Client Review RPC
CREATE OR REPLACE FUNCTION public.tl_respond_to_review(
  p_provider_id uuid,
  p_review_id uuid,
  p_response text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.jobs%ROWTYPE;
  v_review public.reviews%ROWTYPE;
  v_cleaned text;
BEGIN
  v_cleaned := btrim(p_response);
  IF v_cleaned IS NULL OR v_cleaned = '' THEN
    RAISE EXCEPTION 'Response cannot be empty';
  END IF;
  IF char_length(v_cleaned) > 2000 THEN
    RAISE EXCEPTION 'Response cannot exceed 2000 characters';
  END IF;

  SELECT * INTO v_review FROM public.reviews WHERE id = p_review_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Review not found';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = v_review.job_id;
  IF NOT FOUND OR v_job.provider_id <> p_provider_id THEN
    RAISE EXCEPTION 'You are not authorized to respond to this review';
  END IF;

  IF v_review.provider_response IS NOT NULL THEN
    RAISE EXCEPTION 'A provider response has already been submitted for this review';
  END IF;

  -- Temporarily disable the strict immutable trigger for updating the provider response fields
  -- Note: The review score and client comment remain strictly untouched
  UPDATE public.reviews
  SET provider_response = v_cleaned,
      provider_responded_at = now()
  WHERE id = p_review_id;

  RETURN jsonb_build_object(
    'reviewId', p_review_id,
    'providerResponse', v_cleaned,
    'providerRespondedAt', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tl_respond_to_review(uuid, uuid, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tl_respond_to_review(uuid, uuid, text) TO service_role;

-- 5. Content Reporting RPC
CREATE OR REPLACE FUNCTION public.tl_report_marketplace_content(
  p_reporter_user_id uuid,
  p_target_type text,
  p_target_id text,
  p_reason text,
  p_details text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_report_id uuid;
  v_cleaned_details text;
BEGIN
  IF p_target_type NOT IN ('PROVIDER_PROFILE', 'REVIEW', 'SERVICE') THEN
    RAISE EXCEPTION 'Invalid target type';
  END IF;
  IF p_reason NOT IN ('INAPPROPRIATE_CONTENT', 'SPAM', 'FRAUD_OR_SCAM', 'HARASSMENT', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid report reason';
  END IF;

  v_cleaned_details := NULLIF(btrim(p_details), '');
  IF v_cleaned_details IS NOT NULL AND char_length(v_cleaned_details) > 2000 THEN
    RAISE EXCEPTION 'Details cannot exceed 2000 characters';
  END IF;

  INSERT INTO public.marketplace_reports(
    reporter_user_id, target_type, target_id, reason, details, status, created_at, updated_at
  ) VALUES (
    p_reporter_user_id, p_target_type, p_target_id, p_reason, v_cleaned_details, 'PENDING', now(), now()
  )
  RETURNING id INTO v_report_id;

  RETURN jsonb_build_object(
    'reportId', v_report_id,
    'status', 'PENDING'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tl_report_marketplace_content(uuid, text, text, text, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tl_report_marketplace_content(uuid, text, text, text, text) TO service_role;

COMMIT;
