import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryMarketplaceRepository } from "../lib/db/marketplace-memory";
import { MockEmailSender, processEmailDeliveries } from "../lib/notifications/delivery-worker";
import { notificationIntentsForEvent } from "../lib/notifications";
import type { TrustEventRecord } from "../lib/db/types";

const providerId = "11111111-1111-4111-8111-111111111111";
const otherProviderId = "22222222-2222-4222-8222-222222222222";
const customerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherCustomerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const bookingId = "40000000-0000-4000-8000-000000000001";
const jobId = "50000000-0000-4000-8000-000000000001";

test("Phase 10: one intent per unique event/recipient and idempotent dispatches", async () => {
  const repo = new MemoryMarketplaceRepository();

  // Initial unread count should be 0
  const initialUnread = await repo.getUnreadNotificationCount(providerId);
  assert.equal(initialUnread, 0);

  // Dispatch a booking request notification to provider
  repo.dispatchNotification({
    recipientUserId: providerId,
    actorId: customerId,
    actorType: "CUSTOMER",
    sourceType: "BOOKING",
    bookingId,
    notificationKind: "BOOKING_REQUEST_RECEIVED",
    title: "New booking request received",
    body: "A customer placed a booking request for your service.",
    deepLink: `/dashboard/requests/${bookingId}`,
    isOperational: true,
    category: "BOOKING_UPDATES",
  });

  const list = await repo.listInAppNotifications(providerId);
  assert.equal(list.totalCount, 1);
  assert.equal(list.unreadCount, 1);
  assert.equal(list.notifications[0].title, "New booking request received");
  assert.equal(list.notifications[0].isOperational, true);
  assert.equal(list.notifications[0].deepLink, `/dashboard/requests/${bookingId}`);

  // Re-dispatching with the same bookingId and recipient is idempotent
  repo.dispatchNotification({
    recipientUserId: providerId,
    actorId: customerId,
    actorType: "CUSTOMER",
    sourceType: "BOOKING",
    bookingId,
    notificationKind: "BOOKING_REQUEST_RECEIVED",
    title: "New booking request received",
    body: "A customer placed a booking request for your service.",
    deepLink: `/dashboard/requests/${bookingId}`,
    isOperational: true,
    category: "BOOKING_UPDATES",
  });

  const listAfterReplay = await repo.listInAppNotifications(providerId);
  assert.equal(listAfterReplay.totalCount, 1, "Duplicate notification intent was prevented");

  // Email delivery queue has exactly one pending email
  const obs = await repo.getDeliveryObservability();
  assert.equal(obs.emailPending, 1);

  // Claiming transitions the pending record to SENDING for processing
  const claimedEmails = await repo.claimPendingEmailDeliveries();
  assert.equal(claimedEmails.length, 1);
  assert.equal(claimedEmails[0].recipientUserId, providerId);
  assert.equal(claimedEmails[0].status, "SENDING");
});

test("Phase 10: retry without duplicate sends", async () => {
  const repo = new MemoryMarketplaceRepository();
  const sender = new MockEmailSender();

  repo.dispatchNotification({
    recipientUserId: customerId,
    actorId: providerId,
    actorType: "PROVIDER",
    sourceType: "BOOKING",
    bookingId,
    notificationKind: "BOOKING_ACCEPTED",
    title: "Booking request accepted",
    body: "Your booking request has been accepted.",
    deepLink: `/account/bookings/${bookingId}`,
    isOperational: true,
    category: "BOOKING_UPDATES",
  });

  // First worker run delivers email
  const result1 = await processEmailDeliveries(repo, sender);
  assert.equal(result1.processed, 1);
  assert.equal(result1.succeeded, 1);
  assert.equal(result1.failed, 0);
  assert.equal(sender.sent.length, 1);
  assert.equal(sender.sent[0].subject, "Booking request accepted");

  // Subsequent run should find no pending emails and not send duplicate email
  const result2 = await processEmailDeliveries(repo, sender);
  assert.equal(result2.processed, 0);
  assert.equal(result2.succeeded, 0);
  assert.equal(sender.sent.length, 1, "No duplicate email was sent");
});

test("Phase 10: failed provider behavior with retry limits and failure records", async () => {
  const repo = new MemoryMarketplaceRepository();
  const failingSender = new MockEmailSender(true, "SMTP transport unreachable");

  repo.dispatchNotification({
    recipientUserId: customerId,
    sourceType: "SYSTEM",
    notificationKind: "SECURITY_ALERT",
    title: "Security notice",
    body: "Account security notification.",
    deepLink: "/account/settings",
    isOperational: true,
  });

  // Attempt 1 fails (retried, not dead-lettered)
  const run1 = await processEmailDeliveries(repo, failingSender);
  assert.equal(run1.processed, 1);
  assert.equal(run1.retried, 1);
  assert.equal(run1.failed, 0);

  let obs = await repo.getDeliveryObservability();
  assert.equal(obs.emailPending, 1); // Still pending retry (attempt 1 of 3)
  assert.equal(obs.emailFailed, 0);

  // Attempt 2 fails (retried, not dead-lettered)
  const run2 = await processEmailDeliveries(repo, failingSender);
  assert.equal(run2.processed, 1);
  assert.equal(run2.retried, 1);
  assert.equal(run2.failed, 0);

  // Attempt 3 fails (max attempts reached -> status FAILED)
  const run3 = await processEmailDeliveries(repo, failingSender);
  assert.equal(run3.processed, 1);
  assert.equal(run3.retried, 0);
  assert.equal(run3.failed, 1);

  obs = await repo.getDeliveryObservability();
  assert.equal(obs.emailPending, 0);
  assert.equal(obs.emailFailed, 1);
  assert.equal(obs.recentFailures.length, 1);
  assert.match(obs.recentFailures[0].lastError || "", /SMTP transport unreachable/);
  assert.equal(obs.recentFailures[0].attemptCount, 3);
});

test("Phase 10: unauthorized deep links fail closed and protect user isolation", async () => {
  const repo = new MemoryMarketplaceRepository();

  // Create notifications with deep links for customerId and providerId
  repo.dispatchNotification({
    recipientUserId: customerId,
    sourceType: "BOOKING",
    bookingId,
    notificationKind: "BOOKING_REQUEST_CREATED",
    title: "Booking submitted",
    body: "Your booking request is being reviewed.",
    deepLink: `/account/bookings/${bookingId}`,
    isOperational: true,
    category: "BOOKING_UPDATES",
  });

  // An unauthorized actor cannot see customerId's in-app notifications
  const otherCustomerList = await repo.listInAppNotifications(otherCustomerId);
  assert.equal(otherCustomerList.totalCount, 0);
  assert.equal(otherCustomerList.notifications.length, 0);

  // Customer booking retrieval fails closed for unauthorized customer
  const unauthorizedBooking = await repo.getCustomerBooking(bookingId, otherCustomerId);
  assert.equal(unauthorizedBooking, null, "Unauthorized customer cannot read booking from deep link ID");

  // Provider request retrieval fails closed for unauthorized provider
  const unauthorizedRequest = await repo.getProviderRequest(bookingId, otherProviderId);
  assert.equal(unauthorizedRequest, null, "Unauthorized provider cannot read request from deep link ID");
});

test("Phase 10: preference enforcement suppresses optional emails while preserving required operational notices", async () => {
  const repo = new MemoryMarketplaceRepository();

  // User opts out of optional booking updates and marketing
  await repo.updateNotificationPreferences(customerId, {
    emailNotificationsEnabled: true,
    bookingUpdatesEmail: false,
    transactionUpdatesEmail: true,
    marketingEmailsEnabled: false,
  });

  // Optional booking notification is dispatched
  repo.dispatchNotification({
    recipientUserId: customerId,
    sourceType: "BOOKING",
    bookingId,
    notificationKind: "BOOKING_TIP",
    title: "Tip for your upcoming booking",
    body: "Here are some tips for preparing for your appointment.",
    deepLink: `/account/bookings/${bookingId}`,
    isOperational: false,
    category: "BOOKING_UPDATES",
  });

  // Required operational notice is dispatched
  repo.dispatchNotification({
    recipientUserId: customerId,
    sourceType: "BOOKING",
    bookingId,
    notificationKind: "BOOKING_CANCELLED",
    title: "Booking cancelled",
    body: "The booking has been cancelled and any held funds released.",
    deepLink: `/account/bookings/${bookingId}`,
    isOperational: true,
    category: "BOOKING_UPDATES",
  });

  const obs = await repo.getDeliveryObservability();
  assert.equal(obs.emailSuppressed, 1, "Optional email was suppressed by preference");
  assert.equal(obs.emailPending, 1, "Operational email was queued despite preference");

  // Both still exist in-app
  const inApp = await repo.listInAppNotifications(customerId);
  assert.equal(inApp.totalCount, 2, "In-app inbox receives both notifications");
});

test("Phase 10: request and transaction notification matrix", async () => {
  // Test booking notification types
  const bookingEvents = [
    { kind: "BOOKING_REQUEST_RECEIVED", operational: true },
    { kind: "BOOKING_ACCEPTED", operational: true },
    { kind: "BOOKING_DECLINED", operational: true },
    { kind: "BOOKING_CANCELLED", operational: true },
    { kind: "BOOKING_EXPIRED", operational: true },
  ];

  for (const item of bookingEvents) {
    const repo = new MemoryMarketplaceRepository();
    repo.dispatchNotification({
      recipientUserId: providerId,
      sourceType: "BOOKING",
      bookingId,
      notificationKind: item.kind,
      title: `Notice: ${item.kind}`,
      body: "Content without private telephone or tokens.",
      deepLink: `/dashboard/requests/${bookingId}`,
      isOperational: item.operational,
      category: "BOOKING_UPDATES",
    });

    const list = await repo.listInAppNotifications(providerId);
    assert.equal(list.totalCount, 1);
    assert.equal(list.notifications[0].notificationKind, item.kind);
    // Ensure no private secrets or phone numbers in notification content
    assert.doesNotMatch(list.notifications[0].body, /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/);
  }

  // Test transaction notification derivation from immutable trust events
  function makeTrustEvent(eventType: TrustEventRecord["eventType"], actorType: TrustEventRecord["actorType"] = "PROVIDER"): TrustEventRecord {
    return {
      id: `ev-${eventType}`,
      jobId,
      actorId: providerId,
      actorType,
      eventType,
      eventSequence: 1,
      occurredAt: "2026-10-15T12:00:00.000Z",
      metadata: {},
      createdAt: "2026-10-15T12:00:00.000Z",
    };
  }

  const transactionCases: Array<[TrustEventRecord, Array<[string, string]>]> = [
    [makeTrustEvent("JOB_ACCEPTED", "CLIENT_PARTICIPANT"), [["TRANSACTION_ACCEPTED", "PROVIDER"]]],
    [makeTrustEvent("PAYMENT_RECORDED"), [["PAYMENT_RECORDED", "CLIENT_PARTICIPANT"]]],
    [makeTrustEvent("DELIVERY_SUBMITTED"), [["DELIVERY_SUBMITTED", "CLIENT_PARTICIPANT"]]],
    [makeTrustEvent("REVISION_REQUESTED", "CLIENT_PARTICIPANT"), [["REVISION_REQUESTED", "PROVIDER"]]],
    [makeTrustEvent("DISPUTE_OPENED", "CLIENT_PARTICIPANT"), [["DISPUTE_RAISED", "PROVIDER"], ["DISPUTE_RAISED", "ADMIN"]]],
    [makeTrustEvent("DISPUTE_OPENED", "PROVIDER"), [["DISPUTE_RAISED", "CLIENT_PARTICIPANT"], ["DISPUTE_RAISED", "ADMIN"]]],
    [makeTrustEvent("JOB_COMPLETED"), [["TRANSACTION_COMPLETED", "CLIENT_PARTICIPANT"]]],
  ];

  for (const [evt, expectedIntents] of transactionCases) {
    const intents = notificationIntentsForEvent(evt);
    assert.deepEqual(
      intents.map((i) => [i.notificationKind, i.recipientRole]),
      expectedIntents
    );
  }
});

test("Phase 10 Gate: Report in-app delivery and email delivery separately; inserted intent is not a sent email", async () => {
  const repo = new MemoryMarketplaceRepository();
  const sender = new MockEmailSender();

  // Initially: 0 in-app, 0 email
  let obs = await repo.getDeliveryObservability();
  assert.equal(obs.inAppTotal, 0);
  assert.equal(obs.emailPending, 0);
  assert.equal(obs.emailSent, 0);

  // 1. Dispatch notification
  repo.dispatchNotification({
    recipientUserId: customerId,
    sourceType: "BOOKING",
    bookingId,
    notificationKind: "BOOKING_ACCEPTED",
    title: "Booking confirmed",
    body: "Your booking has been accepted by the provider.",
    deepLink: `/account/bookings/${bookingId}`,
    isOperational: true,
    category: "BOOKING_UPDATES",
  });

  // In-app is delivered immediately (1 in-app, unread)
  const inAppList = await repo.listInAppNotifications(customerId);
  assert.equal(inAppList.totalCount, 1);
  assert.equal(inAppList.unreadCount, 1);
  assert.equal(inAppList.notifications[0].readAt, null);

  // Email delivery is only an INSERTED INTENT (PENDING), NOT A SENT EMAIL
  obs = await repo.getDeliveryObservability();
  assert.equal(obs.inAppTotal, 1, "In-app delivery recorded");
  assert.equal(obs.emailPending, 1, "Email delivery intent queued as PENDING");
  assert.equal(obs.emailSent, 0, "GATE CHECK: An inserted intent is NOT a sent email");

  // 2. Worker runs to send the queued email
  const workerReport = await processEmailDeliveries(repo, sender);
  assert.equal(workerReport.processed, 1);
  assert.equal(workerReport.succeeded, 1);

  // Now email is marked SENT with sentAt timestamp
  obs = await repo.getDeliveryObservability();
  assert.equal(obs.emailPending, 0);
  assert.equal(obs.emailSent, 1, "GATE CHECK: Email is reported as SENT only after worker delivery");

  // 3. Mark in-app notification read
  const marked = await repo.markNotificationRead(inAppList.notifications[0].id, customerId);
  assert.equal(marked, true);

  const updatedInApp = await repo.listInAppNotifications(customerId);
  assert.equal(updatedInApp.unreadCount, 0);
  assert.notEqual(updatedInApp.notifications[0].readAt, null);

  // In-app read state change did not alter email sent metrics
  obs = await repo.getDeliveryObservability();
  assert.equal(obs.inAppUnread, 0);
  assert.equal(obs.emailSent, 1);
});
