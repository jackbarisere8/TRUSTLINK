import { CheckCircle2, Printer, ShieldCheck } from "lucide-react";
import { dateLabel } from "@/lib/format";

interface AcceptanceSealProps {
  publicId: string;
  acceptedAt?: string;
  clientName?: string;
  price: string;
  currency: string;
  deadline: string;
  providerName: string;
}

export function AcceptanceSeal({
  publicId,
  acceptedAt,
  clientName,
  price,
  currency,
  deadline,
  providerName,
}: AcceptanceSealProps) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#D5E3E1] bg-[#F4F9F8] p-6 sm:p-7 text-[#12181F] shadow-xs">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Receipt details */}
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#0B5F59]/30 bg-white px-3 py-1 text-xs font-semibold text-[#0B5F59] shadow-2xs">
            <CheckCircle2 className="size-3.5 text-[#0B5F59]" />
            <span>Agreement Accepted</span>
          </div>

          <h3 className="text-xl font-bold tracking-tight text-[#12181F] sm:text-2xl">
            Terms confirmed &amp; locked
          </h3>

          <p className="max-w-xl text-sm leading-relaxed text-[#4A5560]">
            {clientName ? (
              <>
                Accepted by <strong>{clientName}</strong> on{" "}
                <time className="font-mono font-medium text-[#12181F]">
                  {acceptedAt ? dateLabel(acceptedAt) : "record"}
                </time>
                .
              </>
            ) : (
              <>
                Agreement accepted on{" "}
                <time className="font-mono font-medium text-[#12181F]">
                  {acceptedAt ? dateLabel(acceptedAt) : "record"}
                </time>
                .
              </>
            )}{" "}
            {providerName} has the next step to begin work. Return to this private link to review
            submitted deliverables.
          </p>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-[#5F6B76]">
            <span>
              Record ID: <code className="font-mono font-semibold text-[#12181F]">{publicId}</code>
            </span>
            <span>·</span>
            <span>Non-custodial milestone record</span>
          </div>
        </div>

        {/* Right: The Acceptance Seal stamp (subtle -2deg rotation, editorial teal ink) */}
        <div className="flex shrink-0 items-center justify-center sm:pr-2">
          <div
            className="group relative flex size-28 select-none flex-col items-center justify-center rounded-full border-2 border-dashed border-[#0B5F59]/70 bg-white p-2 text-center text-[#0B5F59] shadow-sm transition-transform duration-300 hover:rotate-0"
            style={{ transform: "rotate(-3deg)" }}
            aria-label="Verified Acceptance Seal"
          >
            <div className="absolute inset-1 rounded-full border border-[#0B5F59]/30 pointer-events-none" />
            <ShieldCheck className="size-5 stroke-[2] text-[#0B5F59]" />
            <span className="mt-1 font-mono text-[9px] font-bold uppercase tracking-widest text-[#0B5F59]">
              Accepted
            </span>
            <span className="font-mono text-[8px] tracking-tight text-[#0B5F59]/80">
              {acceptedAt ? dateLabel(acceptedAt) : "TRUSTLINK"}
            </span>
            <span className="mt-0.5 font-mono text-[7px] text-[#0B5F59]/60 truncate max-w-[80px]">
              {publicId}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

