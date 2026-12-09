// Real Supabase checks independent of the deployed Next.js server. This does
// not certify browser authorization, inbox delivery, scheduling or recovery.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/db/database.generated";
import { SupabaseRepository } from "../lib/db/supabase";
import { TransactionService } from "../lib/domain/transactions";
import { executeAccountDeletion } from "../lib/privacy/deletion";
import { permissionDenied } from "./support/hosted-checks";

assert.ok(process.argv.includes("--allow-staging-writes"), "Explicit --allow-staging-writes is required");
assert.equal(process.env.TRUSTLINK_STAGING_CONFIRMED, "1", "Confirm synthetic-only staging first");
const projectRef = (await readFile("supabase/.temp/project-ref", "utf8")).trim();
assert.equal(process.env.TRUSTLINK_STAGING_PROJECT_REF, projectRef, "Explicit project must match the CLI link");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
assert.equal(new URL(url).origin, `https://${projectRef}.supabase.co`, "Credentials must target confirmed staging");
const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }) },
};
const server = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const publicClient = () => createClient<Database>(url, (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!, options);
const runId = randomUUID();
const directory = path.join("artifacts", "phase-1-hosted-backend", runId);
await mkdir(directory, { recursive: true });
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
const report = {
  runId, projectRef, startedAt: new Date().toISOString(), finishedAt: "",
  sourceCommit: git("rev-parse", "HEAD"), localSourceModified: Boolean(git("status", "--porcelain=v1")),
  checks: [] as { name: string; passed: boolean; step?: string; errorType?: string; code?: string }[],
  accounts: [] as { id: string; label: string; secured: boolean }[],
  retainedJobIds: [] as string[],
  excluded: ["Deployed browser routes/cookies/authorization", "Actual confirmation/recovery email delivery", "Operations scheduling and Resend delivery", "Backup restoration", "Render deployment provenance"],
};
const save = () => writeFile(path.join(directory, "report.json"), JSON.stringify(report, null, 2) + "\n");
let step = "";
class ProbeError extends Error {
  constructor(readonly code: string) { super("Hosted operation failed"); }
}
function checked<T extends { error: unknown }>(result: T): T & { error: null } {
  if (result.error) {
    const code = typeof result.error === "object" && "code" in result.error ? result.error.code : "";
    // Keep SQL/Auth codes, never messages, rows, bearer values or signed URLs.
    throw new ProbeError(typeof code === "string" && /^[a-zA-Z0-9_]{1,64}$/.test(code) ? code : "withheld");
  }
  return result as T & { error: null };
}
async function check(name: string, action: () => Promise<void>) {
  step = "";
  try { await action(); report.checks.push({ name, passed: true }); }
  catch (error) {
    report.checks.push({ name, passed: false, step, errorType: error instanceof Error ? error.name : "UnknownError", ...(error instanceof ProbeError ? { code: error.code } : {}) });
  }
  console.log(`${report.checks.at(-1)!.passed ? "PASS" : "FAIL"}: ${name}`);
  await save();
}
type Account = { id: string; label: string; email: string; password: string };
const accounts: Account[] = [];
async function account(label: string, administrator = false, confirmed = true) {
  const email = `phase1-backend-${label}-${runId}@example.invalid`, password = `${randomUUID()}!Aa9`;
  const result = checked(await server.auth.admin.createUser({ email, password, email_confirm: confirmed,
    user_metadata: { display_name: `Synthetic backend QA ${label}`, qa_run: runId },
    ...(administrator ? { app_metadata: { role: "ADMIN" } } : {}),
  }));
  assert.ok(result.data.user);
  const value = { id: result.data.user.id, label, email, password };
  accounts.push(value); report.accounts.push({ id: value.id, label, secured: false }); await save();
  return value;
}
function totp(secret: string) {
  assert.match(secret, /^[A-Z2-7]+=*$/i);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.toUpperCase().replace(/=+$/, "")].map(c => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map(value => parseInt(value, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1)! & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const repository = new SupabaseRepository();
const transactions = new TransactionService(repository);
const bucket = "transaction-evidence";
const pendingPaths = new Set<string>();
let reviewer: Account | undefined;
await save();
try {
  // Create the reviewer first so partial setup can still use reviewed cleanup.
  reviewer = await account("reviewer", true);
  const provider = await account("provider"), outsider = await account("outsider");
  const signup = await account("signup", false, false);
  checked(await server.rpc("tl_enable_provider", { p_user_id: provider.id, p_input: { headline: "Synthetic staging provider", serviceArea: "Lagos" } }));
  await check("Real signup confirmation token is single-use and confirmed password login succeeds", async () => {
    step = "reject-unconfirmed-login";
    assert.ok((await publicClient().auth.signInWithPassword(signup)).error);
    step = "generate-confirmation-token";
    const link = checked(await server.auth.admin.generateLink({ type: "signup", email: signup.email, password: signup.password,
      options: { data: { display_name: "Synthetic backend signup", qa_run: runId } } }));
    step = "verify-confirmation";
    const auth = publicClient();
    const verified = checked(await auth.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "signup" }));
    assert.ok(verified.data.user?.email_confirmed_at);
    assert.ok((await publicClient().auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "signup" })).error);
    checked(await auth.auth.signOut());
    checked(await auth.auth.signInWithPassword(signup)); checked(await auth.auth.signOut());
  });
  await check("Real password recovery rotates the password and rejects the previous password", async () => {
    step = "generate-recovery-token";
    const link = checked(await server.auth.admin.generateLink({ type: "recovery", email: signup.email }));
    const auth = publicClient();
    step = "verify-recovery";
    checked(await auth.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "recovery" }));
    const replacement = `${randomUUID()}!Aa9`;
    step = "rotate-password";
    checked(await auth.auth.updateUser({ password: replacement })); checked(await auth.auth.signOut());
    assert.ok((await publicClient().auth.signInWithPassword(signup)).error);
    signup.password = replacement;
    checked(await auth.auth.signInWithPassword(signup)); checked(await auth.auth.signOut());
  });
  await check("Real TOTP enrollment and challenge raise AAL1 to AAL2; fresh login remains AAL1", async () => {
    const auth = publicClient();
    step = "password-login"; checked(await auth.auth.signInWithPassword(reviewer!));
    assert.equal(checked(await auth.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel, "aal1");
    step = "enroll-totp";
    const enrollment = checked(await auth.auth.mfa.enroll({ factorType: "totp", friendlyName: "Synthetic backend QA" }));
    step = "challenge-totp";
    const challenge = checked(await auth.auth.mfa.challenge({ factorId: enrollment.data.id }));
    step = "verify-totp";
    checked(await auth.auth.mfa.verify({ factorId: enrollment.data.id, challengeId: challenge.data.id, code: totp(enrollment.data.totp.secret) }));
    step = "verify-aal2";
    assert.equal(checked(await auth.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel, "aal2");
    checked(await auth.auth.signOut());
    const fresh = publicClient(); checked(await fresh.auth.signInWithPassword(reviewer!));
    const levels = checked(await fresh.auth.mfa.getAuthenticatorAssuranceLevel()).data;
    assert.equal(levels.currentLevel, "aal1"); assert.equal(levels.nextLevel, "aal2");
    checked(await fresh.auth.signOut());
  });
  const actor = { id: provider.id, type: "PROVIDER" as const, name: "Synthetic provider" };
  const created = await transactions.create(actor, { creationId: randomUUID(), title: `Synthetic backend ${runId}`,
    category: "Technology", scope: "Synthetic private Storage test", deliverables: ["Synthetic evidence"], price: "5000",
    deadline: "2099-12-01", revisions: 1, cancellationTerms: "Synthetic staging only; no payment", sourceChannel: "Direct", repeatUse: "FIRST", confirmed: true });
  const jobId = created.aggregate.job.id; report.retainedJobIds.push(jobId); await save(); assert.ok(created.token);
  await transactions.accept(created.aggregate.job.publicId, created.token, { name: "Synthetic client", email: `client-${runId}@example.invalid`, confirmed: true }, { id: randomUUID(), expectedVersion: 0 });
  let current = (await repository.getAggregate(jobId))!;
  await transactions.execute(jobId, actor, { type: "PAYMENT" }, { id: randomUUID(), expectedVersion: current.job.version });
  current = (await repository.getAggregate(jobId))!;
  await transactions.execute(jobId, actor, { type: "START" }, { id: randomUUID(), expectedVersion: current.job.version });
  await check("Real private Storage uploads, role denials, signed downloads and pending deletion work", async () => {
    step = "upload-private-object";
    const objectPath = `${jobId}/${randomUUID()}`, bytes = Buffer.from(`Synthetic backend evidence ${runId}`);
    checked(await server.storage.from(bucket).upload(objectPath, bytes, { contentType: "text/plain", upsert: false }));
    pendingPaths.add(objectPath);
    checked(await server.from("evidence_files").insert({ job_id: jobId, storage_path: objectPath, filename: "synthetic.txt", content_type: "text/plain", size_bytes: bytes.length, uploaded_by: provider.id, purpose: "DELIVERY", attachment_status: "PENDING" }));
    step = "deny-browser-storage";
    const visitor = publicClient(), authenticated = publicClient(); checked(await authenticated.auth.signInWithPassword(outsider));
    for (const client of [visitor, authenticated]) {
      const download = await client.storage.from(bucket).download(objectPath);
      assert.ok(download.error); assert.equal(download.data, null);
      // A failed network request cannot pass this denial assertion.
      assert.ok([400, 401, 403, 404].includes(Number(download.error.statusCode)));
      const metadata = await client.from("evidence_files").select("storage_path").eq("job_id", jobId);
      assert.ok(permissionDenied(metadata.error));
    }
    checked(await authenticated.auth.signOut());
    step = "verify-signed-download";
    const signed = checked(await server.storage.from(bucket).createSignedUrl(objectPath, 60, { download: "synthetic.txt" }));
    const response = await fetch(signed.data.signedUrl, { signal: AbortSignal.timeout(20_000) });
    assert.equal(response.status, 200); assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    step = "delete-pending-object";
    const metadata = checked(await server.from("evidence_files").delete().eq("storage_path", objectPath).eq("attachment_status", "PENDING").select("storage_path"));
    assert.equal(metadata.data.length, 1);
    checked(await server.storage.from(bucket).remove([objectPath])); pendingPaths.delete(objectPath);
    assert.ok((await server.storage.from(bucket).download(objectPath)).error);
  });
  await check("Real delivery commit attaches private evidence atomically and protects its metadata", async () => {
    step = "upload-delivery-object";
    const objectPath = `${jobId}/${randomUUID()}`, bytes = Buffer.from(`Retained synthetic delivery ${runId}`);
    checked(await server.storage.from(bucket).upload(objectPath, bytes, { contentType: "text/plain", upsert: false })); pendingPaths.add(objectPath);
    checked(await server.from("evidence_files").insert({ job_id: jobId, storage_path: objectPath, filename: "delivery.txt", content_type: "text/plain", size_bytes: bytes.length, uploaded_by: provider.id, purpose: "DELIVERY", attachment_status: "PENDING" }));
    current = (await repository.getAggregate(jobId))!;
    step = "commit-delivery";
    await transactions.execute(jobId, actor, { type: "DELIVER", description: "Synthetic retained evidence", files: [objectPath] }, { id: randomUUID(), expectedVersion: current.job.version });
    pendingPaths.delete(objectPath);
    const file = checked(await server.from("evidence_files").select("attachment_status").eq("storage_path", objectPath).single());
    assert.equal(file.data.attachment_status, "ATTACHED");
    step = "reject-attached-deletion";
    assert.ok((await server.from("evidence_files").delete().eq("storage_path", objectPath)).error);
    const persisted = (await repository.getAggregate(jobId))!;
    assert.equal(persisted.job.status, "DELIVERY_SUBMITTED"); assert.ok(persisted.deliveries.at(-1)!.fileUrls.includes(objectPath));
  });
} catch (error) {
  report.checks.push({ name: "Backend setup and dependencies", passed: false, step, errorType: error instanceof Error ? error.name : "UnknownError", ...(error instanceof ProbeError ? { code: error.code } : {}) });
} finally {
  for (const objectPath of pendingPaths) await check("Cleanup pending synthetic Storage object", async () => {
    const metadata = checked(await server.from("evidence_files").select("attachment_status").eq("storage_path", objectPath).maybeSingle());
    if (metadata.data?.attachment_status === "ATTACHED") return; // Preserve a committed delivery after an ambiguous response.
    checked(await server.from("evidence_files").delete().eq("storage_path", objectPath).eq("attachment_status", "PENDING"));
    checked(await server.storage.from(bucket).remove([objectPath]));
  });
  for (const value of accounts.filter(value => value.id !== reviewer?.id)) await check(`Cleanup synthetic ${value.label} through reviewed privacy workflow`, async () => {
    assert.ok(reviewer);
    const request = checked(await server.from("privacy_requests").insert({ user_id: value.id, request_type: "DELETION", reason: `Synthetic backend QA ${runId}` }).select("id").single());
    checked(await server.rpc("tl_review_privacy_request", { p_request_id: request.data.id, p_admin_id: reviewer.id, p_status: "APPROVED", p_note: "Synthetic backend cleanup" }));
    checked(await server.rpc("tl_claim_privacy_deletion_execution", { p_request_id: request.data.id, p_admin_id: reviewer.id }));
    const result = await executeAccountDeletion(request.data.id, server);
    checked(await server.rpc("tl_finish_privacy_deletion", { p_request_id: request.data.id, p_admin_id: reviewer.id, p_succeeded: true, p_result: { ...result } }));
    report.accounts.find(account => account.id === value.id)!.secured = true;
  });
  // Failures in normal cleanup must never leave newly-created login/admin access.
  for (const value of accounts.filter(value => !report.accounts.find(account => account.id === value.id)!.secured)) await check(`Disable synthetic ${value.label} and remove administrative access`, async () => {
    const updated = checked(await server.auth.admin.updateUserById(value.id, { ban_duration: "876000h", app_metadata: { role: "CUSTOMER" } }));
    assert.ok(Date.parse(updated.data.user!.banned_until!) > Date.now());
    assert.notEqual(updated.data.user!.app_metadata.role, "ADMIN");
    report.accounts.find(account => account.id === value.id)!.secured = true;
  });
  report.finishedAt = new Date().toISOString(); await save();
  const failures = report.checks.filter(check => !check.passed).length;
  console.log(`${report.checks.length - failures}/${report.checks.length} backend checks passed. Evidence: ${path.join(directory, "report.json")}`);
  if (failures) process.exitCode = 1;
}
