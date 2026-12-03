import "server-only";

import { z } from "zod";
import { getSupabaseClient } from "@/lib/db/supabase";

type DeletionClient = ReturnType<typeof getSupabaseClient>;
type AuthLookupResult = {
  data: { user: unknown | null };
  error: { status?: number; code?: string; message?: string } | null;
};

const databaseDeletionSchema = z.object({
  mode: z.enum(["FULL_DELETE", "PSEUDONYMIZE"]),
  retainedTransactions: z.number().int().nonnegative(),
  cancelledBookings: z.number().int().nonnegative(),
  completedAt: z.iso.datetime({ offset: true }),
  subjectHash: z.string().regex(/^[a-f0-9]{16}$/),
  userId: z.uuid().nullable(),
}).refine(result => result.mode === "FULL_DELETE"
  ? result.retainedTransactions === 0
  : result.retainedTransactions > 0 && result.userId !== null);

export interface DeletionExecutionResult {
  mode: "FULL_DELETE" | "PSEUDONYMIZE";
  retainedTransactions: number;
  cancelledBookings: number;
  completedAt: string;
  subjectHash: string;
}

function throwIf(error: { message?: string } | null, action: string) {
  if (error) throw new Error(`${action} failed.`);
}

function missingAuthUser(error: { status?: number; code?: string } | null) {
  return error?.status === 404 || error?.code === "user_not_found";
}

async function authUserExists(client: DeletionClient, userId: string): Promise<boolean> {
  const { data, error } = await client.auth.admin.getUserById(userId) as AuthLookupResult;
  if (missingAuthUser(error)) return false;
  throwIf(error, "Auth account lookup");
  return Boolean(data.user);
}

async function deleteAuthUser(client: DeletionClient, userId: string) {
  if (!await authUserExists(client, userId)) return;
  const { error } = await client.auth.admin.deleteUser(userId);
  if (error && !missingAuthUser(error)) {
    if (!await authUserExists(client, userId)) return;
    throw new Error("Auth account deletion failed.");
  }
  if (await authUserExists(client, userId)) {
    throw new Error("Auth account deletion was not confirmed.");
  }
}

/** The database derives the subject from a claimed, approved request and commits
 * cleanup plus its retry checkpoint atomically. Auth is always the final step. */
export async function executeAccountDeletion(
  requestId: string,
  client: DeletionClient = getSupabaseClient(),
): Promise<DeletionExecutionResult> {
  const { data, error } = await client.rpc("tl_execute_privacy_deletion_database", { p_request_id: requestId });
  throwIf(error, "Account database deletion");
  const parsed = databaseDeletionSchema.safeParse(data);
  if (!parsed.success) throw new Error("Account database deletion was not confirmed.");
  const { userId, ...result } = parsed.data;

  if (result.mode === "FULL_DELETE") {
    // NULL means ON DELETE SET NULL has already confirmed Auth removal on a retry.
    if (userId) await deleteAuthUser(client, userId);
  } else {
    const { data: authUpdate, error: banError } = await client.auth.admin.updateUserById(userId!, { ban_duration: "876000h" });
    throwIf(banError, "Auth account suspension");
    const bannedUntil = authUpdate.user?.banned_until;
    if (!bannedUntil || Date.parse(bannedUntil) <= Date.now() || !Number.isFinite(Date.parse(bannedUntil))) {
      throw new Error("Auth account suspension was not confirmed.");
    }
  }
  return { ...result, completedAt: new Date().toISOString() };
}
