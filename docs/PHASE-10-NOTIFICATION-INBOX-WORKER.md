# Phase 10 — Notification inbox and delivery worker

## Delivered Scope

Phase 10 implements an accessible, reliable, and privacy-preserving notification system for TrustLink participants. Booking requests, status transitions, and transaction milestones reach the responsible participant across both an in-app notification inbox and an idempotent background email delivery worker with retry limits, dead-letter failure tracking, and delivery observability.

Key delivered capabilities:

1. **In-App Notification Inbox (`/account/notifications`)**:
   - Filter tabs: All notifications and Unread notifications.
   - Live unread notification counter badge displayed in the navigation header across both customer account (`/account`) and provider workspace (`/dashboard`).
   - "Mark all as read" button and per-item "Mark as read" action.
   - Detailed notifications showing category badges (`BOOKING`, `TRANSACTION`, `SYSTEM`), operational notice indicators, formatted timestamps, and deep links to relevant bookings, provider requests, or transactions.
   - Assistive technology and accessibility support with honest empty states.

2. **User Notification Preferences (`/account/settings`)**:
   - Master toggle: `emailNotificationsEnabled` allowing users to pause non-essential notifications.
   - Granular category toggles:
     - `bookingUpdatesEmail`: Booking request, confirmation, decline, and cancellation notifications.
     - `transactionUpdatesEmail`: Milestone start, delivery review, payment hold, and approval notifications.
     - `marketingEmailsEnabled`: Marketplace updates, platform tips, and recommendations (opt-in by default).
   - **Operational Notices Guarantee**: Critical operational updates (such as booking confirmations, cancellations, dispute escalations, and security alerts) are flagged with `is_operational: true` and are **always delivered** regardless of user opt-out preferences.

3. **Idempotent Email Delivery Worker (`lib/notifications/delivery-worker.ts`)**:
   - Strict queue boundary: creating or dispatching a notification inserts an email delivery record into `public.email_deliveries` with `status: 'PENDING'`.
   - Worker claims batches using atomic state transition (`PENDING` -> `SENDING`) to avoid double-processing.
   - On successful dispatch, the record is marked `SENT` with `sent_at` timestamp.
   - On transient failure, `attempt_count` is incremented, `last_error` is recorded, and status is reset to `PENDING` for backoff retry.
   - On reaching `max_attempts` (default 3), status transitions to `FAILED` (dead letter).

4. **Delivery Observability & Health Tracking**:
   - Database RPC `tl_get_delivery_observability` and repository method `getDeliveryObservability()`.
   - Reports live counters for:
     - `inAppTotal` and `inAppUnread`
     - `emailPending`, `emailSending`, `emailSent`, `emailFailed`, and `emailSuppressed`
     - `recentFailures`: Detailed failure logs with error messages and attempt counts for audit.

5. **Privacy & Security Protection**:
   - Notification content never exposes private telephone numbers, physical street addresses, payment provider tokens, or internal URL secrets.
   - Deep links fail closed: if an unauthorized user attempts to view a booking, request, or transaction referenced by a deep link, the resource fails closed with 404 or authentication denial.

6. **Notification Matrix**:
   - **Booking Lifecycle**:
     - `REQUESTED`: Provider notified (`BOOKING_REQUEST_RECEIVED`) with deep link to `/dashboard/requests/[id]`.
     - `ACCEPTED`: Customer notified (`BOOKING_ACCEPTED`) with deep link to `/account/bookings/[id]`.
     - `DECLINED`: Customer notified (`BOOKING_DECLINED`) with provider's decline note.
     - `CANCELLED`: Counterpart notified (`BOOKING_CANCELLED`).
     - `EXPIRED`: Both participants notified (`BOOKING_EXPIRED`).
   - **Transaction Lifecycle**:
     - `JOB_ACCEPTED`: Provider notified (`TRANSACTION_ACCEPTED`).
     - `PAYMENT_RECORDED`: Customer notified (`PAYMENT_RECORDED`).
     - `DELIVERY_SUBMITTED`: Customer notified (`DELIVERY_SUBMITTED`).
     - `REVISION_REQUESTED`: Provider notified (`REVISION_REQUESTED`).
     - `DISPUTE_OPENED`: Counterpart & Admin notified (`DISPUTE_RAISED`).
     - `JOB_COMPLETED`: Customer notified (`TRANSACTION_COMPLETED`).

---

## Gate Verification

> **Gate Requirement**: Report in-app delivery and email delivery separately. An inserted intent is not a sent email.

- In-app notification creation and email delivery queueing are explicitly decoupled:
  1. An event triggers an immediate in-app notification insertion (`in_app_notifications`).
  2. Simultaneously, an email delivery intent is inserted into `email_deliveries` with status `PENDING` (`sent_at: null`).
  3. The Gate verification test (`tests/notifications-phase10.test.ts`) asserts that at this point `emailPending === 1` and `emailSent === 0`.
  4. Only after the email delivery worker executes is the delivery marked `SENT` with an authoritative `sent_at` timestamp.
  5. In-app read status (`read_at`) and email delivery status (`status`) are tracked and reported as distinct lifecycle metrics.

---

## Verification & Test Results

- `npm run lint`: **0 errors, 0 warnings**.
- `npm run typecheck`: **0 errors**.
- `npm test`: **105 passed, 0 failed** across all test suites.
- `npm run build`: **Next.js production build succeeded with Turbopack**.
- `npm run test:workflow`: **8/8 Playwright end-to-end browser workflows passed**.

