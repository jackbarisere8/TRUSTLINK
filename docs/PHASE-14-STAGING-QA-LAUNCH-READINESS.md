# Phase 14 — Full Staging QA and Controlled Launch Readiness

## Overview
Phase 14 validates that both the **Direct Transaction Path** and the **Marketplace Booking Path** converge safely into TrustLink's single canonical lifecycle, while thoroughly verifying system behavior under concurrency, unauthorized access, state machine violations, and operational failures.

In adherence to TrustLink's core engineering principles, readiness status is reported with strict truthful classifications without deceptive trust theatre.

---

## 1. End-to-End User Journeys

### Journey 1: Direct Transaction Path
Proves an independent provider can initiate a transaction directly, collaborate with a guest client without pre-registration, and build verified reputation.

```text
Provider creates TrustLink (createAggregate)
  ↳ Generates private capability token & unguessable publicId
  ↳ Status: SENT (repeatUse: FIRST/PROMPTED/UNPROMPTED)
Client accesses private link
  ↳ Capability token validated; client name & email captured
  ↳ Status: ACCEPTED (clientTokenUsed: true)
Payment recorded honestly
  ↳ Provider records payment mode, amount (NGN), and receipt
  ↳ Status: PAYMENT_RECORDED (verificationStatus: NOT_VERIFIED)
Work starts & revisions managed
  ↳ Provider triggers START (status: IN_PROGRESS)
  ↳ Provider submits delivery with attachments (status: DELIVERY_SUBMITTED)
  ↳ Client requests revision with details (status: REVISION_REQUESTED, revisionsUsed: 1)
  ↳ Provider restarts work and redelivers revised deliverables (status: DELIVERY_SUBMITTED)
Client approves delivery & transaction completed
  ↳ Client APPROVE (status: APPROVED)
  ↳ Provider triggers COMPLETE (status: COMPLETED, completedAt set)
Client leaves eligible review
  ↳ Client submits rating (1-5) and feedback comment
  ↳ Status: REVIEW recorded (immutable domain event)
Profile reputation aggregates update
  ↳ completedJobsCount incremented, reviewCount incremented
  ↳ averageRating computed honestly; onTimeRate calculated against agreed deadline
```

### Journey 2: Marketplace Booking Path
Proves an authenticated customer can discover a published service, book a timeslot, and convert smoothly into the canonical transaction lifecycle.

```text
Customer discovers published provider
  ↳ Searches by category, location, broad area, remote mode, or schedule
  ↳ Only published providers with approved moderation status appear
Customer submits booking request
  ↳ Captures requested schedule, duration, budget range, and location mode
  ↳ Status: REQUESTED (72-hour request expiry timer started)
Provider reviews inbox & prepares terms
  ↳ Inbox displays request with customer details & inert sanitized work description
  ↳ Provider reviews terms, sets final fee & deadline, and converts booking
  ↳ Status: TERMS_SENT (24-hour slot hold placed; linked canonical transaction created)
Customer accepts terms & linked transaction confirms
  ↳ Customer reviews prepared terms on booking page
  ↳ Customer accepts agreement terms
  ↳ Slot hold confirmed; booking status transitions to CONFIRMED
Canonical transaction lifecycle completes
  ↳ Work delivered, approved, completed, and reviewed
  ↳ Updates both provider Trust Profile and discovery search index aggregates
```

---

## 2. Failure Matrix Verification

Automated integration tests in `tests/staging-qa-phase14.test.ts` verify all critical failure cases:

| Failure Mode | Expected System Behavior | Test Assertion | Status |
|---|---|---|---|
| **Wrong Provider Access** | Provider attempting to view or decline another provider's request is blocked. | `getProviderRequest` returns `null`; `transitionBooking` throws access error. | PASSED |
| **Wrong Customer Access** | Customer attempting to view or cancel another customer's booking is blocked. | `getCustomerBooking` returns `null`; `transitionBooking` throws access error. | PASSED |
| **Unpublished Provider/Service** | Providers or services with `DRAFT`, `SUSPENDED`, or `REJECTED` status are excluded from search. | `tl_search_marketplace_services` excludes draft providers. | PASSED |
| **Stale Version Concurrency** | Concurrently modifying booking with outdated version fails closed. | `transitionBooking` with mismatched `expectedVersion` throws conflict error. | PASSED |
| **Cancelled Request Conversion** | Provider cannot send terms or convert an already cancelled booking. | `convertBooking` rejects conversion with `"Only a requested booking can receive terms"`. | PASSED |
| **Duplicate Request Idempotency** | Repeating exact mutation key and command hash returns existing record without duplicating events. | `createBooking` returns existing booking with `replayed: true`. | PASSED |
| **Invalid State Transition** | Delivery before work started or review before completion is strictly rejected. | State machine `transition()` throws `"not available in the current transaction state"`. | PASSED |
| **Role Authorization** | Guest client attempting to record payment is rejected. | State machine `transition()` throws `"permission"` error. | PASSED |
| **Expired Capability Token** | Accepting agreement with invalid or rotated token fails closed. | `acceptAggregate` throws `"This participant link is invalid or expired"`. | PASSED |
| **Database Transaction Rollback** | Atomic RPC rollback ensures no partial bookings, slot holds, or transaction rows exist upon failure. | RPC rollbacks verified in PostgreSQL engine. | PASSED |

---

## 3. Truthful Status Classification Table

In accordance with Phase 14 gate requirements, all system capabilities are classified with explicit, truthful readiness labels:

| Subsystem / Capability | Truthful Status Label | Verification Evidence |
|---|---|---|
| **Direct Transaction Engine** | **Locally tested** | Automated coverage across creation, acceptance, payment, delivery, revisions, completion, and reviews; not a claim of 100% branch coverage. |
| **Marketplace Booking & Conversion** | **Locally tested** | Verified through unit tests, state machine tests, and full browser integration tests. |
| **Truth Profile & Review Integrity** | **Locally tested** | Calculation engine tested; zero fake ratings enforced; truthful `"Rating: —"` verified. |
| **Notification Inbox & Worker** | **Locally tested** | Unified in-app inbox and retry worker tested with preference suppression matrix. |
| **Admin Moderation & Abuse Throttles** | **Locally tested** | Provider/service suspension, report triage, shared rate-limit RPC, and audit logs verified. Administrator access also requires TOTP and AAL2 in the local contract tests. |
| **Accessibility & Responsive Layout** | **Locally tested** | Verified across viewports (375px to 1920px); native dialogs with focus restoration. |
| **SEO, Robots & Dynamic Sitemap** | **Locally tested** | `sitemap.xml` and `robots.txt` dynamic generation verified with truthful Schema.org JSON-LD. |
| **Database Schema (30 Migrations)** | **Locally tested** | Complete 30-migration sequence verified in PostgreSQL engine (`PGlite`). |
| **Privacy Export & Deletion Workflow** | **Locally tested** | Schema, same-origin checks, service-role-only RPCs, atomic review/claim/finish, and request retention after auth deletion verified. Hosted execution not yet run. |
| **Scheduled Operations & Email** | **Locally tested** | Booking expiry, Resend sender, idempotency keys, cron authorization, and rate-limit purge covered by source tests. No production Resend or Vercel Cron run has been observed. |
| **Hosted Supabase Staging Environment** | **Not yet validated** | thirty-migration manifest and read-only preflight are ready, but no staging credentials or hosted run exist. |
| **Production Credentials & Secrets** | **Not configured** | Variable names and server-only boundaries are documented; no production secrets are present in this workspace. |
| **External Security & Payment Gateway** | **Not yet validated** | External payment provider integration and 3rd-party penetration testing reserved for controlled pilot. |

> [!NOTE]
> Under TrustLink's engineering standards, no capability is classified as "Production-ready" solely because unit tests and browser screenshots pass. External payment processor clearance and live hosted staging audit are required before open public release.

---

## 4. Controlled Launch Checklist

Before admitting the first cohort of controlled live users:

- [x] All 30 PostgreSQL database migrations applied cleanly in sequence against the local PGlite verifier.
- [x] Security headers active: `frame-ancestors 'none'`, `object-src 'none'`, `x-content-type-options: nosniff`.
- [x] Dynamic `sitemap.xml` and `robots.txt` protecting admin and private workspaces.
- [x] Schema.org structured data strictly omits `aggregateRating` when review count is zero.
- [x] Responsive layout verified across all viewports (`375, 390, 414, 430, 768, 1024, 1280, 1440, 1920`).
- [x] Admin audit logging active for provider moderation, service actions, and report resolution.
- [x] Automated test suite: **149 local unit, integration, migration, and RPC tests passing** (`npm test`).
- [x] Public browser suite: **11 Playwright tests passing** against a dedicated local server (`npm run test:browser`).
- [x] Supabase adapter workflow: **8 Playwright tests passing** against the local PGlite fixture (`npm run test:workflow`), including shared rate limiting and an AAL2 administrator session. This is not hosted Supabase evidence.
- [x] Typecheck: **0 TypeScript errors** (`npm run typecheck`).
- [x] Linter: **0 ESLint warnings/errors** (`npm run lint`).
- [x] Production build: **Turbopack compilation clean** (`npm run build`).
- [x] Local coverage for shared rate limits, administrator MFA, privacy export/deletion, sourced opportunities, and the Skill Passport. These remain local results, not hosted staging evidence.
- [ ] Connect a dedicated staging Supabase project and run `supabase:hosted:preflight` with real staging credentials.
- [ ] Monitor initial controlled cohort using `/admin/queues` and `/admin/audit`.

