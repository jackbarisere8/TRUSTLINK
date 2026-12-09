// Real hosted staging checks. Never run against a project containing customer data.
// Secrets, browser storage, TOTP seeds, and signed URLs stay in memory; no trace/video.
import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium, expect, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/db/database.generated";
import { SupabaseRepository } from "../lib/db/supabase";
import { TransactionService } from "../lib/domain/transactions";
import { transition } from "../lib/domain/transactions/state-machine";
import { ConflictError } from "../lib/domain/errors";
import { executeAccountDeletion } from "../lib/privacy/deletion";
import { hostedHttpsOrigin, permissionDenied } from "./support/hosted-checks";

assert.ok(process.argv.includes("--allow-staging-writes"), "Explicit --allow-staging-writes is required");
assert.equal(process.env.TRUSTLINK_STAGING_CONFIRMED, "1", "Confirm a dedicated synthetic-only staging project first");
const ref = (await readFile("supabase/.temp/project-ref", "utf8")).trim();
assert.equal(process.env.TRUSTLINK_STAGING_PROJECT_REF, ref, "Explicit staging project must match the CLI link");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const baseURL = process.env.NEXT_PUBLIC_APP_URL!;
assert.equal(new URL(url).hostname, `${ref}.supabase.co`, "Configuration must match the confirmed staging project");
assert.ok(hostedHttpsOrigin(baseURL), "A deployed staging HTTPS origin is required");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, signal: AbortSignal.timeout(60_000) }),
} };
const server = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const publicClient = () => createClient<Database>(url, key, options);
const runId = randomUUID();
const selection = process.argv.find(value => value.startsWith("--only="))?.slice(7);
const selected = selection ? new RegExp(selection, "i") : null;
const directory = path.join("artifacts", "phase-1-hosted", runId);
await mkdir(directory, { recursive: true });
const report = {
  runId, selection: selection ?? "all", startedAt: new Date().toISOString(), finishedAt: "", projectRef: ref, appOrigin: new URL(baseURL).origin,
  sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", windowsHide: true }).trim(),
  localSourceModified: Boolean(execFileSync("git", ["status", "--porcelain=v1"], { encoding: "utf8", windowsHide: true }).trim()),
  checks: [] as { name: string; passed: boolean; errorType?: string; path?: string; step?: string; browserState?: string; databaseCode?: string; databaseReason?: string }[],
  syntheticAccounts: [] as { id: string; label: string; cleaned: boolean }[],
  retainedJobIds: [] as string[],
  excluded: ["Actual inbox delivery of signup/recovery email", "Resend delivery and sender-domain ownership", "Host scheduler execution and plan limits", "Backup restoration and migration recovery", "Render deployment commit provenance"],
};
const save = () => writeFile(path.join(directory, "report.json"), JSON.stringify(report, null, 2) + "\n");
let step = "", databaseCode = "", databaseReason = "";
async function check(name: string, run: () => Promise<void>, page?: Page) {
  if (selected && !selected.test(name) && !/cleanup|disable synthetic|fallback/i.test(name)) return;
  step = ""; databaseCode = ""; databaseReason = "";
  try { await run(); report.checks.push({ name, passed: true }); console.log(`PASS: ${name}`); }
  catch (error) {
    // Playwright errors may contain form values. Never log the raw message.
    let browserState = "";
    if (page) {
      const text = await page.locator("main").innerText({ timeout: 2000 }).catch(() => "");
      browserState = text.includes("Too many attempts") ? "rate_limited" : text.includes("couldn't sign you in") ? "sign_in_rejected"
        : text.includes("profile could not be loaded") ? "account_profile_unavailable" : text.includes("Unexpected error") ? "server_error"
        : text.includes("not configured") ? "auth_unconfigured" : text.includes("Welcome back") ? "login_form" : "unclassified";
    }
    report.checks.push({ name, passed: false, errorType: error instanceof Error ? error.name : "UnknownError", ...(page ? { path: new URL(page.url()).pathname, browserState } : {}), step, databaseCode, databaseReason });
    console.log(`FAIL: ${name}`);
  }
  await save();
}
function checked<T extends { error: unknown }>(result: T): T {
  assert.equal(result.error, null, "Hosted operation must succeed");
  return result;
}
const accounts: { id: string; label: string; email: string; password: string }[] = [];
async function account(label: string, admin = false) {
  const email = `phase1-${label}-${runId}@example.invalid`, password = `${randomUUID()}!Aa9`;
  const result = checked(await server.auth.admin.createUser({ email, password, email_confirm: true,
    user_metadata: { display_name: `Synthetic Phase 1 ${label}`, qa_run: runId },
    ...(admin ? { app_metadata: { role: "ADMIN" } } : {}),
  }));
  assert.ok(result.data.user);
  const value = { id: result.data.user.id, label, email, password };
  accounts.push(value); report.syntheticAccounts.push({ id: value.id, label, cleaned: false }); await save();
  return value;
}
async function login(page: Page, value: typeof accounts[number], expected: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(value.email);
  await page.getByLabel(/password/i).fill(value.password);
  await page.getByRole("button", { name: /log in/i }).click();
  await expect(page).toHaveURL(expected, { timeout: 45_000 });
}
function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.toUpperCase().replace(/=+$/, "")].map(c => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map(value => parseInt(value, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", bytes).update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1)! & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const browser = await chromium.launch({ channel: "msedge", headless: true });
const contexts: BrowserContext[] = [];
async function page() {
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: false });
  context.setDefaultTimeout(20_000); context.setDefaultNavigationTimeout(60_000); contexts.push(context);
  return context.newPage();
}
class QaRepository extends SupabaseRepository {
  override async commit(aggregate: Parameters<SupabaseRepository["commit"]>[0], expectedVersion: number | null) {
    databaseCode = ""; databaseReason = "";
    const result = await server.rpc("tl_commit_job", { p_record: aggregate as unknown as Database["public"]["Functions"]["tl_commit_job"]["Args"]["p_record"], p_expected_version: expectedVersion });
    if (result.error) {
      databaseCode = result.error.code;
      // Only known identifier-shaped SQL reasons are retained, never row details.
      databaseReason = /^[a-z_]+$/.test(result.error.message) ? result.error.message : "withheld";
    }
    if (result.error?.code === "40001") throw new ConflictError();
    if (result.error) throw new Error("Hosted transaction commit failed");
  }
}
const repository = new QaRepository();
const transactions = new TransactionService(repository);
try {
  const provider = await account("provider"), outsider = await account("outsider"), admin = await account("admin", true);
  for (const value of [provider, outsider]) {
    checked(await server.rpc("tl_enable_provider", { p_user_id: value.id, p_input: { headline: "Synthetic staging test provider", serviceArea: "Lagos" } }));
  }
  const providerActor = { id: provider.id, type: "PROVIDER" as const, name: "Synthetic provider" };
  const input = { creationId: randomUUID(), title: `Synthetic Phase 1 ${runId}`, category: "Technology", scope: "Synthetic staging agreement only",
    deliverables: ["Synthetic evidence"], price: "5000", deadline: "2099-12-01", revisions: 1,
    cancellationTerms: "Synthetic staging test; no real payment", sourceChannel: "Direct", repeatUse: "FIRST", confirmed: true };
  const created = await transactions.create(providerActor, input);
  const jobId = created.aggregate.job.id, publicId = created.aggregate.job.publicId;
  assert.ok(created.token); report.retainedJobIds.push(jobId); await save();
  const providerPage = await page(), outsiderPage = await page(), clientPage = await page(), publicPage = await page(), adminPage = await page();

  await check("Hosted invalid password is rejected", async () => {
    const auth = publicClient();
    const result = await auth.auth.signInWithPassword({ email: provider.email, password: "deliberately-wrong-password" });
    assert.ok(result.error); assert.equal(result.data.session, null);
  });
  await check("Hosted Auth rotates refresh tokens and logout revokes refresh", async () => {
    const auth = publicClient();
    const signed = checked(await auth.auth.signInWithPassword(provider)); assert.ok(signed.data.session);
    const original = signed.data.session.refresh_token;
    const refreshed = checked(await auth.auth.refreshSession({ refresh_token: original }));
    assert.ok(refreshed.data.session); assert.notEqual(refreshed.data.session.refresh_token, original);
    const token = refreshed.data.session.refresh_token;
    checked(await auth.auth.signOut());
    assert.ok((await auth.auth.refreshSession({ refresh_token: token })).error);
  });
  await check("Browser login, session reload, and secure HttpOnly auth cookies over HTTPS", async () => {
    await login(providerPage, provider, /\/dashboard$/);
    await providerPage.reload(); await expect(providerPage).toHaveURL(/\/dashboard$/);
    const cookies = (await providerPage.context().cookies()).filter(c => c.name.startsWith("sb-"));
    assert.ok(cookies.length);
    for (const cookie of cookies) { assert.equal(cookie.secure, true); assert.equal(cookie.httpOnly, true); assert.equal(cookie.sameSite, "Lax"); }
  }, providerPage);
  await check("Anonymous public agreement omits private contacts, capability hashes, and event metadata", async () => {
    await publicPage.goto(`/j/${publicId}`);
    await expect(publicPage.getByRole("heading", { name: input.title, exact: true })).toBeVisible();
    const html = await publicPage.content();
    for (const secret of [created.token!, created.aggregate.job.clientActionTokenHash!, provider.email, "clientActionTokenHash", "expectedVersion"]) assert.equal(html.includes(secret), false);
  }, publicPage);
  await check("Other provider cannot read the private workspace or evidence", async () => {
    await login(outsiderPage, outsider, /\/dashboard$/);
    const result = await outsiderPage.goto(`/dashboard/jobs/${jobId}`);
    assert.equal(result?.status(), 404);
    const download = await outsiderPage.request.get(`/api/evidence/${jobId}?path=${jobId}/${randomUUID()}`, { maxRedirects: 0 });
    assert.equal(download.status(), 403);
  }, outsiderPage);
  await check("Authenticated database role is denied private tables and operations RPCs", async () => {
    const auth = publicClient(); checked(await auth.auth.signInWithPassword(outsider));
    for (const result of [await auth.from("jobs").select("id").limit(1), await auth.rpc("tl_get_system_health"), await auth.rpc("tl_get_delivery_observability"),
      await auth.rpc("tl_read_job", { p_id: publicId, p_public: true }),
      await auth.rpc("tl_consume_rate_limit", { p_key: "0".repeat(64), p_limit: 1, p_window_ms: 1000 })]) assert.ok(permissionDenied(result.error));
    checked(await auth.auth.signOut());
  });
  await check("Guest capability exchange, exact client acceptance, and secure scoped cookies", async () => {
    await clientPage.goto(`/j/${publicId}#invite=${created.token}`);
    await expect.poll(() => new URL(clientPage.url()).hash).toBe("");
    await clientPage.getByRole("button", { name: "Review & accept terms", exact: true }).click();
    await clientPage.getByLabel("Your name or organization").fill("Synthetic private client");
    await clientPage.getByLabel("Your email").fill(`client-${runId}@example.invalid`);
    await clientPage.getByRole("checkbox").check();
    await clientPage.getByRole("button", { name: "Confirm acceptance", exact: true }).click();
    await expect(clientPage.getByText("Accepted", { exact: true }).first()).toBeVisible();
    const cookies = (await clientPage.context().cookies()).filter(c => c.name === `tl_client_${publicId}` || c.name === `tl_client_evidence_${jobId}`);
    assert.equal(cookies.length, 2);
    for (const cookie of cookies) { assert.equal(cookie.httpOnly, true); assert.equal(cookie.secure, true); assert.equal(cookie.sameSite, "Lax"); }
    const accepted = await repository.getAggregate(jobId); assert.equal(accepted?.job.status, "ACCEPTED");
    assert.equal(accepted.events.filter(e => e.eventType === "JOB_ACCEPTED").length, 1);
  }, clientPage);
  await check("Private Storage upload, signed download, isolation, and attached evidence immutability", async () => {
    let current = (await repository.getAggregate(jobId))!; assert.equal(current.job.status, "ACCEPTED");
    await transactions.execute(jobId, providerActor, { type: "PAYMENT" }, { id: randomUUID(), expectedVersion: current.job.version });
    current = (await repository.getAggregate(jobId))!;
    await transactions.execute(jobId, providerActor, { type: "START" }, { id: randomUUID(), expectedVersion: current.job.version });
    await providerPage.goto(`/dashboard/jobs/${jobId}`);
    const response = await providerPage.request.post(`/api/evidence/${jobId}`, { headers: { Origin: new URL(baseURL).origin }, multipart: {
      purpose: "DELIVERY", file: { name: "synthetic.txt", mimeType: "text/plain", buffer: Buffer.from(`Synthetic staging evidence ${runId}`) },
    } });
    assert.equal(response.status(), 200); const file = await response.json() as { path: string }; assert.ok(file.path.startsWith(`${jobId}/`));
    const direct = await publicClient().storage.from("transaction-evidence").download(file.path); assert.ok(direct.error);
    const before = await clientPage.request.get(`/api/evidence/${jobId}?path=${encodeURIComponent(file.path)}`, { maxRedirects: 0 });
    assert.equal(before.status(), 403, "Another participant cannot read a pending upload");
    current = (await repository.getAggregate(jobId))!;
    await transactions.execute(jobId, providerActor, { type: "DELIVER", description: "Synthetic evidence delivery", files: [file.path] }, { id: randomUUID(), expectedVersion: current.job.version });
    const attached = await providerPage.request.delete(`/api/evidence/${jobId}?path=${encodeURIComponent(file.path)}`, { headers: { Origin: new URL(baseURL).origin } }); assert.equal(attached.status(), 403);
    const denied = await outsiderPage.request.get(`/api/evidence/${jobId}?path=${encodeURIComponent(file.path)}`, { maxRedirects: 0 }); assert.equal(denied.status(), 403);
    const signed = await clientPage.request.get(`/api/evidence/${jobId}?path=${encodeURIComponent(file.path)}`, { maxRedirects: 0 }); assert.equal(signed.status(), 303);
    const location = signed.headers().location; assert.ok(location?.startsWith(url));
    const fileResponse = await fetch(location); assert.equal(fileResponse.status, 200); assert.equal(await fileResponse.text(), `Synthetic staging evidence ${runId}`);
  }, providerPage);
  await check("Revoked and tampered client capabilities lose access over HTTPS", async () => {
    const current = (await repository.getAggregate(jobId))!;
    await transactions.execute(jobId, providerActor, { type: "REVOKE_INVITE" }, { id: randomUUID(), expectedVersion: current.job.version });
    await clientPage.reload(); await expect(clientPage.getByText("You are viewing the public agreement.", { exact: false })).toBeVisible();
    const wrong = await publicPage.request.post(`/api/client-capability/${publicId}`, { headers: { Origin: new URL(baseURL).origin }, data: { token: "0".repeat(64) } });
    assert.equal(wrong.status(), 403);
  }, clientPage);
  await check("Hosted acceptance/payment races and rejected aggregate rollback", async () => {
    step = "create-race-record";
    const second = await transactions.create(providerActor, { ...input, creationId: randomUUID(), repeatUse: "UNPROMPTED" });
    const id = second.aggregate.job.id; report.retainedJobIds.push(id); await save(); assert.ok(second.token);
    step = "acceptance-race";
    const outcomes = await Promise.allSettled([1, 2].map(() => transactions.accept(second.aggregate.job.publicId, second.token!,
      { name: "Synthetic race client", email: `race-${runId}@example.invalid`, confirmed: true }, { id: randomUUID(), expectedVersion: 0 })));
    assert.equal(outcomes.filter(r => r.status === "fulfilled").length, 1);
    step = "payment-race";
    const accepted = (await repository.getAggregate(id))!;
    const paid = await Promise.allSettled([1, 2].map(() => transactions.execute(id, providerActor, { type: "PAYMENT" }, { id: randomUUID(), expectedVersion: accepted.job.version })));
    assert.equal(paid.filter(r => r.status === "fulfilled").length, 1);
    step = "rollback";
    const current = (await repository.getAggregate(id))!; assert.equal(current.payments.length, 1);
    // Keep the saved comparison independent from the forged event. Immutable
    // terms are read from storage, so changing only submitted terms is not a
    // reliable way to force a late transactional failure.
    const invalid = transition(structuredClone(current), providerActor, { type: "START" }, { id: randomUUID(), expectedVersion: current.job.version }).aggregate;
    invalid.events.at(-1)!.eventType = "JOB_COMPLETED";
    await assert.rejects(repository.commit(invalid, current.job.version));
    assert.deepEqual(await repository.getAggregate(id), current);
  });
  await check("Shared hosted rate-limit bucket enforces concurrency across independent clients", async () => {
    const bucket = createHash("sha256").update(runId).digest("hex");
    const results = await Promise.all(Array.from({ length: 5 }, () => server.rpc("tl_consume_rate_limit", { p_key: bucket, p_limit: 2, p_window_ms: 60_000 })));
    for (const result of results) checked(result);
    assert.equal(results.filter(r => (r.data as { allowed: boolean }).allowed).length, 2);
  });
  await check("Admin AAL1 is blocked; real TOTP enrollment unlocks AAL2 administrator routes", async () => {
    await login(adminPage, admin, /\/mfa\?/);
    await expect(adminPage.getByRole("heading", { name: "Multi-factor authentication", exact: true })).toBeVisible();
    await adminPage.getByRole("button", { name: "Set up authenticator", exact: true }).click();
    const seed = (await adminPage.locator("section p.font-mono").innerText()).trim();
    assert.match(seed, /^[A-Z2-7]+=*$/);
    await adminPage.getByLabel("Authenticator code").fill(totp(seed));
    await adminPage.getByRole("button", { name: "Verify and continue", exact: true }).click();
    await expect(adminPage).toHaveURL(/\/admin$/, { timeout: 45_000 });
    await adminPage.goto("/admin/privacy"); await expect(adminPage).toHaveURL(/\/admin\/privacy$/);
    const fresh = await page(); await login(fresh, admin, /\/mfa\?/);
    await expect(fresh.getByLabel("Authenticator code")).toBeVisible();
  }, adminPage);
  await check("Browser logout removes authorized provider access", async () => {
    await providerPage.goto("/dashboard"); await providerPage.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(providerPage).toHaveURL(/\/login$/);
    await providerPage.goto("/dashboard"); await expect(providerPage).toHaveURL(/\/login$/);
  }, providerPage);
} catch (error) {
  report.checks.push({ name: "Hosted fixture setup and dependencies", passed: false, errorType: error instanceof Error ? error.name : "UnknownError" });
} finally {
  for (const context of contexts) await context.close();
  await browser.close();
  // Use the application's reviewed deletion path. Retained contracts and their
  // attached synthetic evidence remain pseudonymized; no immutable records are deleted.
  const reviewer = accounts.find(a => a.label === "admin");
  for (const value of accounts.filter(a => a.label !== "admin")) {
    await check(`Cleanup synthetic ${value.label} through the privacy workflow`, async () => {
      assert.ok(reviewer);
      const request = checked(await server.from("privacy_requests").insert({ user_id: value.id, request_type: "DELETION", reason: `Synthetic Phase 1 QA ${runId}` }).select("id").single()); assert.ok(request.data);
      const id = request.data.id;
      checked(await server.rpc("tl_review_privacy_request", { p_request_id: id, p_admin_id: reviewer.id, p_status: "APPROVED", p_note: "Synthetic staging cleanup" }));
      checked(await server.rpc("tl_claim_privacy_deletion_execution", { p_request_id: id, p_admin_id: reviewer.id }));
      const result = await executeAccountDeletion(id, server);
      checked(await server.rpc("tl_finish_privacy_deletion", { p_request_id: id, p_admin_id: reviewer.id, p_succeeded: true, p_result: { ...result } }));
      report.syntheticAccounts.find(a => a.id === value.id)!.cleaned = true;
    });
  }
  // The synthetic reviewer remains referenced by privacy audit records. Remove
  // elevated role and disable login rather than deleting audit attribution.
  if (reviewer) await check("Disable synthetic reviewer and remove its administrator role", async () => {
    checked(await server.auth.admin.updateUserById(reviewer.id, { ban_duration: "876000h", app_metadata: { role: "CUSTOMER" } }));
    report.syntheticAccounts.find(a => a.id === reviewer.id)!.cleaned = true;
  });
  // A cleanup failure must still prevent any newly-created fixture from logging in.
  for (const value of accounts.filter(a => !report.syntheticAccounts.find(r => r.id === a.id)?.cleaned)) {
    const result = await server.auth.admin.updateUserById(value.id, { ban_duration: "876000h", app_metadata: { role: "CUSTOMER" } });
    report.checks.push({ name: `Fallback suspension for synthetic ${value.label}`, passed: !result.error });
  }
  report.finishedAt = new Date().toISOString(); await save();
  const failures = report.checks.filter(c => !c.passed).length;
  console.log(`${report.checks.length - failures}/${report.checks.length} hosted QA checks passed. Evidence: ${path.join(directory, "report.json")}`);
  if (failures) process.exitCode = 1;
}
