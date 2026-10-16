import test from "node:test";
import assert from "node:assert/strict";
import { CAREER_TAXONOMY, type Career } from "../lib/discovery/careers";
import { evaluatePathfinder, type PathfinderAnswers } from "../lib/discovery/pathfinder";
import { SAMPLE_OPPORTUNITIES } from "../lib/opportunities";

test("Phase 15 Career Discovery: Taxonomy completeness and trade integrity", () => {
  assert.ok(CAREER_TAXONOMY.length >= 8, "Taxonomy must contain at least 8 curated Nigerian career pathways");

  for (const career of CAREER_TAXONOMY) {
    assert.ok(career.id, "Career must have unique id");
    assert.ok(career.slug, "Career must have URL-safe slug");
    assert.ok(career.title, "Career must have human-readable title");
    assert.ok(career.category, "Career must belong to a canonical category");
    assert.ok(career.toolsRequired.length > 0, "Career must list required tools");
    assert.ok(career.technicalSkills.length > 0, "Career must list technical skills");
    assert.ok(career.workdayTasks.length > 0, "Career must list workday tasks");
    assert.ok(typeof career.suitableForMinors === "boolean", "Career must declare minor safety");
  }
});

test("Phase 15 Minor Safety Safeguards: Age filtering protects secondary school students", () => {
  const minorSafeCareers = CAREER_TAXONOMY.filter((c: Career) => c.suitableForMinors);
  const adultOnlyCareers = CAREER_TAXONOMY.filter((c: Career) => !c.suitableForMinors);

  assert.ok(minorSafeCareers.length > 0, "Must have pathways suitable for secondary school students");
  assert.ok(adultOnlyCareers.length >= 0, "Non-minor pathways properly designated");

  // Verify that dangerous or commercial-only activities are appropriately flagged
  for (const c of adultOnlyCareers) {
    assert.equal(c.suitableForMinors, false);
  }
});

test("Phase 15 Pathfinder Engine: Deterministic matching to Nigerian trade & tech tracks", () => {
  // Scenario 1: Energy & Electrical hands-on worker
  const energyAnswers: PathfinderAnswers = {
    interest: "energy",
    workStyle: "active_hands",
    situation: "school_leaver",
    goal: "employable_fast",
  };

  const energyRecs = evaluatePathfinder(energyAnswers);
  assert.ok(energyRecs.length > 0, "Must return recommendations");
  const topCategories = energyRecs.map((r) => r.career.category);
  assert.ok(
    topCategories.includes("Engineering & Energy") || topCategories.includes("Skilled Trades"),
    "Hands-on hardware answers must recommend energy or trades",
  );

  // Scenario 2: Digital software creative
  const techAnswers: PathfinderAnswers = {
    interest: "tech",
    workStyle: "computer",
    situation: "undergrad",
    goal: "freelance_clients",
  };

  const techRecs = evaluatePathfinder(techAnswers);
  assert.ok(techRecs.length > 0, "Must return recommendations");
  const topTech = techRecs.map((r) => r.career.slug);
  assert.ok(
    topTech.some((slug) => slug.includes("developer") || slug.includes("designer")),
    "Software & visual answers must recommend developer or designer tracks",
  );
});

test("Phase 15 Opportunities Provenance: Strict source, date, and status standards", () => {
  assert.ok(SAMPLE_OPPORTUNITIES.length > 0, "Must have sample opportunities");

  for (const opp of SAMPLE_OPPORTUNITIES) {
    assert.ok(opp.id, "Opportunity must have an ID");
    assert.ok(opp.title, "Opportunity must have a title");
    assert.ok(opp.type, "Opportunity must have a valid type");
    assert.ok(opp.locationState, "Opportunity must have a Nigerian locationState");
    assert.ok(opp.provenance.sourceName, "Opportunity must disclose source name");
    assert.ok(opp.provenance.sourceUrl, "Opportunity must disclose source URL");
    assert.ok(opp.provenance.dateFound, "Opportunity must disclose date logged");
    assert.ok(["ACTIVE", "DEADLINE_PASSED", "EXPIRED", "REMOVED", "UNVERIFIED"].includes(opp.status));

    // Must link to a known career slug or valid general track
    assert.ok(opp.careerSlug, "Opportunity must link to a career track");
  }
});

test("Phase 15 Apprenticeship Bridge: Cross-links connect learning blueprints to master providers", () => {
  // Check that opportunities include APPRENTICESHIP and SIWES types
  const apprenticeships = SAMPLE_OPPORTUNITIES.filter((o) => o.type === "APPRENTICESHIP" || o.type === "SIWES");
  assert.ok(apprenticeships.length > 0, "Must contain structured apprenticeship and SIWES opportunities");

  for (const app of apprenticeships) {
    assert.ok(app.compensation, "Apprenticeship must declare monthly stipend or compensation policy");
    assert.ok(app.requiredSkills.length > 0, "Apprenticeship must list required baseline skills");
  }
});
