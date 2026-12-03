import { getCurrentUser } from "@/lib/auth";
import { recordOperationalEvent } from "@/lib/observability";
import { createDeletionRequest } from "@/lib/privacy/requests";
import { deletionRequestSchema } from "@/lib/privacy/schemas";
import { consumeRateLimit, rateLimitPolicies } from "@/lib/security/rate-limit";
import { requestOriginatesFromSameOrigin } from "@/lib/security/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Sign in to request account deletion." }, { status: 401, headers: noStore });
  }
  if (user.role === "ADMIN") {
    return Response.json({ error: "Administrator accounts cannot be deleted through this route." }, { status: 403, headers: noStore });
  }
  if (!requestOriginatesFromSameOrigin(request)) {
    return Response.json({ error: "Cross-site requests are not accepted." }, { status: 403, headers: noStore });
  }

  const limit = await consumeRateLimit(
    "privacy:deletion:account",
    user.userId,
    rateLimitPolicies.privacyDeletionAccount,
  );
  if (!limit.allowed) {
    recordOperationalEvent({ event: "privacy.deletion.request", outcome: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds });
    return Response.json(
      { error: "Too many deletion requests. Try again after the current window resets." },
      { status: 429, headers: { ...noStore, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = deletionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Type DELETE in the confirmation field and keep the reason under 2,000 characters." },
      { status: 400, headers: noStore },
    );
  }

  try {
    const result = await createDeletionRequest(user.userId, parsed.data.reason);
    if (!result.ok) {
      if (result.reason === "OPEN_REQUEST") {
        recordOperationalEvent({ event: "privacy.deletion.request", outcome: "rejected" });
        return Response.json(
          { error: "A deletion request is already awaiting review or execution." },
          { status: 409, headers: noStore },
        );
      }
      recordOperationalEvent({ event: "privacy.deletion.request", outcome: "failure" });
      return Response.json(
        { error: "The deletion request could not be recorded. Try again or contact an operator." },
        { status: 503, headers: noStore },
      );
    }

    recordOperationalEvent({ event: "privacy.deletion.request", outcome: "success" });
    return Response.json(
      {
        requestId: result.request.id,
        status: result.request.status,
        message: "Deletion request received. An operator must review it before any account data is removed.",
      },
      { status: 201, headers: noStore },
    );
  } catch {
    recordOperationalEvent({ event: "privacy.deletion.request", outcome: "failure" });
    return Response.json(
      { error: "The deletion request could not be recorded. Try again or contact an operator." },
      { status: 500, headers: noStore },
    );
  }
}
