import { ArrowUpRight, ExternalLink, ShieldAlert } from "lucide-react";
import { OPPORTUNITY_SOURCES } from "@/lib/opportunities/sources";
import { OPPORTUNITY_TYPES } from "@/lib/opportunities";
import { TRUST_DISCLOSURES } from "@/lib/trust/disclosures";

export function OpportunitySources() {
  return (
    <section aria-labelledby="opportunity-sources-heading" className="rounded-2xl border border-teal-200 bg-teal-50/50 p-6 sm:p-7">
      <div className="flex items-start gap-4">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800 ring-1 ring-teal-200">
          <ExternalLink className="size-6" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-800">Source-linked</p>
          <h2 id="opportunity-sources-heading" className="mt-1 text-xl font-semibold text-navy-900">
            Where to find live opportunities
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-surface-700">{TRUST_DISCLOSURES.opportunitySources}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {OPPORTUNITY_SOURCES.map((source) => (
          <article key={source.id} className="flex flex-col rounded-xl border border-teal-200/80 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-navy-900">{source.name}</h3>
                <p className="mt-0.5 text-xs text-surface-500">{source.operator}</p>
              </div>
              <span className={`rounded-full border px-2.5 py-0.5 text-2xs font-semibold ${source.official ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-surface-200 bg-surface-50 text-surface-600"}`}>
                {source.official ? "Official portal" : "Private job board"}
              </span>
            </div>
            <p className="mt-3 flex-1 text-sm leading-6 text-surface-600">{source.description}</p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {source.covers.map((type) => (
                <span key={type} className="rounded-lg border border-surface-200 bg-surface-50 px-2 py-0.5 text-2xs font-medium text-surface-600">
                  {OPPORTUNITY_TYPES.find((item) => item.type === type)?.label ?? type}
                </span>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-surface-100 pt-3">
              <p className="text-2xs text-surface-500">Checked {source.checkedAt} · {source.access}</p>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer external"
                className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-teal-800 hover:text-teal-900"
              >
                Open source <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          </article>
        ))}
      </div>

      <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-teal-900">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" />
        <span>TrustLink does not accept applications, collect fees for these portals, or guarantee that a listing is still open. A source can change its listings without notice.</span>
      </p>
    </section>
  );
}
