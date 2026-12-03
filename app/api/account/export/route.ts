import { getCurrentUser } from "@/lib/auth";
import { recordOperationalEvent } from "@/lib/observability";
import { buildPrivacyExport } from "@/lib/privacy/export";
import { recordExportCompletion } from "@/lib/privacy/requests";
import { consumeRateLimit, rateLimitPolicies } from "@/lib/security/rate-limit";
import { requestOriginatesFromSameOrigin } from "@/lib/security/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Sign in to export your account data." }, { status: 401, headers: noStore });
  }
  if (user.role === "ADMIN") {
    return Response.json({ error: "Administrator accounts use a separate operational export process." }, { status: 403, headers: noStore });
  }
  if (!requestOriginatesFromSameOrigin(request)) {
    return Response.json({ error: "Cross-site requests are not accepted." }, { status: 403, headers: noStore });
  }

  const limit = await consumeRateLimit(
    "privacy:export:account",
    user.userId,
    rateLimitPolicies.privacyExportAccount,
  );
  if (!limit.allowed) {
    recordOperationalEvent({ event: "privacy.export", outcome: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds });
    return Response.json(
      { error: "Too many export requests. Try again after the current window resets." },
      { status: 429, headers: { ...noStore, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const archive = await buildPrivacyExport(user.userId);
    try {
      await recordExportCompletion(user.userId, archive.generatedAt);
    } catch {
      // The archive must still be delivered even if its audit row cannot be written.
      recordOperationalEvent({ event: "privacy.export", outcome: "failure", operation: "request-log" });
    }

    recordOperationalEvent({ event: "privacy.export", outcome: "success" });
    const filename = `trustlink-account-export-${archive.generatedAt.slice(0, 10)}.json`;
    return new Response(JSON.stringify(archive, null, 2), {
      status: 200,
      headers: {
        ...noStore,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    recordOperationalEvent({ event: "privacy.export", outcome: "failure" });
    return Response.json(
      { error: "The export could not be generated. Try again or contact an operator." },
      { status: 500, headers: noStore },
    );
  }
}
