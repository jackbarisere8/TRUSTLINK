import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryMarketplaceRepository } from "../lib/db/marketplace-memory";
import {
  checkSearchRateLimit,
  checkBookingCreationRateLimit,
  checkBookingMutationRateLimit,
} from "../lib/security/rate-limit";
import { processBookingExpirations } from "../lib/workers/booking-expiry-worker";
import { processEvidenceCleanup } from "../lib/workers/evidence-cleanup-worker";
import type { AdminAuditLogRecord, AdminReportItem } from "../lib/domain/bookings";

const adminId = "99999999-9999-4999-8999-999999999999";
const providerId = "11111111-1111-4111-8111-111111111111";
const customerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("Phase 12 Gate: Search abuse throttling enforces 60 requests per minute limit", async () => {
  const testIp = `10.0.0.${Math.floor(Math.random() * 200) + 1}`;

  // First 60 requests should pass
  for (let i = 0; i < 60; i++) {
    const allowed = await checkSearchRateLimit(testIp);
    assert.equal(allowed, true, `Request ${i + 1} should be allowed`);
  }

  // 61st request should be rejected by rate limiter
  const excessAllowed = await checkSearchRateLimit(testIp);
  assert.equal(excessAllowed, false, "Request 61 exceeding rate limit must be rejected");
});

test("Phase 12 Gate: Booking spam throttling enforces IP and account limits", async () => {
  const testIp = `10.1.0.${Math.floor(Math.random() * 200) + 1}`;
  const testAccountId = `acc-${Math.random().toString(36).substring(7)}`;

  // Up to 5 bookings per account per hour
  for (let i = 0; i < 5; i++) {
    await assert.doesNotReject(async () => {
      await checkBookingCreationRateLimit(testIp, testAccountId);
    }, `Booking ${i + 1} for account should be accepted`);
  }

  // 6th booking for same account should throw rate limit error
  await assert.rejects(async () => {
    await checkBookingCreationRateLimit(testIp, testAccountId);
  }, /Too many booking requests from this account/);
});

test("Phase 12 Gate: Booking mutation rate limiting blocks rapid state thrashing", async () => {
  const testBookingId = `bkg-${Math.random().toString(36).substring(7)}`;

  // Up to 20 mutations per booking within window
  for (let i = 0; i < 20; i++) {
    await assert.doesNotReject(async () => {
      await checkBookingMutationRateLimit(testBookingId);
    }, `Mutation ${i + 1} should be accepted`);
  }

  // 21st mutation should be throttled
  await assert.rejects(async () => {
    await checkBookingMutationRateLimit(testBookingId);
  }, /Too many updates to this booking/);
});

test("Phase 12: Provider moderation transitions, unpublishing, and audit trail", async () => {
  const repo = new MemoryMarketplaceRepository();

  // Seed provider
  repo.seedProvider(providerId, "Chidi Okafor", "chidi", true);

  // Initial provider status
  const initial = await repo.searchAdminRecords("PROVIDERS", "chidi");
  assert.equal(initial.items.length, 1);
  assert.equal(initial.items[0].moderationStatus, "APPROVED");
  assert.equal(initial.items[0].marketplaceStatus, "PUBLISHED");

  // Admin suspends provider
  const suspendResult = await repo.moderateProvider(
    adminId,
    providerId,
    "SUSPEND",
    "Repeated client complaints of non-delivery"
  );
  assert.equal(suspendResult.moderationStatus, "SUSPENDED");
  assert.equal(suspendResult.action, "SUSPEND");

  // Provider is now unpublished and suspended
  const afterSuspend = await repo.searchAdminRecords("PROVIDERS", "chidi");
  assert.equal(afterSuspend.items[0].moderationStatus, "SUSPENDED");
  assert.equal(afterSuspend.items[0].marketplaceStatus, "DRAFT");

  // Verify audit log entry was created
  const auditLogs = await repo.searchAdminRecords<AdminAuditLogRecord>("AUDIT_LOGS", "SUSPEND");
  assert.ok(auditLogs.items.length >= 1);
  const log = auditLogs.items.find((l: AdminAuditLogRecord) => l.targetId === providerId);
  assert.ok(log);
  assert.equal(log.adminUserId, adminId);
  assert.equal(log.action, "MODERATE_PROVIDER_SUSPEND");
  assert.equal(log.targetType, "PROVIDER");
  assert.equal(log.reason, "Repeated client complaints of non-delivery");
  const metadata = log.metadata as Record<string, string>;
  assert.equal(metadata.previousStatus, "APPROVED");
  assert.equal(metadata.newStatus, "SUSPENDED");

  // Admin reinstates provider after review
  const reinstateResult = await repo.moderateProvider(
    adminId,
    providerId,
    "REINSTATE",
    "Identity re-verified and compliance cleared"
  );
  assert.equal(reinstateResult.moderationStatus, "APPROVED");

  // Admin rejects provider
  const rejectResult = await repo.moderateProvider(
    adminId,
    providerId,
    "REJECT",
    "Terms of service violation confirmed"
  );
  assert.equal(rejectResult.moderationStatus, "REJECTED");
  const finalState = await repo.searchAdminRecords("PROVIDERS", "chidi");
  assert.equal(finalState.items[0].moderationStatus, "REJECTED");
  assert.equal(finalState.items[0].marketplaceStatus, "DRAFT");
});

test("Phase 12: Service moderation (REMOVE / FLAG / APPROVE) and audit history", async () => {
  const repo = new MemoryMarketplaceRepository();
  const serviceId = "srv-10000000-0000-4000-8000-000000000001";

  // Seed service
  repo.seedService(serviceId, providerId, "Plumbing & Pipe Repair", true);

  // Admin flags service for review
  const flagResult = await repo.moderateService(adminId, serviceId, "FLAG", "Misleading pricing details reported");
  assert.equal(flagResult.status, "ARCHIVED");
  assert.equal(flagResult.action, "FLAG");

  // Audit log created for service
  const serviceLogs = await repo.searchAdminRecords("AUDIT_LOGS", serviceId);
  assert.ok(serviceLogs.items.length >= 1);
  assert.equal(serviceLogs.items[0].targetType, "SERVICE");
  assert.equal(serviceLogs.items[0].action, "MODERATE_SERVICE_FLAG");

  // Admin re-approves service
  const approveResult = await repo.moderateService(adminId, serviceId, "APPROVE", "Pricing clarified by provider");
  assert.equal(approveResult.status, "PUBLISHED");
});

test("Phase 12: Content report submission, triage, and resolution workflow", async () => {
  const repo = new MemoryMarketplaceRepository();
  const reviewId = "rev-20000000-0000-4000-8000-000000000001";

  // User submits report
  const report = await repo.reportContent(
    customerId,
    "REVIEW",
    reviewId,
    "INAPPROPRIATE_CONTENT",
    "Contains defamatory statements about offline interactions"
  );
  assert.ok(report.reportId);
  assert.equal(report.status, "PENDING");

  // Search reports in admin
  const pendingReports = await repo.searchAdminRecords<AdminReportItem>("REPORTS", "", "PENDING");
  assert.ok(pendingReports.items.some((r: AdminReportItem) => r.id === report.reportId));

  // Admin triages report to ACTIONED
  const triageResult = await repo.triageReport(
    adminId,
    report.reportId,
    "ACTIONED",
    "Review hidden from public view and user notified",
    "Complied with defamation policy"
  );
  assert.equal(triageResult.status, "ACTIONED");
  assert.equal(triageResult.resolvedBy, adminId);
  assert.equal(triageResult.actionTaken, "Review hidden from public view and user notified");

  // Verify audit log recorded the triage event
  const triageLogs = await repo.searchAdminRecords("AUDIT_LOGS", report.reportId);
  assert.ok(triageLogs.items.length >= 1);
  assert.equal(triageLogs.items[0].action, "TRIAGE_REPORT_ACTIONED");
  assert.equal(triageLogs.items[0].targetType, "REPORT");
});

test("Phase 12: Stale booking expiry worker expires requests >72h and releases slot holds", async () => {
  const repo = new MemoryMarketplaceRepository();

  const staleBookingId = "bkg-stale-0001";
  const freshBookingId = "bkg-fresh-0002";
  const heldBookingId = "bkg-held-0003";

  const now = Date.now();
  const eightyHoursAgo = new Date(now - 80 * 60 * 60 * 1000).toISOString();
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const holdExpiredAt = new Date(now - 1 * 60 * 60 * 1000).toISOString(); // 1 hour ago expired

  // 1. Seed stale booking (>72h in REQUESTED status)
  repo.seedBooking({
    id: staleBookingId,
    publicId: "stale001",
    customerId,
    providerId,
    status: "REQUESTED",
    createdAt: eightyHoursAgo,
    requestedStart: new Date(now + 48 * 60 * 60 * 1000).toISOString(),
    durationMinutes: 60,
  });

  // 2. Seed fresh booking (2h old in REQUESTED status)
  repo.seedBooking({
    id: freshBookingId,
    publicId: "fresh002",
    customerId,
    providerId,
    status: "REQUESTED",
    createdAt: twoHoursAgo,
    requestedStart: new Date(now + 48 * 60 * 60 * 1000).toISOString(),
    durationMinutes: 60,
  });

  // 3. Seed TERMS_SENT booking with expired slot hold
  repo.seedBooking({
    id: heldBookingId,
    publicId: "held003",
    customerId,
    providerId,
    status: "TERMS_SENT",
    createdAt: eightyHoursAgo,
    requestedStart: new Date(now + 48 * 60 * 60 * 1000).toISOString(),
    durationMinutes: 60,
  });
  repo.seedSlotHold({
    bookingId: heldBookingId,
    status: "ACTIVE",
    expiresAt: holdExpiredAt,
  });

  // Run expiry worker
  const result = await processBookingExpirations(repo, { expiryIntervalHours: 72 });
  assert.equal(result.expiredRequestsCount, 2); // 1 stale requested + 1 expired hold
  assert.equal(result.releasedHoldsCount, 1);

  // Stale booking should now be EXPIRED
  const staleBkg = await repo.getBooking(staleBookingId, { type: "ADMIN", id: adminId });
  assert.equal(staleBkg?.status, "EXPIRED");

  // Fresh booking should remain REQUESTED
  const freshBkg = await repo.getBooking(freshBookingId, { type: "ADMIN", id: adminId });
  assert.equal(freshBkg?.status, "REQUESTED");

  // Slot hold should be RELEASED
  const hold = repo.holdFor(heldBookingId);
  assert.equal(hold?.status, "RELEASED");
});

test("Phase 12: Delivery observability, dead-letter queue, and email retry", async () => {
  const repo = new MemoryMarketplaceRepository();

  // Dispatch an in-app notification & queue email delivery
  repo.dispatchNotification({
    recipientUserId: customerId,
    actorId: providerId,
    actorType: "PROVIDER",
    sourceType: "BOOKING",
    bookingId: "bkg-123",
    notificationKind: "TERMS_READY",
    title: "Terms ready for review",
    body: "Provider has sent final terms for your booking.",
    deepLink: "/dashboard/bookings/bkg-123",
    isOperational: true,
  });

  // Initial observability
  const obsInitial = await repo.getDeliveryObservability();
  assert.equal(obsInitial.emailPending, 1);
  assert.equal(obsInitial.emailFailed, 0);

  // Claim pending delivery
  const claimed = await repo.claimPendingEmailDeliveries(10);
  assert.equal(claimed.length, 1);
  const deliveryId = claimed[0].id;

  // Simulate 3 failures to trigger dead-letter FAILED status
  await repo.completeEmailDelivery(deliveryId, { success: false, error: "Connection refused" });
  await repo.completeEmailDelivery(deliveryId, { success: false, error: "Connection timed out" });
  await repo.completeEmailDelivery(deliveryId, { success: false, error: "550 User unknown" });

  // Verify dead-letter queue reflects the failure
  const obsFailed = await repo.getDeliveryObservability();
  assert.equal(obsFailed.emailFailed, 1);
  assert.ok(obsFailed.recentFailures.length >= 1);
  assert.equal(obsFailed.recentFailures[0].id, deliveryId);
  assert.equal(obsFailed.recentFailures[0].lastError, "550 User unknown");
  assert.equal(obsFailed.recentFailures[0].attemptCount, 3);

  // Admin triggers retry on dead-letter delivery
  const retrySuccess = await repo.retryFailedEmail(deliveryId);
  assert.equal(retrySuccess, true);

  // Delivery is back in PENDING with attempts reset
  const obsRetried = await repo.getDeliveryObservability();
  assert.equal(obsRetried.emailFailed, 0);
  assert.equal(obsRetried.emailPending, 1);
});

test("Phase 12: System health monitoring endpoint stats calculation", async () => {
  const repo = new MemoryMarketplaceRepository();

  const health = await repo.getSystemHealth();
  assert.ok(["HEALTHY", "WARNING", "DEGRADED"].includes(health.overallStatus));
  assert.equal(health.databaseStatus, "HEALTHY");
  assert.equal(typeof health.emailQueue.pending, "number");
  assert.equal(typeof health.emailQueue.failed, "number");
  assert.equal(typeof health.emailQueue.sent, "number");
  assert.equal(typeof health.operations.openDisputes, "number");
  assert.equal(typeof health.operations.pendingReports, "number");
  assert.equal(typeof health.operations.pendingBookings, "number");
  assert.equal(typeof health.operations.activeSlotHolds, "number");
  assert.equal(typeof health.operations.suspendedProviders, "number");
  assert.ok(health.timestamp);
});

test("Phase 12: Orphan evidence cleanup worker execution (dry-run)", async () => {
  const repo = new MemoryMarketplaceRepository();
  const cleanup = await processEvidenceCleanup(repo, { adminId, dryRun: true });
  assert.equal(cleanup.dryRun, true);
  assert.equal(typeof cleanup.cleanedCount, "number");
  assert.ok(Array.isArray(cleanup.details));
});
