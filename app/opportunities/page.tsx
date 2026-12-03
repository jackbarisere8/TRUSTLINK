import { Suspense } from "react";
import { Navbar } from "@/components/navigation/navbar";
import { Footer } from "@/components/navigation/footer";
import { OpportunityListView } from "@/components/opportunities/opportunity-list-view";
import { EcosystemSubnav } from "@/components/explore/ecosystem-subnav";
import { AntigravityCanvas } from "@/components/ui/antigravity-canvas";

export const metadata = {
  title: "Opportunity Sources & Examples - TrustLink",
  description: "Find official Nigerian job, SIWES, TVET, and youth employment portals, with clearly labelled format examples that are not live vacancies.",
  alternates: {
    canonical: "/opportunities",
  },
};

export default function Page() {
  return (
    <>
      <Navbar />
      <EcosystemSubnav />
      <main id="main-content" className="pb-20">
        <header className="relative overflow-hidden border-b border-[#dbe2e3] bg-gradient-to-b from-[#f8faf9] via-[#f1f6f4] to-[#edf3f1] pt-14 pb-12">
          <AntigravityCanvas className="opacity-60" />
          <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-teal-500/10 blur-3xl" aria-hidden="true" />
          <div className="shell relative z-10">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-white/80 px-3.5 py-1 text-xs font-semibold text-teal-800 backdrop-blur-sm shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-500 animate-pulse" />
              <span>Opportunity sources &amp; format examples</span>
            </div>
            <h1 className="text-3xl font-semibold text-navy-900 sm:text-4xl lg:text-5xl">Find the source, not a middleman</h1>
            <p className="mt-3.5 max-w-2xl text-base text-surface-700 sm:text-lg">
              Go directly to official Nigerian job, SIWES, TVET, and youth employment portals. The example cards on this page show how TrustLink could describe a listing; they are not live vacancies, placements, or applications.
            </p>
          </div>
        </header>

        <section className="shell pt-10">
          <Suspense fallback={<p role="status">Loading opportunities…</p>}>
            <OpportunityListView />
          </Suspense>
        </section>
      </main>
      <Footer />
    </>
  );
}
