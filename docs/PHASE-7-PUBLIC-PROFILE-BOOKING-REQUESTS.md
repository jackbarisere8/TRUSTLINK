# Phase 7 — Public profile and booking-request creation

## Delivered scope

Phase 7 connects the public discovery surface with customer booking-request creation. Visitors can evaluate published provider service offerings, service areas, and availability, and authenticated customers can submit structured booking requests that persist into the database.

Key delivered capabilities:

1. **Enhanced Public Profile (`/p/[username]`)**:
   - Displays published provider service offerings with category, descriptive copy, indicative pricing, and delivery mode (remote and/or on-site).
   - Shows public service area coverage (state and LGA) without exposing sensitive coordinates.
   - Provides direct deep links to initiate a booking request for any specific published service (`/p/[username]?service=[id]#booking-request`).

2. **Five-Step Booking Request Flow (`BookingRequestForm`)**:
   - **Step 1 (Service)**: Select among active, published provider offerings.
   - **Step 2 (When)**: Select future date, start time, and published duration options aligned with provider availability rules in `Africa/Lagos` timezone.
   - **Step 3 (Where)**: Choose remote delivery or in-person location mode (state, LGA, and non-sensitive broad meeting area).
   - **Step 4 (Details)**: Enter plain-language scope description (bounded to 3,000 characters) and optional NGN budget range.
   - **Step 5 (Review & Request)**: Explicit summary review showing provider, service, schedule, location mode, price guidance, budget, and description.

3. **Safe Anonymous Draft Preservation & Recovery**:
   - Visitors who are not signed in can configure their schedule and broad location without friction.
   - When submitting, non-sensitive draft parameters (service, date, time, duration, delivery mode, state, LGA, and broad area) are saved to client session storage. Sensitive work descriptions are explicitly withheld.
   - Visitor is routed to `/login?returnTo=...`. Upon successful authentication, the user is returned to the provider profile with restored parameters and a visible privacy notice prompting them to re-enter the description and review before persistence.
   - A draft cleanup component removes the session storage draft upon confirmation page load.

4. **Strict Server Validation & Idempotent Persistence**:
   - Server-enforced via PostgreSQL RPC `tl_create_booking` and domain service `BookingService.request()`.
   - Prevents self-booking by providers.
   - Verifies active published provider status, approved moderation, canonical definition, and valid duration offerings.
   - Checks delivery mode against published provider service areas.
   - Validates requested time against provider availability rules and rejects blackouts from `provider_unavailability`.
   - Ensures multiple unconfirmed requests can be created without premature slot locking (locking occurs upon terms conversion in Phase 8).
   - Atomic recording of `booking_requests` (initial status `REQUESTED`) and immutable audit event `REQUEST_CREATED` in `booking_events`.
   - Idempotency verified via unique request ID and SHA-256 command payload hash.

5. **Customer Confirmation Page (`/bookings/[publicId]/confirmation`)**:
   - Authenticated route verified against the owning customer.
   - Queries database via `tl_read_booking_confirmation` RPC to display actual persisted booking state, requested time, location mode, and status.
   - Reaffirms that the request is not yet a confirmed appointment and that no payments have been taken.

## Verification

The implementation satisfies all Phase 7 gates and automated test requirements:

- `npm run typecheck`: Strict TypeScript clean (0 errors).
- `npm run lint`: ESLint clean (0 errors, 0 warnings).
- `npm test`: All 84 unit and domain tests pass, covering:
  - Role isolation, idempotent replays, and duplicate command rejection.
  - Self-booking rejection (`You cannot request your own provider service`).
  - Validation of inactive services, removed durations, outside service areas, and blackout dates.
  - Content bounding (3,000-character description limit) and inert rendering of XSS payloads.
  - Customer-isolated confirmation lookups.
- `npm run build`: Next.js 16.3.5 App Router production build completes successfully with all dynamic and static routes compiled.
- `npm run test:browser`: All 11 public browser integration tests pass.
- `npm run test:workflow`: All 7 end-to-end Playwright workflow tests pass, specifically verifying:
  - Mobile viewport (390x844) responsive date/time and booking form interactions.
  - Anonymous draft redirection to login and clean restoration of schedule/area parameters.
  - Persisted confirmation screen loading directly from database state.

