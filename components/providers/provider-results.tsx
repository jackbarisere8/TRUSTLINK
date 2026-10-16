import Link from "next/link";
import { CheckCircle2, MapPin, Star, ShieldCheck, ArrowRight } from "lucide-react";
import type { ProviderSearchPage, ProviderSearchResult } from "@/lib/domain/provider-search";

function money(value: string | undefined) {
  if (!value) return undefined;
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function price(result: ProviderSearchResult) {
  if (result.pricingModel === "QUOTE_REQUIRED") return "Quote required";
  const low = money(result.priceMin);
  const high = money(result.priceMax);
  if (result.pricingModel === "FIXED") return low || "Price on request";
  if (result.pricingModel === "HOURLY") return low ? `${low} / hour` : "Price on request";
  if (result.pricingModel === "DAILY") return low ? `${low} / day` : "Price on request";
  return low ? `From ${low}${high ? ` – ${high}` : ""}` : "Price on request";
}

function broadArea(result: ProviderSearchResult) {
  const physical = result.serviceAreas.filter((area) => !area.remoteService);
  const labels = physical
    .map((area) => area.lgaName || area.stateName || area.approximateOrigin)
    .filter(Boolean);
  if (labels.length) return [...new Set(labels)].slice(0, 2).join(" · ");
  return result.supportsRemote ? "Remote across Nigeria" : "Service area listed on profile";
}

export function ProviderCard({ result }: { result: ProviderSearchResult }) {
  const eligibleRating = result.reviewCount >= 3 && result.averageRating !== undefined;

  return (
    <article className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-surface-200/90 bg-white p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-teal-500/40 hover:shadow-card-lg">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200/70 bg-teal-50/80 px-2.5 py-0.5 text-2xs font-semibold text-teal-800">
              {result.categoryName} · {result.serviceName}
            </span>
            <h3 className="mt-2 text-lg font-bold text-navy-900 transition-colors group-hover:text-teal-700 line-clamp-1">
              {result.publicTitle}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-surface-600 truncate">
              {result.providerName}
            </p>
          </div>
          <div className="shrink-0 rounded-xl border border-teal-100 bg-teal-50/60 px-3 py-1.5 text-right">
            <p className="text-2xs font-semibold uppercase tracking-wider text-teal-700">Estimated Rate</p>
            <p className="text-sm font-bold text-navy-900">{price(result)}</p>
          </div>
        </div>

        <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-surface-600">
          {result.description}
        </p>
      </div>

      <div>
        <div className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-surface-100 py-3 text-xs text-surface-600">
          <span className="flex items-center gap-1.5">
            <MapPin className="size-3.5 text-surface-400" aria-hidden />
            {result.distanceKm !== undefined ? `${result.distanceKm.toFixed(1)} km · ` : ""}
            {broadArea(result)}
          </span>
          <span className="flex items-center gap-1.5">
            {result.supportsRemote && result.supportsOnsite
              ? "Remote or on-site"
              : result.supportsRemote
              ? "Remote"
              : "On-site"}
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-teal-600" aria-hidden />
            {result.completedTransactions ? `${result.completedTransactions} completed` : "New provider"}
          </span>
          {eligibleRating ? (
            <span className="flex items-center gap-1 font-semibold text-navy-900">
              <Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden />
              {result.averageRating?.toFixed(1)}{" "}
              <span className="font-normal text-surface-500">({result.reviewCount})</span>
            </span>
          ) : (
            <span className="text-surface-400">Rating after 3 reviews</span>
          )}
          {result.availableOnRequestedDate && (
            <span className="flex items-center gap-1 font-semibold text-emerald-700">
              <CheckCircle2 className="size-3.5" aria-hidden />
              Available
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="truncate text-xs text-surface-500" title={result.providerHeadline}>
            {result.providerHeadline || "Verified TrustLink Member"}
          </p>
          <Link
            href={`/p/${encodeURIComponent(result.providerUsername)}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-800 ring-1 ring-teal-200/70 transition-all hover:bg-teal-100 hover:ring-teal-300"
          >
            <span>View profile</span>
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </article>
  );
}

export function ProviderResults({ data }: { data: ProviderSearchPage }) {
  return (
    <div className="space-y-4" aria-live="polite">
      {data.items.map((result) => (
        <ProviderCard key={result.serviceId} result={result} />
      ))}
    </div>
  );
}
