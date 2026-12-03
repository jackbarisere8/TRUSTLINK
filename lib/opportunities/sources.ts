import type { OpportunityType } from "./index";

/**
 * External opportunity portals. These are routers, not listings owned by
 * TrustLink. Do not add a source without checking the URL and the operator's
 * public description; do not add a vacancy here.
 */
export interface OpportunitySource {
  id: string;
  name: string;
  operator: string;
  description: string;
  url: string;
  covers: OpportunityType[];
  access: string;
  checkedAt: string;
  official: boolean;
}

export const OPPORTUNITY_SOURCE_CHECKED_AT = "16 November 2026";

export const OPPORTUNITY_SOURCES: OpportunitySource[] = [
  {
    id: "leep-jobs",
    name: "LEEP Jobs",
    operator: "Federal Ministry of Labour and Employment",
    description: "The federal Labour Employment and Empowerment Programme job portal, covering vacancies, gigs, and workforce programmes.",
    url: "https://jobs.leep.gov.ng/jobs",
    covers: ["JOB", "GIG"],
    access: "Free candidate account",
    checkedAt: OPPORTUNITY_SOURCE_CHECKED_AT,
    official: true,
  },
  {
    id: "niya-jobs",
    name: "NiYA Jobs",
    operator: "Federal Ministry of Youth Development",
    description: "The Nigerian Youth Academy employment portal for youth-focused vacancies and early-career roles.",
    url: "https://jobs.niya.gov.ng/jobs",
    covers: ["JOB", "INTERNSHIP"],
    access: "Free candidate account",
    checkedAt: OPPORTUNITY_SOURCE_CHECKED_AT,
    official: true,
  },
  {
    id: "itf-siwes",
    name: "ITF SIWES Portal",
    operator: "Industrial Training Fund",
    description: "The official Students' Industrial Work Experience Scheme portal for students, employers, and institutions.",
    url: "https://siwes.itf.gov.ng",
    covers: ["SIWES", "INTERNSHIP"],
    access: "Student or employer account; institution placement rules apply",
    checkedAt: OPPORTUNITY_SOURCE_CHECKED_AT,
    official: true,
  },
  {
    id: "fme-tvet",
    name: "FME TVET Initiative",
    operator: "Federal Ministry of Education",
    description: "The federal technical and vocational education and training initiative, including programme and centre information.",
    url: "https://tvet.education.gov.ng",
    covers: ["TRAINING", "APPRENTICESHIP"],
    access: "Public information; programme-specific registration",
    checkedAt: OPPORTUNITY_SOURCE_CHECKED_AT,
    official: true,
  },
  {
    id: "jobberman",
    name: "Jobberman Nigeria",
    operator: "Jobberman (private job board)",
    description: "A large private Nigerian job board with entry-level, mid-level, contract, and internship listings.",
    url: "https://www.jobberman.com/jobs",
    covers: ["JOB", "GIG", "INTERNSHIP"],
    access: "Free candidate account; third-party terms apply",
    checkedAt: OPPORTUNITY_SOURCE_CHECKED_AT,
    official: false,
  },
];
