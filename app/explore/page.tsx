import { Suspense } from "react";
import { ShieldCheck, Zap } from "lucide-react";
import { Navbar } from "@/components/navigation/navbar";
import { Footer } from "@/components/navigation/footer";
import { CareerAtlasView } from "@/components/explore/career-atlas-view";
import { EcosystemSubnav } from "@/components/explore/ecosystem-subnav";
import { AntigravityCanvas } from "@/components/ui/antigravity-canvas";

export const metadata = {
  title: "Career & Trade Atlas - TrustLink",
  description: "Explore vocational trades and technical career pathways across Nigeria with practical toolkits and apprenticeship handoffs.",
  alternates: {
    canonical: "/explore",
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
              <span>Nigerian Vocational &amp; Technical Taxonomy</span>
            </div>
            <h1 className="text-3xl font-semibold text-navy-900 sm:text-4xl lg:text-5xl">Career &amp; Trade Atlas</h1>
            <p className="mt-3.5 max-w-2xl text-base text-surface-700 sm:text-lg">
              Explore hands-on vocational trades, energy engineering, and digital craft pathways across Nigeria with clear toolkits and apprenticeship routes.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-surface-600">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 border border-surface-200/80 px-3 py-1 font-medium shadow-xs backdrop-blur-xs">
                <ShieldCheck className="size-3.5 text-teal-600" />
                Non-Commercial Minor Safety Active
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 border border-surface-200/80 px-3 py-1 font-medium shadow-xs backdrop-blur-xs">
                <Zap className="size-3.5 text-amber-500" />
                Direct Handoff to TrustLink Masters
              </span>
            </div>
          </div>
        </header>

        <section className="shell pt-10">
          <Suspense fallback={<p role="status">Loading career atlas…</p>}>
            <CareerAtlasView />
          </Suspense>
        </section>
      </main>
      <Footer />
    </>
  );
}
