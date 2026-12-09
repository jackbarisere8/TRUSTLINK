import assert from "node:assert/strict";
import test from "node:test";

test("health reports RPC failures without booking errors or database details and never caches results", async t => {
  const names = ["TRUSTLINK_STORAGE", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "RENDER_GIT_COMMIT"] as const;
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  process.env.TRUSTLINK_STORAGE = "supabase";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://health-fixture.example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "nonfunctional-health-public-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "nonfunctional-health-test-key";
  process.env.RENDER_GIT_COMMIT = "a".repeat(40);
  t.after(() => {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
    t.mock.restoreAll();
  });
  let failing = true;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    assert.equal(new URL(input instanceof Request ? input.url : String(input)).pathname, "/rest/v1/rpc/tl_get_system_health");
    return Response.json(failing ? {
      code: "42501", message: "permission denied: private diagnostic details", details: "internal schema", hint: "private hint",
    } : {
      overallStatus: "HEALTHY", databaseStatus: "HEALTHY",
      emailQueue: { pending: 0, failed: 0, sent: 0 }, operations: {}, timestamp: "2026-12-09T00:00:00.000Z",
    }, { status: failing ? 403 : 200 });
  });
  const { SupabaseMarketplaceRepository } = await import("../lib/db/marketplace-supabase");
  await assert.rejects(new SupabaseMarketplaceRepository().getSystemHealth(), { message: "Supabase operation failed." });
  const { GET } = await import("../app/api/health/route");
  const failed = await GET();
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get("cache-control"), "no-store");
  const failure = await failed.json();
  assert.equal(failure.database, "DOWN");
  assert.equal(failure.commit, process.env.RENDER_GIT_COMMIT);
  assert.equal(failure.error, "Health check failed.");
  assert.equal(JSON.stringify(failure).includes("private"), false);
  failing = false;
  assert.equal((await new SupabaseMarketplaceRepository().getSystemHealth()).databaseStatus, "HEALTHY");
  const healthy = await GET();
  assert.equal(healthy.status, 200);
  assert.equal(healthy.headers.get("cache-control"), "no-store");
  const result = await healthy.json();
  assert.equal(result.database, "HEALTHY");
  assert.equal(result.commit, process.env.RENDER_GIT_COMMIT);
});
