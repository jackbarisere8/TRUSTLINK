export type AccountRole = "CUSTOMER" | "PROVIDER" | "ADMIN";
export type AuthFailure = "UNAVAILABLE" | "REJECTED";
export type AuthResult = { ok: true; session: boolean } | { ok: false; reason: AuthFailure };
export type AuthOperationResult = { ok: true } | { ok: false; reason: AuthFailure };
export type PasswordRecoverySession = { code: string } | { tokenHash: string };

export type AssuranceLevel = "aal1" | "aal2" | "unknown";

export interface MfaFactor {
  id: string;
  friendlyName: string | null;
  factorType: string;
  status: "verified" | "unverified";
}

export interface MfaState {
  currentLevel: AssuranceLevel;
  nextLevel: AssuranceLevel;
  factors: MfaFactor[];
}

export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export interface AuthIdentity {
  userId: string;
  email: string;
  role: AccountRole;
}

export interface AuthProvider {
  currentIdentity(): Promise<AuthIdentity | null>;
  signIn(input: { email: string; password: string }): Promise<AuthResult>;
  signUp(input: { email: string; password: string; displayName: string }): Promise<AuthResult>;
  requestPasswordReset(input: { email: string; redirectTo: string }): Promise<AuthOperationResult>;
  establishPasswordRecovery(input: PasswordRecoverySession): Promise<AuthOperationResult>;
  updatePassword(password: string): Promise<AuthOperationResult>;
  verifyEmail(tokenHash: string): Promise<boolean>;
  signOut(): Promise<void>;
  mfaState(): Promise<MfaState>;
  enrollTotp(friendlyName: string): Promise<{ ok: true; enrollment: TotpEnrollment } | { ok: false; reason: AuthFailure }>;
  verifyTotp(input: { factorId: string; code: string }): Promise<AuthOperationResult>;
  unenrollTotp(factorId: string): Promise<AuthOperationResult>;
}

export const unconfiguredAuthProvider: AuthProvider = {
  currentIdentity: async () => null,
  signIn: async () => ({ ok: false, reason: "UNAVAILABLE" }),
  signUp: async () => ({ ok: false, reason: "UNAVAILABLE" }),
  requestPasswordReset: async () => ({ ok: false, reason: "UNAVAILABLE" }),
  establishPasswordRecovery: async () => ({ ok: false, reason: "UNAVAILABLE" }),
  updatePassword: async () => ({ ok: false, reason: "UNAVAILABLE" }),
  verifyEmail: async () => false,
  signOut: async () => undefined,
  mfaState: async () => ({ currentLevel: "unknown", nextLevel: "unknown", factors: [] }),
  enrollTotp: async () => ({ ok: false, reason: "UNAVAILABLE" }),
  verifyTotp: async () => ({ ok: false, reason: "UNAVAILABLE" }),
  unenrollTotp: async () => ({ ok: false, reason: "UNAVAILABLE" }),
};
