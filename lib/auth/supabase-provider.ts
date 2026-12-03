import "server-only";
import type { AuthProvider } from "./contracts";
import { identityFromSupabaseUser } from "./identity";
import { authClient } from "./client";

export const supabaseAuthProvider: AuthProvider = {
  async currentIdentity() {
    const { data: { user }, error } = await (await authClient()).auth.getUser();
    return error || !user ? null : identityFromSupabaseUser(user);
  },
  async signIn(input) {
    const { data, error } = await (await authClient()).auth.signInWithPassword(input);
    return error ? { ok: false, reason: "REJECTED" } : { ok: true, session: !!data.session };
  },
  async signUp(input) {
    const { data, error } = await (await authClient()).auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { display_name: input.displayName } },
    });
    return error ? { ok: false, reason: "REJECTED" } : { ok: true, session: !!data.session };
  },
  async requestPasswordReset(input) {
    const { error } = await (await authClient()).auth.resetPasswordForEmail(input.email, { redirectTo: input.redirectTo });
    return error ? { ok: false, reason: "REJECTED" } : { ok: true };
  },
  async establishPasswordRecovery(input) {
    const client = await authClient();
    const { error } = "code" in input
      ? await client.auth.exchangeCodeForSession(input.code)
      : await client.auth.verifyOtp({ token_hash: input.tokenHash, type: "recovery" });
    return error ? { ok: false, reason: "REJECTED" } : { ok: true };
  },
  async updatePassword(password) {
    const { error } = await (await authClient()).auth.updateUser({ password });
    return error ? { ok: false, reason: "REJECTED" } : { ok: true };
  },
  async verifyEmail(tokenHash) {
    const { error } = await (await authClient()).auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    return !error;
  },
  async signOut() {
    await (await authClient()).auth.signOut();
  },
  async mfaState() {
    const client = await authClient();
    const [{ data: levels }, { data: factors, error }] = await Promise.all([
      client.auth.mfa.getAuthenticatorAssuranceLevel(),
      client.auth.mfa.listFactors(),
    ]);
    const all = error ? [] : factors?.all ?? [];
    return {
      currentLevel: levels?.currentLevel === "aal2" ? "aal2" : levels?.currentLevel === "aal1" ? "aal1" : "unknown",
      nextLevel: levels?.nextLevel === "aal2" ? "aal2" : levels?.nextLevel === "aal1" ? "aal1" : "unknown",
      factors: all
        .filter(factor => factor.factor_type === "totp")
        .map(factor => ({
          id: factor.id,
          friendlyName: factor.friendly_name ?? null,
          factorType: factor.factor_type,
          status: factor.status === "verified" ? "verified" as const : "unverified" as const,
        })),
    };
  },
  async enrollTotp(friendlyName) {
    const client = await authClient();
    const { data: existing } = await client.auth.mfa.listFactors();
    for (const factor of existing?.all ?? []) {
      if (factor.factor_type === "totp" && factor.status !== "verified") {
        await client.auth.mfa.unenroll({ factorId: factor.id });
      }
    }
    const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName });
    if (error || !data?.totp) return { ok: false, reason: "REJECTED" };
    return {
      ok: true,
      enrollment: {
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
        uri: data.totp.uri,
      },
    };
  },
  async verifyTotp(input) {
    const client = await authClient();
    const { data: challenge, error: challengeError } = await client.auth.mfa.challenge({ factorId: input.factorId });
    if (challengeError || !challenge) return { ok: false, reason: "REJECTED" };
    const { error } = await client.auth.mfa.verify({
      factorId: input.factorId,
      challengeId: challenge.id,
      code: input.code,
    });
    return error ? { ok: false, reason: "REJECTED" } : { ok: true };
  },
  async unenrollTotp(factorId) {
    const { error } = await (await authClient()).auth.mfa.unenroll({ factorId });
    return error ? { ok: false, reason: "REJECTED" } : { ok: true };
  },
};
