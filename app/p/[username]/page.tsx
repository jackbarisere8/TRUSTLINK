import Link from "next/link";
import { notFound } from "next/navigation";
import { Navbar } from "@/components/navigation/navbar";
import { Footer } from "@/components/navigation/footer";
import { getProviderReputation } from "@/lib/reputation";
import { dateLabel } from "@/lib/format";
import { TRUST_DISCLOSURES } from "@/lib/trust/disclosures";
import { exampleRecord } from "@/lib/examples";
import { BookingRequestForm } from "@/components/provider/booking-request-form";
import { getCurrentUser } from "@/lib/auth";
import { getPublicProviderMarketplace } from "@/lib/db/provider-marketplace";
import type { PublicMarketplaceService } from "@/lib/domain/provider-marketplace";
import { ReportButton } from "@/components/reviews/report-modal";
import { ProviderResponseForm } from "@/components/reviews/provider-response-form";

import { JsonLd } from "@/components/seo/json-ld";
import { generateProviderProfileMetadata } from "@/lib/reputation/metadata";

export const dynamic = "force-dynamic";

export const generateMetadata = generateProviderProfileMetadata;

function excerpt(value: string) {
  const plain = value.replace(/\s+/g, " ").trim();
  return plain.length > 220 ? plain.slice(0, 220).trimEnd() + "…" : plain;
}
function marketplacePrice(service: PublicMarketplaceService) {
  if (service.pricingModel === "QUOTE_REQUIRED") return "Quote required";
  const amount = service.priceMin ? `₦${Number(service.priceMin).toLocaleString("en-NG")}` : "Price discussed with provider";
  if (service.pricingModel === "STARTING_AT") return `From ${amount}`;
  if (service.pricingModel === "HOURLY") return `${amount} / hour`;
  if (service.pricingModel === "DAILY") return `${amount} / day`;
  return amount;
}

function publicAreas(service: PublicMarketplaceService) {
  const areas = service.serviceAreas.filter(area => !area.remoteService).map(area => area.lgaName ? `${area.lgaName}, ${area.stateName}` : area.stateName).filter(Boolean);
  if (service.supportsRemote) areas.unshift("Remote");
  return [...new Set(areas)].join(" · ");
}

export default async function Page({ params, searchParams }: { params: Promise<{ username: string }>; searchParams: Promise<{ service?: string; booking?: string }> }) {
  const { username } = await params;
  const query = await searchParams;
  const example = username === "amaka";
  const data = example ? null : await getProviderReputation(username);
  if (!example && !data) notFound();
  if (!example && (!data!.providerProfile || !["NOT_LISTED", "PUBLISHED"].includes(data!.providerProfile.marketplaceStatus) || data!.providerProfile.moderationStatus === "SUSPENDED" || data!.providerProfile.moderationStatus === "REJECTED")) notFound();
  const marketplaceVisible = !example && data!.providerProfile?.marketplaceStatus === "PUBLISHED" && data!.providerProfile?.moderationStatus === "APPROVED";
  const [marketplace, currentUser] = await Promise.all([
    marketplaceVisible ? getPublicProviderMarketplace(username) : Promise.resolve({ services: [], states: [] }),
    getCurrentUser(),
  ]);

  const name = example ? "Amaka Okafor" : data!.profile.displayName;
  const savedHeadline = data?.providerProfile?.headline || "";
  const headline = example ? exampleRecord.provider.headline : savedHeadline === "Independent professional" ? "" : savedHeadline;
  const bio = example ? "" : data?.providerProfile?.bio || "";
  const savedServiceArea = data?.providerProfile?.serviceArea || "";
  const serviceArea = example || savedServiceArea === "Not provided" ? "" : savedServiceArea;
  const location = example ? "Lagos, Nigeria" : [data?.profile.city, data?.profile.country].filter(Boolean).join(", ");
  const jobs = example ? [{
    publicId: "sample-website-project",
    title: exampleRecord.service,
    category: "Web design",
    scope: exampleRecord.scope,
    completedAt: "2026-09-18",
    rating: undefined,
    comment: undefined,
  }] : data!.jobs;
  const services = example ? [exampleRecord.service] : data!.completedServices;
  const completedCount = example ? 1 : data!.completedJobsCount;
  const onTimeJobsCount = example ? 0 : data!.onTimeJobsCount;
  const onTimeRate = example ? "" : data!.onTimeRate;
  const averageRating = example ? "" : (data?.averageRating || "—");
  const reviewCount = example ? 0 : (data?.reviewCount ?? 0);
  const repeatClientCount = example ? "" : (data?.repeatClientCount ?? "—");
  const reviewsList = example ? [] : (data?.reviews ?? []);
  const isCurrentProvider = Boolean(currentUser && data && currentUser.userId === data.profile.userId);
  const feedback = reviewsList.length > 0 ? [] : jobs.filter(job => job.rating || job.comment);
  const recordHref = (publicId: string) => example ? "/#preview" : "/j/" + publicId;

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://trustlink.ng";
  const jsonLdData: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name,
    url: `${baseUrl}/p/${encodeURIComponent(username)}`,
    ...(headline ? { headline } : {}),
    ...(bio ? { description: bio } : {}),
    ...(location ? {
      address: {
        "@type": "PostalAddress",
        addressLocality: location,
        addressCountry: "NG",
      },
    } : {}),
    ...(reviewCount > 0 && averageRating !== "—" ? {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: averageRating,
        reviewCount,
        bestRating: "5",
        worstRating: "1",
      },
    } : {}),
    ...(example ? { disambiguatingDescription: "Illustrative example profile. Not a live provider, rating, or transaction record." } : {}),
    ...(marketplace.services.length > 0 ? {
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: `${name}’s Services`,
        itemListElement: marketplace.services.map(s => ({
          "@type": "Offer",
          itemOffered: {
            "@type": "Service",
            name: s.publicTitle,
            description: s.description,
          },
          priceCurrency: "NGN",
        })),
      },
    } : {}),
  };

  return <><Navbar/><JsonLd data={jsonLdData}/><main id="main-content" className="shell max-w-4xl pb-20 pt-10 sm:pt-16">
    {example && <p className="notice mb-8">{TRUST_DISCLOSURES.syntheticProfile}</p>}
    <header className="border-b border-[#dbe2e3] pb-9">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Trust Profile / Evidence from records</p>
          <h1 className="page-heading mt-4 text-[2.8rem] sm:text-[4rem]">{name}</h1>
          {location && <p className="mt-4 text-sm text-surface-600">{location}</p>}
        </div>
        {!example && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Link
              href={`/p/${encodeURIComponent(username)}/passport`}
              className="rounded border border-teal-700 px-3 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50"
            >
              Open Skill Passport
            </Link>
            <ReportButton
              targetType="PROVIDER_PROFILE"
              targetId={username}
              label="Report profile"
              className="text-xs text-surface-500 hover:text-navy-900 border border-surface-200 rounded px-2.5 py-1.5 transition-colors"
            />
          </div>
        )}
      </div>
      <p className="mt-4 max-w-2xl text-xs leading-6 text-surface-600">Provider details are self-provided. Transaction history does not independently verify identity.</p>

      {/* Trust Highlights Metric Bar */}
      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-surface-200 bg-surface-50 p-4">
          <p className="text-xs font-medium text-surface-500 uppercase tracking-wide">Client Rating</p>
          <p className="mt-1 text-xl font-bold text-navy-900">
            {reviewCount > 0 ? `★ ${averageRating}` : "No reviews"}
          </p>
          <p className="mt-0.5 text-xs text-surface-600">
            {reviewCount > 0 ? `${reviewCount} recorded ${reviewCount === 1 ? "review" : "reviews"}` : "0 reviews yet"}
          </p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-surface-50 p-4">
          <p className="text-xs font-medium text-surface-500 uppercase tracking-wide">Transactions</p>
          <p className="mt-1 text-xl font-bold text-navy-900">
            {completedCount > 0 ? `${completedCount} completed` : "New provider"}
          </p>
          <p className="mt-0.5 text-xs text-surface-600">
            {completedCount > 0 ? "Completed records" : "0 completed records"}
          </p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-surface-50 p-4">
          <p className="text-xs font-medium text-surface-500 uppercase tracking-wide">Repeat Clients</p>
          <p className="mt-1 text-xl font-bold text-navy-900">
            {repeatClientCount !== "—" && Number(repeatClientCount) > 0 ? repeatClientCount : "None yet"}
          </p>
          <p className="mt-0.5 text-xs text-surface-600">
            {repeatClientCount !== "—" && Number(repeatClientCount) > 0
              ? `${Number(repeatClientCount) === 1 ? "client" : "clients"} returned`
              : "No repeat clients yet"}
          </p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-surface-50 p-4">
          <p className="text-xs font-medium text-surface-500 uppercase tracking-wide">Delivery Timing</p>
          <p className="mt-1 text-xl font-bold text-navy-900">
            {onTimeJobsCount > 0 ? onTimeRate : "—"}
          </p>
          <p className="mt-0.5 text-xs text-surface-600">
            {onTimeJobsCount > 0 ? `${onTimeJobsCount} timed ${onTimeJobsCount === 1 ? "record" : "records"}` : "No deadline records"}
          </p>
        </div>
      </div>
    </header>

    <section className="border-b border-[#dbe2e3] py-9" aria-labelledby="how-they-work-heading">
      <h2 id="how-they-work-heading" className="text-xl font-semibold">How they work</h2>
      {bio ? <><p className="field-label mt-5">Provider-written description</p><p className="max-w-2xl whitespace-pre-line text-sm leading-7">{bio}</p></> : <p className="mt-4 text-sm text-surface-600">No work approach has been added.</p>}
    </section>

    <section className="border-b border-[#dbe2e3] py-9" aria-labelledby="what-they-do-heading">
      <h2 id="what-they-do-heading" className="text-xl font-semibold">What they do</h2>
      {headline ? <p className="mt-4 max-w-2xl text-sm leading-7">{headline}</p> : <p className="mt-4 text-sm text-surface-600">No service description has been added.</p>}
      {serviceArea && <p className="mt-3 text-sm text-surface-600">Service area: {serviceArea}</p>}
      {services.length > 0 && <div className="mt-6"><h3 className="field-label">Services in completed records</h3><ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">{services.map(service => <li key={service} className="border-b border-[#b6c6c9] pb-1">{service}</li>)}</ul></div>}
    </section>

    {marketplace.services.length > 0 && <section className="border-b border-[#dbe2e3] py-9" aria-labelledby="services-offered-heading">
      <p className="eyebrow">Published offerings</p>
      <h2 id="services-offered-heading" className="mt-3 text-xl font-semibold">Services you can request</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{marketplace.services.map(service => <article key={service.serviceId} className="rounded border border-surface-200 bg-white p-5">
        <p className="text-xs font-semibold text-teal-800">{service.categoryName}</p>
        <h3 className="mt-2 text-lg font-semibold">{service.publicTitle}</h3>
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-surface-700">{service.description}</p>
        <dl className="mt-4 space-y-2 text-xs text-surface-600"><div><dt className="inline font-semibold text-navy-900">Price: </dt><dd className="inline">{marketplacePrice(service)}</dd></div><div><dt className="inline font-semibold text-navy-900">Delivery: </dt><dd className="inline">{[service.supportsRemote && "Remote", service.supportsOnsite && "In person"].filter(Boolean).join(" and ")}</dd></div><div><dt className="inline font-semibold text-navy-900">Service area: </dt><dd className="inline">{publicAreas(service) || "Ask the provider"}</dd></div></dl>
        <Link className="quiet-link mt-5 inline-block text-sm font-semibold" href={`/p/${encodeURIComponent(username)}?service=${service.serviceId}#booking-request`}>Request this service →</Link>
      </article>)}</div>
      <p className="mt-5 text-xs leading-5 text-surface-600">Published request hours are shown inside the booking form in Africa/Lagos time. A requested time remains unconfirmed until final terms are accepted.</p>
    </section>}

    <section className="border-b border-[#dbe2e3] py-9" aria-labelledby="completed-transactions-heading">
      <h2 id="completed-transactions-heading" className="text-xl font-semibold">Completed transactions</h2>
      {completedCount ? (
        <p className="mt-4 text-sm leading-7">
          <strong className="font-semibold">{completedCount} completed {completedCount === 1 ? "record" : "records"}</strong> in this Trust Profile. Open a record below to see its public terms and history.
        </p>
      ) : (
        <div className="mt-4 rounded-xl border border-surface-200 bg-surface-50/70 p-6 sm:p-8">
          <h3 className="font-semibold text-navy-900">New provider on TrustLink</h3>
          <p className="mt-2 text-sm text-surface-600 max-w-2xl leading-relaxed">
            No completed transactions recorded yet. {name} is newly active on TrustLink. Public ratings, client reviews, delivery consistency, and repeat-client metrics are earned through completed transactions recorded on TrustLink. TrustLink does not independently verify work quality or completion.
          </p>
          <p className="mt-3 text-xs text-surface-500">
            No default five-star rating or fake success claims. Every trust metric is strictly traceable to completed records.
          </p>
        </div>
      )}
    </section>

    {completedCount > 0 && <>
      <section className="border-b border-[#dbe2e3] py-9" aria-labelledby="delivery-consistency-heading">
        <h2 id="delivery-consistency-heading" className="text-xl font-semibold">Delivery consistency</h2>
        {onTimeJobsCount > 0 ? (
          <p className="mt-4 max-w-2xl text-sm leading-7">
            <strong className="font-semibold">{onTimeRate} on-time</strong> across {onTimeJobsCount} completed {onTimeJobsCount === 1 ? "record" : "records"} with a recorded delivery and deadline.
          </p>
        ) : (
          <p className="mt-4 text-sm leading-7 text-surface-600">
            No completed delivery with an agreed deadline is available to assess timing.
          </p>
        )}
      </section>

      <section className="border-b border-[#dbe2e3] py-9" aria-labelledby="client-feedback-heading">
        <div className="flex items-center justify-between">
          <h2 id="client-feedback-heading" className="text-xl font-semibold">Client feedback</h2>
          {reviewCount > 0 && (
            <span className="text-xs font-medium text-surface-600">
              ★ {averageRating} average ({reviewCount} {reviewCount === 1 ? "review" : "reviews"})
            </span>
          )}
        </div>

        {reviewsList.length > 0 ? (
          <ul className="mt-5 divide-y divide-[#dbe2e3] border-y border-[#dbe2e3]">
            {reviewsList.map(review => (
              <li key={review.reviewId} className="py-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-surface-800">Client rating: {review.rating} / 5</span>
                    <span className="text-xs text-surface-400">·</span>
                    <Link href={recordHref(review.jobPublicId)} className="quiet-link text-sm font-semibold">
                      {review.service}
                    </Link>
                  </div>
                  <div className="flex items-center gap-3">
                    <time className="text-xs text-surface-500" dateTime={review.submittedAt}>
                      {dateLabel(review.submittedAt)}
                    </time>
                    <ReportButton
                      targetType="REVIEW"
                      targetId={review.reviewId}
                      label="Report review"
                      className="text-[11px] text-surface-400 hover:text-navy-900 underline"
                    />
                  </div>
                </div>

                {review.comment && (
                  <blockquote className="max-w-2xl text-sm leading-7 text-surface-800">
                    “{review.comment}”
                  </blockquote>
                )}

                <ProviderResponseForm
                  reviewId={review.reviewId}
                  existingResponse={review.providerResponse}
                  existingRespondedAt={review.providerRespondedAt}
                  isProvider={isCurrentProvider}
                />
              </li>
            ))}
          </ul>
        ) : feedback.length > 0 ? (
          <ul className="mt-5 divide-y divide-[#dbe2e3] border-y border-[#dbe2e3]">
            {feedback.map(job => (
              <li key={job.publicId} className="py-5">
                <p className="text-sm font-semibold">
                  <Link href={recordHref(job.publicId)} className="quiet-link">{job.title}</Link>
                </p>
                {job.rating && <p className="mt-2 text-xs text-surface-600">Client rating: {job.rating} / 5</p>}
                {job.comment && <blockquote className="mt-3 max-w-2xl text-sm leading-7">“{job.comment}”</blockquote>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-surface-600">
            No client feedback has been recorded for these completed transactions.
          </p>
        )}
      </section>

      <section className="border-b border-[#dbe2e3] py-9" aria-labelledby="selected-work-heading">
        <h2 id="selected-work-heading" className="text-xl font-semibold">Selected work</h2>
        <p className="mt-3 text-sm text-surface-600">Recent work from completed transaction records.</p>
        <div className="mt-5 divide-y divide-[#dbe2e3] border-y border-[#dbe2e3]">{jobs.slice(0, 2).map(job => <article key={job.publicId} className="py-6">
          <h3 className="text-lg font-semibold">{job.title}</h3>
          <p className="mt-2 text-xs text-surface-600">{job.category} · Completed <time className="record-time" dateTime={job.completedAt}>{dateLabel(job.completedAt)}</time></p>
          <p className="mt-4 max-w-2xl text-sm leading-7">{excerpt(job.scope)}</p>
          <Link href={recordHref(job.publicId)} className="quiet-link mt-4 inline-block py-1 text-sm font-semibold">{example ? "View illustrative agreement" : "Read transaction record"} →</Link>
        </article>)}</div>
      </section>

      <section className="py-9" aria-labelledby="transaction-history-heading">
        <h2 id="transaction-history-heading" className="text-xl font-semibold">Transaction history</h2>
        <p className="mt-3 text-sm text-surface-600">Completed records, ordered by completion date.</p>
        <ol className="mt-5 divide-y divide-[#dbe2e3] border-y border-[#dbe2e3]">{jobs.map(job => <li key={job.publicId} className="py-5">
          <p className="field-label">TrustLink / {example ? "Illustrative completed record" : "Completed transaction record"}</p>
          <h3 className="mt-2 text-base font-semibold"><Link href={recordHref(job.publicId)} className="quiet-link">{job.title}</Link></h3>
          <p className="mt-2 text-sm text-surface-600">{job.category} · Completed <time className="record-time" dateTime={job.completedAt}>{dateLabel(job.completedAt)}</time></p>
        </li>)}</ol>
      </section>
    </>}

    {!example && <p className="mt-5 max-w-3xl text-xs leading-6 text-surface-600">Completion counts and service names come from completed records. Delivery timing compares the final submitted delivery with the agreed deadline. Client feedback is submitted after completion. Agreed prices and payment totals are excluded from this profile.</p>}

    {marketplace.services.length > 0 && <BookingRequestForm
      username={username}
      providerId={data!.profile.userId}
      providerName={name}
      services={marketplace.services}
      states={marketplace.states}
      signedIn={Boolean(currentUser)}
      currentUserId={currentUser?.userId}
      initialServiceId={query.service}
      resumeRequested={query.booking === "resume"}
    />}
  </main><Footer/></>;
}
