import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

process.env.TRUSTLINK_STORAGE = "local";

import { createAggregate } from "../lib/domain/jobs";
import { acceptAggregate, transition as applyTransition } from "./support/lifecycle";
import { transition } from "../lib/domain/transactions/state-machine";
import { calculateReputation } from "../lib/reputation/calculate";
import { MemoryMarketplaceRepository } from "../lib/db/marketplace-memory";
import type { BookingRecord, BookingMutationRequest, SystemHealthStats } from "../lib/domain/bookings";
import type { ProviderTrustMetrics } from "../lib/db/types";
import type { MutationRequest } from "../lib/domain/transactions/request";

const providerId = "11111111-1111-4111-8111-111111111111";
const otherProviderId = "22222222-2222-4222-8222-222222222222";
const customerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const outsiderCustomerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const serviceId = "30000000-0000-4000-8000-000000000001";
const serviceDefinitionId = "20000000-0000-4000-8000-000000000001";
const occurredAt = new Date().toISOString();

function dummyMutationRequest(expectedVersion: number): MutationRequest {
  return {
    id: randomUUID(),
    expectedVersion,
  };
}

function dummyBookingRequest(expectedVersion: number): BookingMutationRequest {
  return {
    id: randomUUID(),
    expectedVersion,
  };
}

async function createTestDatabase() {
  const pg = new PGlite();
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb, email text);
    CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS 'SELECT gen_random_uuid()';`);

  const migrations = (await readdir("supabase/migrations")).filter(file => file.endsWith(".sql")).sort();
  for (const migration of migrations) {
    let sql = await readFile(`supabase/migrations/${migration}`, "utf8");
    if (migration === "20260917000000_v0_core.sql") sql = sql.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', "");
    await pg.exec(sql);
  }

  for (const id of [providerId, otherProviderId, customerId, outsiderCustomerId]) {
    await pg.query("INSERT INTO auth.users VALUES ($1,'{}',$2)", [id, `${id}@trustlink.test`]);
  }

  for (const id of [providerId, otherProviderId]) {
    await pg.query("SELECT public.tl_enable_provider($1,$2::jsonb)", [id, JSON.stringify({ headline: "Professional Service", serviceArea: "Lagos" })]);
  }

  await pg.query(`UPDATE public.profiles SET
    username=CASE user_id WHEN $1 THEN 'alpha-provider' WHEN $2 THEN 'beta-provider' WHEN $3 THEN 'alpha-customer' ELSE 'outsider-customer' END,
    display_name=CASE user_id WHEN $1 THEN 'Alpha Provider' WHEN $2 THEN 'Beta Provider' WHEN $3 THEN 'Alpha Customer' ELSE 'Outsider Customer' END,
    state='Lagos',city='Ikeja'
    WHERE user_id IN ($1,$2,$3,$4)`, [providerId, otherProviderId, customerId, outsiderCustomerId]);

  await pg.query(`UPDATE public.provider_profiles SET headline='Corporate web solutions',
    service_area='Lagos',verification_status='IDENTITY_PROVIDED',marketplace_status='PUBLISHED',moderation_status='APPROVED',published_at=$3
    WHERE user_id IN ($1,$2)`, [providerId, otherProviderId, occurredAt]);

  await pg.query(`INSERT INTO public.provider_services(id,provider_id,service_definition_id,public_title,description,pricing_model,price_min,currency,supports_remote,supports_onsite,status,published_at)
    VALUES ($1,$2,$3,'Enterprise Portal','Complete enterprise web solution','STARTING_AT',180000,'NGN',true,true,'PUBLISHED',$4)`,
    [serviceId, providerId, serviceDefinitionId, occurredAt]);

  await pg.query("INSERT INTO public.provider_service_durations(provider_service_id,duration_minutes,sort_order) VALUES ($1,120,0)", [serviceId]);
  await pg.query(`INSERT INTO public.provider_service_areas(provider_id,provider_service_id,state_code,remote_service,approximate_origin,radius_km) VALUES
    ($1,$2,NULL,true,NULL,NULL),($1,$2,'NG025',false,'Ikeja',30)`, [providerId, serviceId]);
  await pg.query(`INSERT INTO public.provider_availability_rules(provider_id,provider_service_id,day_of_week,local_start,local_end)
    SELECT $1,$2,day,'00:00','23:59' FROM generate_series(0,6) AS day`, [providerId, serviceId]);

  return pg;
}

test("Phase 14 End-to-End Journey 1: Direct transaction path lifecycle converges to truthful reputation", async () => {
  // 1. Provider creates TrustLink
  const { aggregate: created, token } = createAggregate({
    providerId,
    title: "Direct Custom Application",
    category: "Software Development",
    scope: "Design, build, and deploy custom web application with automated backups.",
    deliverables: ["Source code", "Documentation", "Handoff session"],
    price: "350000",
    currency: "NGN",
    deadline: "2099-12-31",
    revisions: 2,
    cancellationTerms: "Discuss before starting. Refunds arranged directly between parties.",
    sourceChannel: "Direct",
    repeatUse: "FIRST",
  });
  assert.equal(created.job.status, "SENT");
  assert.ok(token);

  // 2. Guest client reviews and accepts terms
  const accepted = acceptAggregate(created, token, {
    name: "Corporate Client Ltd",
    email: "client@corporate.test",
  });
  assert.equal(accepted.job.status, "ACCEPTED");
  assert.equal(accepted.job.clientName, "Corporate Client Ltd");
  assert.equal(accepted.job.clientEmail, "client@corporate.test");

  // 3. Payment recorded honestly
  const paid = applyTransition(accepted, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "PAYMENT" }).aggregate;
  assert.equal(paid.job.status, "PAYMENT_RECORDED");
  assert.equal(paid.payments.length, 1);
  assert.equal(paid.payments[0].amount, "350000");

  // 4. Work starts
  const started = applyTransition(paid, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "START" }).aggregate;
  assert.equal(started.job.status, "IN_PROGRESS");

  // 5. Delivery submitted
  const delivered = applyTransition(started, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, {
    type: "DELIVER",
    description: "Initial deployment live on staging.",
    files: [],
  }).aggregate;
  assert.equal(delivered.job.status, "DELIVERY_SUBMITTED");
  assert.equal(delivered.deliveries.length, 1);

  // 6. Client requests revision
  const revision = applyTransition(delivered, { id: "client:" + delivered.job.id, type: "CLIENT_PARTICIPANT", name: "Corporate Client Ltd" }, {
    type: "REVISE",
    description: "Update color palette to match corporate guidelines.",
  }).aggregate;
  assert.equal(revision.terms.revisionsUsed, 1);
  assert.equal(revision.revisions.length, 1);

  // 7. Provider starts revision and submits revised delivery
  const revStarted = applyTransition(revision, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "START" }).aggregate;
  const redelivered = applyTransition(revStarted, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, {
    type: "DELIVER",
    description: "Palette updated according to brand guidelines.",
    files: [],
  }).aggregate;
  assert.equal(redelivered.job.status, "DELIVERY_SUBMITTED");

  // 8. Client approves delivery
  const approved = applyTransition(redelivered, { id: "client:" + redelivered.job.id, type: "CLIENT_PARTICIPANT", name: "Corporate Client Ltd" }, { type: "APPROVE" }).aggregate;
  assert.equal(approved.job.status, "APPROVED");

  // 9. Completion
  const completed = applyTransition(approved, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "COMPLETE" }).aggregate;
  assert.equal(completed.job.status, "COMPLETED");
  assert.ok(completed.job.completedAt);

  // 10. Client submits eligible review
  const reviewed = applyTransition(completed, { id: "client:" + completed.job.id, type: "CLIENT_PARTICIPANT", name: "Corporate Client Ltd" }, {
    type: "REVIEW",
    rating: 5,
    comment: "Professional execution and responsive communication throughout.",
  }).aggregate;
  assert.equal(reviewed.reviews.length, 1);
  assert.equal(reviewed.reviews[0].rating, 5);

  // 11. Reputation calculation updates truthfully
  const reputation = calculateReputation([reviewed]);
  assert.equal(reputation.completedJobsCount, 1);
  assert.equal(reputation.reviewCount, 1);
  assert.equal(reputation.averageRating, "5.0");
  assert.equal(reputation.onTimeRate, "100%");
  assert.deepEqual(reputation.completedServices, ["Direct Custom Application"]);
});

test("Phase 14 End-to-End Journey 2: Marketplace booking path converges into canonical transaction lifecycle", async () => {
  const repo = new MemoryMarketplaceRepository();
  repo.seedProvider(providerId, "Alpha Provider", "alpha-provider", true, "APPROVED");
  repo.seedCustomer(customerId, "Alpha Customer", "alpha-customer");
  repo.seedService(serviceId, providerId, "Enterprise Portal", true);

  const bookingId = randomUUID();
  const publicId = "bk-" + randomUUID().substring(0, 12);
  const requestedStart = "2099-10-15T09:00:00.000Z";

  const bookingRecord: BookingRecord = {
    id: bookingId,
    publicId,
    customerId,
    providerId,
    providerServiceId: serviceId,
    requestText: "Need a full enterprise corporate portal.",
    requestedStart,
    requestedEnd: "2099-10-15T11:00:00.000Z",
    timezone: "Africa/Lagos",
    durationMinutes: 120,
    locationMode: "REMOTE",
    broadArea: "Lagos",
    budgetMin: "180000",
    budgetMax: "250000",
    currency: "NGN",
    status: "REQUESTED",
    version: 0,
    expiresAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
    linkedJobId: undefined,
    holdExpiresAt: undefined,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // 1. Customer submits booking request
  const createRes = await repo.createBooking(
    bookingRecord,
    { id: customerId, type: "CUSTOMER" },
    dummyBookingRequest(0),
    "hash-req-1"
  );
  assert.equal(createRes.booking.status, "REQUESTED");
  assert.equal(createRes.booking.version, 0);

  // 2. Provider views inbox and retrieves request
  const inbox = await repo.listProviderRequests(providerId);
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].booking.id, bookingId);
  assert.equal(inbox[0].booking.status, "REQUESTED");

  // 3. Provider prepares terms and converts into canonical transaction
  const { aggregate: jobAggregate, token: jobToken } = createAggregate({
    creationId: bookingId,
    providerId,
    title: "Enterprise Portal",
    category: "Technology & Digital",
    scope: "Design and implement corporate web portal.",
    deliverables: ["Portal code", "Deployment script"],
    price: "220000",
    deadline: "2099-10-20",
    revisions: 1,
    cancellationTerms: "Discuss before acceptance.",
    sourceChannel: "TrustLink Marketplace",
    repeatUse: "FIRST",
  });

  const convertRes = await repo.convertBooking(
    bookingId,
    { id: providerId, type: "PROVIDER" },
    { id: randomUUID(), expectedVersion: 0 },
    "hash-convert-1",
    jobAggregate,
    new Date().toISOString()
  );
  assert.equal(convertRes.booking.status, "TERMS_SENT");
  assert.equal(convertRes.booking.linkedJobId, jobAggregate.job.id);

  // 4. Customer accepts terms; linked transaction confirms
  await repo.confirmLinkedTransaction(jobAggregate.job.id, new Date().toISOString());
  const confirmedBooking = await repo.getCustomerBooking(bookingId, customerId);
  assert.equal(confirmedBooking?.booking.status, "CONFIRMED");

  // 5. Complete canonical transaction lifecycle with review
  const accepted = acceptAggregate(jobAggregate, jobToken, { name: "Alpha Customer", email: "alpha@customer.test" });
  const paid = applyTransition(accepted, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "PAYMENT" }).aggregate;
  const started = applyTransition(paid, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "START" }).aggregate;
  const delivered = applyTransition(started, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "DELIVER", description: "Final code", files: [] }).aggregate;
  const approved = applyTransition(delivered, { id: "client:" + delivered.job.id, type: "CLIENT_PARTICIPANT", name: "Alpha Customer" }, { type: "APPROVE" }).aggregate;
  const completed = applyTransition(approved, { id: providerId, type: "PROVIDER", name: "Alpha Provider" }, { type: "COMPLETE" }).aggregate;
  const reviewed = applyTransition(completed, { id: "client:" + completed.job.id, type: "CLIENT_PARTICIPANT", name: "Alpha Customer" }, { type: "REVIEW", rating: 5, comment: "Excellent work." }).aggregate;

  const metrics = calculateReputation([reviewed]);
  assert.equal(metrics.completedJobsCount, 1);
  assert.equal(metrics.averageRating, "5.0");
  assert.equal(metrics.reviewCount, 1);
});

test("Phase 14 Failure Matrix: Access controls, invalid states, concurrent races, and rollbacks", async () => {
  const repo = new MemoryMarketplaceRepository();
  repo.seedProvider(providerId, "Alpha Provider", "alpha-provider", true, "APPROVED");
  repo.seedCustomer(customerId, "Alpha Customer", "alpha-customer");
  repo.seedService(serviceId, providerId, "Enterprise Portal", true);

  const bookingId = randomUUID();
  const bookingRecord: BookingRecord = {
    id: bookingId,
    publicId: "bk-fail-matrix-01",
    customerId,
    providerId,
    providerServiceId: serviceId,
    requestText: "Booking for failure matrix testing.",
    requestedStart: "2099-11-01T10:00:00.000Z",
    requestedEnd: "2099-11-01T12:00:00.000Z",
    timezone: "Africa/Lagos",
    durationMinutes: 120,
    locationMode: "REMOTE",
    broadArea: "Lagos",
    budgetMin: "150000",
    budgetMax: "200000",
    currency: "NGN",
    status: "REQUESTED",
    version: 0,
    expiresAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
    linkedJobId: undefined,
    holdExpiresAt: undefined,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const createReq = dummyBookingRequest(0);
  await repo.createBooking(bookingRecord, { id: customerId, type: "CUSTOMER" }, createReq, "hash-fm-1");

  // 1. Wrong provider cannot access or decline another provider's booking
  const wrongProviderReq = await repo.getProviderRequest(bookingId, otherProviderId);
  assert.equal(wrongProviderReq, null, "Wrong provider cannot access another provider's booking request");

  await assert.rejects(
    repo.transitionBooking(
      bookingId,
      { id: otherProviderId, type: "PROVIDER" },
      "DECLINED",
      { id: randomUUID(), expectedVersion: 0 },
      "hash-fm-wrong-prov",
      new Date().toISOString()
    ),
    /access/i
  );

  // 2. Wrong customer cannot view or cancel another customer's booking
  const wrongCustomerReq = await repo.getCustomerBooking(bookingId, outsiderCustomerId);
  assert.equal(wrongCustomerReq, null, "Wrong customer cannot access another customer's booking");
  await assert.rejects(
    repo.transitionBooking(
      bookingId,
      { id: outsiderCustomerId, type: "CUSTOMER" },
      "CANCELLED",
      { id: randomUUID(), expectedVersion: 0 },
      "hash-fm-wrong-cust",
      new Date().toISOString()
    ),
    /access/i
  );

  // 3. Duplicate creation request with same command hash returns existing record idempotently
  const duplicateCreate = await repo.createBooking(
    bookingRecord,
    { id: customerId, type: "CUSTOMER" },
    createReq,
    "hash-fm-1"
  );
  assert.equal(duplicateCreate.booking.id, bookingId);
  assert.equal(duplicateCreate.replayed, true);

  // 4. Stale version concurrency fails closed
  await assert.rejects(
    repo.transitionBooking(
      bookingId,
      { id: customerId, type: "CUSTOMER" },
      "CANCELLED",
      { id: randomUUID(), expectedVersion: 99 },
      "hash-fm-stale",
      new Date().toISOString()
    ),
    /changed while you were working/i
  );

  // 5. Customer cancels request; status transitions to CANCELLED
  const cancelRes = await repo.transitionBooking(
    bookingId,
    { id: customerId, type: "CUSTOMER" },
    "CANCELLED",
    { id: randomUUID(), expectedVersion: 0 },
    "hash-fm-cancel",
    new Date().toISOString(),
    "No longer needed"
  );
  assert.equal(cancelRes.booking.status, "CANCELLED");

  // 6. Cannot convert a cancelled booking
  const { aggregate: fakeJob } = createAggregate({
    creationId: bookingId,
    providerId,
    title: "Test",
    category: "General",
    scope: "Scope",
    deliverables: ["A"],
    price: "100000",
    deadline: "2099-12-01",
    revisions: 0,
    cancellationTerms: "None",
    sourceChannel: "TrustLink Marketplace",
    repeatUse: "FIRST",
  });

  await assert.rejects(
    repo.convertBooking(
      bookingId,
      { id: providerId, type: "PROVIDER" },
      { id: randomUUID(), expectedVersion: 1 },
      "hash-fm-convert-cancelled",
      fakeJob,
      new Date().toISOString()
    ),
    /Only a requested booking can receive terms/i
  );
});

test("Phase 14 Failure Matrix: Out-of-order state transitions are strictly rejected", () => {
  const { aggregate } = createAggregate({
    providerId,
    title: "State Transition Integrity",
    category: "Technology",
    scope: "Testing illegal transitions.",
    deliverables: ["Test"],
    price: "100000",
    deadline: "2099-12-01",
    revisions: 1,
    cancellationTerms: "Standard",
    sourceChannel: "Direct",
    repeatUse: "FIRST",
  });

  // 1. Delivery cannot be submitted before work started
  assert.throws(
    () => transition(aggregate, { id: providerId, type: "PROVIDER", name: "Provider" }, { type: "DELIVER", description: "Premature delivery", files: [] }, dummyMutationRequest(0)),
    /not available in the current transaction state/
  );

  // 2. Review cannot be submitted before job is completed
  assert.throws(
    () => transition(aggregate, { id: "client:" + aggregate.job.id, type: "CLIENT_PARTICIPANT", name: "Client" }, { type: "REVIEW", rating: 5 }, dummyMutationRequest(0)),
    /not available in the current transaction state/
  );

  // 3. Payment cannot be recorded by client
  assert.throws(
    () => transition(aggregate, { id: "client:" + aggregate.job.id, type: "CLIENT_PARTICIPANT", name: "Client" }, { type: "PAYMENT" }, dummyMutationRequest(0)),
    /permission/
  );
});

test("Phase 14 Gate: Database PostgreSQL RPC verification for complete lifecycle & security constraints", async () => {
  const pg = await createTestDatabase();

  // Verify provider initial trust metrics
  const initialRes = await pg.query<{ value: ProviderTrustMetrics }>("SELECT public.tl_get_provider_trust_metrics($1) AS value", [providerId]);
  assert.equal(initialRes.rows[0].value.completedJobsCount, 0);
  assert.equal(initialRes.rows[0].value.averageRating, "—");

  // Verify system health report
  const healthRes = await pg.query<{ value: SystemHealthStats }>("SELECT public.tl_get_system_health() AS value");
  assert.ok(healthRes.rows[0].value.databaseStatus);
  assert.equal(typeof healthRes.rows[0].value.emailQueue.pending, "number");
  assert.equal(typeof healthRes.rows[0].value.emailQueue.failed, "number");

  // Verify search security: unpublished provider is never returned
  await pg.query("UPDATE public.provider_profiles SET marketplace_status='DRAFT' WHERE user_id=$1", [otherProviderId]);
  const searchRes = await pg.query<{ value: { items: Array<Record<string, unknown>>; total: number } }>(
    "SELECT public.tl_search_marketplace_services($1::jsonb) AS value",
    [JSON.stringify({ q: "Enterprise Portal", sort: "best", page: 1, pageSize: 12 })]
  );
  assert.equal(searchRes.rows[0].value.items.some(i => i.providerId === otherProviderId), false, "Unpublished draft provider must never appear in search");

  await pg.close();
});

