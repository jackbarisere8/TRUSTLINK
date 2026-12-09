import "server-only";

import { createHash } from "node:crypto";
import { getSupabaseClient } from "@/lib/db/supabase";
import { recordDatabaseFailure } from "@/lib/db/diagnostics";

export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;

function bucketKey(scope: string, identifier: string) {
  return createHash("sha256").update("trustlink-rate-limit\0").update(scope).update("\0").update(identifier).digest("hex");
}

/**
 * In-process fallback for local development and unit tests. Production uses
 * the Postgres-backed store below so limits are shared by every instance.
 */
export class MemoryRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private lastSweep = 0;

  constructor(private readonly maxBuckets = MAX_BUCKETS) {}

  take(scope: string, identifier: string, policy: RateLimitPolicy, now = Date.now()): RateLimitDecision {
    if (!Number.isInteger(policy.limit) || policy.limit < 1 || !Number.isFinite(policy.windowMs) || policy.windowMs < 1) {
      throw new Error("Invalid rate-limit policy.");
    }

    if (now - this.lastSweep >= 60_000 || this.buckets.size >= this.maxBuckets) {
      for (const [key, bucket] of this.buckets) {
        if (bucket.resetAt <= now) this.buckets.delete(key);
      }
      this.lastSweep = now;
    }

    const key = bucketKey(scope, identifier);
    let bucket = this.buckets.get(key);
    if (!bucket && this.buckets.size >= this.maxBuckets) {
      return {
        allowed: false,
        limit: policy.limit,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(policy.windowMs / 1000)),
      };
    }

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + policy.windowMs };
      this.buckets.set(key, bucket);
    }

    if (bucket.count >= policy.limit) {
      return {
        allowed: false,
        limit: policy.limit,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      limit: policy.limit,
      remaining: Math.max(0, policy.limit - bucket.count),
      retryAfterSeconds: 0,
    };
  }
}

function parseSharedDecision(value: unknown, policy: RateLimitPolicy): RateLimitDecision | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.allowed !== "boolean" || typeof record.remaining !== "number" || typeof record.retryAfterSeconds !== "number") {
    return null;
  }
  return {
    allowed: record.allowed,
    limit: policy.limit,
    remaining: Math.max(0, Math.floor(record.remaining)),
    retryAfterSeconds: Math.max(0, Math.ceil(record.retryAfterSeconds)),
  };
}

/**
 * Shared limiter backed by the `tl_consume_rate_limit` RPC. If the database
 * cannot answer, the request fails closed rather than silently falling back to
 * per-instance memory (which would let an attacker bypass the limit by
 * reaching a different instance).
 */
class SupabaseRateLimiter {
  async take(scope: string, identifier: string, policy: RateLimitPolicy): Promise<RateLimitDecision> {
    if (!Number.isInteger(policy.limit) || policy.limit < 1 || !Number.isFinite(policy.windowMs) || policy.windowMs < 1) {
      throw new Error("Invalid rate-limit policy.");
    }

    try {
      const { data, error, status } = await getSupabaseClient().rpc("tl_consume_rate_limit", {
        p_key: bucketKey(scope, identifier),
        p_limit: policy.limit,
        p_window_ms: Math.ceil(policy.windowMs),
      });
      const decision = parseSharedDecision(data, policy);
      if (error || !decision) {
        recordDatabaseFailure("tl_consume_rate_limit", status, error?.code);
        return {
          allowed: false,
          limit: policy.limit,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(policy.windowMs / 1000)),
        };
      }
      return decision;
    } catch {
      return {
        allowed: false,
        limit: policy.limit,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(policy.windowMs / 1000)),
      };
    }
  }
}

const globalLimiterKey = Symbol.for("trustlink.application-rate-limiter");
const globalWithLimiter = globalThis as typeof globalThis & { [globalLimiterKey]?: MemoryRateLimiter };
const applicationRateLimiter = globalWithLimiter[globalLimiterKey] ?? new MemoryRateLimiter();
globalWithLimiter[globalLimiterKey] = applicationRateLimiter;

const sharedRateLimiter = new SupabaseRateLimiter();

function usesSharedStore() {
  return process.env.TRUSTLINK_STORAGE === "supabase";
}

export const rateLimitPolicies = {
  authLoginAddress: { limit: 30, windowMs: 15 * 60_000 },
  authLoginAccount: { limit: 10, windowMs: 15 * 60_000 },
  authSignupAddress: { limit: 10, windowMs: 60 * 60_000 },
  authSignupAccount: { limit: 3, windowMs: 60 * 60_000 },
  authRecoveryAddress: { limit: 10, windowMs: 60 * 60_000 },
  authRecoveryAccount: { limit: 3, windowMs: 60 * 60_000 },
  authCallbackAddress: { limit: 20, windowMs: 15 * 60_000 },
  authPasswordUpdate: { limit: 5, windowMs: 15 * 60_000 },
  authMfaVerify: { limit: 10, windowMs: 15 * 60_000 },
  capabilityAddress: { limit: 30, windowMs: 15 * 60_000 },
  capabilityRecord: { limit: 10, windowMs: 15 * 60_000 },
  transactionAddress: { limit: 120, windowMs: 5 * 60_000 },
  transactionRecord: { limit: 40, windowMs: 5 * 60_000 },
  evidenceAddress: { limit: 30, windowMs: 15 * 60_000 },
  evidenceRecord: { limit: 15, windowMs: 15 * 60_000 },
  marketplaceReport: { limit: 10, windowMs: 15 * 60_000 },
  searchAddress: { limit: 60, windowMs: 60_000 },
  bookingCreationAddress: { limit: 15, windowMs: 15 * 60_000 },
  bookingCreationAccount: { limit: 5, windowMs: 15 * 60_000 },
  bookingMutationRecord: { limit: 20, windowMs: 15 * 60_000 },
  privacyExportAccount: { limit: 3, windowMs: 24 * 60 * 60_000 },
  privacyDeletionAccount: { limit: 2, windowMs: 24 * 60 * 60_000 },
} satisfies Record<string, RateLimitPolicy>;

export async function consumeRateLimit(
  scope: string,
  identifier: string,
  policy: RateLimitPolicy,
): Promise<RateLimitDecision> {
  return usesSharedStore()
    ? sharedRateLimiter.take(scope, identifier, policy)
    : applicationRateLimiter.take(scope, identifier, policy);
}

export async function consumeRateLimits(
  inputs: Array<{ scope: string; identifier: string; policy: RateLimitPolicy }>,
): Promise<RateLimitDecision> {
  let remaining = Number.MAX_SAFE_INTEGER;
  let limit = Number.MAX_SAFE_INTEGER;
  let retryAfterSeconds = 0;

  for (const input of inputs) {
    const decision = await consumeRateLimit(input.scope, input.identifier, input.policy);
    remaining = Math.min(remaining, decision.remaining);
    limit = Math.min(limit, decision.limit);
    retryAfterSeconds = Math.max(retryAfterSeconds, decision.retryAfterSeconds);
    if (!decision.allowed) return { allowed: false, limit, remaining: 0, retryAfterSeconds };
  }

  return { allowed: true, limit, remaining, retryAfterSeconds: 0 };
}

export async function checkSearchRateLimit(ip: string): Promise<boolean> {
  return (await consumeRateLimit("search:address", ip, rateLimitPolicies.searchAddress)).allowed;
}

export async function checkBookingCreationRateLimit(ip: string, accountId: string): Promise<void> {
  const decision = await consumeRateLimits([
    { scope: "booking-creation:address", identifier: ip, policy: rateLimitPolicies.bookingCreationAddress },
    { scope: "booking-creation:account", identifier: accountId, policy: rateLimitPolicies.bookingCreationAccount },
  ]);
  if (!decision.allowed) {
    throw new Error("Too many booking requests from this account or network. Please try again later.");
  }
}

export async function checkBookingMutationRateLimit(bookingId: string): Promise<void> {
  const decision = await consumeRateLimit("booking-mutation:record", bookingId, rateLimitPolicies.bookingMutationRecord);
  if (!decision.allowed) {
    throw new Error("Too many updates to this booking. Please wait a few moments before trying again.");
  }
}
