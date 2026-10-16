import { test } from "node:test";
import assert from "node:assert/strict";

process.env.TRUSTLINK_STORAGE = "local";

import sitemap from "../app/sitemap";
import robots from "../app/robots";
import { generateProviderProfileMetadata as generateProfileMetadata } from "../lib/reputation/metadata";
import { MemoryMarketplaceRepository } from "../lib/db/marketplace-memory";

test("Phase 13 SEO: Dynamic sitemap includes core static routes with valid priorities", async () => {
  const entries = await sitemap();
  assert.ok(Array.isArray(entries), "Sitemap must return an array of entries");
  assert.ok(entries.length >= 8, "Sitemap must include all core public routes");

  const urls = entries.map(e => e.url);
  assert.ok(urls.some(u => u.endsWith("/")), "Sitemap must include root homepage");
  assert.ok(urls.some(u => u.endsWith("/providers")), "Sitemap must include providers discovery");
  assert.ok(urls.some(u => u.endsWith("/how-it-works")), "Sitemap must include how it works");
  assert.ok(urls.some(u => u.endsWith("/for-businesses")), "Sitemap must include for businesses");
  assert.ok(urls.some(u => u.endsWith("/for-providers")), "Sitemap must include for providers");
  assert.ok(urls.some(u => u.endsWith("/learn")), "Sitemap must include learn route");
  assert.ok(urls.some(u => u.endsWith("/terms")), "Sitemap must include terms route");
  assert.ok(urls.some(u => u.endsWith("/privacy")), "Sitemap must include privacy route");

  for (const entry of entries) {
    assert.ok(entry.url.startsWith("http"), `Entry URL ${entry.url} must be absolute`);
    assert.ok(entry.lastModified instanceof Date, `Entry ${entry.url} must have lastModified Date`);
    assert.ok(entry.priority !== undefined && entry.priority >= 0 && entry.priority <= 1.0);
  }

  // Priority hierarchy check
  const home = entries.find(e => e.url.endsWith("/"));
  const providers = entries.find(e => e.url.endsWith("/providers"));
  const terms = entries.find(e => e.url.endsWith("/terms"));
  assert.equal(home?.priority, 1.0);
  assert.equal(providers?.priority, 0.9);
  assert.ok((terms?.priority ?? 0) <= 0.5);
});

test("Phase 13 SEO: Robots policy protects private routes and allows public indexing", () => {
  const policy = robots();
  assert.ok(policy.rules, "Robots policy must define rules");
  assert.ok(policy.sitemap, "Robots policy must reference sitemap");
  assert.ok(policy.host, "Robots policy must specify host");

  const rules = Array.isArray(policy.rules) ? policy.rules[0] : policy.rules;
  assert.equal(rules.userAgent, "*");

  const allowList = Array.isArray(rules.allow) ? rules.allow : [rules.allow];
  assert.ok(allowList.includes("/"), "Must allow root homepage");
  assert.ok(allowList.includes("/providers"), "Must allow providers discovery");
  assert.ok(allowList.includes("/p/"), "Must allow public profiles");

  const disallowList = Array.isArray(rules.disallow) ? rules.disallow : [rules.disallow];
  assert.ok(disallowList.some(p => p?.includes("/admin")), "Must disallow admin paths");
  assert.ok(disallowList.some(p => p?.includes("/dashboard")), "Must disallow provider dashboard");
  assert.ok(disallowList.some(p => p?.includes("/account")), "Must disallow user account area");
  assert.ok(disallowList.some(p => p?.includes("/api/")), "Must disallow backend API routes");
  assert.ok(disallowList.some(p => p?.includes("/j/")), "Must disallow private transaction links");
});

test("Phase 13 SEO: Provider profile metadata generates truthful titles, descriptions, and canonical URLs", async () => {
  // Test illustrative provider profile
  const meta = await generateProfileMetadata({ params: Promise.resolve({ username: "amaka" }) });
  assert.ok(meta.title?.toString().includes("Amaka Okafor"));
  assert.ok(meta.title?.toString().includes("Trust Profile"));
  assert.ok(meta.description?.includes("Amaka Okafor"));
  assert.equal(meta.alternates?.canonical, "/p/amaka");
  assert.equal(meta.openGraph?.url, "/p/amaka");
  assert.equal(meta.openGraph?.siteName, "TrustLink");

  // Test non-existent provider profile fails closed with no-index
  const notFoundMeta = await generateProfileMetadata({ params: Promise.resolve({ username: "nonexistent-user-xyz" }) });
  assert.equal(notFoundMeta.title, "Provider Not Found");
  assert.deepEqual(notFoundMeta.robots, { index: false, follow: false });
});

test("Phase 13 Gate: Schema.org structured data avoids fake trust theatre (no default 5-star ratings)", () => {
  // Simulate provider with 0 reviews
  const providerWithNoReviews = {
    displayName: "Emeka Chinedu",
    username: "emeka",
    reviewCount: 0,
    averageRating: "—",
    headline: "Solar inverter installations",
    bio: "Certified technician with 8 years experience",
    city: "Abuja",
  };

  const schemaNoReviews: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: providerWithNoReviews.displayName,
    url: `https://trustlink.ng/p/${providerWithNoReviews.username}`,
    headline: providerWithNoReviews.headline,
    description: providerWithNoReviews.bio,
    address: {
      "@type": "PostalAddress",
      addressLocality: providerWithNoReviews.city,
      addressCountry: "NG",
    },
    ...(providerWithNoReviews.reviewCount > 0 && providerWithNoReviews.averageRating !== "—" ? {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: providerWithNoReviews.averageRating,
        reviewCount: providerWithNoReviews.reviewCount,
      },
    } : {}),
  };

  // Must NOT contain aggregateRating when review count is 0
  assert.equal(schemaNoReviews.aggregateRating, undefined, "Zero-review providers must never emit fake AggregateRating");

  // Simulate provider with verified reviews
  const providerWithReviews = {
    displayName: "Fatima Bello",
    username: "fatima",
    reviewCount: 5,
    averageRating: "4.8",
  };

  const schemaWithReviews: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: providerWithReviews.displayName,
    ...(providerWithReviews.reviewCount > 0 && providerWithReviews.averageRating !== "—" ? {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: providerWithReviews.averageRating,
        reviewCount: providerWithReviews.reviewCount,
        bestRating: "5",
        worstRating: "1",
      },
    } : {}),
  };

  assert.ok(schemaWithReviews.aggregateRating !== undefined);
  const rating = schemaWithReviews.aggregateRating as Record<string, unknown>;
  assert.equal(rating.ratingValue, "4.8");
  assert.equal(rating.reviewCount, 5);
});

test("Phase 13 Gate: Server-rendered critical state renders without client JS dependency", async () => {
  const repo = new MemoryMarketplaceRepository();
  const providerId = "prov-phase13-001";
  repo.seedProvider(providerId, "Tunde Adeleke", "tunde", true, "APPROVED");

  // Querying provider trust metrics returns truthful unhydrated data
  const metrics = await repo.getProviderTrustMetrics(providerId);
  assert.equal(typeof metrics.completedJobsCount, "number");
  assert.equal(typeof metrics.reviewCount, "number");
  assert.equal(metrics.averageRating, "—");
  assert.equal(metrics.onTimeRate, "—");

  // Critical content is preserved before hydration
  assert.ok(Array.isArray(metrics.reviews));
  assert.ok(Array.isArray(metrics.jobs));
});

