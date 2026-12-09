import { readdir } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { resolveSupabasePublishableKey } from "../lib/supabase-config";
import { hostedHttpsOrigin, permissionDenied } from "./support/hosted-checks";

type Check = { name: string; passed: boolean };

const expectedMigrations = [
  "20260917000000_v0_core.sql",
  "20260920000000_integrity.sql",
  "20260920000001_final_audit.sql",
  "20260921000000_database_model.sql",
  "20260921000001_database_security.sql",
  "20260921000002_trust_event_ledger.sql",
  "20260921000003_payment_semantics.sql",
  "20260922000000_real_job_creation.sql",
  "20260922000001_public_transaction_projection.sql",
  "20260922000002_secure_client_capabilities.sql",
  "20260922000003_client_acceptance.sql",
  "20260924000000_work_delivery_revisions.sql",
  "20260924000001_evidence_storage.sql",
  "20260926000000_disputes.sql",
  "20260926000001_reviews_trust_profile.sql",
  "20260927000000_transaction_notifications.sql",
  "20260927000001_validation_analytics.sql",
  "20261005000000_marketplace_booking_foundation.sql",
  "20261005000001_nigeria_admin_seed.sql",
  "20261005000002_unified_accounts.sql",
  "20261005000003_provider_services_availability.sql",
  "20261005000004_provider_search.sql",
  "20261014000000_public_booking_requests.sql",
  "20261014000001_provider_requests_conversion.sql",
  "20261015000000_customer_account_bookings.sql",
  "20261015000001_notifications_inbox_delivery.sql",
  "20261015000002_trust_profile_reviews_integrity.sql",
  "20261016000000_admin_moderation_operations.sql",
  "20261116000000_shared_rate_limits.sql",
  "20261116000001_privacy_requests.sql",
  "20261203000000_request_bound_privacy_deletion.sql",
  "20261203000001_deferred_participant_validation.sql",
  "20261207000000_close_browser_rpc_grants.sql",
] as const;

const expectedEvidenceMimeTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
].sort();

const checks: Check[] = [];
const record = (name: string, passed: boolean) => checks.push({ name, passed });
const configured = (name: string) => {
  const value = process.env[name]?.trim();
  record(`${name} is configured`, Boolean(value));
  return value;
};
const validHttpsUrl = hostedHttpsOrigin;

record("TRUSTLINK_STORAGE selects Supabase", process.env.TRUSTLINK_STORAGE === "supabase");
const supabaseUrl = configured("NEXT_PUBLIC_SUPABASE_URL");
let publicKey: string | undefined;
try {
  publicKey = resolveSupabasePublishableKey(process.env);
  record("Supabase publishable key is configured", Boolean(publicKey));
} catch {
  record("Supabase publishable key configuration is valid", false);
}
const serverKey = configured("SUPABASE_SERVICE_ROLE_KEY");
const appUrl = configured("NEXT_PUBLIC_APP_URL");
record("Supabase URL is hosted HTTPS", validHttpsUrl(supabaseUrl));
record("Application URL is hosted HTTPS", validHttpsUrl(appUrl));
record("Public and server credentials are distinct", Boolean(publicKey && serverKey && publicKey !== serverKey));

const migrationDirectory = path.join(process.cwd(), "supabase", "migrations");
const migrationNames = (await readdir(migrationDirectory))
  .filter(name => name.endsWith(".sql"))
  .sort();
record(
  "Local migration sequence is the reviewed 33-file manifest",
  JSON.stringify(migrationNames) === JSON.stringify(expectedMigrations),
);

const canCheckRemote = Boolean(
  process.env.TRUSTLINK_STORAGE === "supabase" &&
  validHttpsUrl(supabaseUrl) &&
  publicKey &&
  serverKey &&
  publicKey !== serverKey,
);

if (canCheckRemote) {
  try {
    const clientOptions = {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    };
    const publicClient = createClient(supabaseUrl!, publicKey!, clientOptions);
    const serverClient = createClient(supabaseUrl!, serverKey!, clientOptions);
    const opaqueMissingId = "0".repeat(24);

    const [
      publicJobs,
      publicProjection,
      publicReadRpc,
      serverJobs,
      serverProjection,
      serverReadRpc,
      evidenceBucket,
      publicDeletion,
      serverDeletion,
      publicSystemHealth,
      publicDeliveryObservability,
    ] = await Promise.all([
      publicClient.from("jobs").select("id").limit(1),
      publicClient.from("public_job_records").select("public_id").limit(1),
      publicClient.rpc("tl_read_job", { p_id: opaqueMissingId, p_public: true }),
      serverClient.from("jobs").select("id").limit(1),
      serverClient.from("public_job_records").select("public_id").limit(1),
      serverClient.rpc("tl_read_job", { p_id: opaqueMissingId, p_public: true }),
      serverClient.storage.getBucket("transaction-evidence"),
      publicClient.rpc("tl_execute_privacy_deletion_database", { p_request_id: "00000000-0000-0000-0000-000000000000" }),
      serverClient.rpc("tl_execute_privacy_deletion_database", { p_request_id: "00000000-0000-0000-0000-000000000000" }),
      publicClient.rpc("tl_get_system_health"),
      publicClient.rpc("tl_get_delivery_observability"),
    ]);

    record("Public key cannot read application tables (42501)", permissionDenied(publicJobs.error));
    record("Public key cannot read server-only views (42501)", permissionDenied(publicProjection.error));
    record("Public key cannot execute private aggregate RPCs (42501)", permissionDenied(publicReadRpc.error));
    record("Server key can read application tables", !serverJobs.error);
    record("Server key can read server-only views", !serverProjection.error);
    record("Server key can execute the private aggregate reader", !serverReadRpc.error);
    record("Public key cannot execute account deletion (42501)", permissionDenied(publicDeletion.error));
    record("Request-bound deletion migration is active", serverDeletion.error?.message.includes("privacy_request_not_processing") === true);
    record("Public key cannot execute operations RPCs (42501)", permissionDenied(publicSystemHealth.error));
    record("Public key cannot read delivery observability (42501)", permissionDenied(publicDeliveryObservability.error));
    record("Private transaction-evidence bucket exists", !evidenceBucket.error && evidenceBucket.data?.public === false);
    record(
      "Evidence bucket enforces the 10 MiB limit",
      Number(evidenceBucket.data?.file_size_limit) === 10 * 1024 * 1024,
    );
    record(
      "Evidence bucket uses the reviewed MIME allowlist",
      JSON.stringify([...(evidenceBucket.data?.allowed_mime_types || [])].sort()) === JSON.stringify(expectedEvidenceMimeTypes),
    );
  } catch {
    record("Hosted Supabase endpoints are reachable", false);
  }
} else {
  record("Hosted Supabase read-only checks can run", false);
}

if (validHttpsUrl(appUrl)) {
  try {
    const [login, health, cron] = await Promise.all([
      fetch(new URL("/login", appUrl), { redirect: "manual", signal: AbortSignal.timeout(60_000) }),
      fetch(new URL("/api/health", appUrl), { redirect: "manual", signal: AbortSignal.timeout(60_000) }),
      fetch(new URL("/api/operations/cron", appUrl), { redirect: "manual", signal: AbortSignal.timeout(60_000) }),
    ]);
    record("Staging login is reachable over HTTPS", login.status === 200);
    record("Staging health endpoint responds successfully", health.status === 200);
    record("Staging sends HSTS", Boolean(login.headers.get("strict-transport-security")));
    record("Operations route denies a missing bearer credential", cron.status === 401);
    await Promise.all([login.body?.cancel(), health.body?.cancel(), cron.body?.cancel()]);
  } catch { record("Staging HTTPS endpoints are reachable", false); }
}

for (const check of checks) console.log(`${check.passed ? "PASS" : "FAIL"}: ${check.name}`);
const failures = checks.filter(check => !check.passed).length;
console.log(`${checks.length - failures}/${checks.length} hosted preflight checks passed.`);
if (failures) process.exitCode = 1;
