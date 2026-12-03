import type { MfaState } from "./contracts";

export type AdminMfaGap = "enroll" | "verify" | null;

/** Admin access requires a verified TOTP factor and an AAL2 session. */
export function adminMfaGap(state: MfaState): AdminMfaGap {
  if (!state.factors.some(factor => factor.status === "verified")) return "enroll";
  if (state.currentLevel !== "aal2") return "verify";
  return null;
}
