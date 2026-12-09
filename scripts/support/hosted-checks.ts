/** Only a reachable PostgreSQL permission denial proves a negative-access check. */
export function permissionDenied(error: { code?: string } | null | undefined) {
  return error?.code === "42501";
}

/** Deployment configuration must be a public HTTPS origin, not a path or credential-bearing URL. */
export function hostedHttpsOrigin(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password &&
      url.pathname === "/" && !url.search && !url.hash &&
      hostname.includes(".") && !hostname.endsWith(".localhost") &&
      !hostname.endsWith(".local") && hostname !== "localhost" &&
      !/^\d+(\.\d+){3}$/.test(hostname) && !hostname.includes(":");
  } catch { return false; }
}
