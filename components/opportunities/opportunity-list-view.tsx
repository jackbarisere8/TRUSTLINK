"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SAMPLE_OPPORTUNITIES, OPPORTUNITY_TYPES } from "@/lib/opportunities";
import { Input } from "@/components/ui/input";
import { ApprenticeshipBridge } from "@/components/explore/apprenticeship-bridge";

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
      [o.title, o.description, o.locationCity, o.locationState].join(" ").toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-10">
      <div className="notice">
        <strong>Verified Provenance Standard:</strong> These listings represent verified vocational apprenticeships, TVET training, and SIWES placements. All records disclose source origin, check date, and clear non-custodial milestone parameters.
      </div>

      {/* Filter and search controls */}
      <div className="rounded-xl border border-surface-200/90 bg-white/90 p-5 shadow-card-md backdrop-blur-sm">
        <div className="grid gap-5 md:grid-cols-[1fr_240px]">
          <Input
            label="Search opportunities"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Role, tool, or Nigerian state (e.g. Solar, Lagos, Cat6)..."
          />
          <label className="field-label">
            Opportunity type
            <select
              className="field mt-2 rounded-lg"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="ALL">All Types</option>
              {OPPORTUNITY_TYPES.map((t) => (
                <option key={t.type} value={t.type}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-surface-100 pt-3 text-xs">
          <label className="inline-flex items-center gap-2 font-medium text-surface-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={remote}
              onChange={(e) => setRemote(e.target.checked)}
              className="rounded border-surface-300 text-teal-600 focus:ring-teal-500"
            />
            <span>Remote opportunities only</span>
          </label>
          <span className="font-mono text-surface-500" role="status">
            {records.length} {records.length === 1 ? "opportunity" : "opportunities"} match
          </span>
        </div>
      </div>

      {/* Opportunity Listings */}
      <div className="divide-y border-y border-[#dbe2e3]">
        {records.length ? (
          records.map((o) => (
            <article key={o.id} className="py-7 transition-colors hover:bg-surface-50/50 px-2 rounded-lg">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-navy-900">{o.title}</h2>
                  <p className="mt-1 text-xs text-surface-500 font-mono">
                    {o.locationCity}, {o.locationState} {o.isRemote && "· Remote"}
                  </p>
                </div>
                <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
                  {o.type}
                </span>
              </div>

              <p className="mt-3 text-sm leading-7 text-surface-700 max-w-3xl">{o.description}</p>

              <div className="mt-4 flex flex-wrap gap-2 text-2xs">
                {o.requiredSkills.map((skill, idx) => (
                  <span key={idx} className="rounded bg-surface-100 px-2 py-0.5 text-surface-600 font-medium">
                    {skill}
                  </span>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-surface-100 text-xs">
                <details className="text-xs text-surface-600">
                  <summary className="cursor-pointer font-semibold text-teal-700 hover:text-teal-800">
                    Provenance &amp; Compensation details ▾
                  </summary>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2 rounded-lg bg-surface-50 p-4 border border-surface-200/80 text-2xs">
                    <div>
                      <dt className="font-bold text-surface-400">Compensation / Stipend</dt>
                      <dd className="font-semibold text-navy-900">{o.compensation}</dd>
                    </div>
                    <div>
                      <dt className="font-bold text-surface-400">Source Name</dt>
                      <dd className="text-surface-700">{o.provenance.sourceName}</dd>
                    </div>
                    <div>
                      <dt className="font-bold text-surface-400">Date Logged</dt>
                      <dd className="font-mono text-surface-600">{o.provenance.dateFound}</dd>
                    </div>
                    <div>
                      <dt className="font-bold text-surface-400">Application Deadline</dt>
                      <dd className="font-mono text-surface-600">{o.deadline}</dd>
                    </div>
                  </dl>
                </details>

                <div className="flex items-center gap-4">
                  <Link
                    href={`/providers?q=${encodeURIComponent(o.title)}`}
                    className="font-semibold text-teal-700 hover:text-teal-800"
                  >
                    Find Masters on TrustLink →
                  </Link>
                </div>
              </div>
            </article>
          ))
        ) : (
          <div className="py-12 text-center">
            <p className="text-base font-semibold text-navy-900">No opportunities match these filters</p>
            <p className="mt-1 text-xs text-surface-500">Try broadening your search query or selecting &quot;All Types&quot;.</p>
          </div>
        )}
      </div>

      {/* The Apprenticeship Bridge */}
      <ApprenticeshipBridge />
    </div>
  );
}
