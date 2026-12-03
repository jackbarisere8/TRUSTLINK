# Data Retention, Export, and Deletion

## 1. Scope and legal boundary

TrustLink processes personal data under the Nigeria Data Protection Act (NDPA) and the Nigeria Data Protection Regulation (NDPR). This document describes the behavior implemented in this repository. It is not a legal opinion, and the retention targets below still require review by qualified Nigerian counsel before launch.

TrustLink is not an escrow agent. It does not hold, transfer, settle, or independently verify customer funds. A `payments` row is a participant's report that a direct payment happened; it is not proof that money moved.

A transaction record is shared by two independent parties. Deleting one account therefore cannot always erase the whole transaction: the counterparty may rely on it for proof of the agreement, delivery, tax reporting, or dispute resolution. The implementation separates **account identity** from **shared transaction records**.

---

## 2. Data classes and current behavior

| Data class | Main tables | Current retention behavior | Account deletion behavior |
|---|---|---|---|
| **Shared transaction record** | `jobs`, `job_terms`, `payments`, `deliveries`, `revisions`, `disputes`, `reviews`, `trust_events`, `evidence_files` | Retained while the record exists. The configured target is up to six years after completion, subject to legal review. **No automatic six-year expiry purge is implemented.** | Accounts with any job record are pseudonymized, not hard-deleted. The transaction rows remain for the counterparty. |
| **Public profile and services** | `profiles`, `provider_profiles`, `provider_services`, service areas/durations, availability rules | Retained while the profile exists. | Full deletion removes the rows. Pseudonymization replaces display fields, archives services, and removes the provider from marketplace search. |
| **Booking and negotiation** | `booking_requests`, `booking_events`, `booking_slot_holds` | Open requests expire through the scheduled worker. **No automatic 90-day purge is implemented.** | Full deletion removes the rows. Pseudonymization cancels open requests and redacts the customer's private address and request text. The linked job record, if any, remains. |
| **Operational records** | `in_app_notifications`, `email_deliveries`, `notification_preferences`, `rate_limit_buckets`, `admin_audit_logs`, `evidence_cleanups` | Rate-limit buckets are purged after 24 hours by the operations worker. Email delivery rows are retained until their parent notification is removed. Audit records are retained. | Notification and preference rows are removed; queued email rows are removed through the notification foreign key. Administrative audit and moderation records are retained. |
| **Privacy request log** | `privacy_requests` | Retained so operators can evidence how a request was handled. | `user_id` is set to `NULL` when the auth user is deleted; the request, decision, result summary, and audit trail remain. |

---

## 3. Data subject access request (export)

An authenticated customer or provider downloads a JSON archive from **`/account/privacy`**. The browser sends `POST /api/account/export` with a same-origin check, CSRF-resistant method, and a per-account limit of three exports per 24 hours.

The archive is generated synchronously by `lib/privacy/export.ts` and contains:

- account profile and provider profile rows;
- provider services;
- booking requests where the person is customer or provider;
- job rows and the related participant records, `job_terms`, `payments`, `deliveries`, `revisions`, `disputes`, `trust_events`, `reviews`, and evidence metadata;
- in-app notifications and email delivery records addressed to the account.

It does **not** include plaintext client capability tokens or their hashes, Supabase Auth passwords or sessions, evidence file bytes, or another participant's private notification content. The archive carries an explicit notice that payment entries are participant reports and are not independently verified transfers.

A `privacy_requests` row of type `EXPORT` is written after the archive is built. If that audit write fails, the archive is still delivered and the failure is recorded as an operational event, because the person's access right must not depend on the logging path.

---

## 4. Account deletion workflow

Deletion is **not immediate or self-service**. A request is recorded first, reviewed by an administrator, and only then executed.

```mermaid
flowchart TD
    Req["Signed-in customer or provider submits deletion request"] --> Record["privacy_requests: REQUESTED"]
    Record --> Review{"Administrator review"}
    Review -- "Reject" --> Rejected["REJECTED; audit entry written"]
    Review -- "Approve" --> Approved["APPROVED; audit entry written"]
    Approved --> Claim["Atomically claimed: PROCESSING"]
    Claim --> Records{"Any job or participant record for the person?"}
    Records -- "No" --> Purge["Delete application rows and auth user"]
    Records -- "Yes" --> Pseudonymize["Pseudonymize identity; retain transaction record"]
    Purge --> Complete["COMPLETED; result and audit entry written"]
    Pseudonymize --> Complete
    Claim -- "Execution fails" --> Retry["Returned to APPROVED for inspected retry"]
```

### Review and execution controls

- Only an administrator with a verified TOTP factor and an AAL2 session can reach `/admin/privacy`.
- `tl_review_privacy_request`, `tl_claim_privacy_deletion_execution`, `tl_execute_privacy_deletion_database`, and `tl_finish_privacy_deletion` are executable only by `service_role`; `anon` and `authenticated` are denied.
- Review, claim, completion, and failure decisions write `admin_audit_logs` rows with target type `PRIVACY` in the same database transaction.
- Only one open deletion request is allowed per account.
- Administrator accounts cannot use the self-service deletion route.

### Accounts without transaction records

The executor removes notification/preference rows, booking events and slot holds, booking requests, provider services and their child rows, availability rules, the provider profile, and the profile. It then deletes the Supabase Auth user. The privacy request survives with `user_id = NULL`.

If any job, participant, or linked customer booking still references a transaction for the account, the executor takes the pseudonymization branch. It counts unique jobs, including booking-backed clients whose participant `user_id` is null.

### Accounts with transaction records

The executor:

1. Replaces the public profile username, display name, avatar, state, and city with non-identifying values.
2. Replaces provider headline, bio, business name, service area, booking policy, and verification/marketplace status; services are archived and the provider is suspended from search.
3. Replaces the provider participant display name and the client participant name, email, and phone. Client capability hash and expiry are cleared; the participant records the approved request ID. The client's private booking address and request text are redacted.
4. Cancels open booking requests and releases their slot holds.
5. Removes notifications, preferences, and their queued email delivery rows.
6. Bans the Auth account for 100 years rather than deleting it, so the same credentials cannot sign in again while the retained record still references the account. This does not guarantee immediate revocation of an access token already issued; that token can remain valid until its normal short expiry. Schedule the deletion window accordingly and treat the ban as blocking new sessions, not as a real-time global logout.

The transaction rows (`jobs`, `job_terms`, `payments`, `deliveries`, `revisions`, `disputes`, `reviews`, `trust_events`, and attached evidence metadata) remain. Free-text dispute or delivery content supplied by either party is part of that retained record and is not rewritten by the executor.

### Failure handling

`tl_execute_privacy_deletion_database` derives the subject from a locked, reviewed `PROCESSING` request. Database cleanup and a result checkpoint commit together; any trigger, constraint, or cleanup failure rolls back the entire database operation. Acceptance and capability triggers permit only the exact redaction shape bound to that request. They continue to reject ordinary edits and attempts to restore redacted identities. Subsequent aggregate writes preserve `UNKNOWN` provenance without rewriting acceptance evidence.

Auth runs after the database transaction. The checkpoint survives failed attempts and is reused on retry; full deletion can resume even when Auth has already set the request's `user_id` to null. An ambiguous Auth deletion response is followed by a lookup, and pseudonymization requires a confirmed future `banned_until` before reporting success. `tl_finish_privacy_deletion` preserves the checkpoint when returning failed attempts to `APPROVED`.

If the result cannot be recorded, the request remains `PROCESSING` for manual inspection. Operators should inspect its checkpoint and audit trail before recovery. Client identity is no longer stored on `jobs`.

Verified 3 December 2026 against hosted `trustlink-staging`: full deletion and Auth absence, retry after subject unlinking, accepted-client and provider pseudonymization, capability removal, Auth suspension, unchanged shared contract/ledger rows, and completed request/audit records. The test is reproducible with `npm run supabase:hosted:privacy-qa`; it creates synthetic accounts and retains shared synthetic contracts with suspended accounts. A deployed HTTPS application and its browser/MFA deletion journey remain separate deployment checks.

---

## 5. Scheduled and manual cleanup

The protected operations worker at `GET /api/operations/cron` runs every ten minutes on the configured Vercel schedule and performs:

1. **Booking expiry** through `processBookingExpirations`: expires `REQUESTED` rows after the configured window and releases expired `TERMS_SENT` holds.
2. **Email delivery** through the Resend sender and the existing delivery worker, with per-delivery idempotency keys and retry limits.
3. **Rate-limit bucket purge** through `tl_purge_rate_limit_buckets`, removing buckets whose window ended more than 24 hours ago.

The worker requires `Authorization: Bearer <CRON_SECRET>` and fails closed when the secret is absent.

Orphan evidence cleanup is **manual**, not scheduled. An administrator runs the dry-run or live action from the operations UI. `tl_cleanup_orphan_evidence` deletes up to 100 `evidence_files` rows older than 24 hours when their job has no delivery and no dispute record, and records the result in `evidence_cleanups` and `admin_audit_logs`. Dry-run returns the candidate paths without deleting metadata or storage objects.

No automatic purge currently removes completed transactions, historical booking requests, email delivery rows, or evidence at the end of a retention period. Those remain operational and legal-review tasks before launch; this document does not claim they are automated.
