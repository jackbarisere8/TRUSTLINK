# Phase 12 — Admin, Moderation, Abuse Prevention, and Operations

## Overview
Phase 12 equips TrustLink with production-grade administrative controls, content moderation tools, anti-abuse rate limits, background operational workers, observability metrics, and automated failure-recovery mechanisms.

Per the master prompt gate requirement:
> **Gate**: Do not publicly launch mutation-heavy marketplace routes without abuse throttling, failure visibility, and a support process.

---

## 1. Database Schema & RLS

### `public.admin_audit_logs`
Every moderation action, service state transition, report triage, and operational intervention is permanently appended to `admin_audit_logs`:
- `id` (uuid primary key)
- `admin_user_id` (uuid references auth.users)
- `action` (text, e.g. `MODERATE_PROVIDER_SUSPEND`, `MODERATE_SERVICE_REMOVE`, `TRIAGE_REPORT_ACTIONED`)
- `target_type` (`PROVIDER`, `SERVICE`, `REPORT`, `BOOKING`, `JOB`, `EVIDENCE`)
- `target_id` (text identifier)
- `reason` (mandatory explanatory text)
- `metadata` (jsonb context capturing previous status, new status, or triage resolution)
- `created_at` (timestamptz default now())

RLS policy: Server-only / `service_role` access. Public/authenticated roles cannot tamper with audit logs.

### `public.evidence_cleanups`
Logs runs of the evidence cleanup retention worker with dry-run flags and cleaned record counts.

---

## 2. Moderation State Transitions

### Provider Moderation
- **Actions**: `SUSPEND`, `REINSTATE`, `REJECT`
- **Behavior**:
  - `SUSPEND`: Sets `moderation_status = 'SUSPENDED'` and `is_published = false`. Provider profile is instantly removed from public search results and returns 404 on `/p/[username]`.
  - `REINSTATE`: Sets `moderation_status = 'APPROVED'`. Allows provider to republish.
  - `REJECT`: Sets `moderation_status = 'REJECTED'` and `is_published = false`.
  - **Audit Logging**: Every action writes an entry to `admin_audit_logs` with admin user ID and reason.

### Service Moderation
- **Actions**: `REMOVE`, `FLAG`, `APPROVE`
- **Behavior**:
  - `REMOVE` / `FLAG`: Sets `is_published = false` (or status `ARCHIVED`). Service is immediately hidden from catalog search and booking request forms.
  - `APPROVE`: Re-enables service publication.
  - **Audit Logging**: Recorded in `admin_audit_logs`.

### Content Report Triage
- **Actions**: `INVESTIGATING`, `ACTIONED`, `DISMISSED`
- Triages flags submitted by customers or providers against profiles, reviews, or services.
- Records action taken and internal administrative notes.

---

## 3. Abuse Prevention & Throttling

Rate limit policies enforced in `lib/security/rate-limit.ts`:
- **Search Abuse Throttling (`searchAddress`)**:
  - 60 requests per minute per IP address.
  - Prevents programmatic scraping of provider listings and directory flooding.
- **Booking Spam Throttling (`bookingCreationAddress`, `bookingCreationAccount`)**:
  - IP-based: 10 booking requests per hour per IP.
  - Account-based: 5 booking requests per hour per authenticated customer.
  - Prevents request flooding and spam against provider inboxes.
- **Repeated Mutation Throttling (`bookingMutationRecord`)**:
  - 10 status changes (terms preparation, declines, cancellations) per 5 minutes per booking record.
  - Protects concurrency locks and prevents event history pollution.

---

## 4. Background Workers & Operations

### Stale Booking Expiry Worker (`tl_expire_stale_bookings`)
- Auto-expires booking requests remaining in `REQUESTED` status past 72 hours.
- Auto-expires bookings in `TERMS_SENT` status whose 24-hour slot holds have expired, releasing reserved provider calendar capacity.
- Appends `REQUEST_EXPIRED` events to `public.booking_events`.
- Callable via server action `runBookingExpiryAction` or background scheduler.

### Delivery & Dead-Letter Queue Worker
- Manages transactional email delivery via `tl_claim_pending_email_deliveries` and `tl_complete_email_delivery`.
- Exponential backoff and retry tracking up to 3 attempts.
- Dead-letter queue view in `/admin/queues` with single-click manual retry (`retryFailedEmailAction`).

### Evidence Retention & Cleanup (`tl_cleanup_orphan_evidence`)
- Identifies uploaded files lacking associated transaction records or past retention windows.
- Supports dry-run auditing before permanent deletion.

---

## 5. Health Checks & Monitoring

### `/api/health`
Publicly scrapeable JSON endpoint returning:
- `status`: `"HEALTHY"` | `"WARNING"` | `"DEGRADED"`
- `database`: Status of PostgreSQL / Supabase connection
- `emailQueue`: Counts of pending, sending, sent, and failed deliveries
- `operations`: Open disputes, pending reports, active slot holds, suspended providers
- HTTP 200 for healthy/warning states; HTTP 503 for degraded state.

---

## 6. Admin Interface Pages

Located under `app/admin/`:
- `/admin`: Dashboard with real-time health indicator, metric cards, and worker trigger buttons.
- `/admin/providers`: Searchable provider list with moderation controls (Suspend / Reinstate / Reject modal).
- `/admin/customers`: Searchable customer directory with booking counters.
- `/admin/bookings`: Marketplace booking requests list with status filtering.
- `/admin/reports`: Content reports queue with triage actions (Investigate / Action / Dismiss).
- `/admin/queues`: Delivery observability metrics and dead-letter queue with retry controls.
- `/admin/audit`: Searchable audit log entries with metadata inspection.

