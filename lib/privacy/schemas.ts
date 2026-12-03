import { z } from "zod";

export const MAX_PRIVACY_REASON_LENGTH = 2000;

/**
 * Deletion is never immediate. The person must type DELETE explicitly, and an
 * administrator reviews the request before it can be executed.
 */
export const deletionRequestSchema = z.object({
  confirmation: z.literal("DELETE"),
  reason: z.string().trim().max(MAX_PRIVACY_REASON_LENGTH).optional().default(""),
});

export type DeletionRequestInput = z.infer<typeof deletionRequestSchema>;

export const privacyStatuses = ["REQUESTED", "APPROVED", "PROCESSING", "COMPLETED", "REJECTED"] as const;
export type PrivacyStatus = (typeof privacyStatuses)[number];

export function privacyStatusLabel(status: string): string {
  switch (status) {
    case "REQUESTED":
      return "Awaiting review";
    case "APPROVED":
      return "Approved — ready to execute";
    case "PROCESSING":
      return "Processing";
    case "COMPLETED":
      return "Completed";
    case "REJECTED":
      return "Rejected";
    default:
      return status;
  }
}

export function privacyRequestTypeLabel(type: string): string {
  return type === "DELETION" ? "Account deletion" : type === "EXPORT" ? "Data export" : type;
}
