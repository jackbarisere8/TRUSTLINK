# TrustLink Operational Incident Runbook

This document defines standard operating procedures for detecting, diagnosing, and resolving marketplace operational incidents on TrustLink.

---

## 1. Incident Classification

| Severity | Definition | Examples | Response Target |
|---|---|---|---|
| **SEV-1 (Critical)** | Core transactional functionality completely unavailable or data loss risk. | Database connection failure, agreement signing completely down, cryptographic validation tampering. | Immediate (< 15 mins) |
| **SEV-2 (High)** | Degradation of a major marketplace subsystem; workaround exists. | Email delivery queue stopped, booking expiry worker failing, rate limiting blocking valid traffic. | Within 1 hour |
| **SEV-3 (Moderate)** | Non-critical operational anomaly or content report backlog. | High volume of content reports, isolated upload failure, dead-letter queue growth. | Within 4 hours |

---

## 2. Health Monitoring & Triaging

### Step 1: Check System Health Endpoint
Scrape or curl `/api/health`:
```bash
curl -I https://trustlink.ng/api/health
```
- **HTTP 200**: System operational (status `HEALTHY` or `WARNING`).
- **HTTP 503**: System `DEGRADED`. Inspect response JSON payload for specific component status:
  - `database`: If `"DOWN"`, verify Supabase connection string and pooler quota.
  - `emailQueue.failed`: If > 10, inspect dead-letter queue.
  - `operations.openDisputes`: If elevated, alert dispute review team.

### Step 2: Check Admin Dashboard
Navigate to `/admin`:
- Review overall health indicator badge.
- Inspect counts for Pending Bookings, Active Holds, and Suspended Providers.
- Check recent audit logs in `/admin/audit`.

---

## 3. Playbooks by Incident Scenario

### Scenario A: Email Delivery Queue Backlog or SMTP Failure
**Symptoms**: Users not receiving booking updates, dead-letter queue count rising in `/admin/queues`.

1. **Verify Outbound SMTP Status**: Check third-party provider status page (SendGrid, Postmark, AWS SES).
2. **Inspect Dead-Letter Queue**:
   - Go to `/admin/queues`.
   - Review recent error messages under "Error Detail".
   - Note if errors are authentication errors (e.g. invalid API key) or rate-limit timeouts.
3. **Resolve Upstream Cause**: Update environment credentials if expired or re-enable provider.
4. **Retry Failed Deliveries**:
   - In `/admin/queues`, click **Retry** on affected items to reset status to `PENDING` and attempt counter to 0.
   - Run worker or allow automated worker to drain pending queue.

---

### Scenario B: Stuck Booking Requests or Expired Slot Holds
**Symptoms**: Providers report calendar slots locked by past requests that never converted; customers unable to book.

1. **Check Admin Bookings**:
   - Navigate to `/admin/bookings`.
   - Filter by status `REQUESTED` and sort by age.
2. **Execute Booking Expiry Worker**:
   - Open `/admin`.
   - Under "Operations & Maintenance Controls", click **Run Booking Expiry Worker**.
   - Review output banner: confirming number of expired requests (>72h) and released slot holds (>24h).
3. **Verify Event Ledger**:
   - Check `/admin/audit` to confirm `REQUEST_EXPIRED` events were recorded.
   - Provider availability will immediately reflect released capacity.

---

### Scenario C: Coordinated Spam / Marketplace Abuse Attack
**Symptoms**: High volume of fake booking requests or spam provider profile creations.

1. **Verify Rate Limiter Status**:
   - Confirm rate limiters are active in `lib/security/rate-limit.ts`:
     - `searchAddress` (60 req/min)
     - `bookingCreationAddress` (10 req/hr)
     - `bookingCreationAccount` (5 req/hr)
     - `bookingMutationRecord` (10 req/5min)
2. **Identify Abusive Entities**:
   - Review incoming requests in web server access logs or Supabase log inspector.
   - Locate offending IP addresses or user IDs.
3. **Suspend Abusive Provider / Block Account**:
   - Navigate to `/admin/providers`.
   - Find provider account and click **Suspend** or **Reject**.
   - Enter reason: "SEV-2: Automated abuse mitigation [Ticket #ID]".
   - The provider profile immediately returns 404 on `/p/[username]` and is removed from search results.
4. **Triage Content Reports**:
   - Navigate to `/admin/reports`.
   - Filter by status `PENDING`.
   - Mark confirmed spam as `ACTIONED` with notes detailing block action.

---

### Scenario D: Compromised Evidence / Storage Ingestion Errors
**Symptoms**: Uploads failing during milestone delivery or dispute filing.

1. **Inspect Storage Quota**: Check Supabase Storage bucket capacity and permission policies.
2. **Audit Orphan Evidence**:
   - Navigate to `/admin`.
   - Click **Dry-Run Evidence Cleanup** to evaluate unlinked files without deletion.
   - Review dry-run summary log.
3. **Execute Clean-up (If verified safe)**:
   - Call cleanup action with live mode to release orphan storage and retain verified transaction evidence.

---

## 4. Post-Incident Review Checklist

Following resolution of any SEV-1 or SEV-2 incident:
- [ ] Record incident timeline and root cause in incident tracking log.
- [ ] Verify all audit trail entries exist in `admin_audit_logs`.
- [ ] Confirm `/api/health` returns HTTP 200 `HEALTHY`.
- [ ] If user communications were delayed, dispatch operational notification update.

