import "server-only";
import { recordOperationalEvent, type OperationalEvent } from "../observability";

export function databaseFailureKind(status: number, code?: string): OperationalEvent["failureKind"] {
  if (status === 401 || ["PGRST301", "PGRST302", "PGRST303"].includes(code ?? "")) return "credentials";
  if (status === 403 || code === "42501") return "permission";
  if (["42P01", "42703", "3F000", "PGRST106", "PGRST200", "PGRST202", "PGRST204", "PGRST205"].includes(code ?? "")) return "schema";
  return status === 0 ? "network" : "upstream";
}

/** Never include upstream messages, rows, query input, keys, or bearer tokens. */
export function recordDatabaseFailure(operation: string, status: number, code?: string) {
  recordOperationalEvent({ event: "database.rpc", outcome: "failure", operation, status, databaseCode: code, failureKind: databaseFailureKind(status, code) });
}
