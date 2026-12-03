// Staging integration check. Creates synthetic accounts; shared test contracts
// remain as retained evidence with banned, pseudonymized participants.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "../lib/db/database.generated";
import { resolveSupabasePublishableKey } from "../lib/supabase-config";
import { createAggregate } from "../lib/domain/jobs";
import { acceptAggregate } from "../lib/domain/transactions/state-machine";
import { executeAccountDeletion } from "../lib/privacy/deletion";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.ok(url && key, "Supabase server configuration is required");
const linkedRef = (await readFile("supabase/.temp/project-ref", "utf8")).trim();
assert.equal(new URL(url).hostname, `${linkedRef}.supabase.co`, "QA must target the linked staging project");
const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const publicClient = createClient<Database>(url, resolveSupabasePublishableKey(process.env)!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const runId = randomUUID();
const json = (value: unknown) => value as Json;
function checked<T extends { error: unknown }>(result: T): T {
  assert.equal(result.error, null, "Hosted operation must succeed");
  return result;
}
async function account(label: string) {
  const result = checked(await client.auth.admin.createUser({
    email: `privacy-qa-${label}-${runId}@example.invalid`, email_confirm: true,
    password: `${randomUUID()}!Aa1`, user_metadata: { display_name: `Privacy QA ${label}`, qa_run: runId },
  }));
  assert.ok(result.data.user);
  return result.data.user.id;
}
async function request(subject: string) {
  const { data } = checked(await client.from("privacy_requests").insert({ user_id: subject, request_type: "DELETION", reason: `Synthetic staging QA ${runId}` }).select("id").single());
  assert.ok(data);
  return data.id;
}
async function approve(id: string, adminId: string) {
  checked(await client.rpc("tl_review_privacy_request", { p_request_id: id, p_admin_id: adminId, p_status: "APPROVED", p_note: "Synthetic staging regression test" }));
  checked(await client.rpc("tl_claim_privacy_deletion_execution", { p_request_id: id, p_admin_id: adminId }));
}
async function finish(id: string, adminId: string, result: unknown, succeeded = true) {
  checked(await client.rpc("tl_finish_privacy_deletion", { p_request_id: id, p_admin_id: adminId, p_succeeded: succeeded, p_result: json(result) }));
}
async function contracts() {
  const results = await Promise.all([
    client.from("jobs").select("*").eq("id", jobId).order("id"),
    client.from("job_terms").select("*").eq("job_id", jobId).order("id"),
    client.from("trust_events").select("*").eq("job_id", jobId).order("id"),
  ]);
  return results.map(result => checked(result).data);
}

// Check the migration before creating any remote fixtures.
const probe = await client.rpc("tl_execute_privacy_deletion_database", { p_request_id: randomUUID() });
assert.match(probe.error?.message ?? "", /privacy_request_not_processing/);
const publicProbe = await publicClient.rpc("tl_execute_privacy_deletion_database", { p_request_id: randomUUID() });
assert.equal(publicProbe.error?.code, "42501");

const reviewer = await account("reviewer");
const provider = await account("provider");
const customer = await account("customer");
const empty = await account("full-delete");
const artifacts: Record<string, unknown> = { runId, reviewer, provider, customer };
let jobId: string;
try {
  // Full deletion and retry after the Auth FK has nulled the subject reference.
  const fullRequest = await request(empty);
  artifacts.fullRequest = fullRequest;
  await approve(fullRequest, reviewer);
  const full = await executeAccountDeletion(fullRequest, client);
  assert.equal(full.mode, "FULL_DELETE");
  assert.equal((await client.auth.admin.getUserById(empty)).error?.status, 404);
  await finish(fullRequest, reviewer, { error: "Simulated lost completion response" }, false);
  checked(await client.rpc("tl_claim_privacy_deletion_execution", { p_request_id: fullRequest, p_admin_id: reviewer }));
  const retried = await executeAccountDeletion(fullRequest, client);
  assert.equal(retried.mode, "FULL_DELETE");
  await finish(fullRequest, reviewer, retried);
  console.log("PASS: Hosted full deletion, Auth removal, and retry after subject unlinking");

  checked(await client.rpc("tl_enable_provider", { p_user_id: provider, p_input: { headline: "Synthetic privacy QA provider", serviceArea: "Lagos" } }));
  const serviceResult = checked(await client.rpc("tl_upsert_provider_service", { p_provider_id: provider, p_service_id: null, p_input: {
    categoryId: "10000000-0000-4000-8000-000000000001", serviceDefinitionId: "20000000-0000-4000-8000-000000000001",
    publicTitle: "Synthetic privacy QA website", description: "Synthetic staging deletion regression fixture.", pricingModel: "STARTING_AT",
    priceMin: "5000", supportsRemote: true, supportsOnsite: false, status: "PUBLISHED", durationMinutes: [60], areas: [{ remoteService: true }],
  } }));
  const serviceId = (serviceResult.data as { id: string }).id;
  checked(await client.rpc("tl_replace_provider_availability", { p_provider_id: provider, p_rules: Array.from({ length: 7 }, (_, dayOfWeek) => ({
    providerServiceId: serviceId, dayOfWeek, localStart: "00:00", localEnd: "23:59", timezone: "Africa/Lagos",
  })) }));
  checked(await client.rpc("tl_set_provider_publication", { p_provider_id: provider, p_publish: true }));

  const now = new Date().toISOString();
  const bookingId = randomUUID();
  const booking = { id: bookingId, public_id: randomUUID().replaceAll("-", "").slice(0, 24), customer_id: customer, provider_id: provider,
    provider_service_id: serviceId, request_text: "Synthetic private negotiation", requested_start: "2099-10-10T09:00:00.000Z",
    requested_end: "2099-10-10T10:00:00.000Z", duration_minutes: 60, timezone: "Africa/Lagos", location_mode: "REMOTE",
    state_code: null, lga_code: null, broad_area: null, private_address: null, budget_min: null, budget_max: null,
    currency: "NGN", status: "REQUESTED", version: 0, expires_at: new Date(Date.parse(now) + 72 * 3600_000).toISOString(),
    linked_job_id: null, hold_expires_at: null, created_at: now, updated_at: now };
  checked(await client.rpc("tl_create_booking", { p_record: booking, p_actor_id: customer, p_request_id: randomUUID(), p_command_hash: "a".repeat(64) }));
  const created = createAggregate({ creationId: bookingId, providerId: provider, title: "Synthetic privacy QA website", category: "Technology",
    scope: "Synthetic shared agreement", deliverables: ["Test website"], price: "5000", deadline: "2099-11-30", revisions: 0,
    cancellationTerms: "Synthetic staging test", sourceChannel: "TrustLink Marketplace", repeatUse: "FIRST" });
  jobId = created.aggregate.job.id;
  artifacts.jobId = jobId;
  checked(await client.rpc("tl_convert_booking", { p_booking_id: bookingId, p_provider_id: provider, p_expected_version: 0,
    p_request_id: randomUUID(), p_command_hash: "b".repeat(64), p_job_record: json(created.aggregate), p_occurred_at: now }));
  const accepted = acceptAggregate(created.aggregate, created.token, { name: "Synthetic private client", email: `private-${runId}@example.invalid`, confirmed: true },
    { id: randomUUID(), expectedVersion: 0 });
  checked(await client.rpc("tl_commit_job", { p_record: json(accepted), p_expected_version: 0 }));
  const original = await contracts();
  const ordinaryEdit = await client.from("job_participants").update({ email: "changed@example.invalid" }).eq("job_id", jobId).eq("role", "CLIENT_PARTICIPANT");
  assert.match(ordinaryEdit.error?.message ?? "", /immutable|permission denied/);

  const customerRequest = await request(customer);
  artifacts.customerRequest = customerRequest;
  assert.match((await client.rpc("tl_execute_privacy_deletion_database", { p_request_id: customerRequest })).error?.message ?? "", /not_processing/);
  await approve(customerRequest, reviewer);
  const redaction = await executeAccountDeletion(customerRequest, client);
  assert.equal(redaction.mode, "PSEUDONYMIZE");
  assert.equal(redaction.retainedTransactions, 1);
  await finish(customerRequest, reviewer, redaction);
  const participant = checked(await client.from("job_participants").select("display_name,email,phone,action_token_hash,token_expires_at,privacy_request_id").eq("job_id", jobId).eq("role", "CLIENT_PARTICIPANT").single()).data;
  assert.deepEqual(participant, { display_name: "Former client", email: "deleted@privacy.invalid", phone: null,
    action_token_hash: null, token_expires_at: null, privacy_request_id: customerRequest });
  assert.ok(Date.parse(checked(await client.auth.admin.getUserById(customer)).data.user!.banned_until!) > Date.now());
  assert.deepEqual(await contracts(), original);
  console.log("PASS: Hosted accepted-client pseudonymization, capability revocation, Auth ban, and retained evidence");

  const providerRequest = await request(provider);
  artifacts.providerRequest = providerRequest;
  await approve(providerRequest, reviewer);
  const providerDeletion = await executeAccountDeletion(providerRequest, client);
  assert.equal(providerDeletion.mode, "PSEUDONYMIZE");
  assert.equal(providerDeletion.retainedTransactions, 1);
  await finish(providerRequest, reviewer, providerDeletion);
  assert.deepEqual(await contracts(), original);
  console.log("PASS: Hosted provider pseudonymization and shared-record retention");
  for (const id of [fullRequest, customerRequest, providerRequest]) {
    assert.equal(checked(await client.from("privacy_requests").select("status").eq("id", id).single()).data?.status, "COMPLETED");
    const actions = checked(await client.from("admin_audit_logs").select("action").eq("target_id", id)).data?.map(row => row.action) ?? [];
    assert.ok(actions.includes("PRIVACY_DELETION_APPROVED") && actions.includes("PRIVACY_DELETION_EXECUTION_STARTED") && actions.includes("PRIVACY_DELETION_COMPLETED"));
  }
  console.log("PASS: Hosted request completion and administrative audit trail");
} finally {
  console.log(`Synthetic retained QA artifacts: ${JSON.stringify(artifacts)}`);
  const cleanup = await Promise.allSettled([
    client.rpc("tl_set_provider_publication", { p_provider_id: provider, p_publish: false }),
    ...[reviewer, provider, customer].map(id => client.auth.admin.updateUserById(id, { ban_duration: "876000h" })),
  ]);
  for (const result of cleanup) {
    if (result.status === "rejected" || result.value.error) console.error("Synthetic fixture cleanup needs inspection.");
  }
  // Failed QA attempts may leave fixture accounts. Touch only accounts carrying
  // both this script's address prefix and its explicit run metadata.
  let page = 1;
  let secured = 0;
  while (true) {
    const listed = checked(await client.auth.admin.listUsers({ page, perPage: 100 }));
    for (const user of listed.data.users) {
      if (!user.email?.startsWith("privacy-qa-") || typeof user.user_metadata.qa_run !== "string") continue;
      checked(await client.auth.admin.updateUserById(user.id, { ban_duration: "876000h" }));
      if (user.email.startsWith("privacy-qa-provider-")) {
        checked(await client.rpc("tl_set_provider_publication", { p_provider_id: user.id, p_publish: false }));
      }
      secured++;
    }
    if (listed.data.users.length < 100) break;
    page++;
  }
  console.log(`PASS: ${secured} synthetic QA accounts suspended; provider fixtures removed from search`);
}
