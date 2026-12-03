import { timingSafeEqual } from "node:crypto";
import { marketplaceDb } from "@/lib/db/marketplace";
import { getSupabaseClient } from "@/lib/db/supabase";
import { configuredEmailSender } from "@/lib/notifications/resend-sender";
import { processEmailDeliveries } from "@/lib/notifications/delivery-worker";
import { processBookingExpirations } from "@/lib/workers/booking-expiry-worker";
import { recordOperationalEvent } from "@/lib/observability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorize(request: Request) {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export async function GET(request: Request) {
  if (!authorize(request)) {
    return Response.json({ ok: false, error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const startedAt = new Date().toISOString();
  const result = {
    ok: true,
    startedAt,
    bookingExpiry: null as null | { expiredRequestsCount: number; releasedHoldsCount: number },
    email: { status: "not_configured" as "sent" | "not_configured" | "failed", processed: 0, succeeded: 0, failed: 0, retried: 0 },
    rateLimitBucketsPurged: null as number | null,
    errors: [] as string[],
  };

  try {
    const expiry = await processBookingExpirations(marketplaceDb);
    result.bookingExpiry = {
      expiredRequestsCount: expiry.expiredRequestsCount,
      releasedHoldsCount: expiry.releasedHoldsCount,
    };
  } catch {
    result.ok = false;
    result.errors.push("Booking expiry failed.");
  }

  const sender = configuredEmailSender();
  if (!sender) {
    result.errors.push("Email delivery is not configured (RESEND_API_KEY / TRUSTLINK_EMAIL_FROM).");
  } else {
    try {
      const deliveries = await processEmailDeliveries(marketplaceDb, sender, { batchSize: 25 });
      result.email = {
        status: deliveries.failed > 0 ? "failed" : "sent",
        processed: deliveries.processed,
        succeeded: deliveries.succeeded,
        failed: deliveries.failed,
        retried: deliveries.retried,
      };
      if (deliveries.failed > 0) result.ok = false;
    } catch {
      result.email.status = "failed";
      result.ok = false;
      result.errors.push("Email delivery batch failed.");
    }
  }

  if (process.env.TRUSTLINK_STORAGE === "supabase") {
    try {
      const { data, error } = await getSupabaseClient().rpc("tl_purge_rate_limit_buckets", { p_older_than_hours: 24 });
      if (!error && typeof data === "number") result.rateLimitBucketsPurged = data;
    } catch {
      // Bucket cleanup is maintenance only; it must not block message delivery.
    }
  }

  recordOperationalEvent({
    event: "operations.cron",
    outcome: result.ok ? "success" : "failure",
    operation: "booking-expiry,email-delivery,rate-limit-purge",
    status: result.ok ? 200 : 503,
  });

  return Response.json(result, {
    status: result.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
