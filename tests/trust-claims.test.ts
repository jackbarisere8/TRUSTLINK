import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { TRUST_DISCLOSURES, allSynthetic, paymentStatusLabel } from "../lib/trust/disclosures";
import { SAMPLE_OPPORTUNITIES } from "../lib/opportunities";

const root = process.cwd();

function source(relativePath: string) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

test("payment language never presents reported payments as protected or held funds", () => {
  assert.match(TRUST_DISCLOSURES.paymentRecorded, /reported by the provider/i);
  assert.match(TRUST_DISCLOSURES.paymentRecorded, /does not hold/i);
  assert.match(TRUST_DISCLOSURES.paymentRecorded, /independently verify/i);
  assert.doesNotMatch(TRUST_DISCLOSURES.paymentRecorded, /escrow protection|funds? (are|is) protected|guaranteed funds/i);

  assert.equal(paymentStatusLabel("PAYMENT_RECORDED"), "Payment reported");
  assert.doesNotMatch(paymentStatusLabel("PAYMENT_RECORDED"), /escrow|funded|protected/i);
});

test("customer-facing surfaces do not claim escrow, protected payments, or verified identities", () => {
  const forbidden = [
    /escrow[- ]protected/i,
    /secure escrow protection/i,
    /Funded \/ Escrow/i,
    /payment protection/i,
    /TrustLink Verified Marketplace/i,
    /Every listing is verified/i,
    /Verified Nigerian Provider/i,
    /Verified TrustLink Member/i,
    /provider's verified identity/i,
    /verified transaction history/i,
    /Verified Provenance Standard/i,
  ];

  const files = [
    "app/account/bookings/[id]/page.tsx",
    "app/account/transactions/page.tsx",
    "app/account/page.tsx",
    "app/account/bookings/page.tsx",
    "app/providers/page.tsx",
    "app/admin/page.tsx",
    "app/how-it-works/page.tsx",
    "app/p/[username]/page.tsx",
    "lib/reputation/metadata.ts",
    "components/opportunities/opportunity-list-view.tsx",
    "components/home/hero-3d-card.tsx",
    "components/providers/provider-results.tsx",
    "components/jobs/action-rail.tsx",
  ];

  for (const file of files) {
    const contents = source(file);
    for (const pattern of forbidden) {
      assert.doesNotMatch(contents, pattern, `${file} contains forbidden trust claim ${pattern}`);
    }
  }
});

test("discovery keeps synthetic examples explicitly labelled and separated", () => {
  assert.equal(SAMPLE_OPPORTUNITIES.length > 0, true);
  assert.equal(allSynthetic(SAMPLE_OPPORTUNITIES), true);
  for (const opportunity of SAMPLE_OPPORTUNITIES) {
    assert.equal(opportunity.isSynthetic, true, opportunity.id);
    assert.equal(opportunity.status, "UNVERIFIED", opportunity.id);
    assert.equal(opportunity.provenance.isDirectTrustLink, false, opportunity.id);
  }

  const view = source("components/opportunities/opportunity-list-view.tsx");
  assert.match(view, /Example content only/);
  assert.match(view, /not a live vacancy|No live vacancies/i);
  assert.match(view, /Example only/);
  assert.doesNotMatch(view, /Every listing is verified/i);
});

test("account and discovery links point at the real provider marketplace", () => {
  const files = [
    "app/account/bookings/[id]/page.tsx",
    "app/account/transactions/page.tsx",
    "app/account/page.tsx",
    "app/account/bookings/page.tsx",
  ];
  for (const file of files) {
    assert.doesNotMatch(source(file), /href="\/services"/, `${file} links to the removed /services route`);
  }
});

test("illustrative profile is not indexed and carries no invented rating", () => {
  const metadata = source("lib/reputation/metadata.ts");
  const profile = source("app/p/[username]/page.tsx");
  const sitemap = source("app/sitemap.ts");

  assert.match(metadata, /Illustrative example profile/i);
  assert.match(metadata, /robots:\s*\{\s*index:\s*false/i);
  assert.doesNotMatch(profile, /example \? "4\.9"/);
  assert.match(profile, /const reviewCount = example \? 0 :/);
  assert.doesNotMatch(sitemap, /p\/amaka/);
  assert.match(profile, /TRUST_DISCLOSURES\.syntheticProfile/);
});
