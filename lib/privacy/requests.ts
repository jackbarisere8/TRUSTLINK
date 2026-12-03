import "server-only";

import { getSupabaseClient } from "@/lib/db/supabase";
import type { Database, Json } from "@/lib/db/database.generated";
import { privacyStatuses, type PrivacyStatus } from "./schemas";

type PrivacyRequestRow = Database["public"]["Tables"]["privacy_requests"]["Row"];

export interface PrivacyRequestView {
  id: string;
  userId: string | null;
  requestType: "EXPORT" | "DELETION";
  status: PrivacyStatus;
  reason: string | null;
  decisionNote: string | null;
  reviewedAt: string | null;
  completedAt: string | null;
  result: Record<string, unknown>;
  createdAt: string;
  account: { username: string; displayName: string } | null;
}

function asRecord(value: Json): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStatus(value: string): PrivacyStatus {
  return privacyStatuses.includes(value as PrivacyStatus) ? (value as PrivacyStatus) : "REQUESTED";
}

function mapRow(row: PrivacyRequestRow, account: PrivacyRequestView["account"] = null): PrivacyRequestView {
  return {
    id: row.id,
    userId: row.user_id,
    requestType: row.request_type === "EXPORT" ? "EXPORT" : "DELETION",
    status: asStatus(row.status),
    reason: row.reason,
    decisionNote: row.decision_note,
    reviewedAt: row.reviewed_at,
    completedAt: row.completed_at,
    result: asRecord(row.result),
    createdAt: row.created_at,
    account,
  };
}

export async function createDeletionRequest(userId: string, reason: string): Promise<
  | { ok: true; request: PrivacyRequestView }
  | { ok: false; reason: "OPEN_REQUEST" | "UNAVAILABLE" }
> {
  const trimmed = reason.trim();
  const { data, error } = await getSupabaseClient()
    .from("privacy_requests")
    .insert({
      user_id: userId,
      request_type: "DELETION",
      status: "REQUESTED",
      reason: trimmed ? trimmed.slice(0, 2000) : null,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") return { ok: false, reason: "OPEN_REQUEST" };
    return { ok: false, reason: "UNAVAILABLE" };
  }
  return { ok: true, request: mapRow(data) };
}

/**
 * Export requests are fulfilled synchronously, so the request log is written
 * only after the archive was built successfully. Failure to write this audit
 * row must not deny the person their data, so callers log it as an operational
 * failure and still deliver the archive.
 */
export async function recordExportCompletion(userId: string, generatedAt: string): Promise<void> {
  const { error } = await getSupabaseClient().from("privacy_requests").insert({
    user_id: userId,
    request_type: "EXPORT",
    status: "COMPLETED",
    completed_at: generatedAt,
    result: { schemaVersion: "1", generatedAt },
  });
  if (error) throw new Error("Export request could not be recorded.");
}

export async function listUserPrivacyRequests(userId: string): Promise<PrivacyRequestView[]> {
  const { data, error } = await getSupabaseClient()
    .from("privacy_requests")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return [];
  return (data ?? []).map(row => mapRow(row));
}

export async function listAdminPrivacyRequests(status?: string): Promise<PrivacyRequestView[]> {
  const client = getSupabaseClient();
  let query = client.from("privacy_requests").select("*");
  if (status && privacyStatuses.includes(status as PrivacyStatus)) {
    query = query.eq("status", status);
  }
  const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
  if (error) return [];

  const rows = data ?? [];
  const userIds = [...new Set(rows.map(row => row.user_id).filter((id): id is string => typeof id === "string"))];
  const accounts = new Map<string, PrivacyRequestView["account"]>();
  if (userIds.length > 0) {
    const { data: profiles } = await client
      .from("profiles")
      .select("user_id,username,display_name")
      .in("user_id", userIds);
    for (const profile of profiles ?? []) {
      if (profile.user_id) {
        accounts.set(profile.user_id, { username: profile.username, displayName: profile.display_name });
      }
    }
  }

  return rows.map(row => mapRow(row, row.user_id ? accounts.get(row.user_id) ?? null : null));
}

function reviewError(message: string | undefined): string {
  if (message?.includes("privacy_request_not_pending")) {
    return "That request is no longer awaiting review. Reload the page.";
  }
  if (message?.includes("invalid_privacy_status")) {
    return "That review decision is not valid.";
  }
  return "The privacy request could not be updated. Try again or inspect the audit log.";
}

export async function reviewPrivacyRequest(
  requestId: string,
  adminId: string,
  decision: "APPROVED" | "REJECTED",
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await getSupabaseClient().rpc("tl_review_privacy_request", {
    p_request_id: requestId,
    p_admin_id: adminId,
    p_status: decision,
    p_note: note.trim() ? note.trim().slice(0, 2000) : null,
  });
  return error ? { ok: false, error: reviewError(error.message) } : { ok: true };
}

export async function claimPrivacyDeletionExecution(
  requestId: string,
  adminId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data, error } = await getSupabaseClient().rpc("tl_claim_privacy_deletion_execution", {
    p_request_id: requestId,
    p_admin_id: adminId,
  });
  if (error) {
    return {
      ok: false,
      error: error.message?.includes("privacy_request_not_approved")
        ? "That request is not approved for execution. Reload the page."
        : "The deletion request could not be claimed for execution.",
    };
  }

  const record = asRecord(data);
  if (record.id !== requestId || record.status !== "PROCESSING") {
    await finishPrivacyDeletion(requestId, adminId, false, { error: "Account reference was missing." });
    return { ok: false, error: "The deletion request claim could not be confirmed." };
  }
  return { ok: true };
}

export async function finishPrivacyDeletion(
  requestId: string,
  adminId: string,
  succeeded: boolean,
  result: Record<string, unknown>,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc("tl_finish_privacy_deletion", {
    p_request_id: requestId,
    p_admin_id: adminId,
    p_succeeded: succeeded,
    p_result: result as Json,
  });
  if (error) throw new Error("Deletion result could not be recorded.");
}
