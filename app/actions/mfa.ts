"use server";

import { redirect } from "next/navigation";
import { getAuthProvider } from "@/lib/auth/provider";
import { requireUser } from "@/lib/auth";
import { safeReturnPath } from "@/lib/auth/redirects";
import { consumeRateLimits, rateLimitPolicies } from "@/lib/security/rate-limit";
import { currentClientAddress } from "@/lib/security/request";
import { recordOperationalEvent } from "@/lib/observability";

const limited = "Too many authenticator attempts. Wait a few minutes and try again.";

async function mfaLimit(scope: "enroll" | "verify" | "disable", accountId: string) {
  return consumeRateLimits([
    {
      scope: `auth.mfa.${scope}.account`,
      identifier: accountId,
      policy: rateLimitPolicies.authMfaVerify,
    },
    {
      scope: `auth.mfa.${scope}.address`,
      identifier: await currentClientAddress(),
      policy: rateLimitPolicies.authMfaVerify,
    },
  ]);
}

function defaultDestination(role: "CUSTOMER" | "PROVIDER" | "ADMIN") {
  return role === "ADMIN" ? "/admin" : role === "PROVIDER" ? "/dashboard" : "/account";
}

export async function enrollMfaAction(): Promise<
  | { ok: true; factorId: string; qrCode: string; secret: string; uri: string }
  | { ok: false; error: string }
> {
  const user = await requireUser();
  const limit = await mfaLimit("enroll", user.userId);
  if (!limit.allowed) return { ok: false, error: limited };

  const provider = getAuthProvider();
  const state = await provider.mfaState();
  if (state.factors.some(factor => factor.status === "verified")) {
    return { ok: false, error: "An authenticator is already registered. Verify it or disable it first." };
  }

  const result = await provider.enrollTotp("TrustLink Authenticator");
  if (!result.ok) {
    return { ok: false, error: "The authenticator could not be created. Try again or contact an operator." };
  }
  recordOperationalEvent({ event: "auth.mfa.enroll", outcome: "success" });
  return {
    ok: true,
    factorId: result.enrollment.factorId,
    qrCode: result.enrollment.qrCode,
    secret: result.enrollment.secret,
    uri: result.enrollment.uri,
  };
}

export async function verifyMfaAction(form: FormData) {
  const user = await requireUser();
  const factorId = String(form.get("factorId") ?? "");
  const code = String(form.get("code") ?? "").replace(/\s+/g, "");
  const returnTo = safeReturnPath(form.get("returnTo"), defaultDestination(user.role));

  if (!/^[0-9]{6}$/.test(code)) return { error: "Enter the six-digit code from your authenticator app." };

  const limit = await mfaLimit("verify", user.userId);
  if (!limit.allowed) return { error: limited };

  const provider = getAuthProvider();
  const state = await provider.mfaState();
  const factor = state.factors.find(candidate => candidate.id === factorId && candidate.status === "verified");
  if (!factor) return { error: "That authenticator is not registered on this account. Reload and try again." };

  const result = await provider.verifyTotp({ factorId: factor.id, code });
  if (!result.ok) {
    recordOperationalEvent({ event: "auth.mfa.verify", outcome: "rejected" });
    return { error: "That code was not accepted. Wait for the next code and try again." };
  }

  recordOperationalEvent({ event: "auth.mfa.verify", outcome: "success" });
  redirect(returnTo);
}

export async function disableMfaAction(form: FormData) {
  const user = await requireUser();
  const factorId = String(form.get("factorId") ?? "");
  const returnTo = safeReturnPath(form.get("returnTo"), "/mfa");

  const limit = await mfaLimit("disable", user.userId);
  if (!limit.allowed) return { error: limited };

  const provider = getAuthProvider();
  const state = await provider.mfaState();
  if (state.currentLevel !== "aal2") {
    return { error: "Verify an authenticator code before disabling MFA." };
  }
  const factor = state.factors.find(candidate => candidate.id === factorId && candidate.status === "verified");
  if (!factor) return { error: "That authenticator is not registered on this account." };

  const result = await provider.unenrollTotp(factor.id);
  if (!result.ok) return { error: "The authenticator could not be disabled. Try again." };

  recordOperationalEvent({ event: "auth.mfa.disable", outcome: "success" });
  redirect(returnTo);
}
