# Data Retention, Export, and Deletion Architecture

## 1. Regulatory & Contractual Framework
TrustLink operates under the Nigeria Data Protection Act (NDPA) / Nigeria Data Protection Regulation (NDPR) and international privacy frameworks, while maintaining compliance with statutory commercial recordkeeping obligations and escrow dispute limitation periods.

A core tenet of TrustLink is that **a Transaction Record is a binding mutual agreement between two independent parties**. Consequently, one party cannot unilaterally expunge or alter a executed contract record that the counterparty relies upon for proof of payment, delivery receipt, tax reporting, or dispute resolution.

---

## 2. Data Classification Matrix

| Data Tier | Examples | Storage Location | Retention Period | Deletion Behavior |
|---|---|---|---|---|
| **Tier 1: Immutable Transaction Records** | Signed terms, milestone deliverables, payment receipts, dispute evidence, cryptographic audit roots. | `jobs`, `terms`, `deliveries`, `evidence_files`, `trust_events` | 6 years from transaction completion (statutory contract limitation). | Cannot be purged while retention window is open. Upon account closure, counterparty records remain intact with personal identifiers pseudonymized. |
| **Tier 2: Public Marketplace Profile** | Headline, bio, service areas, availability schedule, published offerings. | `provider_profiles`, `provider_services`, `provider_availability` | Duration of active marketplace listing. | Immediately soft-deleted upon unpublishing or account closure; hard-purged after 30 days. |
| **Tier 3: Incomplete Requests & Negotiations** | Expired booking requests, declined booking proposals, unaccepted draft terms. | `booking_requests`, `booking_events`, `booking_slot_holds` | 90 days after expiration / terminal status. | Automatically purged by background retention workers. |
| **Tier 4: Ephemeral & Operational Data** | In-app notifications, email delivery logs, rate-limiting tokens, search telemetry. | `in_app_notifications`, `email_deliveries`, `admin_audit_logs` | In-app: 1 year.<br>Email deliveries: 90 days.<br>Audit logs: 7 years. | Automated rolling purge for deliveries; audit logs retained for security compliance. |

---

## 3. Data Subject Access Requests (DSAR / Export)

Users may request an archive of all personal data held by TrustLink.
The export package includes:
1. `account.json`: Profile details, verified email, account role, notification preferences.
2. `transactions/`: Complete export of all completed, active, and disputed agreements where the user was customer or provider, including cryptographic hashes and timestamps.
3. `reviews.json`: All client reviews submitted or received, including provider responses.
4. `audit_history.json`: Relevant user-facing trust events associated with the user's records.

---

## 4. Account Deletion & Right to Erasure Workflow

When a customer or provider requests account termination:

```mermaid
flowchart TD
    Req["User Submits Account Deletion Request"] --> Check{"Does user have active or historical transactions?"}
    Check -- "No Transactions" --> FullPurge["Full Hard Deletion: auth user, profile, notifications, draft bookings"]
    Check -- "Has Completed Transactions" --> Retain["Preserve Contractual Records"]
    Retain --> Deactivate["Deactivate auth credentials & session tokens"]
    Retain --> Unpublish["Unpublish provider profile & cancel future bookings"]
    Retain --> Pseudonymize["Pseudonymize PII in completed records (replace name/email with 'Former Client/Provider')"]
    Retain --> Archive["Retain signed terms & receipts until 6-year statutory retention expires"]
```

### Protocol for Accounts with Completed Records:
1. **Access Termination**: Supabase auth user is disabled; API session tokens are revoked.
2. **Marketplace Removal**: Provider profile is marked `is_published = false` and `moderation_status = 'REJECTED'`, immediately removing all listings from search.
3. **Pending Bookings Cancellation**: Any open booking in `REQUESTED` or `TERMS_SENT` is transitioned to `CANCELLED` with reason `"Account closed by user"`. Slot holds are released.
4. **Counterparty Protection**: Completed transaction records (`publicId`, signed scope, price, delivery timestamps, dispute rulings) remain accessible to the counterparty via their authenticated dashboard, but personal email and phone numbers are replaced with pseudonymized identifiers.

---

## 5. Automated Evidence Cleanup & Retention Job

The `tl_cleanup_orphan_evidence` database RPC and worker:
1. Identifies uploaded files in `evidence_files` not linked to any active or completed job record.
2. Flags temporary uploads older than 48 hours that were never attached to a milestone delivery or dispute submission.
3. In `dry_run` mode: outputs list of orphan file paths and total storage reclaimable.
4. In live mode: unlinks metadata and queues storage objects for bucket garbage collection.

