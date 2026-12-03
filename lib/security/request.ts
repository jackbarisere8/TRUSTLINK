import "server-only";

import { isIP } from "node:net";
import { headers } from "next/headers";

/**
 * Forwarding headers are attacker-controlled unless a trusted proxy strips and
 * rewrites them. We therefore read a client address only from:
 *
 * - `x-vercel-forwarded-for`, which Vercel sets on its own platform; or
 * - the single header explicitly named in `TRUSTLINK_TRUSTED_IP_HEADER`.
 *
 * A bare deployment must not trust `x-forwarded-for`, `x-real-ip`, or
 * `cf-connecting-ip`: any caller can supply those and rotate the value to
 * bypass an address-based limit.
 */
const allowedTrustedHeaders = new Set(["x-forwarded-for", "x-real-ip", "cf-connecting-ip"]);

function trustedHeaderName(): string | null {
  if (process.env.VERCEL === "1") return "x-vercel-forwarded-for";
  const configured = process.env.TRUSTLINK_TRUSTED_IP_HEADER?.trim().toLowerCase();
  return configured && allowedTrustedHeaders.has(configured) ? configured : null;
}

function normalizeAddress(value: string | null | undefined): string | null {
  const first = value?.split(",", 1)[0]?.trim();
  if (!first) return null;

  // XFF values are usually bare addresses, but some proxies append a port.
  const withoutBrackets = first.startsWith("[") && first.includes("]")
    ? first.slice(1, first.indexOf("]"))
    : first;
  const candidate = isIP(withoutBrackets)
    ? withoutBrackets
    : withoutBrackets.replace(/:\d{1,5}$/, "");

  return isIP(candidate) ? candidate.slice(0, 128) : null;
}

export function clientAddressFromHeaders(source: Pick<Headers, "get">) {
  const header = trustedHeaderName();
  if (!header) {
    // Missing trusted proxy metadata shares one bucket. This can over-limit
    // traffic, but it cannot be used to bypass the control by inventing a
    // forwarding header.
    return "unknown-client";
  }
  return normalizeAddress(source.get(header)) ?? "unknown-client";
}

export async function currentClientAddress() {
  return clientAddressFromHeaders(await headers());
}

/**
 * Cookie-authenticated state changes must come from this application. Browser
 * requests carry `Origin`; compare it with the host the request reached. If no
 * Origin header is present (non-browser API client), same-site cookies still
 * prevent a cross-site browser from attaching credentials.
 */
export function requestOriginatesFromSameOrigin(request: Pick<Request, "headers" | "url">) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;

  const origin = request.headers.get("origin");
  if (!origin) return true;

  try {
    const originUrl = new URL(origin);
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",", 1)[0]?.trim();
    const host = forwardedHost || request.headers.get("host") || new URL(request.url).host;
    return originUrl.host === host;
  } catch {
    return false;
  }
}
