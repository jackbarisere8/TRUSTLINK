import { resolveStorageMode } from "../lib/db/config";
import { getSupabaseClient } from "../lib/db/supabase";
import { loadProviderSearchCatalog } from "../lib/db/provider-search-catalog";

// Uses the same read-only filter queries as the homepage, with no row data or secrets in output.
try {
  if (resolveStorageMode(process.env) !== "supabase") throw new Error("Supabase required");
  const catalog = await loadProviderSearchCatalog(getSupabaseClient());
  console.log(`PASS: Search filters loaded (${catalog.categories.length} categories, ${catalog.states.length} states/territories).`);
} catch {
  console.error("FAIL: Search filters could not be loaded. Check provider.catalog.load diagnostics or the required Supabase environment settings.");
  process.exitCode = 1;
}
