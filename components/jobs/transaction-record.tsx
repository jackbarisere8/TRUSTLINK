import Link from "next/link";
import type { PublicJobProjection } from "@/lib/db/types";
import { StatusPill } from "@/components/ui/status-pill";
import { dateLabel, money } from "@/lib/format";
import { Calendar, RefreshCcw, ShieldAlert, FileText, CheckCircle2 } from "lucide-react";

type TransactionRecordData =
  | PublicJobProjection
  | (Omit<PublicJobProjection, "publicId"> & { publicId?: never });

export function TransactionRecord({
  record,
  compact = false,
  example = false,
  preview = false,
  publicAgreement = false,
  children,
  headingLevel = 1,
}: {
  record: TransactionRecordData;
  compact?: boolean;
  example?: boolean;
  preview?: boolean;
  publicAgreement?: boolean;
  children?: React.ReactNode;
  headingLevel?: 1 | 2;
}) {
  const Heading = compact || headingLevel === 2 ? "h2" : "h1";
  const revisionsText = `${record.revisionsIncluded} included ${
    record.revisionsIncluded === 1 ? "round" : "rounds"
  }`;

  if (publicAgreement) {
    return (
      <article className="transaction-record public-agreement rounded-2xl border border-[#E6E0D6] bg-white text-[#12181F] shadow-xs">
        <div className="px-6 py-8 sm:px-10 sm:py-10">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-[#E6E0D6] pb-5 text-xs font-medium text-[#5F6B76]">
            <span>TrustLink / Agreement record</span>
            <span>
              Record ID <code className="record-id font-mono font-semibold text-[#12181F]">{record.publicId}</code>
            </span>
          </div>

          {/* Provider presence */}
          <div className="border-b border-[#E6E0D6] py-6">
            <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Provider</p>
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              <Link
                href={"/p/" + record.provider.username}
                className="font-semibold text-[#12181F] underline decoration-[#c2d1d3] underline-offset-4 hover:decoration-[#0B5F59]"
              >
                {record.provider.displayName}
              </Link>
              {(record.provider.headline || record.providerLocation) && (
                <span className="text-xs text-[#5F6B76]">
                  {[record.provider.headline, record.providerLocation].filter(Boolean).join(" · ")}
                </span>
              )}
            </div>
          </div>

          {/* Service Title */}
          <div className="border-b border-[#E6E0D6] py-7 sm:py-8">
            <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Service</p>
            <h1 className="page-heading mt-2 text-[2.1rem] sm:text-[2.6rem] font-bold tracking-tight text-[#12181F]">
              {record.service}
            </h1>
          </div>

          {/* Current Status */}
          <div className="border-b border-[#E6E0D6] py-5">
            <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Current status</p>
            <div className="mt-1.5">
              <StatusPill status={record.status} showDot={false} className="text-sm font-semibold" />
            </div>
          </div>

          {/* Section: Agreed Scope */}
          <section className="border-b border-[#E6E0D6] py-7">
            <div className="flex items-center gap-2">
              <FileText className="size-4 text-[#0B5F59]" />
              <h2 className="text-base font-semibold text-[#12181F]">Agreed scope</h2>
            </div>
            <p className="mt-3.5 max-w-prose whitespace-pre-line text-sm leading-relaxed text-[#4A5560]">
              {record.scope}
            </p>
          </section>

          {/* Section: Fee & Deadline */}
          <dl className="grid gap-6 border-b border-[#E6E0D6] py-7 sm:grid-cols-2">
            <div>
              <dt className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Agreed fee</dt>
              <dd className="mt-1 text-2xl font-bold tracking-tight text-[#12181F] tabular-nums">
                {money(record.price, record.currency)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Deadline</dt>
              <dd className="mt-1 text-sm font-semibold text-[#12181F]">
                <time className="record-time" dateTime={record.deadline}>
                  {dateLabel(record.deadline)}
                </time>
              </dd>
            </div>
          </dl>

          {/* Section: Deliverables */}
          <section className="border-b border-[#E6E0D6] py-7">
            <h2 className="text-base font-semibold text-[#12181F]">Deliverables</h2>
            <ol className="mt-3 divide-y divide-[#F0EBE3]">
              {record.deliverables.map((deliverable, index) => (
                <li key={index} className="grid grid-cols-[2rem_1fr] gap-2 py-3 text-sm leading-relaxed text-[#4A5560]">
                  <span className="pt-0.5 font-mono text-xs text-[#7A8692]">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{deliverable}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Section: Revisions */}
          <section className="border-b border-[#E6E0D6] py-7">
            <h2 className="text-base font-semibold text-[#12181F]">Revision terms</h2>
            <p className="mt-2.5 text-sm text-[#4A5560]">
              <span className="font-semibold text-[#12181F]">{revisionsText}</span>
              <span className="ml-2 text-[#7A8692]">· {record.revisionsUsed} used</span>
            </p>
          </section>

          {/* Section: Cancellation terms */}
          <section className="border-b border-[#E6E0D6] py-7">
            <h2 className="text-base font-semibold text-[#12181F]">Cancellation terms</h2>
            <p className="mt-2.5 max-w-prose whitespace-pre-line text-sm leading-relaxed text-[#4A5560]">
              {record.cancellationTerms}
            </p>
          </section>

          {/* Single Consolidated Payment Disclosure */}
          <div className="pt-6 pb-2">
            <p className="text-xs leading-relaxed text-[#7A8692]">
              Payments happen directly between the parties. A recorded payment is a provider declaration, not independent verification by TrustLink.
            </p>
          </div>

          {children}
        </div>
      </article>
    );
  }

  return (
    <article className="transaction-record overflow-hidden rounded-2xl border border-[#E6E0D6] bg-white text-[#12181F] shadow-xs">
      <div className="h-1 bg-[#0B5F59]" aria-hidden="true" />
      <div className={compact ? "px-6 py-6 sm:px-8 sm:py-7" : "px-6 py-8 sm:px-10 sm:py-10"}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E0D6] pb-5 text-xs font-medium text-[#5F6B76]">
          <span>
            TrustLink / {preview ? "Agreement preview" : example ? "Example transaction" : "Transaction record"}
          </span>
          <span>
            {preview ? (
              "Public ID assigned after publication"
            ) : example ? (
              "Illustrative record"
            ) : (
              <>
                Record ID <code className="record-id font-mono text-[#12181F]">{record.publicId}</code>
              </>
            )}
          </span>
        </div>

        <div className="pt-7 pb-6">
          <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Service</p>
          <Heading
            className={
              compact
                ? "text-[1.65rem] sm:text-[1.9rem] font-semibold tracking-tight leading-tight mt-1 text-[#12181F]"
                : "page-heading text-[2.1rem] sm:text-[2.6rem] mt-2 font-bold tracking-tight text-[#12181F]"
            }
          >
            {record.service}
          </Heading>
        </div>

        <div className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end border-b border-[#E6E0D6] pb-6">
          <div>
            <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Provider</p>
            <Link
              href={example ? "/p/amaka" : "/p/" + record.provider.username}
              className="font-semibold text-[#12181F] underline decoration-[#c2d1d3] underline-offset-4 hover:decoration-[#0B5F59]"
            >
              {record.provider.displayName}
            </Link>
            {!compact && (
              <p className="mt-1 text-xs text-[#5F6B76]">
                {record.provider.headline} · {record.providerLocation}
              </p>
            )}
          </div>
          <div className="sm:text-right">
            <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Current status</p>
            <div className="mt-1">
              <StatusPill status={record.status} />
            </div>
          </div>
        </div>

        <section className="py-6">
          <h2 className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Agreed scope</h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#4A5560] max-w-prose">
            {record.scope}
          </p>
        </section>

        {!compact && (
          <section className="pb-6">
            <h2 className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Deliverables</h2>
            <ol className="mt-2 divide-y divide-[#F0EBE3]">
              {record.deliverables.map((deliverable, index) => (
                <li key={index} className="grid grid-cols-[2rem_1fr] gap-2 py-3 text-sm leading-relaxed text-[#4A5560]">
                  <span className="font-mono text-xs text-[#7A8692] pt-0.5">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{deliverable}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-6 border-y border-[#E6E0D6] py-6">
          <div>
            <dt className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Agreed fee</dt>
            <dd className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-[#12181F] tabular-nums">
              {money(record.price, record.currency)}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Deadline</dt>
            <dd className="mt-1 text-sm font-semibold text-[#12181F]">
              <time className="record-time" dateTime={record.deadline}>
                {dateLabel(record.deadline)}
              </time>
            </dd>
          </div>
          <div>
            <dt className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Revisions</dt>
            <dd className="mt-1 text-sm font-semibold text-[#12181F]">
              {revisionsText}
              {!compact && (
                <span className="block text-xs font-normal text-[#7A8692] mt-0.5">
                  {record.revisionsUsed} used
                </span>
              )}
            </dd>
          </div>
        </dl>

        {compact && example && (
          <div className="grid gap-5 border-b border-[#E6E0D6] py-5 sm:grid-cols-2">
            <div>
              <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Participants</p>
              <p className="mt-1 text-xs text-[#12181F]">Provider listed · Client acceptance pending</p>
            </div>
            <div>
              <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Activity / evidence</p>
              <p className="mt-1 text-xs text-[#7A8692]">No delivery submitted yet</p>
            </div>
          </div>
        )}

        {!compact && (
          <section className="pt-6">
            <h2 className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">Cancellation terms</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#4A5560] max-w-prose">
              {record.cancellationTerms}
            </p>
          </section>
        )}

        <p className="pt-6 text-xs leading-relaxed text-[#7A8692]">
          Payments happen directly between the parties. A recorded payment is a provider declaration, not independent verification by TrustLink.
        </p>

        {children}
      </div>
    </article>
  );
}
