/**
 * Single source of truth for user-facing trust language.
 *
 * TrustLink records what participants report. It does not hold funds, act as
 * an escrow agent, verify transfers, verify identity, or guarantee outcomes.
 * Every surface that describes payments, verification, or examples must use
 * these strings (or a deliberately equivalent statement) so marketing copy
 * cannot drift ahead of the product's actual controls.
 */

export const TRUST_DISCLOSURES = {
  paymentRecorded:
    "Payment reported by the provider. TrustLink does not hold, transfer, escrow, or independently verify funds.",
  paymentStatusMeaning:
    "A reported payment is an acknowledgement recorded by the provider. It is not proof that money moved and it is not protected by TrustLink.",
  identity:
    "Provider details are self-provided. TrustLink does not independently verify identity, qualifications, or accreditation.",
  reviews:
    "Reviews are submitted by clients after a transaction is completed. TrustLink does not independently verify the claims inside a review.",
  syntheticOpportunity:
    "Example only. This is an editorial illustration of a listing format, not a live vacancy, placement, or verified opportunity.",
  syntheticProfile:
    "Illustrative profile. The person, rating, review, and completed work shown are examples, not live transaction evidence.",
  illustrativeRecord:
    "Illustrative record. The names, terms, and payment status shown are example content, not a live agreement.",
  marketplace:
    "Search published services and self-provided provider details. TrustLink does not guarantee work quality, payment, or completion.",
  privacyExport:
    "This archive is generated from records linked to your account. Payment entries are reports recorded by participants; TrustLink does not verify that funds moved.",
  privacyDeletion:
    "Deletion is reviewed by an operator before it runs. Accounts without transaction records are removed. Accounts with transaction or dispute records are pseudonymized: identifying profile details and sign-in access are removed, while the contract record is retained for the other participant and for legal or dispute handling.",
  opportunitySources:
    "These links point to external opportunity portals. TrustLink does not control, verify, or endorse their listings. Confirm eligibility, pay, deadlines, and application steps with the source.",
  skillPassport:
    "This Skill Passport separates self-declared information from completed TrustLink transaction records. TrustLink does not independently verify identity, qualifications, courses, certificates, licenses, or work quality.",
} as const;

export type PaymentDisplayStatus =
  | "SENT"
  | "ACCEPTED"
  | "PAYMENT_RECORDED"
  | "IN_PROGRESS"
  | "DELIVERY_SUBMITTED"
  | "REVISION_REQUESTED"
  | "COMPLETED"
  | "DISPUTED"
  | "CANCELLED";

/**
 * Truthful short label for the recorded-payment state. Never use "escrow",
 * "funded", "protected", or "held" for this state.
 */
export function paymentStatusLabel(status: PaymentDisplayStatus): string {
  switch (status) {
    case "PAYMENT_RECORDED":
      return "Payment reported";
    case "SENT":
      return "Awaiting acceptance";
    case "ACCEPTED":
      return "Accepted";
    case "IN_PROGRESS":
      return "In progress";
    case "DELIVERY_SUBMITTED":
      return "Delivered — review needed";
    case "REVISION_REQUESTED":
      return "Revision requested";
    case "COMPLETED":
      return "Completed";
    case "DISPUTED":
      return "Disputed";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

/**
 * Whether a list of opportunities contains only editorial examples. The UI
 * uses this to decide whether to show the synthetic-content banner. A future
 * sourced feed must declare `isSynthetic: false` explicitly.
 */
export function allSynthetic(items: ReadonlyArray<{ isSynthetic: boolean }>): boolean {
  return items.length > 0 && items.every((item) => item.isSynthetic);
}
