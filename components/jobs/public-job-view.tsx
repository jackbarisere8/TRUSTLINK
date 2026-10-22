import Link from "next/link";
import { Logo } from "@/components/branding/logo";
import { TransactionRecord } from "./transaction-record";
import { PrivateAccessBanner } from "./private-access-banner";
import { LifecycleRail } from "./lifecycle-rail";
import { AcceptanceSeal } from "./acceptance-seal";
import { ActionRail } from "./action-rail";
import type { PublicJobProjection, JobStatus } from "@/lib/db/types";
import type { JobAggregate } from "@/lib/db/repository";
import type { TrustEventType } from "@/lib/trust-events";
import { dateLabel, money } from "@/lib/format";
import { ShieldCheck, Calendar, RefreshCcw } from "lucide-react";

interface EventItem {
  id: string;
  eventType: TrustEventType;
  occurredAt: string;
}

export type AccessContext = {
  aggregate: JobAggregate;
  actor: {
    type: "PROVIDER" | "CLIENT_PARTICIPANT" | "ADMIN";
    identifier?: string;
  };
};

interface PublicJobViewProps {
  record: PublicJobProjection;
  access?: AccessContext | null;
  events?: EventItem[];
  children?: React.ReactNode;
}

export function PublicJobView({ record, access, events = [], children }: PublicJobViewProps) {
  const isPrivate = Boolean(access);
  const actorType = access?.actor.type;
  const isClient = actorType === "CLIENT_PARTICIPANT";
  const isProvider = actorType === "PROVIDER";

  const clientTokenExpiresAt = access?.aggregate.job.clientTokenExpiresAt;
  const acceptedEvent = events.find((e) => e.eventType === "JOB_ACCEPTED");
  const acceptedAt = acceptedEvent?.occurredAt || access?.aggregate.job.updatedAt;
  const clientName = access?.aggregate.job.clientName;

  const isAcceptedOrLater = [
    "ACCEPTED",
    "PAYMENT_RECORDED",
    "IN_PROGRESS",
    "REVISION_REQUESTED",
    "DELIVERY_SUBMITTED",
    "APPROVED",
    "COMPLETED",
  ].includes(record.status);

  const canAccept = isClient && record.status === "SENT";

  // Provider initials for monogram avatar
  const providerInitials = record.provider.displayName
    .split(/\s+/)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const revisionsText =
    record.revisionsIncluded === 1
      ? "1 included revision"
      : `${record.revisionsIncluded} included revisions`;

  return (
    <div className="min-h-screen bg-[#F7F4EF] text-[#12181F]">
      {/* Top Header */}
      <header className="border-b border-[#E6E0D6] bg-white">
        <div className="shell flex h-[72px] items-center justify-between">
          <Logo variant="full" size="md" />
          <div className="flex items-center gap-5 text-xs text-[#5F6B76]">
            <Link href="/" className="hover:text-[#12181F] transition-colors">
              About TrustLink
            </Link>
            <Link href="/terms" className="hover:text-[#12181F] transition-colors">
              Terms
            </Link>
          </div>
        </div>
      </header>

      {/* Private / Public Access Banner */}
      <PrivateAccessBanner
        publicId={record.publicId}
        isPrivate={isPrivate}
        actorType={actorType}
        clientTokenExpiresAt={clientTokenExpiresAt}
        providerDisplayName={record.provider.displayName}
      />

      <main id="main-content" className="shell max-w-6xl py-8 sm:py-12">
        {/* Above-the-fold Decision Layer Hero Header */}
        <div className="mb-8 rounded-2xl border border-[#E6E0D6] bg-white p-6 sm:p-9 shadow-xs">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            {/* Left: Provider presence + Service identity */}
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                {/* Monogram avatar */}
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#0B5F59]/10 font-mono text-sm font-bold text-[#0B5F59] ring-1 ring-[#0B5F59]/20"
                  aria-hidden="true"
                >
                  {providerInitials}
                </div>

                <div>
                  <p className="text-xs text-[#5F6B76]">
                    {isClient ? (
                      <>
                        <strong className="text-[#12181F]">{record.provider.displayName}</strong> sent
                        you an agreement
                      </>
                    ) : isProvider ? (
                      <>
                        Agreement record by <strong className="text-[#12181F]">You</strong>
                      </>
                    ) : (
                      <>
                        Agreement prepared by{" "}
                        <strong className="text-[#12181F]">{record.provider.displayName}</strong>
                      </>
                    )}
                  </p>
                  <p className="font-mono text-2xs text-[#7A8692]">
                    Record ID: <code className="text-[#12181F]">{record.publicId}</code>
                  </p>
                </div>
              </div>

              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#12181F] sm:text-3xl lg:text-4xl">
                  {record.service}
                </h1>
                <p className="mt-2 max-w-2xl text-xs sm:text-sm leading-relaxed text-[#4A5560]">
                  {record.provider.displayName} prepared this agreement for review and milestone
                  tracking. All terms become immutable once accepted.
                </p>
              </div>

              {/* Key terms summary strip */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-[#5F6B76]">
                <div className="flex items-center gap-1.5 font-semibold text-[#12181F]">
                  <span>Fee:</span>
                  <span className="tabular-nums text-sm">{money(record.price, record.currency)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Calendar className="size-3.5 text-[#7A8692]" />
                  <span>Due {dateLabel(record.deadline)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <RefreshCcw className="size-3.5 text-[#7A8692]" />
                  <span>{revisionsText}</span>
                </div>
              </div>
            </div>

            {/* Right: Quick action CTA if awaiting acceptance */}
            {canAccept && (
              <div className="shrink-0 md:text-right">
                <a
                  href="#transaction-actions-region"
                  className="inline-flex items-center justify-center rounded-xl bg-[#0B5F59] px-6 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#084843]"
                >
                  Review &amp; accept terms →
                </a>
                <p className="mt-2 text-2xs text-[#7A8692]">
                  Private link · Only authorized parties can act
                </p>
              </div>
            )}
          </div>

          {/* Acceptance Seal when terms are locked */}
          {isAcceptedOrLater && (
            <div className="mt-6 border-t border-[#F0EBE3] pt-6">
              <AcceptanceSeal
                publicId={record.publicId}
                acceptedAt={acceptedAt}
                clientName={clientName}
                price={record.price}
                currency={record.currency}
                deadline={record.deadline}
                providerName={record.provider.displayName}
              />
            </div>
          )}

          {/* Lifecycle Progress Rail */}
          <div className="mt-6 border-t border-[#F0EBE3] pt-6">
            <LifecycleRail status={record.status} events={events} isClient={isClient} />
          </div>
        </div>

        {/* 7/4 Responsive Split Layout */}
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Main Document Column (8 of 12 columns) */}
          <div className="lg:col-span-8 space-y-8">
            <TransactionRecord record={record} publicAgreement>
              {children}
            </TransactionRecord>
          </div>

          {/* Sticky Summary / Action Rail (4 of 12 columns) */}
          <div className="lg:col-span-4">
            <ActionRail
              publicId={record.publicId}
              status={record.status}
              price={record.price}
              currency={record.currency}
              deadline={record.deadline}
              revisionsIncluded={record.revisionsIncluded}
              revisionsUsed={record.revisionsUsed}
              isClient={isClient}
              isProvider={isProvider}
              canAccept={canAccept}
              providerDisplayName={record.provider.displayName}
              serviceTitle={record.service}
            />
          </div>
        </div>

        {/* Footer info */}
        <footer className="mt-12 border-t border-[#E6E0D6] pt-8 text-center text-xs text-[#7A8692]">
          <p>
            TrustLink is a non-custodial milestone agreement and trust record ledger.{" "}
            <Link href="/privacy" className="underline hover:text-[#12181F]">
              Privacy
            </Link>
            {" · "}
            <Link href="/terms" className="underline hover:text-[#12181F]">
              Terms
            </Link>
          </p>
        </footer>
      </main>
    </div>
  );
}

