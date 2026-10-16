# Phase 9 — Customer account and booking status experience

## Delivered scope

Phase 9 implements a persistent, accessible, and secure account experience for customers on TrustLink to monitor their booking requests, review provider-prepared terms, execute policy-permitted cancellations, and manage linked transaction agreements.

Key delivered capabilities:

1. **Customer Overview (`/account`)**:
   - Welcome header displaying customer profile name and account summary.
   - Action-required banner alerting customer when agreement terms are prepared (`TERMS_SENT`) with direct navigation to review terms.
   - Activity metrics summarizing active requests, confirmed bookings, and transaction counts.
   - Recent booking requests card displaying service, provider, requested date, budget, and truthful status badge with links to `/account/bookings`.
   - Recent transactions card displaying service title, provider, amount (NGN), status, and link to `/account/transactions`.
   - Provider workspace access and switching controls.

2. **Customer Bookings List (`/account/bookings`)**:
   - Status filter tabs with counter badges: All, Requested (`REQUESTED`), Terms sent (`TERMS_SENT`), Confirmed (`CONFIRMED`), Declined (`DECLINED`), Cancelled (`CANCELLED`), and Expired (`EXPIRED`).
   - Counter badges with `role="status"` and `aria-live="polite"` for assistive technology.
   - Summary cards displaying provider name (linked to `/p/[username]`), service offering, requested date & time in Africa/Lagos, delivery mode & area, budget guidance, and active slot hold badge.
   - Direct CTAs based on status: "Review terms" for `TERMS_SENT`, "Transaction" for `CONFIRMED`, and "View details" for all requests.
   - Honest empty states for both unfiltered and filtered views with navigation to `/services`.

3. **Customer Booking Detail View (`/account/bookings/[id]`) & Ownership Isolation Gate**:
   - **Strict Ownership Isolation Gate**: Changing a booking ID in the URL bar can never expose another user's data. If the requested booking ID does not belong to the authenticated customer, the page immediately fails closed with `notFound()` (404).
   - Truthful lifecycle state card with contextual explanations:
     - `REQUESTED`: Awaiting provider response; provisional slot hold protection.
     - `TERMS_SENT`: Provider terms prepared; guidance to review deliverables and fee.
     - `CONFIRMED`: Active transaction created with direct link to canonical transaction view.
     - `DECLINED`: Provider declined with provider's truthful decline note.
     - `CANCELLED`: Cancelled by customer with cancellation reason.
     - `EXPIRED`: Request reached window expiration without confirmation.
   - Prepared Agreement Terms Card (`detail.linkedJobTerms`):
     - Displays agreed scope of work, deliverable milestones, milestone price & currency (NGN), delivery deadline, revisions included, and cancellation policy.
     - Prominent CTA: "Review & accept agreement" linking directly to canonical `/j/[linkedJobPublicId]`.
   - Booking specifications: Service definition, category, requested timing, delivery mode, customer address, budget, and customer request notes.
   - Immutable Activity Timeline: Formatted events from `booking_events` with chronological sequence, actor badges, timestamps (Africa/Lagos), and metadata/reasons.

4. **Cancellation Where Policy Permits (`CancelBookingForm`)**:
   - Available only when policy permits: status is `REQUESTED` or `TERMS_SENT`.
   - Hidden and prohibited on terminal states (`CONFIRMED`, `DECLINED`, `CANCELLED`, `EXPIRED`).
   - Collapsible confirmation form explaining consequence: cancelling immediately releases any active provider slot hold and notifies the provider.
   - Bounded reason input (optional, max 500 characters) with live character counter.
   - Server action `cancelBookingAction` verifies customer role, optimistic lock version, rate limits, releases slot hold (`SLOT_HOLD_RELEASED`), appends `CUSTOMER_CANCELLED` event, and revalidates paths.

5. **Customer Transactions List (`/account/transactions`)**:
   - Lists all transactions linked to customer bookings or where the customer is a participant.
   - Displays transaction reference (`publicId`), service title, provider name & username, fee in NGN, status badge, and date.
   - Direct link to canonical transaction views (`/j/[publicId]`).
   - Honest empty state when no transactions exist yet.

6. **Account Settings & Credential Recovery Entry Point (`/account/settings`)**:
   - Account profile details editor (`AccountProfileForm`).
   - Security & credentials card (`SecuritySettingsForm`): Displays account email, allows requesting password reset email via `requestPasswordResetAction`, and links to `/auth/recovery`.

7. **Database Migration & Backend Layer**:
   - Migration `20261015000000_customer_account_bookings.sql`:
     - `tl_list_customer_bookings(p_customer_id uuid)`
     - `tl_read_customer_booking(p_booking_id uuid, p_customer_id uuid)`
     - `tl_list_customer_transactions(p_customer_id uuid)`
   - Generated database types via `npm run db:types`.
   - Implemented in `MarketplaceRepository`, `BookingService`, `lib/db/marketplace-supabase.ts`, and `lib/db/marketplace-memory.ts`.

## Verification

The implementation satisfies all Phase 9 requirements, gates, and automated test suites:

- **Type Safety**: `npm run typecheck` passes with zero errors.
- **Code Quality**: `npm run lint` passes with zero errors and zero warnings.
- **Unit and Database Tests**: `npm test` passes all 98 tests across domain and database suites:
  - `customer booking listing, reading, and ownership isolation`
  - `customer cancellation where policy permits and restrictions`
  - `customer transaction listing returns transactions for customer`
  - `database customer bookings list, read with ownership isolation, and cancellation`
  - `database customer transaction listing and isolation`
- **Production Build**: `npm run build` compiles successfully with Turbopack, rendering all dynamic `/account` routes.
- **Browser Workflow Tests**: `npm run test:workflow` passes all 8 Playwright test scenarios (3.0m):
  - Validates customer overview, bookings list with status filters and counter badges, detail view with terms review, customer cancellation with reason, ownership isolation gate (returns 404 for unauthorized users), customer transactions list, and credentials recovery across viewports (375px to 1920px).

