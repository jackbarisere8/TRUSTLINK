import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("cumulative migrations deny browser roles every application RPC while preserving the service boundary", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb);
      CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text);
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    for (const file of (await readdir("supabase/migrations")).filter(file => file.endsWith(".sql")).sort()) {
      await pg.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
    }
    const exposed = await pg.query<{ role: string; function: string }>(`
      SELECT r.rolname AS role,p.proname AS function FROM pg_proc p
      JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN pg_roles r
      WHERE n.nspname='public' AND left(p.proname,3)='tl_' AND r.rolname IN ('anon','authenticated')
      AND has_function_privilege(r.oid,p.oid,'EXECUTE')`);
    assert.deepEqual(exposed.rows, [], "No application RPC may rely on browser-supplied actor IDs");
    for (const signature of ["tl_get_system_health()", "tl_get_delivery_observability()", "tl_read_job(text,boolean)", "tl_commit_job(jsonb,integer)"]) {
      const result = await pg.query<{ allowed: boolean }>("SELECT has_function_privilege('service_role',$1,'EXECUTE') AS allowed", [`public.${signature}`]);
      assert.equal(result.rows[0].allowed, true, signature);
    }
    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`SET ROLE ${role}`);
      await assert.rejects(pg.query("SELECT public.tl_get_system_health()"), { code: "42501" });
      await assert.rejects(pg.query("SELECT public.tl_get_delivery_observability()"), { code: "42501" });
      await pg.exec("RESET ROLE");
    }
    await pg.exec("CREATE FUNCTION public.tl_future_grant_regression() RETURNS integer LANGUAGE sql AS 'SELECT 1'");
    assert.equal((await pg.query<{ allowed: boolean }>("SELECT has_function_privilege('anon','public.tl_future_grant_regression()','EXECUTE') AS allowed")).rows[0].allowed, false);
  } finally { await pg.close(); }
});
