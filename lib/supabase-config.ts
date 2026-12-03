/** Resolve Supabase's current public key name while preserving the legacy alias. */
export function resolveSupabasePublishableKey(env: Record<string, string | undefined>): string | undefined {
  const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  const legacyKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (publishableKey && legacyKey && publishableKey !== legacyKey) {
    throw new Error("Supabase publishable key configuration is ambiguous.");
  }

  return publishableKey || legacyKey || undefined;
}
