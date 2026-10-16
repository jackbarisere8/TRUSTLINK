"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { processBookingExpirations } from "@/lib/workers/booking-expiry-worker";
import { processEvidenceCleanup } from "@/lib/workers/evidence-cleanup-worker";

export async function moderateProviderAction(
  providerId: string,
  action: "SUSPEND" | "REINSTATE" | "REJECT",
  reason: string
) {
  const admin = await requireAdmin();
  const trimmedReason = reason?.trim();
  if (!trimmedReason) {
    return { success: false, error: "A reason must be provided for moderation actions." };
  }
  if (!["SUSPEND", "REINSTATE", "REJECT"].includes(action)) {
    return { success: false, error: "Invalid moderation action." };
  }

  try {
    const result = await marketplaceDb.moderateProvider(admin.userId, providerId, action, trimmedReason);
    revalidatePath("/admin");
    revalidatePath("/admin/providers");
    revalidatePath("/admin/audit");
    revalidatePath("/providers");
    return { success: true, result };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Moderation failed." };
  }
}

export async function moderateServiceAction(
  serviceId: string,
  action: "REMOVE" | "FLAG" | "APPROVE",
  reason: string
) {
  const admin = await requireAdmin();
  const trimmedReason = reason?.trim();
  if (!trimmedReason) {
    return { success: false, error: "A reason must be provided for service moderation." };
  }
  if (!["REMOVE", "FLAG", "APPROVE"].includes(action)) {
    return { success: false, error: "Invalid service moderation action." };
  }

  try {
    const result = await marketplaceDb.moderateService(admin.userId, serviceId, action, trimmedReason);
    revalidatePath("/admin");
    revalidatePath("/admin/providers");
    revalidatePath("/admin/audit");
    revalidatePath("/providers");
    return { success: true, result };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Service moderation failed." };
  }
}

export async function triageReportAction(
  reportId: string,
  status: "INVESTIGATING" | "ACTIONED" | "DISMISSED",
  actionTaken: string,
  notes?: string
) {
  const admin = await requireAdmin();
  const trimmedAction = actionTaken?.trim();
  if (!trimmedAction) {
    return { success: false, error: "Action taken description is required." };
  }
  if (!["INVESTIGATING", "ACTIONED", "DISMISSED"].includes(status)) {
    return { success: false, error: "Invalid triage status." };
  }

  try {
    const result = await marketplaceDb.triageReport(admin.userId, reportId, status, trimmedAction, notes?.trim());
    revalidatePath("/admin");
    revalidatePath("/admin/reports");
    revalidatePath("/admin/audit");
    return { success: true, result };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Report triage failed." };
  }
}

export async function runBookingExpiryAction(expiryIntervalHours?: number) {
  await requireAdmin();
  try {
    const result = await processBookingExpirations(marketplaceDb, { expiryIntervalHours });
    revalidatePath("/admin");
    revalidatePath("/admin/bookings");
    return { success: true, result };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Booking expiry failed." };
  }
}

export async function retryFailedEmailAction(deliveryId: string) {
  await requireAdmin();
  if (!deliveryId) {
    return { success: false, error: "Delivery ID is required." };
  }

  try {
    const success = await marketplaceDb.retryFailedEmail(deliveryId);
    revalidatePath("/admin");
    revalidatePath("/admin/queues");
    return { success };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Email retry failed." };
  }
}

export async function cleanupOrphanEvidenceAction(dryRun = false) {
  const admin = await requireAdmin();
  try {
    const result = await processEvidenceCleanup(marketplaceDb, { adminId: admin.userId, dryRun });
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
    return { success: true, result };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Evidence cleanup failed." };
  }
}

