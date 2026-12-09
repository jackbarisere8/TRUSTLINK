import { resolveSupabasePublishableKey } from "../supabase-config";

/** Validate the elevated server boundary without returning or logging credentials. */
export function resolveSupabaseServerConfiguration(env: Record<string, string | undefined>) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Supabase server configuration is missing.");
  let endpoint: URL;
  try { endpoint = new URL(url); }
  catch { throw new Error("Supabase server URL is invalid."); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if ((endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && loopback)) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== "/") {
    throw new Error("Supabase server URL must be an HTTPS origin (HTTP is allowed only on loopback).");
  }
  const publicKeys = [env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, env.NEXT_PUBLIC_SUPABASE_ANON_KEY].map(value => value?.trim());
  if (key.startsWith("sb_publishable_") || publicKeys.includes(key)) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY requires the project's server secret, not its public key.");
  }
  return { url: endpoint.origin, key };
}

/** Pure configuration boundary; no adapter may silently select another backend. */
export function resolveStorageMode(env: Record<string, string | undefined>): "local" | "supabase" {
  const mode = env.TRUSTLINK_STORAGE;
  if (mode !== "local" && mode !== "supabase") {
    throw new Error("Set TRUSTLINK_STORAGE explicitly to local (development only) or supabase.");
  }
  if (env.NODE_ENV === "production" && mode !== "supabase") {
    throw new Error("Production requires TRUSTLINK_STORAGE=supabase.");
  }
  if (mode === "supabase") {
    const publishableKey = resolveSupabasePublishableKey(env);
    if (!env.NEXT_PUBLIC_SUPABASE_URL || !publishableKey || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Supabase configuration is incomplete.");
    }
    resolveSupabaseServerConfiguration(env);
  }
  return mode;
}
