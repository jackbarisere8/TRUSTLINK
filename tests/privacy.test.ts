import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  deletionRequestSchema,
  privacyRequestTypeLabel,
  privacyStatusLabel,
} from "../lib/privacy/schemas";
import { executeAccountDeletion } from "../lib/privacy/deletion";
import { requestOriginatesFromSameOrigin } from "../lib/security/request";

const subjectId = "22222222-2222-4222-8222-222222222222";
const requestId = "33333333-3333-4333-8333-333333333333";

function fakeDeletionClient(options: {
  mode?: "FULL_DELETE" | "PSEUDONYMIZE";
  databaseError?: boolean;
  malformed?: boolean;
  banError?: boolean;
  unconfirmedBan?: boolean;
  authDeleteResponse?: "success" | "error-after-delete";
} = {}) {
  let databaseError = options.databaseError;
  let authExists = true;
  let authDeleteCalls = 0;
  let authUpdateCalls = 0;
  const requests: string[] = [];
  const client = {
    async rpc(name: string, input: { p_request_id: string }) {
      assert.equal(name, "tl_execute_privacy_deletion_database");
      requests.push(input.p_request_id);
      if (databaseError) {
        databaseError = false;
        return { data: null, error: { message: "simulated trigger rejection" } };
      }
      return { data: options.malformed ? {} : {
        mode: options.mode ?? "FULL_DELETE", retainedTransactions: options.mode === "PSEUDONYMIZE" ? 2 : 0,
        cancelledBookings: 1, completedAt: new Date().toISOString(), subjectHash: "a".repeat(16),
        userId: authExists ? subjectId : null,
      }, error: null };
    },
    auth: { admin: {
      async getUserById() {
        return authExists ? { data: { user: { id: subjectId } }, error: null }
          : { data: { user: null }, error: { status: 404, code: "user_not_found" } };
      },
      async deleteUser() {
        authDeleteCalls++;
        authExists = false;
        return { error: options.authDeleteResponse === "error-after-delete" ? { status: 500 } : null };
      },
      async updateUserById() {
        authUpdateCalls++;
        return { data: { user: { id: subjectId,
          banned_until: options.unconfirmedBan ? undefined : "2126-01-01T00:00:00.000Z" } },
          error: options.banError ? { message: "suspension rejected" } : null };
      },
    } },
  };
  return {
    client: client as unknown as Parameters<typeof executeAccountDeletion>[1], requests,
    get authDeleteCalls() { return authDeleteCalls; },
    get authUpdateCalls() { return authUpdateCalls; },
  };
}

test("deletion requests require explicit confirmation and bounded reasons", () => {
  assert.equal(deletionRequestSchema.safeParse({ confirmation: "delete" }).success, false);
  assert.equal(deletionRequestSchema.safeParse({ confirmation: "DELETE", reason: "x".repeat(2001) }).success, false);
  assert.deepEqual(deletionRequestSchema.parse({ confirmation: "DELETE" }), { confirmation: "DELETE", reason: "" });
  assert.deepEqual(
    deletionRequestSchema.parse({ confirmation: "DELETE", reason: "  Please remove my data.  " }),
    { confirmation: "DELETE", reason: "Please remove my data." },
  );
});

test("privacy status copy does not imply automatic or immediate erasure", () => {
  assert.equal(privacyStatusLabel("REQUESTED"), "Awaiting review");
  assert.equal(privacyStatusLabel("APPROVED"), "Approved — ready to execute");
  assert.equal(privacyStatusLabel("COMPLETED"), "Completed");
  assert.equal(privacyRequestTypeLabel("DELETION"), "Account deletion");
  assert.doesNotMatch(privacyStatusLabel("REQUESTED"), /immediate|instant|automatic/i);
});

test("privacy mutations reject cross-site origins and accept same-origin requests", () => {
  const same = new Request("https://trustlink.example/api/account/deletion", {
    method: "POST",
    headers: { origin: "https://trustlink.example", host: "trustlink.example", "sec-fetch-site": "same-origin" },
  });
  assert.equal(requestOriginatesFromSameOrigin(same), true);

  const crossSite = new Request("https://trustlink.example/api/account/deletion", {
    method: "POST",
    headers: { origin: "https://attacker.example", host: "trustlink.example", "sec-fetch-site": "cross-site" },
  });
  assert.equal(requestOriginatesFromSameOrigin(crossSite), false);

  const mismatchedOrigin = new Request("https://trustlink.example/api/account/deletion", {
    method: "POST",
    headers: { origin: "https://attacker.example", host: "trustlink.example" },
  });
  assert.equal(requestOriginatesFromSameOrigin(mismatchedOrigin), false);
});

test("database deletion failure prevents Auth changes and is retryable", async () => {
  const fake = fakeDeletionClient({ databaseError: true });
  await assert.rejects(executeAccountDeletion(requestId, fake.client), /Account database deletion failed/);
  assert.equal(fake.authDeleteCalls, 0);
  const result = await executeAccountDeletion(requestId, fake.client);
  assert.equal(result.mode, "FULL_DELETE");
  assert.equal(fake.authDeleteCalls, 1);
  assert.deepEqual(fake.requests, [requestId, requestId], "execution is bound to the request, not a caller-supplied subject");
  await executeAccountDeletion(requestId, fake.client);
  assert.equal(fake.authDeleteCalls, 1, "retry after Auth deletion uses the committed checkpoint");
});

test("account deletion confirms Auth removal after an ambiguous delete response", async () => {
  const fake = fakeDeletionClient({ authDeleteResponse: "error-after-delete" });
  assert.equal((await executeAccountDeletion(requestId, fake.client)).mode, "FULL_DELETE");
  assert.equal(fake.authDeleteCalls, 1);
});

test("pseudonymization fails closed on rejected cleanup or an unconfirmed Auth ban", async () => {
  const failed = fakeDeletionClient({ mode: "PSEUDONYMIZE", databaseError: true });
  await assert.rejects(executeAccountDeletion(requestId, failed.client), /Account database deletion failed/);
  assert.equal(failed.authUpdateCalls, 0);
  for (const options of [{ banError: true }, { unconfirmedBan: true }]) {
    const fake = fakeDeletionClient({ mode: "PSEUDONYMIZE", ...options });
    await assert.rejects(executeAccountDeletion(requestId, fake.client), /Auth account suspension/);
    assert.equal(fake.authDeleteCalls, 0);
  }
  const fake = fakeDeletionClient({ mode: "PSEUDONYMIZE" });
  assert.equal((await executeAccountDeletion(requestId, fake.client)).retainedTransactions, 2);
  assert.equal(fake.authUpdateCalls, 1);
});

test("invalid database results cannot trigger Auth changes", async () => {
  const fake = fakeDeletionClient({ malformed: true });
  await assert.rejects(executeAccountDeletion(requestId, fake.client), /not confirmed/);
  assert.equal(fake.authDeleteCalls, 0);
  assert.equal(fake.authUpdateCalls, 0);
});

test("privacy review, execution, and full-deletion retention are enforced in the database", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb,email text);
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

    const adminId = "11111111-1111-4111-8111-111111111111";
    const subjectId = "22222222-2222-4222-8222-222222222222";
    await pg.query("INSERT INTO auth.users VALUES ($1,'{}',$2)", [adminId, "admin@trustlink.test"]);
    await pg.query("INSERT INTO auth.users VALUES ($1,'{}',$2)", [subjectId, "subject@trustlink.test"]);

    const requestId = (await pg.query<{ id: string }>(
      "INSERT INTO public.privacy_requests(user_id,request_type,reason) VALUES ($1,'DELETION','Please delete') RETURNING id",
      [subjectId],
    )).rows[0].id;

    assert.equal((await pg.query<{ allowed: boolean }>(
      "SELECT has_function_privilege('anon','public.tl_review_privacy_request(uuid,uuid,text,text)','EXECUTE') AS allowed",
    )).rows[0].allowed, false);
    assert.equal((await pg.query<{ allowed: boolean }>(
      "SELECT has_function_privilege('authenticated','public.tl_claim_privacy_deletion_execution(uuid,uuid)','EXECUTE') AS allowed",
    )).rows[0].allowed, false);
    assert.equal((await pg.query<{ allowed: boolean }>(
      "SELECT has_function_privilege('service_role','public.tl_finish_privacy_deletion(uuid,uuid,boolean,jsonb)','EXECUTE') AS allowed",
    )).rows[0].allowed, true);

    const approved = (await pg.query<{ reviewed: { status: string } }>(
      "SELECT public.tl_review_privacy_request($1,$2,'APPROVED','Identity and retention reviewed') AS reviewed",
      [requestId, adminId],
    )).rows[0].reviewed;
    assert.equal(approved.status, "APPROVED");

    const claimed = (await pg.query<{ claimed: { userId: string; status: string } }>(
      "SELECT public.tl_claim_privacy_deletion_execution($1,$2) AS claimed",
      [requestId, adminId],
    )).rows[0].claimed;
    assert.equal(claimed.userId, subjectId);
    assert.equal(claimed.status, "PROCESSING");

    const finished = (await pg.query<{ finished: { status: string } }>(
      "SELECT public.tl_finish_privacy_deletion($1,$2,true,$3::jsonb) AS finished",
      [requestId, adminId, JSON.stringify({ subjectHash: "abc123", mode: "FULL_DELETE" })],
    )).rows[0].finished;
    assert.equal(finished.status, "COMPLETED");

    const audit = (await pg.query<{ action: string; target_type: string }>(
      "SELECT action,target_type FROM public.admin_audit_logs WHERE target_id=$1 ORDER BY created_at, action",
      [requestId],
    )).rows;
    assert.deepEqual(audit.map(row => row.action).sort(), [
      "PRIVACY_DELETION_APPROVED",
      "PRIVACY_DELETION_COMPLETED",
      "PRIVACY_DELETION_EXECUTION_STARTED",
    ]);
    assert.equal(audit.every(row => row.target_type === "PRIVACY"), true);

    await pg.query("DELETE FROM public.profiles WHERE user_id=$1", [subjectId]);
    await pg.query("DELETE FROM auth.users WHERE id=$1", [subjectId]);
    const retained = (await pg.query<{ user_id: string | null; status: string; result: { subjectHash?: string } }>(
      "SELECT user_id,status,result FROM public.privacy_requests WHERE id=$1",
      [requestId],
    )).rows[0];
    assert.equal(retained.user_id, null);
    assert.equal(retained.status, "COMPLETED");
    assert.equal(retained.result.subjectHash, "abc123");

    await assert.rejects(
      pg.query("SELECT public.tl_review_privacy_request($1,$2,'APPROVED',NULL)", [requestId, adminId]),
      /privacy_request_not_pending/,
    );
  } finally {
    await pg.close();
  }
});
