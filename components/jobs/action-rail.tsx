"use client";

import { useState } from "react";
import { Printer, Share2, Check, ArrowRight, ShieldCheck, Clock, Calendar, RefreshCcw } from "lucide-react";
import type { JobStatus } from "@/lib/db/types";
import { money, dateLabel } from "@/lib/format";

interface ActionRailProps {
  publicId: string;
  status: JobStatus;
  price: string;
  currency: string;
  deadline: string;
  revisionsIncluded: number;
  revisionsUsed: number;
  isClient: boolean;
  isProvider: boolean;
  canAccept: boolean;
  providerDisplayName: string;
  serviceTitle: string;
  onTriggerAction?: (actionName: string) => void;
}

export function ActionRail({
  publicId,
  status,
  price,
  currency,
  deadline,
  revisionsIncluded,
  revisionsUsed,
  isClient,
  isProvider,
  canAccept,
  providerDisplayName,
  serviceTitle,
  onTriggerAction,
}: ActionRailProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback
    }
  }

  function handlePrint() {
    window.print();
  }

  function scrollToActions() {
    if (onTriggerAction) {
      onTriggerAction("ACCEPT");
    }
    const target = document.getElementById("transaction-actions-region");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const revisionsText =
    revisionsIncluded === 1 ? "1 included round" : `${revisionsIncluded} included rounds`;

  return (
    <>
      {/* Desktop Sticky Rail */}
      <aside className="sticky top-6 space-y-5" aria-label="Summary and quick actions">
        <div className="rounded-2xl border border-[#E6E0D6] bg-[#FFFEFB] p-6 shadow-xs">
          <p className="font-mono text-2xs font-semibold uppercase tracking-wider text-[#7A8692]">
            At a glance
          </p>

          {/* Fee & Deadline */}
          <div className="mt-4 border-b border-[#F0EBE3] pb-4">
            <p className="text-2xs font-medium text-[#7A8692]">Agreed fee</p>
            <p className="mt-0.5 text-2xl font-bold tracking-tight text-[#12181F] tabular-nums">
              {money(price, currency)}
            </p>
            <p className="mt-2 text-2xs text-[#7A8692]">Direct payment between parties</p>
          </div>

          <div className="space-y-3.5 border-b border-[#F0EBE3] py-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[#5F6B76]">
                <Calendar className="size-3.5 text-[#7A8692]" aria-hidden="true" />
                Delivery deadline
              </span>
              <span className="font-semibold text-[#12181F]">{dateLabel(deadline)}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[#5F6B76]">
                <RefreshCcw className="size-3.5 text-[#7A8692]" aria-hidden="true" />
                Revisions
              </span>
              <span className="font-semibold text-[#12181F]">{revisionsText}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[#5F6B76]">
                <Clock className="size-3.5 text-[#7A8692]" aria-hidden="true" />
                Record status
              </span>
              <span className="rounded-full bg-[#E9F3F1] px-2.5 py-0.5 font-medium text-[#0B5F59]">
                {status.replaceAll("_", " ").toLowerCase()}
              </span>
            </div>
          </div>

          {/* Primary Action Button (Desktop) */}
          {canAccept && (
            <div className="pt-5">
              <button
                type="button"
                onClick={scrollToActions}
                className="w-full rounded-xl bg-[#0B5F59] px-4 py-3 text-center text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#084843] active:scale-[0.99]"
              >
                Review &amp; accept terms →
              </button>
              <p className="mt-2 text-center text-2xs text-[#7A8692]">
                Terms become binding upon confirmation
              </p>
            </div>
          )}

          {/* Utility actions: Print / Share */}
          <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#F0EBE3] pt-4 text-xs">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 font-medium text-[#5F6B76] transition-colors hover:text-[#12181F]"
            >
              <Printer className="size-3.5" aria-hidden="true" />
              <span>Print or PDF</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 font-medium text-[#5F6B76] transition-colors hover:text-[#12181F]"
            >
              {copied ? (
                <>
                  <Check className="size-3.5 text-teal-600" aria-hidden="true" />
                  <span className="text-teal-700">Copied!</span>
                </>
              ) : (
                <>
                  <Share2 className="size-3.5" aria-hidden="true" />
                  <span>Share link</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quiet Trust Note */}
        <div className="rounded-xl border border-[#E6E0D6]/80 bg-[#F7F4EF] p-4 text-2xs leading-relaxed text-[#5F6B76]">
          <p className="font-semibold text-[#12181F]">TrustLink Guarantee Standard</p>
          <p className="mt-1">
            This record provides an immutable, timestamped ledger of agreed terms, deliveries, and
            revisions between {providerDisplayName} and the client.
          </p>
        </div>
      </aside>

      {/* Mobile Sticky Bottom Action Bar */}
      {canAccept && (
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E6E0D6] bg-[#FFFEFB]/95 p-4 shadow-lg backdrop-blur-md md:hidden">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-[#12181F] tabular-nums">
                {money(price, currency)}
              </p>
              <p className="text-2xs text-[#5F6B76]">Waiting for acceptance</p>
            </div>
            <button
              type="button"
              onClick={scrollToActions}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0B5F59] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#084843]"
            >
              <span>Review &amp; accept</span>
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

