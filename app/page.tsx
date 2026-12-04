import Link from "next/link";
import { Navbar } from "@/components/navigation/navbar";
import { Footer } from "@/components/navigation/footer";
import { Button } from "@/components/ui/button";
import { HeroRecord } from "@/components/home/hero-record";
import { InteractiveDealSimulator } from "@/components/home/interactive-deal-simulator";
import { WhyRecordMatters } from "@/components/home/why-record-matters";
import { RecordAccountability } from "@/components/home/record-accountability";
import { ProviderCard } from "@/components/providers/provider-results";
import { getProviderSearchCatalog, getProviderSearchRepository } from "@/lib/db/provider-search";
import type { ProviderSearchFilters, ProviderSearchPage } from "@/lib/domain/provider-search";
import { SearchCatalogUnavailableError } from "@/lib/db/provider-search-catalog";
import type { ProviderMarketplaceCatalog } from "@/lib/domain/provider-marketplace";

import { JsonLd } from "@/components/seo/json-ld";
import { AntigravityCanvas } from "@/components/ui/antigravity-canvas";

export const metadata = {
  title: "TrustLink - Find providers and keep the work on record",
  description: "Find published service providers, compare their public TrustLink record, and keep the agreement, delivery and outcome clear.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "TrustLink - Find providers and keep the work on record",
    description: "Find published service providers, compare their public TrustLink record, and keep the agreement, delivery and outcome clear.",
    url: "/",
  },
};
export const dynamic = "force-dynamic";

const steps = [
  ["Find", "Search published services by category, broad area, remote delivery, date or distance."],
  ["Review", "See the provider’s public profile, service coverage and eligible TrustLink activity."],
  ["Agree", "Put the scope, fee, deadline and revisions in one clear transaction record."],
  ["Accept", "The client reviews and accepts the terms before work moves forward."],
  ["Deliver", "Submit work against the agreed scope and keep decisions together."],
  ["Complete", "Close the record after approval, revision or a documented resolution."],
];

const defaultSearch:ProviderSearchFilters={remote:false,nearby:false,radiusKm:25,sort:"best",page:1,pageSize:3};

async function discoveryData(){
  let catalog:ProviderMarketplaceCatalog;
  try{catalog=await getProviderSearchCatalog();}catch(error){
    if (!(error instanceof SearchCatalogUnavailableError)) throw error;
    return {catalog:undefined,preview:undefined};
  }
  let preview:ProviderSearchPage|undefined;
  try{preview=await getProviderSearchRepository().search(defaultSearch);}catch{preview=undefined;}
  return {catalog,preview};
}

export default async function Page() {
  const {catalog,preview}=await discoveryData();
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://trustlink.ng";
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "TrustLink",
      url: baseUrl,
      description: "Turn informal service agreements into clear, shareable, and verifiable transactions.",
      potentialAction: {
        "@type": "SearchAction",
        target: `${baseUrl}/providers?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "TrustLink",
      url: baseUrl,
      logo: `${baseUrl}/icon.png`,
      description: "Structured transaction and marketplace platform for Nigerian service providers and clients.",
    },
  ];

  return <><Navbar/><JsonLd data={structuredData}/><main id="main-content">
    <section className="relative overflow-hidden border-b border-[#dbe2e3] bg-gradient-to-b from-[#f8faf9] via-[#f1f6f4] to-[#ecf2f0] py-14 sm:py-20 lg:py-24">
      {/* ── Antigravity floating particle canvas ── */}
      <AntigravityCanvas className="opacity-75" />

      {/* ── Ambient Chromatic Glow Orbs ── */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-[500px] w-[500px] rounded-full bg-teal-500/15 blur-3xl animate-pulse-glow" aria-hidden="true" />
      <div className="pointer-events-none absolute top-1/3 -right-24 h-[450px] w-[450px] rounded-full bg-blue-500/10 blur-3xl animate-pulse-glow" style={{ animationDelay: "2.5s" }} aria-hidden="true" />

      <div className="shell relative z-10 grid items-center gap-12 lg:grid-cols-[1.08fr_.92fr] lg:gap-16">
        <div className="max-w-2xl">
          {/* Antigravity Announcement Pill */}
          <div className="mb-5 inline-flex items-center gap-2.5 rounded-full border border-teal-500/30 bg-white/80 px-4 py-1.5 text-xs font-semibold text-teal-800 shadow-sm backdrop-blur-md transition-all hover:border-teal-500 hover:bg-white">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-teal-600" />
            </span>
            <span>Verifiable Transaction & Reputation Ledger</span>
            <span className="text-teal-600 font-bold">→</span>
          </div>

          <h1 className="page-heading my-4 text-[2.8rem] text-balance sm:text-[4rem] lg:text-[4.35rem]">
            Find the right provider.<br/>
            <span className="text-[#526773]">Keep the work on record.</span>
          </h1>
          <p className="max-w-xl text-base leading-8 text-surface-700 sm:text-lg">
            Search active services across Nigeria. Compare broad coverage and real TrustLink activity, then keep the agreement, delivery and outcome in one shared record.
          </p>

          <form className="mt-8 rounded-2xl border border-surface-200/90 bg-white/90 p-4 shadow-card-md backdrop-blur-md transition-all hover:shadow-card-lg" action="/providers" method="get" aria-label="Find a provider">
            <fieldset disabled={!catalog} className="grid min-w-0 gap-3 sm:grid-cols-[1.4fr_1fr_auto] disabled:opacity-60">
              <label><span className="field-label">Service</span><input className="field rounded-lg" name="q" type="search" maxLength={100} placeholder="Website developer, mechanic…"/></label>
              <label><span className="field-label">Location</span><select className="field rounded-lg" name="state" defaultValue=""><option value="">Anywhere in Nigeria</option>{catalog?.states.map(state=><option value={state.code} key={state.code}>{state.name}</option>)}</select></label>
              <button className="mt-auto h-[46px] rounded-lg bg-navy-900 px-6 text-sm font-semibold text-white shadow-sm transition-all hover:bg-navy-800 hover:shadow-glow-teal active:scale-[0.98]" type="submit">Search</button>
            </fieldset>
            {!catalog && <p className="mt-3 text-sm leading-6 text-surface-700" role="status">Provider search is temporarily unavailable. <Link className="quiet-link font-semibold" href="/">Reload to try again</Link>, or explore the example agreement below.</p>}
          </form>

          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {catalog?.categories.slice(0, 5).map(category => (
              <Link
                key={category.slug}
                className="inline-flex items-center rounded-full border border-surface-200/80 bg-white/80 px-3.5 py-1 font-medium text-surface-700 shadow-sm backdrop-blur-sm transition-all hover:border-teal-500 hover:bg-white hover:text-teal-700 hover:shadow-glow-teal"
                href={`/providers?category=${category.slug}`}
              >
                {category.name}
              </Link>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button href="/providers" size="lg" className="rounded-full shadow-antigravity-pill transition-transform hover:scale-[1.02] active:scale-[0.98]">
              Browse providers
            </Button>
            <Link href="/signup" className="quiet-link py-3 text-sm font-semibold">Create a TrustLink →</Link>
            <Link href="#preview" className="quiet-link py-3 text-sm font-semibold">View an example →</Link>
          </div>
        </div>

        <div className="relative lg:pl-5">
          <p className="mb-3 text-center text-xs font-medium tracking-wide text-surface-600 lg:text-right">
            The agreement stays clear after you find each other
          </p>
          <HeroRecord/>
        </div>
      </div>
    </section>
    <section className="section border-b border-[#dbe2e3] bg-white" aria-labelledby="published-providers-heading"><div className="shell">
      <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="eyebrow">Published provider services</p><h2 id="published-providers-heading" className="interface-heading mt-4 max-w-2xl text-[2.3rem] sm:text-[3rem]">Start with services that are actually available.</h2></div><Link className="quiet-link py-2 text-sm font-semibold" href="/providers">See all providers →</Link></div>
      {!preview ? <div className="mt-10 rounded border border-surface-200 bg-surface-50 p-7" role="status"><p className="font-semibold text-navy-900">Provider services are temporarily unavailable.</p><p className="mt-2 text-sm leading-6 text-surface-600">We couldn’t load the latest services. Please try again shortly.</p><Link className="quiet-link mt-4 inline-block text-sm font-semibold" href="/">Reload services →</Link></div> : preview.items.length?<div className="mt-10 grid gap-5 lg:grid-cols-3">{preview.items.map(item=><ProviderCard result={item} key={item.serviceId}/>)}</div>:<div className="mt-10 rounded border border-surface-200 bg-surface-50 p-7"><p className="font-semibold text-navy-900">No published provider services are available yet.</p><p className="mt-2 text-sm leading-6 text-surface-600">Results appear only after a provider’s profile and service are active. TrustLink does not fill this space with demo listings.</p><Link className="quiet-link mt-4 inline-block text-sm font-semibold" href="/for-providers">Publish your provider services →</Link></div>}
    </div></section>
    <section className="section border-b border-[#dbe2e3] bg-white"><div className="shell">
      <div className="grid gap-8 lg:grid-cols-[.7fr_1.3fr] lg:gap-16"><div><p className="eyebrow">Discovery to completion</p><h2 className="interface-heading mt-4 max-w-md text-[2.3rem] sm:text-[3rem]">The same terms stay in view from start to finish.</h2></div><p className="max-w-lg leading-7 text-surface-700 lg:pt-6">You can find a provider here or bring an existing client. Either way, the provider can write the agreement and share one link for acceptance, delivery and decisions.</p></div>
      <ol className="mt-12 grid gap-0 border-t border-[#dbe2e3] sm:grid-cols-2 lg:grid-cols-3">{steps.map(([verb,body],index)=><li key={verb} className="border-b border-[#dbe2e3] py-6 sm:pr-8 lg:py-8"><p className="font-mono text-xs text-surface-500">{String(index+1).padStart(2,"0")}</p><h3 className="mt-4 text-lg font-semibold">{verb}</h3><p className="mt-2 max-w-xs text-sm leading-6 text-surface-600">{body}</p></li>)}</ol>
    </div></section>
    <InteractiveDealSimulator/>
    <WhyRecordMatters/>
    <RecordAccountability/>
    <section className="section border-b border-[#dbe2e3] bg-white" aria-labelledby="use-cases-heading"><div className="shell"><p className="eyebrow">One record, two sides</p><h2 id="use-cases-heading" className="interface-heading mb-10 mt-4 max-w-2xl text-[2.3rem] sm:text-[3rem]">For the person doing the work and the person buying it.</h2><div className="grid gap-12 md:grid-cols-2 lg:gap-24">{[
      ["For providers","Keep the scope clear from the start.","Publish services, record terms before work begins, and build a history of completed work.","/for-providers"],
      ["For businesses","Know what was agreed. Track what happened.","Find a provider, review the deliverables, fee and deadline, then follow the work in one place.","/for-businesses"],
    ].map(([label,title,body,href])=><article key={href} className="border-t-2 border-[#0b1526] pt-7"><p className="eyebrow">{label}</p><h3 className="mb-5 mt-4 max-w-md text-[1.8rem] font-semibold leading-tight">{title}</h3><p className="max-w-md leading-7 text-surface-700">{body}</p><Link href={href} className="quiet-link mt-6 inline-block py-2 text-sm font-semibold">Read the overview →</Link></article>)}</div></div></section>
    <section className="section bg-navy-900 text-white"><div className="shell flex flex-col items-start justify-between gap-8 md:flex-row md:items-center"><div><p className="eyebrow !text-[#a9c6c7]">Ready when the terms are clear</p><h2 className="interface-heading mt-4 text-[2.3rem] text-white sm:text-[3rem]">Put the next agreement in writing.</h2></div><Button href="/signup" size="lg" className="shrink-0 bg-white text-navy-900 hover:bg-surface-100">Create a TrustLink →</Button></div></section>
  </main><Footer/></>;
}
