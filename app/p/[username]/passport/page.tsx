import Link from "next/link";
import { notFound } from "next/navigation";
import { Navbar } from "@/components/navigation/navbar";
import { Footer } from "@/components/navigation/footer";
import { getProviderReputation } from "@/lib/reputation";
import { buildSkillPassport } from "@/lib/passport";
import { PassportActions } from "@/components/passport/passport-actions";
import { dateLabel } from "@/lib/format";
import { TRUST_DISCLOSURES } from "@/lib/trust/disclosures";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Skill Passport | TrustLink",
  description: "Self-declared service focus and recorded TrustLink transaction evidence. TrustLink does not independently verify identity, qualifications, courses, or certificates.",
  robots: { index: false, follow: true },
};

export default async function SkillPassportPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const data = await getProviderReputation(username);
  if (!data || !data.providerProfile) notFound();
  const provider = data.providerProfile;
  if (
    !["NOT_LISTED", "PUBLISHED"].includes(provider.marketplaceStatus) ||
    ["SUSPENDED", "REJECTED"].includes(provider.moderationStatus)
  ) {
    notFound();
  }

  const headline = provider.headline === "Independent professional" ? "" : provider.headline;
  const serviceArea = provider.serviceArea === "Not provided" ? "" : provider.serviceArea;
  const location = [data.profile.city, data.profile.country].filter(Boolean).join(", ");
  const passport = buildSkillPassport({
    username: data.profile.username,
    displayName: data.profile.displayName,
    headline,
    bio: provider.bio || "",
    location,
    serviceArea,
    completedTransactions: data.completedJobsCount,
    reviewCount: data.reviewCount,
    averageRating: data.averageRating ?? "",
    onTimeRecords: data.onTimeJobsCount,
    onTimeRate: data.onTimeRate ?? "",
    repeatClients: data.repeatClientCount ?? "",
    servicesCompleted: data.completedServices ?? [],
    records: data.jobs ?? [],
  });

  return (
    <>
      <div className="print:hidden"><Navbar /></div>
      <main id="main-content" className="shell max-w-4xl pb-20 pt-10 sm:pt-14 print:max-w-none print:pb-0 print:pt-0">
        <header className="border-b border-[#dbe2e3] pb-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <p className="eyebrow">Skill Passport / Self-declared focus + recorded evidence</p>
              <h1 className="interface-heading mt-3 text-[2.6rem] sm:text-[3.6rem]">{passport.subject.displayName}</h1>
              {headline && <p className="mt-3 max-w-2xl text-base text-surface-700">{headline}</p>}
              <p className="mt-2 text-sm text-surface-500">
                {location || "Location not provided"}
                {serviceArea ? ` · Service area: ${serviceArea}` : ""}
                {` · Generated ${dateLabel(passport.generatedAt)}`}
              </p>
            </div>
            <Link href={`/p/${encodeURIComponent(passport.subject.username)}`} className="print:hidden text-sm font-semibold text-teal-800 hover:text-teal-900">
              View Trust Profile &rarr;
            </Link>
          </div>
          <div className="mt-6">
            <PassportActions passport={passport} />
          </div>
        </header>

        <section className="border-b border-[#dbe2e3] py-8" aria-labelledby="self-declared-heading">
          <p className="field-label">Self-declared</p>
          <h2 id="self-declared-heading" className="mt-2 text-xl font-semibold text-navy-900">Service focus</h2>
          <p className="mt-3 max-w-2xl text-xs leading-5 text-surface-600">
            This section is written by the provider. It is not an identity check, qualification check, or endorsement by TrustLink.
          </p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="rounded-lg border border-surface-200 bg-surface-50/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-surface-500">Headline</p>
              <p className="mt-2 text-sm leading-6 text-surface-800">{headline || "No headline provided."}</p>
            </div>
            <div className="rounded-lg border border-surface-200 bg-surface-50/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-surface-500">Service area</p>
              <p className="mt-2 text-sm leading-6 text-surface-800">{serviceArea || "Not provided."}</p>
            </div>
          </div>
          {passport.subject.bio && (
            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-surface-500">Provider-written approach</p>
              <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-7 text-surface-700">{passport.subject.bio}</p>
            </div>
          )}
        </section>

        <section className="border-b border-[#dbe2e3] py-8" aria-labelledby="skills-heading">
          <p className="field-label">Recorded basis</p>
          <h2 id="skills-heading" className="mt-2 text-xl font-semibold text-navy-900">Skills evidenced by completed records</h2>
          <p className="mt-2 max-w-2xl text-xs leading-5 text-surface-600">
            Service names come from completed TrustLink transaction records. A completed record is not an independent assessment of competence.
          </p>
          {passport.skills.length > 0 ? (
            <ul className="mt-5 flex flex-wrap gap-2">
              {passport.skills.map(skill => (
                <li key={skill.name} className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-sm font-medium text-teal-900">
                  {skill.name}
                  <span className="ml-2 text-2xs font-semibold uppercase tracking-wide text-teal-700">Recorded</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-surface-600">No completed transaction service is recorded yet.</p>
          )}
        </section>

        <section className="border-b border-[#dbe2e3] py-8" aria-labelledby="evidence-heading">
          <p className="field-label">Recorded evidence</p>
          <h2 id="evidence-heading" className="mt-2 text-xl font-semibold text-navy-900">Transaction summary</h2>
          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-surface-200 bg-white p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-surface-500">Completed records</dt>
              <dd className="mt-1 text-2xl font-bold text-navy-900">{passport.recordedEvidence.completedTransactions}</dd>
            </div>
            <div className="rounded-lg border border-surface-200 bg-white p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-surface-500">Client reviews</dt>
              <dd className="mt-1 text-2xl font-bold text-navy-900">
                {passport.recordedEvidence.averageRating ? `★ ${passport.recordedEvidence.averageRating}` : "—"}
              </dd>
              <p className="mt-0.5 text-xs text-surface-500">{passport.recordedEvidence.reviews} recorded</p>
            </div>
            <div className="rounded-lg border border-surface-200 bg-white p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-surface-500">On-time records</dt>
              <dd className="mt-1 text-2xl font-bold text-navy-900">{passport.recordedEvidence.onTimeRate ?? "—"}</dd>
              <p className="mt-0.5 text-xs text-surface-500">{passport.recordedEvidence.onTimeRecords} timed records</p>
            </div>
            <div className="rounded-lg border border-surface-200 bg-white p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-surface-500">Repeat clients</dt>
              <dd className="mt-1 text-2xl font-bold text-navy-900">{passport.recordedEvidence.repeatClients ?? "None yet"}</dd>
            </div>
            <div className="rounded-lg border border-surface-200 bg-white p-4 sm:col-span-2">
              <dt className="text-xs font-medium uppercase tracking-wide text-surface-500">Review provenance</dt>
              <dd className="mt-1 text-sm leading-6 text-surface-700">{TRUST_DISCLOSURES.reviews}</dd>
            </div>
          </dl>
        </section>

        <section className="border-b border-[#dbe2e3] py-8" aria-labelledby="records-heading">
          <p className="field-label">Traceable records</p>
          <h2 id="records-heading" className="mt-2 text-xl font-semibold text-navy-900">Completed transactions</h2>
          {passport.records.length > 0 ? (
            <ul className="mt-5 divide-y divide-[#dbe2e3] border-y border-[#dbe2e3]">
              {passport.records.map(record => (
                <li key={record.publicId} className="py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base font-semibold text-surface-900">
                      <Link href={`/j/${record.publicId}`} className="quiet-link">{record.title}</Link>
                    </h3>
                    {record.completedAt && (
                      <time className="text-xs text-surface-500" dateTime={record.completedAt}>{dateLabel(record.completedAt)}</time>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-surface-500">{record.category || "Service category not recorded"} · Completed record</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-surface-600">No completed transaction records yet.</p>
          )}
        </section>

        <section className="border-b border-[#dbe2e3] py-8" aria-labelledby="not-recorded-heading">
          <p className="field-label">Boundary</p>
          <h2 id="not-recorded-heading" className="mt-2 text-xl font-semibold text-navy-900">What this passport does not contain</h2>
          <ul className="mt-4 grid gap-2 text-sm text-surface-700 sm:grid-cols-2">
            {passport.notRecorded.map(item => (
              <li key={item} className="rounded-lg border border-dashed border-surface-300 bg-surface-50/60 px-3 py-2">
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="py-8" aria-labelledby="passport-disclosure-heading">
          <h2 id="passport-disclosure-heading" className="text-base font-semibold text-navy-900">Disclosures</h2>
          <div className="mt-3 space-y-2">
            {passport.disclosures.map(disclosure => (
              <p key={disclosure} className="text-xs leading-6 text-surface-600">{disclosure}</p>
            ))}
          </div>
        </section>
      </main>
      <div className="print:hidden"><Footer /></div>
    </>
  );
}
