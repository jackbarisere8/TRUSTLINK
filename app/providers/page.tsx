import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, SearchX } from "lucide-react";
import { Footer } from "@/components/navigation/footer";
import { Navbar } from "@/components/navigation/navbar";
import { EcosystemSubnav } from "@/components/explore/ecosystem-subnav";
import { AntigravityCanvas } from "@/components/ui/antigravity-canvas";
import { NearbySearch } from "@/components/providers/nearby-search";
import { ProviderFilters } from "@/components/providers/provider-filters";
import { ProviderResults } from "@/components/providers/provider-results";
import { getProviderSearchCatalog, getProviderSearchRepository } from "@/lib/db/provider-search";
import { parseProviderSearchParams, type ProviderSearchFilters, type SearchParamInput } from "@/lib/domain/provider-search";
import { consumeRateLimit, rateLimitPolicies } from "@/lib/security/rate-limit";
import { currentClientAddress } from "@/lib/security/request";

export const metadata: Metadata = {
  title: "Find a provider | TrustLink",
  description: "Search active TrustLink providers by service, broad area, remote delivery, availability, and distance.",
  alternates: {
    canonical: "/providers",
  },
  openGraph: {
    title: "Find a provider | TrustLink",
    description: "Search active TrustLink providers by service, broad area, remote delivery, availability, and distance.",
    url: "/providers",
    siteName: "TrustLink",
    locale: "en_NG",
  },
};

function canonical(filters: ProviderSearchFilters, page = filters.page): SearchParamInput {
  return {
    q: filters.q,
    category: filters.category,
    state: filters.state,
    lga: filters.lga,
    remote: filters.remote ? "1" : undefined,
    date: filters.date,
    nearby: filters.nearby ? "1" : undefined,
    radius: String(filters.radiusKm),
    sort: filters.sort,
    page: String(page),
  };
}

function hrefFor(filters: ProviderSearchFilters, page: number) {
  const params = new URLSearchParams();
  Object.entries(canonical(filters, page)).forEach(([key, value]) => {
    if (typeof value === "string" && value) params.set(key, value);
  });
  return `/providers?${params}`;
}

function rankingCopy(filters: ProviderSearchFilters) {
  if (filters.sort === "nearest") return "Nearest orders eligible providers by rounded distance, then name. Exact coordinates remain private.";
  if (filters.sort === "completed") return "Most completed orders by completed TrustLink transaction count, with text relevance as a tie-breaker.";
  if (filters.sort === "rating") return "Highest rated includes a rating rank only after at least three completed-job reviews.";
  return "Best match considers your words first, then completed TrustLink transactions, with stable name and service tie-breakers.";
}

export default async function ProvidersPage({ searchParams }: { searchParams: Promise<SearchParamInput> }) {
  const [raw, catalog, address] = await Promise.all([searchParams, getProviderSearchCatalog(), currentClientAddress()]);
  const { filters, issues } = parseProviderSearchParams(raw, catalog);
  const searchLimit = await consumeRateLimit("provider.search.address", address, rateLimitPolicies.searchAddress);
  if (!searchLimit.allowed) {
    issues.push("Search rate limit exceeded. Please wait a moment before searching again.");
  }
  const data = filters.nearby || !searchLimit.allowed ? undefined : await getProviderSearchRepository().search(filters);

  return (
    <>
      <Navbar />
      <EcosystemSubnav />
      <main id="main-content" className="min-h-[70vh] bg-surface-50/50 pb-20">
        <header className="relative overflow-hidden border-b border-[#dbe2e3] bg-gradient-to-b from-[#f8faf9] via-[#f1f6f4] to-[#edf3f1] pt-14 pb-12">
          <AntigravityCanvas className="opacity-60" />
          <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-teal-500/10 blur-3xl" aria-hidden="true" />
          <div className="shell relative z-10">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-white/80 px-3.5 py-1 text-xs font-semibold text-teal-800 backdrop-blur-sm shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-500 animate-pulse" />
              <span>Published provider marketplace</span>
            </div>
            <h1 className="text-3xl font-semibold text-navy-900 sm:text-4xl lg:text-5xl">Find a provider for the work</h1>
            <p className="mt-3.5 max-w-2xl text-base text-surface-700 sm:text-lg">
              Search published services and self-provided provider details. TrustLink does not verify identity, hold funds, or guarantee work quality or completion.
            </p>
          </div>
        </header>

        <div className="shell pt-8">
          {issues.length > 0 && (
            <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50/90 p-5 text-sm text-amber-950 shadow-sm" role="status">
              <p className="font-semibold">We adjusted this search.</p>
              <ul className="mt-1.5 list-disc pl-5 space-y-0.5">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
            </div>
          )}

          <div className="grid gap-7 md:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
            <ProviderFilters catalog={catalog} initial={filters} />
            <section aria-labelledby="provider-results-heading">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="provider-results-heading" className="text-xl font-bold text-navy-900">
                    {filters.nearby ? "Nearby results" : data?.total ? `${data.total} matching provider service${data.total === 1 ? "" : "s"}` : "Provider results"}
                  </h2>
                  <p className="mt-1 max-w-2xl text-xs leading-5 text-surface-500">{rankingCopy(filters)}</p>
                </div>
              </div>

              {filters.nearby ? (
                <NearbySearch query={canonical(filters)} radiusKm={filters.radiusKm} />
              ) : data && data.items.length ? (
                <>
                  <ProviderResults data={data} />
                  {data.pageCount > 1 && (
                    <nav className="mt-8 flex items-center justify-between" aria-label="Provider result pages">
                      <Link
                        aria-disabled={data.page <= 1}
                        tabIndex={data.page <= 1 ? -1 : undefined}
                        className={`inline-flex items-center gap-1.5 rounded-xl border border-surface-200/90 bg-white px-4 py-2.5 text-xs font-semibold shadow-sm transition-all ${
                          data.page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-surface-50 hover:border-surface-300"
                        }`}
                        href={hrefFor(filters, data.page - 1)}
                      >
                        <ChevronLeft className="size-3.5" />
                        Previous
                      </Link>
                      <p className="text-xs font-medium text-surface-600">
                        Page {data.page} of {data.pageCount}
                      </p>
                      <Link
                        aria-disabled={data.page >= data.pageCount}
                        tabIndex={data.page >= data.pageCount ? -1 : undefined}
                        className={`inline-flex items-center gap-1.5 rounded-xl border border-surface-200/90 bg-white px-4 py-2.5 text-xs font-semibold shadow-sm transition-all ${
                          data.page >= data.pageCount ? "pointer-events-none opacity-40" : "hover:bg-surface-50 hover:border-surface-300"
                        }`}
                        href={hrefFor(filters, data.page + 1)}
                      >
                        Next
                        <ChevronRight className="size-3.5" />
                      </Link>
                    </nav>
                  )}
                </>
              ) : (
                <EmptyResults />
              )}
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

function EmptyResults() {
  return (
    <div className="rounded-2xl border border-surface-200/90 bg-white p-8 sm:p-12 text-center shadow-card">
      <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-100 text-surface-400">
        <SearchX className="size-6" />
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-surface-400">No published match</p>
      <h3 className="mt-1.5 text-xl font-bold text-navy-900">Try a broader search query</h3>
      <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-surface-600">
        Remove the date or location restriction, search a broader category, or include remote services across Nigeria. TrustLink does not add demo providers to live results.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          className="rounded-xl bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-800 ring-1 ring-teal-200/70 transition-all hover:bg-teal-100"
          href="/providers"
        >
          Clear every filter
        </Link>
        <Link
          className="rounded-xl border border-surface-200 bg-white px-4 py-2 text-xs font-semibold text-surface-700 shadow-sm transition-all hover:bg-surface-50"
          href="/for-providers"
        >
          Are you a provider? Publish services →
        </Link>
      </div>
    </div>
  );
}
