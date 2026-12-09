/** A commit is public source provenance; ignore all other environment content. */
export function deploymentCommit(env: Record<string, string | undefined> = process.env): string | null {
  const value = env.RENDER_GIT_COMMIT?.trim() || env.VERCEL_GIT_COMMIT_SHA?.trim();
  return value && /^[a-f0-9]{40}$/i.test(value) ? value.toLowerCase() : null;
}
