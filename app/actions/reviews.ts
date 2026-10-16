"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { publicError } from "@/lib/domain/errors";
import { consumeRateLimits, rateLimitPolicies } from "@/lib/security/rate-limit";
import { currentClientAddress } from "@/lib/security/request";

export async function respondToReviewAction(reviewId: string, response: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "You must be signed in to respond to a review." };
  if (!user.providerEnabled) return { error: "Only active providers can respond to reviews." };

  const cleaned = response.trim();
  if (!cleaned) return { error: "Response cannot be empty." };
  if (cleaned.length > 2000) return { error: "Response cannot exceed 2000 characters." };

  try {
    const result = await marketplaceDb.respondToReview(user.userId, reviewId, cleaned);
    revalidatePath("/p/" + user.username);
    revalidatePath("/dashboard");
    return { success: true, result, message: "Response published successfully." };
  } catch (error) {
    return { error: publicError(error) };
  }
}

export async function reportContentAction(
  targetType: "PROVIDER_PROFILE" | "REVIEW" | "SERVICE",
  targetId: string,
  reason: "INAPPROPRIATE_CONTENT" | "SPAM" | "FRAUD_OR_SCAM" | "HARASSMENT" | "OTHER",
  details?: string
) {
  const limit = await consumeRateLimits([
    { scope: "report.ip", identifier: await currentClientAddress(), policy: rateLimitPolicies.marketplaceReport },
  ]);
  if (!limit.allowed) return { error: "Too many report attempts. Please try again later." };

  const user = await getCurrentUser();
  const cleanedDetails = details?.trim() || undefined;
  if (cleanedDetails && cleanedDetails.length > 2000) {
    return { error: "Details cannot exceed 2000 characters." };
  }

  try {
    const result = await marketplaceDb.reportContent(
      user ? user.userId : null,
      targetType,
      targetId,
      reason,
      cleanedDetails
    );
    return { success: true, result, message: "Thank you. Your report has been submitted for moderation review." };
  } catch (error) {
    return { error: publicError(error) };
  }
}
