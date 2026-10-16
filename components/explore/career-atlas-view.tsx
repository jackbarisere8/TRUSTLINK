"use client";
import { Dialog } from "@/components/ui/dialog";

import { useState, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CAREER_TAXONOMY,
  type Career,
  type CareerCategory,
} from "@/lib/discovery/careers";
import { Button } from "@/components/ui/button";
import { ApprenticeshipBridge } from "./apprenticeship-bridge";
import { Search, Sparkles, Zap, Wrench, Code2, Palette, CheckCircle2, ArrowRight, ShieldCheck } from "lucide-react";

function CategoryIcon({ category, className = "size-3.5" }: { category: string; className?: string }) {
  if (category === "Engineering & Energy") return <Zap className={className} aria-hidden="true" />;
  if (category === "Technology") return <Code2 className={className} aria-hidden="true" />;
  if (category === "Creative & Media") return <Palette className={className} aria-hidden="true" />;
  return <Wrench className={className} aria-hidden="true" />;
}

const ALL_CATEGORIES: ("All" | CareerCategory)[] = [
  "All",
  "Technology",
  "Skilled Trades",
  "Engineering & Energy",
  "Creative & Media",
];

export function CareerAtlasView() {
  const searchParams = useSearchParams();
  return (
    <CareerAtlasState
      key={searchParams.toString()}
      requestedCategory={searchParams.get("cat")}
      requestedCareer={searchParams.get("career")}
      requestedQuery={searchParams.get("q")}
    />
  );
}

function CareerAtlasState({
  requestedCategory,
  requestedCareer,
  requestedQuery,
}: {
  requestedCategory: string | null;
  requestedCareer: string | null;
  requestedQuery: string | null;
}) {
  const linkedCareer = CAREER_TAXONOMY.find(career => career.slug === requestedCareer);
  const initialCategory = ALL_CATEGORIES.includes(requestedCategory as "All" | CareerCategory) ? requestedCategory! : "All";
  const initialQuery = requestedQuery || linkedCareer?.title || "";

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [minorOnly, setMinorOnly] = useState<boolean>(false);
  const [activeCareerModal, setActiveCareerModal] = useState<Career | null>(null);

  const filteredCareers = useMemo(() => {
    return CAREER_TAXONOMY.filter((career) => {
      // Category match
      if (selectedCategory !== "All" && career.category !== selectedCategory) {
        return false;
      }
      // Minor safety filter
      if (minorOnly && !career.suitableForMinors) {
        return false;
      }
      // Search query match
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inTitle = career.title.toLowerCase().includes(q);
        const inTagline = career.tagline.toLowerCase().includes(q);
        const inTools = career.toolsRequired.some((t) => t.toLowerCase().includes(q));
        const inSkills = career.technicalSkills.some((s) => s.toLowerCase().includes(q));
        const inDesc = career.description.toLowerCase().includes(q);
        if (!inTitle && !inTagline && !inTools && !inSkills && !inDesc) {
          return false;
        }
      }
      return true;
    });
  }, [selectedCategory, searchQuery, minorOnly]);

  return (
    <div className="space-y-8">
      {/* ── Elevated Pathfinder Directional Callout ── */}
      <div className="relative overflow-hidden rounded-3xl border border-teal-500/30 bg-gradient-to-r from-navy-950 via-navy-900 to-navy-950 p-7 text-white shadow-card-lg sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-teal-500/15 blur-3xl animate-pulse-glow" aria-hidden="true" />
        <div className="relative z-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-950/60 px-3 py-1 text-2xs font-bold uppercase tracking-wider text-teal-300 backdrop-blur-sm">
              <Sparkles className="size-3 text-teal-400" aria-hidden="true" />
              <span>Directional Guidance</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-serif font-normal text-white">
              Unsure which trade or tech pathway suits your strengths?
            </h2>
            <p className="text-xs sm:text-sm text-surface-300 leading-relaxed">
              Take our interactive 2-minute Pathfinder questionnaire to evaluate your hands-on problem-solving, digital interests, and work style.
            </p>
          </div>
          <Button
            href="/pathfinder"
            variant="secondary"
            size="md"
            className="flex-shrink-0 whitespace-nowrap rounded-full shadow-glow-teal text-xs font-semibold gap-2"
          >
            <span>Take Pathfinder Quiz</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* ── Premium Filter Controls ── */}
      <div className="space-y-5 rounded-2xl border border-surface-200/90 bg-white/90 p-5 shadow-card-md backdrop-blur-sm">
        <div className="flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-surface-400">
              <Search className="size-4" aria-hidden="true" />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by trade, tool (e.g. Inverter, Cat6, Figma)..."
              className="w-full pl-10 pr-4 py-2.5 bg-surface-50 border border-surface-200/90 rounded-xl text-sm text-navy-900 placeholder-surface-400 focus:outline-none focus:border-teal-600 focus:bg-white transition-all shadow-inner"
            />
          </div>

          {/* Under-18 Safeguard Filter */}
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-surface-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={minorOnly}
              onChange={(e) => setMinorOnly(e.target.checked)}
              className="rounded border-surface-300 text-teal-600 focus:ring-teal-500 w-4 h-4"
            />
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-teal-600" aria-hidden="true" />
              Suitable for Secondary Students (&lt;18)
            </span>
          </label>
        </div>

        {/* Category filters */}
        <div className="flex items-center gap-2 overflow-x-auto pt-2 border-t border-surface-100 scrollbar-thin">
          {ALL_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  isActive
                    ? "bg-navy-900 text-white shadow-antigravity-pill"
                    : "border border-surface-200/60 bg-surface-50 text-surface-600 hover:border-teal-500/40 hover:bg-white hover:text-navy-900"
                }`}
                aria-pressed={isActive}
              >
                {cat !== "All" && <CategoryIcon category={cat} className={isActive ? "text-teal-400" : "text-surface-400"} />}
                <span>{cat}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Results Count ── */}
      <div className="flex items-center justify-between text-xs text-surface-500 px-1">
        <span>
          Showing <strong>{filteredCareers.length}</strong> {filteredCareers.length === 1 ? "career pathway" : "career pathways"}
        </span>
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="text-teal-600 hover:underline font-semibold"
          >
            Clear search
          </button>
        )}
      </div>

      {/* ── Elevated Trade Cards Grid ── */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {filteredCareers.map((career) => (
          <article
            key={career.id}
            id={career.slug}
            className="group relative flex flex-col justify-between rounded-2xl border border-surface-200/90 bg-white p-6 sm:p-7 shadow-card hover:shadow-card-lg hover:border-teal-500/40 transition-all duration-300 hover:-translate-y-1"
          >
            <div className="space-y-4">
              {/* Category & Status */}
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-teal-50 border border-teal-200/70 px-2.5 py-1 text-2xs font-bold text-teal-800">
                  <CategoryIcon category={career.category} className="size-3 text-teal-700" />
                  {career.category}
                </span>
                <span className="text-2xs font-mono font-medium text-surface-500 bg-surface-50 border border-surface-200/60 px-2 py-0.5 rounded">
                  {career.trendStatus}
                </span>
              </div>

              {/* Title & Tagline */}
              <div>
                <h3 className="font-serif text-2xl text-navy-950 font-normal leading-snug group-hover:text-teal-800 transition-colors">
                  {career.title}
                </h3>
                <p className="text-xs text-surface-600 mt-2 leading-relaxed line-clamp-2">
                  {career.tagline}
                </p>
              </div>

              {/* Tool preview */}
              <div className="space-y-2 py-3 border-y border-surface-100 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-surface-400 font-medium flex-shrink-0 flex items-center gap-1 text-2xs uppercase tracking-wider">
                    <Wrench className="size-3 text-surface-400" aria-hidden="true" />
                    Essential Tools:
                  </span>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {career.toolsRequired.slice(0, 3).map((tool, idx) => (
                      <span key={idx} className="rounded bg-surface-100 px-2 py-0.5 text-2xs font-medium text-surface-700 border border-surface-200/50">
                        {tool}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Workday Tasks Preview */}
              <div>
                <p className="text-2xs font-bold text-surface-400 mb-2 uppercase tracking-wider">
                  Typical Day-to-Day Tasks
                </p>
                <ul className="space-y-1.5 text-xs text-surface-600">
                  {career.workdayTasks.slice(0, 2).map((task, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="size-3.5 text-teal-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                      <span className="line-clamp-1">{task}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Actions Footer */}
            <div className="pt-5 mt-5 border-t border-surface-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveCareerModal(career)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 group-hover:translate-x-0.5 transition-transform"
              >
                <span>View Full Roadmap</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
              <Link
                href={`/opportunities?career=${career.slug}`}
                className="text-2xs font-semibold text-surface-600 hover:text-navy-900 border-b border-surface-300 pb-0.5 transition-colors"
              >
                Open Opportunities →
              </Link>
            </div>
          </article>
        ))}
      </div>

      {filteredCareers.length === 0 && (
        <div className="space-y-4 border-y border-[#dbe2e3] py-12">
          <p className="text-xl font-sans text-navy-900">No pathways match your filter</p>
          <p className="text-sm text-surface-500 max-w-md">
            Try resetting your search query or selecting &ldquo;All&rdquo; categories to explore the complete Nigerian career catalog.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedCategory("All");
              setSearchQuery("");
              setMinorOnly(false);
            }}
          >
            Reset Filters
          </Button>
        </div>
      )}

      {/* ── CAREER DETAIL MODAL / DRAWER ── */}
      {activeCareerModal && (
        <Dialog label="Career details" onClose={() => setActiveCareerModal(null)}>
          <div className="bg-white rounded-2xl border border-surface-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 animate-fade-in relative">
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setActiveCareerModal(null)}
              className="absolute top-5 right-5 p-2 rounded-lg text-surface-400 hover:text-navy-900 hover:bg-surface-100 transition-colors"
              aria-label="Close details"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {/* Header */}
            <div className="space-y-2 pr-8">
              <div className="flex items-center gap-2">
                <span className="text-2xs font-bold  px-2 py-0.5 rounded bg-surface-100 text-navy-800">
                  {activeCareerModal.category}
                </span>
                <span className="text-2xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Editorial: {activeCareerModal.trendStatus}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-sans text-navy-900 font-normal">
                {activeCareerModal.title}
              </h2>
              <p className="text-sm text-surface-600 leading-relaxed">
                {activeCareerModal.description}
              </p>
            </div>

            <div className="notice">
              Editorial pilot content only. TrustLink has not verified earnings, demand, employers, training providers, qualifications, or placement availability.
            </div>

            {/* Workday Tasks */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold  text-navy-900">
                Example day-to-day tasks
              </h3>
              <ul className="space-y-1.5 text-sm text-surface-600 list-disc pl-5">
                {activeCareerModal.workdayTasks.map((t, idx) => (
                  <li key={idx}>{t}</li>
                ))}
              </ul>
            </div>

            {/* Entry Routes */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold  text-navy-900">
                Possible starting routes to verify independently
              </h3>
              <div className="space-y-2.5">
                {activeCareerModal.entryRoutes.map((route, idx) => (
                  <div key={idx} className="p-3 rounded-lg border border-surface-200 bg-white space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-navy-900">{route.title}</span>
                      <span className="text-surface-500 font-mono">{route.typicalDuration}</span>
                    </div>
                    <p className="text-xs text-surface-600">{route.description}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Required Tools */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold  text-navy-900">
                Tools commonly associated with this work
              </h3>
              <div className="flex flex-wrap gap-2">
                {activeCareerModal.toolsRequired.map((tool, idx) => (
                  <span
                    key={idx}
                    className="text-xs font-medium px-2.5 py-1 rounded bg-surface-100 text-surface-700 border border-surface-200"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            </div>

            {/* Action Bar */}
            <div className="pt-4 border-t border-surface-200 flex flex-col sm:flex-row gap-3 justify-end">
              <Button
                href={`/learn?career=${activeCareerModal.slug}`}
                variant="outline"
                size="md"
              >
                View Skill Blueprint
              </Button>
              <Button
                href={`/providers?q=${encodeURIComponent(activeCareerModal.title)}`}
                variant="outline"
                size="md"
              >
                Find Masters on TrustLink →
              </Button>
              <Button
                href={`/opportunities?career=${activeCareerModal.slug}`}
                variant="primary"
                size="md"
              >
                View Opportunities →
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* ── The Apprenticeship Bridge Section ── */}
      <ApprenticeshipBridge />
    </div>
  );
}
