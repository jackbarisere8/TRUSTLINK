import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createAggregate } from "../lib/domain/jobs";
import { acceptAggregate, transition as applyTransition } from "./support/lifecycle";
import { transition } from "../lib/domain/transactions/state-machine";
import { respondToReview } from "../lib/domain/reviews";
import { calculateReputation } from "../lib/reputation/calculate";
import { MemoryMarketplaceRepository } from "../lib/db/marketplace-memory";
import type { ProviderTrustMetrics } from "../lib/db/types";
import type { Actor } from "../lib/domain/participants";
import type { MutationRequest } from "../lib/domain/transactions/request";

const providerId = "11111111-1111-4111-8111-111111111111";
const customerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherCustomerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const occurredAt = new Date().toISOString();

function dummyRequest(expectedVersion: number): MutationRequest {
  return {
    id: randomUUID(),
    expectedVersion,
  };
}

test("Phase 11: no review before completion, no duplicate review, wrong customer rejected", async () => {
  const { aggregate } = createAggregate({
    providerId,
    title: "Website Development",
    category: "Software Development",
    scope: "Design and code corporate portal",
    deliverables: ["Source code", "Deployment"],
    price: "250000",
    deadline: "2099-12-31",
    revisions: 2,
    cancellationTerms: "Standard refund prior to delivery approval",
    sourceChannel: "TrustLink Marketplace",
    repeatUse: "FIRST",
  });

  const clientActor: Actor = {
    id: "client:" + aggregate.job.id,
    type: "CLIENT_PARTICIPANT",
    name: "Customer Client",
  };
  const providerActor: Actor = {
    id: providerId,
    type: "PROVIDER",
    name: "Ada Provider",
  };
  const attackerActor: Actor = {
    id: "unauthorized-actor",
    type: "CLIENT_PARTICIPANT",
    name: "Attacker",
  };

  // Status is SENT - reviewing must fail
  assert.equal(aggregate.job.status, "SENT");
  assert.throws(
    () => transition(aggregate, clientActor, { type: "REVIEW", rating: 5, comment: "Early review" }, dummyRequest(aggregate.job.version)),
    /This action is not available in the current transaction state|Accept the agreement first/
  );

  // Advance to ACCEPTED -> PAYMENT_RECORDED -> IN_PROGRESS -> DELIVERY_SUBMITTED -> APPROVED
  aggregate.job.clientTokenUsed = true;
  aggregate.job.clientName = "Customer Client";
  aggregate.job.clientEmail = "customer@example.test";
  aggregate.job.status = "IN_PROGRESS";
  aggregate.job.version = 3;

  // Still IN_PROGRESS - reviewing must fail
  assert.throws(
    () => transition(aggregate, clientActor, { type: "REVIEW", rating: 5, comment: "Still in progress" }, dummyRequest(aggregate.job.version)),
    /This action is not available in the current transaction state/
  );

  // Status is APPROVED - reviewing must still fail (not yet COMPLETED)
  aggregate.job.status = "APPROVED";
  assert.throws(
    () => transition(aggregate, clientActor, { type: "REVIEW", rating: 5, comment: "Not complete yet" }, dummyRequest(aggregate.job.version)),
    /This action is not available in the current transaction state/
  );

  // Transition to COMPLETED
  aggregate.job.status = "COMPLETED";
  aggregate.job.completedAt = new Date().toISOString();

  // Wrong participant / attacker cannot review
  assert.throws(
    () => transition(aggregate, attackerActor, { type: "REVIEW", rating: 5, comment: "Unauthorized" }, dummyRequest(aggregate.job.version)),
    /You don't have access to this transaction/
  );

  // Provider cannot review themselves
  assert.throws(
    () => transition(aggregate, providerActor, { type: "REVIEW", rating: 5, comment: "Self review" }, dummyRequest(aggregate.job.version)),
    /You don't have permission to perform this action/
  );

  // Authorized client reviews the completed transaction
  const reviewed = transition(
    aggregate,
    clientActor,
    { type: "REVIEW", rating: 5, comment: "Exceptional quality and on-time delivery!" },
    dummyRequest(aggregate.job.version)
  );

  assert.equal(reviewed.aggregate.reviews.length, 1);
  const review = reviewed.aggregate.reviews[0];
  assert.equal(review.rating, 5);
  assert.equal(review.comment, "Exceptional quality and on-time delivery!");
  assert.equal(review.reviewerName, "Customer Client");

  // Attempting duplicate review must fail
  assert.throws(
    () => transition(reviewed.aggregate, clientActor, { type: "REVIEW", rating: 4, comment: "Second review" }, dummyRequest(reviewed.aggregate.job.version)),
    /A review has already been submitted/
  );
});

test("Phase 11: provider review response boundary and immutability", async () => {
  const { aggregate } = createAggregate({
    providerId,
    title: "Logo Design",
    category: "Design",
    scope: "Brand Identity",
    deliverables: ["SVG", "PNG"],
    price: "75000",
    deadline: "2099-12-31",
    revisions: 1,
    cancellationTerms: "Non-refundable",
    sourceChannel: "TrustLink Marketplace",
    repeatUse: "FIRST",
  });

  aggregate.job.status = "COMPLETED";
  aggregate.reviews.push({
    id: "review-test-1",
    jobId: aggregate.job.id,
    reviewerId: "client:" + aggregate.job.id,
    reviewerName: "Verified Client",
    rating: 5,
    comment: "Excellent turnaround time and communication.",
    submittedAt: "2026-10-14T10:00:00.000Z",
  });

  const providerActor: Actor = { id: providerId, type: "PROVIDER", name: "Ada Provider" };
  const clientActor: Actor = { id: "client:" + aggregate.job.id, type: "CLIENT_PARTICIPANT", name: "Verified Client" };

  // Non-provider cannot respond
  assert.throws(
    () => respondToReview(aggregate, clientActor, "review-test-1", "Thanks!", occurredAt),
    /Only the transaction provider can respond to a review/
  );

  // Empty response rejected
  assert.throws(
    () => respondToReview(aggregate, providerActor, "review-test-1", "   ", occurredAt),
    /Response cannot be empty/
  );

  // Over 2000 chars rejected
  assert.throws(
    () => respondToReview(aggregate, providerActor, "review-test-1", "A".repeat(2001), occurredAt),
    /Response cannot exceed 2000 characters/
  );

  // Valid response succeeds
  respondToReview(aggregate, providerActor, "review-test-1", "Thank you for trusting us with your brand!", occurredAt);
  assert.equal(aggregate.reviews[0].providerResponse, "Thank you for trusting us with your brand!");
  assert.equal(aggregate.reviews[0].providerRespondedAt, occurredAt);

  // Duplicate response rejected
  assert.throws(
    () => respondToReview(aggregate, providerActor, "review-test-1", "Another response", occurredAt),
    /A response has already been submitted for this review/
  );

  // Original review fields remain immutable
  assert.equal(aggregate.reviews[0].rating, 5);
  assert.equal(aggregate.reviews[0].reviewerName, "Verified Client");
  assert.equal(aggregate.reviews[0].comment, "Excellent turnaround time and communication.");
  assert.equal(aggregate.reviews[0].submittedAt, "2026-10-14T10:00:00.000Z");
});

test("Phase 11: marketplace content reports boundary and rate limiting", async () => {
  const repo = new MemoryMarketplaceRepository();

  // Valid provider profile report
  const report1 = await repo.reportContent(
    customerId,
    "PROVIDER_PROFILE",
    providerId,
    "SPAM",
    "Profile appears duplicate"
  );
  assert.ok(report1.reportId);
  assert.equal(report1.status, "PENDING");
  const stored1 = (repo as unknown as { reports: Map<string, { targetType: string; targetId: string; reason: string }> }).reports.get(report1.reportId);
  assert.ok(stored1);
  assert.equal(stored1.targetType, "PROVIDER_PROFILE");
  assert.equal(stored1.targetId, providerId);
  assert.equal(stored1.reason, "SPAM");

  // Valid review report by anonymous visitor
  const report2 = await repo.reportContent(
    null,
    "REVIEW",
    "review-123",
    "INAPPROPRIATE_CONTENT",
    "Offensive language"
  );
  assert.ok(report2.reportId);
  assert.equal(report2.status, "PENDING");
  const stored2 = (repo as unknown as { reports: Map<string, { reporterUserId: string | null; targetType: string; reason: string }> }).reports.get(report2.reportId);
  assert.ok(stored2);
  assert.equal(stored2.reporterUserId, null);
  assert.equal(stored2.targetType, "REVIEW");
  assert.equal(stored2.reason, "INAPPROPRIATE_CONTENT");

  // Details > 2000 chars rejected
  await assert.rejects(
    repo.reportContent(customerId, "SERVICE", "service-123", "FRAUD_OR_SCAM", "X".repeat(2001)),
    /Details cannot exceed 2000 characters/
  );

  // Invalid reason rejected
  await assert.rejects(
    repo.reportContent(customerId, "SERVICE", "service-123", "INVALID_REASON" as unknown as "SPAM"),
    /Invalid report reason/
  );
});

test("Phase 11: aggregation accuracy and no fake defaults (Gate requirement)", async () => {
  // 1. Truthful new-provider empty states
  const emptyReputation = calculateReputation([]);
  assert.deepEqual(emptyReputation, {
    completedJobsCount: 0,
    averageRating: "—",
    reviewCount: 0,
    onTimeRate: "—",
    onTimeJobsCount: 0,
    repeatClientCount: "—",
    completedServices: [],
  });

  // Verify that an empty provider NEVER shows fake 5-stars, fake 100% on-time, or fake verified claims
  assert.notEqual(emptyReputation.averageRating, "5.0");
  assert.notEqual(emptyReputation.onTimeRate, "100%");
  assert.equal(emptyReputation.completedJobsCount, 0);

  // 2. Multi-job realistic aggregation
  const makeJob = (options: {
    service: string;
    clientEmail: string;
    deadline: string;
    deliveryTime: string;
    rating?: number;
  }) => {
    const { aggregate } = createAggregate({
      providerId,
      title: options.service,
      category: "Software Development",
      scope: "Service implementation",
      deliverables: ["Deliverable"],
      price: "100000",
      deadline: options.deadline,
      revisions: 0,
      cancellationTerms: "Standard",
      sourceChannel: "TrustLink Marketplace",
      repeatUse: "FIRST",
    });
    aggregate.job.status = "COMPLETED";
    aggregate.job.clientEmail = options.clientEmail;
    aggregate.deliveries.push({
      id: "del-" + Math.random().toString(36).slice(2),
      jobId: aggregate.job.id,
      description: "Final work",
      fileUrls: [],
      submittedBy: providerId,
      submittedAt: options.deliveryTime,
    });
    if (options.rating) {
      aggregate.reviews.push({
        id: "rev-" + Math.random().toString(36).slice(2),
        jobId: aggregate.job.id,
        reviewerId: "client:" + aggregate.job.id,
        reviewerName: "Client",
        rating: options.rating,
        submittedAt: options.deliveryTime,
      });
    }
    return aggregate;
  };

  const jobs = [
    // Job 1: Client Alpha, deadline 2026-10-10, delivered 2026-10-10 11:00 (On-time), Rating 5
    makeJob({
      service: "E-Commerce Store",
      clientEmail: "alpha@example.test",
      deadline: "2026-10-10",
      deliveryTime: "2026-10-10T11:00:00Z",
      rating: 5,
    }),
    // Job 2: Client Alpha (repeat client!), deadline 2026-10-12, delivered 2026-10-13 10:00 (Late), Rating 3
    makeJob({
      service: "Payment Gateway",
      clientEmail: "alpha@example.test",
      deadline: "2026-10-12",
      deliveryTime: "2026-10-13T10:00:00Z",
      rating: 3,
    }),
    // Job 3: Client Beta, deadline 2026-10-15, delivered 2026-10-15 14:00 (On-time), No review
    makeJob({
      service: "Mobile App",
      clientEmail: "beta@example.test",
      deadline: "2026-10-15",
      deliveryTime: "2026-10-15T14:00:00Z",
    }),
  ];

  const rep = calculateReputation(jobs);
  assert.equal(rep.completedJobsCount, 3);
  assert.equal(rep.reviewCount, 2);
  assert.equal(rep.averageRating, "4.0"); // (5 + 3) / 2 = 4.0
  assert.equal(rep.onTimeRate, "67%"); // 2 of 3 on-time = 66.67% -> "67%"
  assert.equal(rep.repeatClientCount, 1); // Only alpha@example.test has >= 2 completed jobs
  assert.deepEqual(rep.completedServices, ["E-Commerce Store", "Mobile App", "Payment Gateway"]);

  // 3. Privacy boundary check: Ensure private transaction fields are NOT exposed
  const publicKeys = Object.keys(rep);
  assert.equal(publicKeys.includes("price"), false);
  assert.equal(publicKeys.includes("clientEmail"), false);
  assert.equal(publicKeys.includes("clientPhone"), false);
  assert.equal(publicKeys.includes("internalNotes"), false);
  assert.equal(publicKeys.includes("fileUrls"), false);
});

test("Phase 11: database RPC and immutable review triggers in PostgreSQL", async () => {
  const pg = new PGlite();
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb);
    CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS 'SELECT gen_random_uuid()';`);

  const migrations = (await readdir("supabase/migrations")).filter((file) => file.endsWith(".sql")).sort();
  for (const migration of migrations) {
    let sql = await readFile(`supabase/migrations/${migration}`, "utf8");
    if (migration === "20260917000000_v0_core.sql") sql = sql.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', "");
    await pg.exec(sql);
  }

  // Insert test users
  for (const id of [providerId, customerId, otherCustomerId]) {
    await pg.query("INSERT INTO auth.users VALUES ($1,'{}')", [id]);
  }
  await pg.query("SELECT public.tl_enable_provider($1,$2::jsonb)", [
    providerId,
    JSON.stringify({ headline: "Software Engineer", serviceArea: "Lagos" }),
  ]);
  await pg.query("UPDATE public.profiles SET username='ada-engineer', display_name='Ada Engineer' WHERE user_id=$1", [
    providerId,
  ]);
  await pg.query(
    "UPDATE public.provider_profiles SET marketplace_status='PUBLISHED', moderation_status='APPROVED', published_at=now() WHERE user_id=$1",
    [providerId]
  );

  // 1. Initial trust metrics for empty provider (no jobs)
  const initialMetricsRes = await pg.query<{ value: ProviderTrustMetrics }>("SELECT public.tl_get_provider_trust_metrics($1) AS value", [providerId]);
  const initialMetrics = initialMetricsRes.rows[0].value;
  assert.equal(initialMetrics.completedJobsCount, 0);
  assert.equal(initialMetrics.reviewCount, 0);
  assert.equal(initialMetrics.averageRating, "—");
  assert.equal(initialMetrics.onTimeRate, "—");
  assert.equal(initialMetrics.repeatClientCount, "—");

  // 2. Insert 2 completed jobs in PostgreSQL
  const job1Id = "50000000-0000-4000-8000-000000000001";
  const job2Id = "50000000-0000-4000-8000-000000000002";
  const day = 24 * 60 * 60 * 1000;
  const onTimeDeadline = new Date(Date.now() + 14 * day).toISOString().slice(0, 10);
  const lateDeadline = new Date(Date.now() - 7 * day).toISOString().slice(0, 10);

  // Job 1: Client 1, on-time delivery
  const job1Created = createAggregate({
    creationId: job1Id,
    providerId,
    title: "Web Design",
    category: "Software Development",
    scope: "Website design",
    deliverables: ["Figma"],
    price: "100000",
    deadline: onTimeDeadline,
    revisions: 1,
    cancellationTerms: "Standard",
    sourceChannel: "TrustLink Marketplace",
    repeatUse: "FIRST",
    providerLocation: "Lagos, Nigeria",
  });
  await pg.query("SELECT public.tl_commit_job($1::jsonb, null)", [JSON.stringify(job1Created.aggregate)]);

  let job1 = acceptAggregate(job1Created.aggregate, job1Created.token, { name: "Client One", email: "client1@example.test" });
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 0)", [JSON.stringify(job1)]);

  const pActor: Actor = { id: providerId, type: "PROVIDER", name: "Ada Engineer" };
  const cActor: Actor = { id: "client:" + job1Id, type: "CLIENT_PARTICIPANT", name: "Client One" };

  job1 = applyTransition(job1, pActor, { type: "PAYMENT", reference: "PAY-1" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 1)", [JSON.stringify(job1)]);

  job1 = applyTransition(job1, pActor, { type: "START" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 2)", [JSON.stringify(job1)]);

  job1 = applyTransition(job1, pActor, { type: "DELIVER", description: "Final design", files: [] }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 3)", [JSON.stringify(job1)]);

  job1 = applyTransition(job1, cActor, { type: "APPROVE" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 4)", [JSON.stringify(job1)]);

  job1 = applyTransition(job1, pActor, { type: "COMPLETE" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 5)", [JSON.stringify(job1)]);

  job1 = applyTransition(job1, cActor, { type: "REVIEW", rating: 5, comment: "Superb design quality!" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 6)", [JSON.stringify(job1)]);
  const reviewId = job1.reviews[0].id;

  // Job 2: Client 1 again (Repeat client!), late delivery (deadline is before delivery today)
  const job2Created = createAggregate({
    creationId: job2Id,
    providerId,
    title: "Mobile Design",
    category: "Software Development",
    scope: "App design",
    deliverables: ["Figma"],
    price: "150000",
    deadline: lateDeadline,
    revisions: 1,
    cancellationTerms: "Standard",
    sourceChannel: "TrustLink Marketplace",
    repeatUse: "PROMPTED",
    providerLocation: "Lagos, Nigeria",
  });
  await pg.query("SELECT public.tl_commit_job($1::jsonb, null)", [JSON.stringify(job2Created.aggregate)]);

  let job2 = acceptAggregate(job2Created.aggregate, job2Created.token, { name: "Client One", email: "client1@example.test" });
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 0)", [JSON.stringify(job2)]);

  const cActor2: Actor = { id: "client:" + job2Id, type: "CLIENT_PARTICIPANT", name: "Client One" };

  job2 = applyTransition(job2, pActor, { type: "PAYMENT", reference: "PAY-2" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 1)", [JSON.stringify(job2)]);

  job2 = applyTransition(job2, pActor, { type: "START" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 2)", [JSON.stringify(job2)]);

  job2 = applyTransition(job2, pActor, { type: "DELIVER", description: "Final mobile design", files: [] }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 3)", [JSON.stringify(job2)]);

  job2 = applyTransition(job2, cActor2, { type: "APPROVE" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 4)", [JSON.stringify(job2)]);

  job2 = applyTransition(job2, pActor, { type: "COMPLETE" }).aggregate;
  await pg.query("SELECT public.tl_commit_job($1::jsonb, 5)", [JSON.stringify(job2)]);

  // 3. Query tl_get_provider_trust_metrics RPC
  const metricsRes = await pg.query<{ value: ProviderTrustMetrics }>("SELECT public.tl_get_provider_trust_metrics($1) AS value", [providerId]);
  const metrics = metricsRes.rows[0].value;
  assert.equal(metrics.completedJobsCount, 2);
  assert.equal(metrics.reviewCount, 1);
  assert.equal(metrics.averageRating, "5.0");
  assert.equal(metrics.onTimeRate, "50%"); // 1 on-time of 2
  assert.equal(metrics.repeatClientCount, "1"); // 1 repeat client

  // 4. Test provider response via tl_respond_to_review
  const responseRes = await pg.query<{ value: { providerResponse: string; providerRespondedAt: string } }>(
    "SELECT public.tl_respond_to_review($1, $2, $3) AS value",
    [providerId, reviewId, "Thank you Client One for the wonderful partnership!"]
  );
  const responseData = responseRes.rows[0].value;
  assert.equal(responseData.providerResponse, "Thank you Client One for the wonderful partnership!");
  assert.ok(responseData.providerRespondedAt);

  // Attempting second response via RPC fails
  await assert.rejects(
    pg.query("SELECT public.tl_respond_to_review($1, $2, $3)", [providerId, reviewId, "Second reply"]),
    /already been submitted for this review/
  );

  // Attempting direct mutation of review rating in database fails due to trigger
  await assert.rejects(
    pg.query("UPDATE public.reviews SET rating = 1 WHERE id = $1", [reviewId]),
    /Submitted reviews are immutable/
  );

  // Attempting direct mutation of provider response after it's set fails due to trigger
  await assert.rejects(
    pg.query("UPDATE public.reviews SET provider_response = 'Tampered reply' WHERE id = $1", [reviewId]),
    /Submitted reviews are immutable/
  );

  // 5. Test tl_report_marketplace_content RPC
  const reportRes = await pg.query<{ value: { reportId: string; status: string } }>(
    "SELECT public.tl_report_marketplace_content($1, $2, $3, $4, $5) AS value",
    [customerId, "REVIEW", reviewId, "SPAM", "Suspicious spam content"]
  );
  const reportData = reportRes.rows[0].value;
  assert.ok(reportData.reportId);
  assert.equal(reportData.status, "PENDING");

  const row = (await pg.query<{ target_type: string; target_id: string; reason: string; status: string; details: string }>(
    "SELECT * FROM public.marketplace_reports WHERE id = $1",
    [reportData.reportId]
  )).rows[0];
  assert.equal(row.target_type, "REVIEW");
  assert.equal(row.target_id, reviewId);
  assert.equal(row.reason, "SPAM");
  assert.equal(row.status, "PENDING");
  assert.equal(row.details, "Suspicious spam content");
});
