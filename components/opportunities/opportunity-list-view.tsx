"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Search,
  MapPin,
  ShieldCheck,
  Briefcase,
  GraduationCap,
  Layers,
  Building2,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  ChevronDown,
  Clock,
} from "lucide-react";
import { SAMPLE_OPPORTUNITIES, OPPORTUNITY_TYPES, type OpportunityType } from "@/lib/opportunities";
import { allSynthetic } from "@/lib/trust/disclosures";
import { ApprenticeshipBridge } from "@/components/explore/apprenticeship-bridge";
import { OpportunitySources } from "@/components/opportunities/opportunity-sources";

function getTypeBadge(type: OpportunityType) {
  switch (type) {
    case "APPRENTICESHIP":
      return { label: "Apprenticeship", icon: GraduationCap, color: "bg-amber-50 text-amber-800 border-amber-200/80" };
    case "SIWES":
      return { label: "SIWES Placement", icon: Layers, color: "bg-emerald-50 text-emerald-800 border-emerald-200/80" };
    case "GIG":
      return { label: "Contract Gig", icon: Briefcase, color: "bg-teal-50 text-teal-800 border-teal-200/80" };
    case "JOB":
      return { label: "Full-Time Job", icon: Building2, color: "bg-blue-50 text-blue-800 border-blue-200/80" };
    case "TRAINING":
      return { label: "Vocational Training", icon: CheckCircle2, color: "bg-orange-50 text-orange-800 border-orange-200/80" };
    default:
      return { label: type, icon: Briefcase, color: "bg-surface-100 text-surface-800 border-surface-200/80" };
  }
}

export function OpportunityListView() {
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") || "");
  const [type, setType] = useState(params.get("type") || "ALL");
  const [remote, setRemote] = useState(false);

  const careerParam = params.get("career");
  const career = SAMPLE_OPPORTUNITIES.some((opportunity) => opportunity.careerSlug === careerParam)
    ? careerParam
    : null;

  const records = SAMPLE_OPPORTUNITIES.filter(
    (o) =>
      (type === "ALL" || o.type === type) &&
      (!remote || o.isRemote) &&
      (!career || career === o.careerSlug) &&
      [o.title, o.description, o.locationCity, o.locationState, o.organization].join(" ").toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-10">
      <OpportunitySources />

      {/* Synthetic-content disclosure banner */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-300 bg-amber-50 p-6 sm:p-7 text-amber-950 shadow-card">
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-200">
              <ShieldCheck className="size-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-200/70 px-3 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">
                  Example content only
                </span>
                <span className="text-xs text-amber-800/80">No live vacancies or verified placements</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-amber-950 max-w-2xl">
                {allSynthetic(SAMPLE_OPPORTUNITIES)
                  ? "Every opportunity example below shows how a listing could be structured. TrustLink has not verified the organizations, pay rates, deadlines, accreditation, or availability. These are not applications or live opportunities."
                  : "This list can include both sourced listings and editorial examples. Each card states its own provenance."}
              </p>
            </div>
          </div>
          <Link
            href="/pathfinder"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-amber-900 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:bg-amber-950"
          >
            <Sparkles className="size-3.5 text-amber-200" />
            Take Pathfinder Quiz
          </Link>
        </div>
      </div>

      {/* Filter and search controls */}
      <div className="rounded-2xl border border-surface-200/90 bg-white/95 p-6 shadow-card backdrop-blur-sm">
        <div className="grid gap-5 md:grid-cols-[1fr_240px]">
          <div>
            <label htmlFor="opportunity-search" className="mb-2 block text-xs font-semibold uppercase tracking-wider text-surface-500">
              Search opportunities
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-surface-400" />
              <input
                id="opportunity-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Role, tool, organization, or Nigerian state (e.g. Solar, Ikeja, Cisco)..."
                className="w-full rounded-xl border border-surface-200 bg-surface-50/50 py-2.5 pl-10 pr-4 text-sm text-navy-900 transition-colors placeholder:text-surface-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="opportunity-type" className="mb-2 block text-xs font-semibold uppercase tracking-wider text-surface-500">
              Opportunity type
            </label>
            <select
              id="opportunity-type"
              className="w-full rounded-xl border border-surface-200 bg-surface-50/50 py-2.5 px-3 text-sm text-navy-900 transition-colors focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="ALL">All Track Types</option>
              {OPPORTUNITY_TYPES.map((t) => (
                <option key={t.type} value={t.type}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-surface-100 pt-4 text-xs">
          <label className="inline-flex items-center gap-2.5 font-medium text-surface-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={remote}
              onChange={(e) => setRemote(e.target.checked)}
              className="size-4 rounded border-surface-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
            />
            <span>Remote opportunities only</span>
          </label>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-1 font-mono text-2xs font-semibold text-teal-800 ring-1 ring-teal-200/60" role="status">
              {records.length} example {records.length === 1 ? "listing" : "listings"} match
            </span>
          </div>
        </div>
      </div>

      {/* Opportunity Listings Cards */}
      <div className="space-y-5">
        {records.length ? (
          records.map((o) => {
            const badge = getTypeBadge(o.type);
            const BadgeIcon = badge.icon;

            return (
              <article
                key={o.id}
                className="group relative overflow-hidden rounded-2xl border border-surface-200/90 bg-white p-6 sm:p-7 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-teal-500/40 hover:shadow-card-lg"
              >
                {/* Header row */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold ${badge.color}`}>
                        <BadgeIcon className="size-3.5" />
                        {badge.label}
                      </span>
                      {o.isSynthetic && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-2xs font-semibold text-amber-900 ring-1 ring-amber-200">
                          Example only
                        </span>
                      )}
                      {o.isRemote && (
                        <span className="rounded-full bg-surface-100 px-2.5 py-0.5 text-2xs font-medium text-surface-600">
                          Remote Available
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2.5 text-xl font-bold text-navy-900 group-hover:text-teal-700 transition-colors">
                      {o.title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-surface-500">
                      {o.organization && (
                        <span className="inline-flex items-center gap-1 font-medium text-surface-700">
                          <Building2 className="size-3.5 text-surface-400" />
                          {o.organization}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3.5 text-surface-400" />
                        {o.locationCity}, {o.locationState}
                      </span>
                      {o.deadline && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5 text-surface-400" />
                          Deadline: {o.deadline}
                        </span>
                      )}
                    </div>
                  </div>

                  {o.compensation && (
                    <div className="rounded-xl border border-teal-100 bg-teal-50/60 px-3.5 py-2 text-right">
                      <p className="text-2xs font-semibold uppercase tracking-wider text-teal-700">Compensation / Stipend</p>
                      <p className="mt-0.5 text-sm font-bold text-navy-900">{o.compensation}</p>
                    </div>
                  )}
                </div>

                {/* Description */}
                <p className="mt-4 text-sm leading-relaxed text-surface-600 max-w-3xl">
                  {o.description}
                </p>

                {/* Skills tags */}
                {o.requiredSkills.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {o.requiredSkills.map((skill, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg border border-surface-200/70 bg-surface-50 px-2.5 py-1 text-xs font-medium text-surface-600"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                {/* Card Footer: Accordion + Actions */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-surface-100 pt-4">
                  <details className="group/details text-xs text-surface-600">
                    <summary className="flex cursor-pointer select-none items-center gap-1.5 font-semibold text-teal-700 transition-colors hover:text-teal-800">
                      <ShieldCheck className="size-4 text-teal-600" />
                      <span>Provenance &amp; example status</span>
                      <ChevronDown className="size-3.5 transition-transform group-open/details:rotate-180" />
                    </summary>
                    <div className="mt-3 grid gap-3 rounded-xl border border-surface-200/80 bg-surface-50/80 p-4 text-2xs sm:grid-cols-3">
                      <div>
                        <p className="font-semibold text-surface-400 uppercase tracking-wider">Source origin</p>
                        <p className="mt-1 font-medium text-navy-900">{o.provenance.sourceName}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-surface-400 uppercase tracking-wider">Source checked</p>
                        <p className="mt-1 font-mono text-surface-700">{o.provenance.dateFound}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-surface-400 uppercase tracking-wider">Verification</p>
                        <p className="mt-1 font-medium text-amber-800">
                          {o.isSynthetic ? "Not applicable — editorial example" : "Sourced listing; see source record"}
                        </p>
                      </div>
                    </div>
                  </details>

                  <div className="flex items-center gap-3">
                    <Link
                      href={`/providers?q=${encodeURIComponent(o.title)}`}
                      className="inline-flex items-center gap-2 rounded-xl bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-800 ring-1 ring-teal-200/70 transition-all hover:bg-teal-100 hover:ring-teal-300"
                    >
                      <span>Browse related providers</span>
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })
        ) : (
          <div className="rounded-2xl border border-dashed border-surface-300 bg-white p-12 text-center shadow-card">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-100 text-surface-400">
              <Search className="size-6" />
            </div>
            <p className="mt-4 text-base font-semibold text-navy-900">No example listings match these filters.</p>
            <p className="mt-1 text-xs text-surface-500">Try broadening your search query or switching to &quot;All Track Types&quot;.</p>
          </div>
        )}
      </div>

      {/* The Apprenticeship Bridge */}
      <ApprenticeshipBridge />
    </div>
  );
}
