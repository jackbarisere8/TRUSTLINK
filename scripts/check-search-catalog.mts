import { resolveStorageMode } from "../lib/db/config";
import { getSupabaseClient } from "../lib/db/supabase";
import { loadProviderSearchCatalog } from "../lib/db/provider-search-catalog";
import { getProviderSearchRepository } from "../lib/db/provider-search";

// Uses the same read-only filter queries as the homepage, with no row data or secrets in output.
try {
  if (resolveStorageMode(process.env) !== "supabase") throw new Error("Supabase required");
  const catalog = await loadProviderSearchCatalog(getSupabaseClient());
  console.log(`PASS: Search filters loaded (${catalog.categories.length} categories, ${catalog.states.length} states/territories).`);
  const result = await getProviderSearchRepository().search({ remote: false, nearby: false, radiusKm: 25, sort: "best", page: 1, pageSize: 12 });
  console.log(`PASS: Provider search responded (${result.total} published services).`);
} catch {
  console.error("FAIL: Provider search or filters could not be loaded. Check provider.catalog.load/database.rpc diagnostics and Supabase environment settings.");
  process.exitCode = 1;
}
