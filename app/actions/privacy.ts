"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { recordOperationalEvent } from "@/lib/observability";
import { executeAccountDeletion } from "@/lib/privacy/deletion";
import {
  claimPrivacyDeletionExecution,
  finishPrivacyDeletion,
  reviewPrivacyRequest,
} from "@/lib/privacy/requests";

function refreshPrivacyViews() {
  revalidatePath("/admin");
  revalidatePath("/admin/privacy");
  revalidatePath("/admin/audit");
  revalidatePath("/account/privacy");
}

export async function reviewPrivacyRequestAction(
  requestId: string,
  decision: "APPROVED" | "REJECTED",
  note: string,
) {
  const admin = await requireAdmin();
  if (!z.uuid().safeParse(requestId).success || !["APPROVED", "REJECTED"].includes(decision)) {
    return { success: false, error: "Choose a valid review decision." };
  }
  if (typeof note !== "string" || note.length > 2000) {
    return { success: false, error: "Review notes must be 2,000 characters or fewer." };
  }

  const result = await reviewPrivacyRequest(requestId, admin.userId, decision, note);
  if (!result.ok) {
    recordOperationalEvent({ event: "privacy.deletion.review", outcome: "rejected" });
    return { success: false, error: result.error };
  }

  refreshPrivacyViews();
  recordOperationalEvent({ event: "privacy.deletion.review", outcome: "success", operation: decision });
  return { success: true };
}

export async function executePrivacyDeletionAction(requestId: string) {
  const admin = await requireAdmin();
  if (!z.uuid().safeParse(requestId).success) return { success: false, error: "A valid request ID is required." };

  const claim = await claimPrivacyDeletionExecution(requestId, admin.userId);
  if (!claim.ok) {
    recordOperationalEvent({ event: "privacy.deletion.execute", outcome: "rejected" });
    return { success: false, error: claim.error };
  }

  try {
    const result = await executeAccountDeletion(requestId);
    await finishPrivacyDeletion(requestId, admin.userId, true, {
      subjectHash: result.subjectHash,
      mode: result.mode,
      retainedTransactions: result.retainedTransactions,
      cancelledBookings: result.cancelledBookings,
      completedAt: result.completedAt,
    });
    refreshPrivacyViews();
    recordOperationalEvent({ event: "privacy.deletion.execute", outcome: "success", operation: result.mode });
    return { success: true, result: { mode: result.mode, retainedTransactions: result.retainedTransactions } };
  } catch {
    try {
      await finishPrivacyDeletion(requestId, admin.userId, false, {
        error: "Deletion execution failed. Inspect server logs and retry.",
      });
    } catch {
      // The request remains PROCESSING; an operator must inspect the audit trail.
    }
    refreshPrivacyViews();
    recordOperationalEvent({ event: "privacy.deletion.execute", outcome: "failure" });
    return {
      success: false,
      error: "Deletion execution failed. The request was returned to approved where possible; inspect the audit trail.",
    };
  }
}
