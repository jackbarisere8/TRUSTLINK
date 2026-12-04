import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/db/database.generated";
import { loadProviderSearchCatalog, SearchCatalogUnavailableError } from "../lib/db/provider-search-catalog";

type QueryResult = { data: unknown[] | null; error: { code: string; message: string } | null; status: number };

function fakeClient(results: Record<string, QueryResult>): SupabaseClient<Database> {
  const client = {
    from(table: string) {
      const query = {
        select() { return query; },
        eq() { return query; },
        order() { return Promise.resolve(results[table]); },
      };
      return query;
    },
  };
  return client as unknown as SupabaseClient<Database>;
}

const successfulReads = (): Record<string, QueryResult> => ({
  service_categories: { data: [{ id: "category-1", slug: "design", name: "Design", description: null, sort_order: 1 }], error: null, status: 200 },
  service_definitions: { data: [{ id: "definition-1", category_id: "category-1", slug: "web-design", name: "Web design", description: null }], error: null, status: 200 },
  nigeria_states: { data: [{ code: "NG025", name: "Lagos", kind: "STATE" }], error: null, status: 200 },
  nigeria_lgas: { data: [{ code: "NG025011", state_code: "NG025", name: "Ikeja", kind: "LGA" }], error: null, status: 200 },
});

test("search catalog maps its four Supabase reference reads", async () => {
  const catalog = await loadProviderSearchCatalog(fakeClient(successfulReads()));

  assert.deepEqual(catalog.categories.map(category => category.slug), ["design"]);
  assert.equal(catalog.categories[0].definitions[0].slug, "web-design");
  assert.deepEqual(catalog.states.map(state => state.code), ["NG025"]);
  assert.deepEqual(catalog.states[0].lgas.map(lga => lga.code), ["NG025011"]);
});

test("failed search catalog reads log only the affected table, status, and safe database code", async () => {
  const originalInfo = console.info;
  const messages: string[] = [];
  console.info = (...args: unknown[]) => messages.push(args.join(" "));
  try {
    const results = successfulReads();
    results.service_categories = {
      data: null,
      error: { code: "42P01", message: "Private query details must not be logged." },
      status: 404,
    };

    await assert.rejects(loadProviderSearchCatalog(fakeClient(results)), error => {
      assert.equal(error instanceof SearchCatalogUnavailableError, true);
      assert.equal((error as Error).message, "Search filters could not be loaded.");
      return true;
    });

    assert.equal(messages.length, 1);
    assert.match(messages[0], /"operation":"service_categories"/);
    assert.match(messages[0], /"databaseCode":"42P01"/);
    assert.match(messages[0], /"failureKind":"schema"/);
    assert.match(messages[0], /"status":404/);
    assert.doesNotMatch(messages.join("\n"), /Private query details/);
  } finally {
    console.info = originalInfo;
  }
});
