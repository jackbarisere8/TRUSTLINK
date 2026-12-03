import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSkillPassport } from "../lib/passport";
import { OPPORTUNITY_SOURCES } from "../lib/opportunities/sources";

test("Skill Passport separates self-declared focus from recorded evidence", () => {
  const passport = buildSkillPassport({
    username: "ada.crafts",
    displayName: "Ada Crafts",
    headline: "Furniture repair",
    bio: "Self-written description.",
    location: "Lagos, Nigeria",
    serviceArea: "Ikeja",
    completedTransactions: 0,
    reviewCount: 0,
    averageRating: "",
    onTimeRecords: 0,
    onTimeRate: "",
    repeatClients: "",
    servicesCompleted: [],
    records: [],
  }, "2026-11-16T10:00:00.000Z");

  assert.equal(passport.schemaVersion, "1");
  assert.equal(passport.sharePath, "/p/ada.crafts/passport");
  assert.equal(passport.recordedEvidence.averageRating, null);
  assert.equal(passport.recordedEvidence.onTimeRate, null);
  assert.equal(passport.recordedEvidence.repeatClients, null);
  assert.deepEqual(passport.skills, []);
  assert.equal(passport.notRecorded.some(item => /Identity/.test(item)), true);
  assert.match(passport.disclosures.join(" "), /does not independently verify/i);
});

test("Skill Passport labels completed services as recorded rather than verified skills", () => {
  const passport = buildSkillPassport({
    username: "ada",
    displayName: "Ada",
    headline: "",
    bio: "",
    location: "",
    serviceArea: "",
    completedTransactions: 2,
    reviewCount: 1,
    averageRating: "4.5",
    onTimeRecords: 2,
    onTimeRate: "100%",
    repeatClients: 1,
    servicesCompleted: ["Furniture repair", "Upholstery"],
    records: [
      { publicId: "abc123", title: "Chair repair", category: "Furniture", scope: "Repair", completedAt: "2026-11-01" },
    ],
  }, "2026-11-16T10:00:00.000Z");

  assert.deepEqual(passport.skills.map(skill => skill.name), ["Furniture repair", "Upholstery"]);
  assert.equal(passport.skills.every(skill => skill.verification === "NOT_INDEPENDENTLY_VERIFIED"), true);
  assert.equal(passport.recordedEvidence.completedTransactions, 2);
  assert.equal(passport.recordedEvidence.averageRating, "4.5");
  assert.equal(passport.recordedEvidence.onTimeRate, "100%");
  assert.equal(passport.recordedEvidence.repeatClients, 1);
  assert.doesNotMatch(JSON.stringify(passport), /SOURCE_VERIFIED|verified identity|verified qualification/i);
});

test("opportunity sources are external, HTTPS, and contain no invented vacancy", () => {
  assert.equal(OPPORTUNITY_SOURCES.length >= 4, true);
  const ids = new Set<string>();
  for (const source of OPPORTUNITY_SOURCES) {
    assert.equal(ids.has(source.id), false, source.id);
    ids.add(source.id);
    assert.match(source.url, /^https:\/\//);
    assert.equal(source.checkedAt.length > 0, true);
    assert.equal(source.description.toLowerCase().includes("synthetic"), false);
    assert.equal("vacancies" in source, false);
  }
  assert.equal(OPPORTUNITY_SOURCES.some(source => source.id === "leep-jobs"), true);
  assert.equal(OPPORTUNITY_SOURCES.some(source => source.id === "itf-siwes"), true);
});
