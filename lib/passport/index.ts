import { TRUST_DISCLOSURES } from "@/lib/trust/disclosures";

/**
 * A Skill Passport is deliberately split into self-declared content and
 * records that exist in TrustLink. It never converts a completed transaction
 * into a claim that TrustLink verified identity, qualifications, or external
 * certificates.
 */
export interface SkillPassportInput {
  username: string;
  displayName: string;
  headline: string;
  bio: string;
  location: string;
  serviceArea: string;
  completedTransactions: number;
  reviewCount: number;
  averageRating: string;
  onTimeRecords: number;
  onTimeRate: string;
  repeatClients: string | number;
  servicesCompleted: string[];
  records: Array<{
    publicId: string;
    title: string;
    category: string;
    scope: string;
    completedAt?: string;
  }>;
}

export interface SkillPassport {
  schemaVersion: "1";
  generatedAt: string;
  sharePath: string;
  subject: {
    username: string;
    displayName: string;
    headline: string;
    bio: string;
    location: string;
    serviceArea: string;
  };
  skills: Array<{
    name: string;
    basis: "COMPLETED_TRANSACTION_SERVICE";
    verification: "NOT_INDEPENDENTLY_VERIFIED";
  }>;
  recordedEvidence: {
    completedTransactions: number;
    reviews: number;
    averageRating: string | null;
    onTimeRecords: number;
    onTimeRate: string | null;
    repeatClients: number | null;
  };
  records: SkillPassportInput["records"];
  notRecorded: string[];
  disclosures: string[];
}

function nullableNumber(value: string | number): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function buildSkillPassport(input: SkillPassportInput, generatedAt = new Date().toISOString()): SkillPassport {
  const repeatClients = nullableNumber(input.repeatClients);
  return {
    schemaVersion: "1",
    generatedAt,
    sharePath: `/p/${encodeURIComponent(input.username)}/passport`,
    subject: {
      username: input.username,
      displayName: input.displayName,
      headline: input.headline,
      bio: input.bio,
      location: input.location,
      serviceArea: input.serviceArea,
    },
    skills: input.servicesCompleted.map(name => ({
      name,
      basis: "COMPLETED_TRANSACTION_SERVICE",
      verification: "NOT_INDEPENDENTLY_VERIFIED",
    })),
    recordedEvidence: {
      completedTransactions: input.completedTransactions,
      reviews: input.reviewCount,
      averageRating: input.reviewCount > 0 && input.averageRating && input.averageRating !== "—" ? input.averageRating : null,
      onTimeRecords: input.onTimeRecords,
      onTimeRate: input.onTimeRecords > 0 && input.onTimeRate ? input.onTimeRate : null,
      repeatClients: repeatClients !== null && repeatClients > 0 ? repeatClients : null,
    },
    records: input.records.slice(0, 8),
    notRecorded: [
      "Identity documents or identity verification",
      "Academic certificates, licenses, or professional accreditation",
      "Courses, training providers, or completion certificates",
      "External references or employer verification",
      "Work quality or competence assessment",
    ],
    disclosures: [
      TRUST_DISCLOSURES.skillPassport,
      TRUST_DISCLOSURES.identity,
      TRUST_DISCLOSURES.reviews,
    ],
  };
}
