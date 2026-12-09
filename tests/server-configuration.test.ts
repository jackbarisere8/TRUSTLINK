import assert from "node:assert/strict";
import test from "node:test";
import { resolveSupabaseServerConfiguration } from "../lib/db/config";
import { deploymentCommit } from "../lib/deployment";
import { getSupabaseClient } from "../lib/db/supabase";

test("server configuration rejects public keys, malformed URLs, and credential-bearing URLs without leaking values", () => {
  const valid = { NEXT_PUBLIC_SUPABASE_URL: " https://fixture.supabase.co/ ", SUPABASE_SERVICE_ROLE_KEY: "nonfunctional-server-test-key" };
  assert.deepEqual(resolveSupabaseServerConfiguration(valid), { url: "https://fixture.supabase.co", key: valid.SUPABASE_SERVICE_ROLE_KEY });
  assert.equal(resolveSupabaseServerConfiguration({ ...valid, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:4100" }).url, "http://127.0.0.1:4100");
  for (const key of ["sb_publishable_placeholder", "nonfunctional-public-key"]) {
    assert.throws(() => resolveSupabaseServerConfiguration({ ...valid, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "nonfunctional-public-key", SUPABASE_SERVICE_ROLE_KEY: key }), error => {
      assert.equal((error as Error).message.includes(key), false);
      return /server secret/.test((error as Error).message);
    });
  }
  for (const url of ["not-a-real-url", "http://remote.example", "https://user:private@fixture.example", "https://fixture.example/rest/v1", "https://fixture.example/?key=private", "https://fixture.example/#private"]) {
    assert.throws(() => resolveSupabaseServerConfiguration({ ...valid, NEXT_PUBLIC_SUPABASE_URL: url }), error => {
      assert.equal((error as Error).message.includes(url), false);
      return true;
    });
  }
});

test("server client follows runtime project and credential changes and never authenticates with the public key", async t => {
  const names = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const;
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  t.after(() => {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
    t.mock.restoreAll();
  });
  const requests: Array<{ origin: string; key: string | null }> = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push({ origin: new URL(request.url).origin, key: request.headers.get("apikey") });
    return Response.json({ overallStatus: "HEALTHY" });
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://first.example.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "nonfunctional-first-server-key";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "nonfunctional-public-key";
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const first = getSupabaseClient();
  assert.equal(getSupabaseClient(), first);
  await first.rpc("tl_get_system_health");
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://second.example.invalid";
  const second = getSupabaseClient();
  assert.notEqual(second, first);
  await second.rpc("tl_get_system_health");
  process.env.SUPABASE_SERVICE_ROLE_KEY = "nonfunctional-rotated-server-key";
  const rotated = getSupabaseClient();
  assert.notEqual(rotated, second);
  await rotated.rpc("tl_get_system_health");
  assert.deepEqual(requests, [
    { origin: "https://first.example.invalid", key: "nonfunctional-first-server-key" },
    { origin: "https://second.example.invalid", key: "nonfunctional-first-server-key" },
    { origin: "https://second.example.invalid", key: "nonfunctional-rotated-server-key" },
  ]);
});

test("deployment provenance accepts only a full public commit SHA", () => {
  const sha = "a".repeat(40);
  assert.equal(deploymentCommit({ RENDER_GIT_COMMIT: sha.toUpperCase() }), sha);
  assert.equal(deploymentCommit({ VERCEL_GIT_COMMIT_SHA: sha }), sha);
  assert.equal(deploymentCommit({}), null);
  assert.equal(deploymentCommit({ RENDER_GIT_COMMIT: "private arbitrary value" }), null);
});
