# Phase 8 — Provider request inbox and transaction conversion

## Delivered scope

Phase 8 enables providers to inspect incoming booking requests, evaluate requested scope and schedules, and convert suitable requests into binding TrustLink transaction agreements or decline unsuitable requests with a bounded reason.

Key delivered capabilities:

1. **Provider Request Inbox (`/dashboard/requests`)**:
   - Filter tabs for truthful aggregate states: All, New (`REQUESTED`), Awaiting customer (`TERMS_SENT`), Confirmed (`CONFIRMED`), Declined (`DECLINED`), Cancelled (`CANCELLED`), and Expired (`EXPIRED`).
   - Dynamic counter pills for each status category.
   - Unread request indicator tracking driven by `provider_read_at` timestamp.
   - Summary cards displaying service offering, category, customer name, requested schedule, delivery mode, customer budget guidance, and expiration countdown.
   - Fully responsive design validated across viewports from 375px to 1920px.
   - Dashboard alert banner on `/dashboard` notifying providers of pending booking requests with direct navigation to the inbox.

2. **Provider Request Detail View (`/dashboard/requests/[id]`)**:
   - Customer request overview displaying requested date, start time, duration in minutes, delivery mode, broad area, and budget expectations.
   - Customer physical address is strictly withheld while in pre-confirmation states, preserving customer privacy until terms are agreed.
   - Immutable booking history audit trail showing chronological domain events (`REQUEST_CREATED`, `TERMS_SENT`, `SLOT_HOLD_CREATED`, `CLIENT_ACCEPTED_TRANSACTION`, `SLOT_HOLD_CONFIRMED`, `PROVIDER_DECLINED`, `CUSTOMER_CANCELLED`, `REQUEST_EXPIRED`).
   - Inert, sanitized rendering of customer work descriptions ensuring scripts and HTML entities are rendered as safe plain text.

3. **Prepare and Send Terms Form (`PrepareTermsForm`)**:
   - Prefilled from the customer's request data (initial scope, service title deliverable, proposed budget, and deadline).
   - Requires explicit provider review and confirmation of:
     - Scope of work (up to 10,000 characters).
     - Deliverable milestones (minimum 1, maximum 30 items).
     - Agreed fee in NGN (positive decimal amount).
     - Completion deadline date.
     - Included revision rounds (0 to 20).
     - Cancellation and refund policy (up to 3,000 characters).
     - Required review confirmation checkbox acknowledging terms creation and slot hold placement.

4. **Atomic Transaction Conversion & Slot Hold**:
   - Executed via PostgreSQL RPC `tl_convert_booking` and domain service `BookingService.prepareTerms()`.
   - Atomically checks provider capacity: ensures no overlapping active hold exists for the provider and service time window.
   - Creates an expiring slot hold in `booking_slot_holds` with a 24-hour TTL (`ACTIVE` status).
   - Generates exactly one canonical linked transaction in `jobs` (`DRAFT` / `SENT` state) with canonical terms in `job_terms` and participants in `job_participants`.
   - Transitions booking status to `TERMS_SENT`.
   - Appends audit events `TERMS_SENT` and `SLOT_HOLD_CREATED` to `booking_events`.
   - Links the transaction workspace (`/dashboard/jobs/[id]`) and public agreement preview (`/j/[publicId]`).

5. **Decline Action with Bounded Reason (`DeclineRequestForm`)**:
   - Provider decline action accepting an optional reason bounded to 500 characters.
   - Updates `booking_requests.decline_reason` and records reason in domain event payload within `booking_events`.
   - Releases any held availability immediately (`SLOT_HOLD_RELEASED`).
   - Fails closed on concurrent customer cancellation through optimistic version checks (`ConflictError`).

6. **Linked Transaction Acceptance Synchronization**:
   - `acceptJobAction` in `app/actions/jobs.ts` synchronizes client agreement acceptance with `marketplaceDb.confirmLinkedTransaction`.
   - Automatically marks the booking request `CONFIRMED` and slot hold `CONFIRMED`.
   - Operation is idempotent: duplicate or replayed client acceptances do not throw or duplicate audit entries.

## Verification

The implementation satisfies all Phase 8 gates and automated test requirements:

- **Type Safety**: `npm run typecheck` passes cleanly (0 errors).
- **Code Quality**: `npm run lint` passes cleanly (0 errors, 0 warnings).
- **Unit and Database Tests**: `npm test` passes all 93 tests (including new tests for provider inbox listing, unread marking, decline reasons, atomic conversion, slot hold conflict/expiry, and acceptance synchronization).
- **Production Build**: `npm run build` succeeds using Next.js 16.3.5 App Router with Turbopack, generating all static and dynamic routes.
- **End-to-End Workflow**: `npm run test:workflow` passes all 8 end-to-end Playwright tests, specifically verifying:
  - Provider login and pending request banner discovery on `/dashboard`.
  - Inbox navigation and filter pill counts on `/dashboard/requests`.
  - Request inspection with inert unescaped description rendering and audit history.
  - Final terms preparation, confirmation checkbox, and conversion to `TERMS_SENT` with 24h slot hold.
  - Transaction workspace linkage (`/dashboard/jobs/[id]`) with exact terms mapping.
  - Second booking request handling with provider decline, reason recording, and `DECLINED` filter verification.
  - Responsive layout validation across viewports (375px to 1920px).

## Gate verification

- **At most one transaction per request**: The database constraint and domain service guarantee that `tl_convert_booking` can only be invoked when `booking.status = 'REQUESTED'`, transitioning to `TERMS_SENT` and creating exactly one canonical transaction.
- **Final terms visible to customer before acceptance**: Terms sent by the provider define binding deliverables, fee, deadline, and cancellation policy, rendered on the canonical public transaction page (`/j/[publicId]`) before the client can accept.
- **Slot hold capacity safety**: Expiring 24-hour slot holds prevent overlapping booking conversion while allowing unaccepted holds to release automatically.

