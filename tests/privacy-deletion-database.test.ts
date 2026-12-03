import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createAggregate } from "../lib/domain/jobs";
import { acceptAggregate } from "./support/lifecycle";
import { transition } from "./support/lifecycle";
import type { JobAggregate } from "../lib/db/repository";

const provider = "11111111-1111-4111-8111-111111111111";
const customer = "22222222-2222-4222-8222-222222222222";
const admin = "33333333-3333-4333-8333-333333333333";
const unrelated = "44444444-4444-4444-8444-444444444444";
const empty = "55555555-5555-4555-8555-555555555555";

async function database() {
  const pg = new PGlite();
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb);
    CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS 'SELECT gen_random_uuid()';`);
  for (const file of (await readdir("supabase/migrations")).filter(file => file.endsWith(".sql")).sort()) {
    let sql = await readFile(`supabase/migrations/${file}`, "utf8");
    if (file === "20260917000000_v0_core.sql") sql = sql.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', "");
    await pg.exec(sql);
  }
  for (const id of [provider, customer, admin, unrelated, empty]) {
    await pg.query("INSERT INTO auth.users VALUES ($1,$2,$3)", [id, `${id}@example.test`, { display_name: "Original name" }]);
  }
  for (const id of [provider, empty]) {
    await pg.query("SELECT public.tl_enable_provider($1,$2::jsonb)", [id, { headline: "Professional", serviceArea: "Lagos" }]);
  }
  return pg;
}

async function service(pg: PGlite, owner = provider) {
  const id = randomUUID();
  await pg.query(`INSERT INTO public.provider_services(id,provider_id,service_definition_id,public_title,description,pricing_model,price_min,status)
    VALUES ($1,$2,'20000000-0000-4000-8000-000000000001','Website service','Website design','STARTING_AT',5000,'DRAFT')`, [id, owner]);
  return id;
}

async function contract(pg: PGlite, serviceId: string, client: string, accepted: boolean) {
  const returning = (await pg.query("SELECT id FROM public.jobs WHERE provider_id=$1 LIMIT 1", [provider])).rows.length > 0;
  const created = createAggregate({ providerId: provider, title: "Website", category: "Technology", scope: "Shared scope",
    deliverables: ["Website"], price: "5000", deadline: "2099-01-01", revisions: 1,
    cancellationTerms: "Discuss first", sourceChannel: "Direct", repeatUse: returning ? "UNPROMPTED" : "FIRST" });
  await pg.query("SELECT public.tl_commit_job($1::jsonb,NULL)", [created.aggregate]);
  if (accepted) {
    await pg.query("SELECT public.tl_commit_job($1::jsonb,0)", [acceptAggregate(created.aggregate, created.token,
      { name: "Original client", email: `${client}@example.test`, phone: "+2348012345678" })]);
  }
  const bookingId = randomUUID();
  await pg.query(`INSERT INTO public.booking_requests(id,public_id,customer_id,provider_id,provider_service_id,
    request_text,requested_start,requested_end,duration_minutes,location_mode,state_code,private_address,status,
    expires_at,linked_job_id,hold_expires_at,created_at,updated_at)
    VALUES ($1,$2,$3,$4,$5,'Private negotiation','2099-01-01 09:00Z','2099-01-01 10:00Z',60,
      'CUSTOMER_LOCATION','NG025','Private street',$6,now()+interval '3 days',$7,
      CASE WHEN $6='TERMS_SENT' THEN now()+interval '1 day' END,now(),now())`,
  [bookingId, randomUUID().replaceAll("-", "").slice(0, 24), client, provider, serviceId,
    accepted ? "CONFIRMED" : "TERMS_SENT", created.aggregate.job.id]);
  if (!accepted) {
    await pg.query(`INSERT INTO public.booking_slot_holds(booking_id,provider_id,starts_at,ends_at,status,expires_at,created_at,updated_at)
      VALUES ($1,$2,'2099-01-01 09:00Z','2099-01-01 10:00Z','ACTIVE',now()+interval '1 day',now(),now())`, [bookingId, provider]);
  }
  return { jobId: created.aggregate.job.id, bookingId };
}

async function request(pg: PGlite, subject: string, approved = true) {
  const id = (await pg.query<{ id: string }>(
    "INSERT INTO public.privacy_requests(user_id,request_type) VALUES ($1,'DELETION') RETURNING id", [subject])).rows[0].id;
  if (approved) {
    await pg.query("SELECT public.tl_review_privacy_request($1,$2,'APPROVED',NULL)", [id, admin]);
    await pg.query("SELECT public.tl_claim_privacy_deletion_execution($1,$2)", [id, admin]);
  }
  return id;
}

async function execute(pg: PGlite, id: string) {
  // Match PostgREST's role at transaction COMMIT, when deferred triggers fire.
  // Superuser-only tests hide missing SECURITY DEFINER on those triggers.
  await pg.exec("BEGIN; SET LOCAL ROLE service_role;");
  try {
    const result = (await pg.query<{ result: { mode: string; retainedTransactions: number; cancelledBookings: number; userId: string | null } }>(
      "SELECT public.tl_execute_privacy_deletion_database($1) AS result", [id])).rows[0].result;
    await pg.exec("COMMIT;");
    return result;
  } catch (error) {
    await pg.exec("ROLLBACK;");
    throw error;
  }
}

test("request-bound deletion preserves evidence, rolls back failures, and resumes after Auth removal", async t => {
  const pg = await database();
  try {
    const serviceId = await service(pg);
    const accepted = await contract(pg, serviceId, customer, true);
    const open = await contract(pg, serviceId, unrelated, false);
    const other = await contract(pg, serviceId, unrelated, true);
    const evidence = async () => Promise.all(["jobs", "job_terms", "trust_events"].map(table =>
      pg.query(`SELECT * FROM public.${table} ORDER BY id`)));
    const originalEvidence = await evidence();

    await t.test("anonymous and authenticated callers cannot execute erasure or its helper", async () => {
      for (const role of ["anon", "authenticated"]) {
        assert.equal((await pg.query<{ allowed: boolean }>(
          "SELECT has_function_privilege($1,'public.tl_execute_privacy_deletion_database(uuid)','EXECUTE') AS allowed", [role])).rows[0].allowed, false);
      }
      assert.equal((await pg.query<{ allowed: boolean }>(`SELECT has_function_privilege('service_role',
        'private.tl_is_privacy_participant_redaction(public.job_participants,public.job_participants)','EXECUTE') AS allowed`)).rows[0].allowed, false);
    });

    const id = await request(pg, customer, false);
    await t.test("an unapproved request and ordinary identity/capability edits remain blocked", async () => {
      await assert.rejects(execute(pg, id), /privacy_request_not_processing/);
      await assert.rejects(pg.query("UPDATE public.job_participants SET email='changed@example.test' WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [accepted.jobId]), /immutable/);
      await assert.rejects(pg.query("UPDATE public.job_participants SET action_token_hash=NULL,token_expires_at=NULL WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [accepted.jobId]), /revocation requires/);
      await assert.rejects(pg.query(`UPDATE public.job_participants SET privacy_request_id=$1,display_name='Former client',
        email='deleted@privacy.invalid',phone=NULL,detail_status='UNKNOWN',action_token_hash=NULL,token_expires_at=NULL
        WHERE job_id=$2 AND role='CLIENT_PARTICIPANT'`, [id, accepted.jobId]), /not_authorized/);
    });
    await pg.query("SELECT public.tl_review_privacy_request($1,$2,'APPROVED',NULL)", [id, admin]);
    await pg.query("SELECT public.tl_claim_privacy_deletion_execution($1,$2)", [id, admin]);

    await t.test("a late database failure rolls back identity, capabilities, and the checkpoint", async () => {
      await pg.query(`INSERT INTO public.in_app_notifications(recipient_user_id,source_type,notification_kind,title,body,deep_link)
        VALUES ($1,'SYSTEM','TEST','Test','Test','/account')`, [customer]);
      await pg.exec(`CREATE FUNCTION public.fail_privacy_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'simulated cleanup failure'; END $$;
        CREATE TRIGGER fail_privacy_cleanup BEFORE DELETE ON public.in_app_notifications
        FOR EACH ROW EXECUTE FUNCTION public.fail_privacy_cleanup();`);
      await assert.rejects(execute(pg, id), /simulated cleanup failure/);
      assert.equal((await pg.query<{ display_name: string }>("SELECT display_name FROM public.profiles WHERE user_id=$1", [customer])).rows[0].display_name, "Original name");
      assert.equal((await pg.query<{ email: string }>("SELECT email FROM public.job_participants WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [accepted.jobId])).rows[0].email, `${customer}@example.test`);
      assert.equal((await pg.query<{ saved: boolean }>("SELECT result ? 'databaseDeletion' AS saved FROM public.privacy_requests WHERE id=$1", [id])).rows[0].saved, false);
      await pg.exec("DROP TRIGGER fail_privacy_cleanup ON public.in_app_notifications; DROP FUNCTION public.fail_privacy_cleanup();");
    });

    await t.test("an accepted booking client with no participant user_id is redacted and cannot be reidentified", async () => {
      const result = await execute(pg, id);
      assert.equal(result.mode, "PSEUDONYMIZE");
      assert.equal(result.retainedTransactions, 1);
      assert.deepEqual((await pg.query("SELECT display_name,email,phone,action_token_hash,token_expires_at,detail_status,privacy_request_id FROM public.job_participants WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [accepted.jobId])).rows,
        [{ display_name: "Former client", email: "deleted@privacy.invalid", phone: null, action_token_hash: null, token_expires_at: null, detail_status: "UNKNOWN", privacy_request_id: id }]);
      assert.deepEqual((await pg.query("SELECT request_text,private_address FROM public.booking_requests WHERE id=$1", [accepted.bookingId])).rows,
        [{ request_text: "Redacted after account deletion.", private_address: null }]);
      assert.equal((await pg.query<{ email: string }>("SELECT email FROM public.job_participants WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [other.jobId])).rows[0].email, `${unrelated}@example.test`);
      await assert.rejects(pg.query("UPDATE public.job_participants SET email='restored@example.test' WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [accepted.jobId]), /not_authorized/);
      await assert.rejects(pg.query("UPDATE public.job_participants SET privacy_request_id=NULL WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [accepted.jobId]), /not_authorized/);
      await pg.query("UPDATE public.job_participants SET display_name=display_name WHERE job_id=$1", [accepted.jobId]);
      assert.deepEqual(await execute(pg, id), result, "same request reuses its committed result");
    });

    await t.test("provider deletion counts unique transactions and releases open holds with events", async () => {
      const providerRequest = await request(pg, provider);
      const result = await execute(pg, providerRequest);
      assert.equal(result.retainedTransactions, 3, "ownership and participant rows must not double-count jobs");
      assert.equal(result.cancelledBookings, 1);
      assert.equal((await pg.query<{ status: string }>("SELECT status FROM public.booking_slot_holds WHERE booking_id=$1", [open.bookingId])).rows[0].status, "RELEASED");
      assert.deepEqual((await pg.query("SELECT status,version,hold_expires_at FROM public.booking_requests WHERE id=$1", [open.bookingId])).rows,
        [{ status: "CANCELLED", version: 1, hold_expires_at: null }]);
      assert.deepEqual((await pg.query<{ event_type: string }>("SELECT event_type FROM public.booking_events WHERE booking_id=$1 ORDER BY event_sequence", [open.bookingId])).rows.map(row => row.event_type), ["SLOT_HOLD_RELEASED", "TRANSACTION_CANCELLED"]);
      assert.deepEqual((await evidence()).map(result => result.rows), originalEvidence.map(result => result.rows), "terms, lifecycle, and immutable evidence remain byte-for-byte unchanged");
    });

    await t.test("a counterparty transition preserves the redacted client snapshot", async () => {
      const raw = (await pg.query<{ record: unknown }>("SELECT public.tl_read_job($1,false) AS record", [other.jobId])).rows[0].record;
      const camel = (value: unknown): unknown => Array.isArray(value) ? value.map(camel)
        : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) =>
          [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), camel(item)])) : value;
      // Redact this transaction's client now, then let its surviving provider
      // record payment using a fresh aggregate from the public RPC.
      const clientRequest = await request(pg, unrelated);
      await execute(pg, clientRequest);
      const read = (await pg.query<{ record: unknown }>("SELECT public.tl_read_job($1,false) AS record", [other.jobId])).rows[0].record;
      assert.ok(raw);
      const aggregate = camel(read) as JobAggregate;
      const next = transition(aggregate, { id: provider, type: "PROVIDER", name: "Former provider" }, { type: "PAYMENT" }).aggregate;
      await pg.exec("BEGIN; SET LOCAL ROLE service_role;");
      try {
        await pg.query("SELECT public.tl_commit_job($1::jsonb,$2)", [next, aggregate.job.version]);
        await pg.exec("COMMIT;");
      } catch (error) {
        await pg.exec("ROLLBACK;");
        throw error;
      }
      assert.deepEqual((await pg.query("SELECT email,detail_status,action_token_hash FROM public.job_participants WHERE job_id=$1 AND role='CLIENT_PARTICIPANT'", [other.jobId])).rows,
        [{ email: "deleted@privacy.invalid", detail_status: "UNKNOWN", action_token_hash: null }]);
    });

    await t.test("full deletion commits a checkpoint and retries after Auth unlinks its subject", async () => {
      await service(pg, empty);
      const emptyRequest = await request(pg, empty);
      assert.equal((await execute(pg, emptyRequest)).mode, "FULL_DELETE");
      assert.equal((await pg.query("SELECT * FROM public.profiles WHERE user_id=$1", [empty])).rows.length, 0);
      await pg.query("DELETE FROM auth.users WHERE id=$1", [empty]);
      await pg.query("SELECT public.tl_finish_privacy_deletion($1,$2,false,$3::jsonb)", [emptyRequest, admin, { error: "lost completion response" }]);
      await pg.query("SELECT public.tl_claim_privacy_deletion_execution($1,$2)", [emptyRequest, admin]);
      const retried = await execute(pg, emptyRequest);
      assert.equal(retried.mode, "FULL_DELETE");
      assert.equal(retried.userId, null);
      await pg.query("SELECT public.tl_finish_privacy_deletion($1,$2,true,$3::jsonb)", [emptyRequest, admin, { mode: "FULL_DELETE" }]);
      await assert.rejects(execute(pg, emptyRequest), /not_processing/);
    });
  } finally {
    await pg.close();
  }
});
