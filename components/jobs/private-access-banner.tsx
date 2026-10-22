"use client";

import { useState } from "react";
import { ShieldCheck, LogOut, Eye, Lock } from "lucide-react";
import { dateLabel } from "@/lib/format";

interface PrivateAccessBannerProps {
  publicId: string;
  isPrivate: boolean;
  actorType?: "PROVIDER" | "CLIENT_PARTICIPANT" | "ADMIN";
  clientTokenExpiresAt?: string | null;
  providerDisplayName?: string;
}

export function PrivateAccessBanner({
  publicId,
  isPrivate,
  actorType,
  clientTokenExpiresAt,
  providerDisplayName,
}: PrivateAccessBannerProps) {
  const [forgetting, setForgetting] = useState(false);

  async function handleForgetDevice() {
    if (forgetting) return;
    setForgetting(true);
    try {
      await fetch(`/api/client-capability/${publicId}`, { method: "DELETE" });
      window.location.reload();
    } catch {
      setForgetting(false);
    }
  }

  if (isPrivate) {
    const isClient = actorType === "CLIENT_PARTICIPANT";
    const isProvider = actorType === "PROVIDER";

    return (
      <div className="border-b border-[#E6E0D6] bg-[#F7F4EF] px-4 py-2.5 text-xs text-[#12181F]">
        <div className="shell flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B5F59]">
              <Lock className="size-3.5" aria-hidden="true" />
              <span>Private link</span>
            </span>
            <span className="text-[#A39D93]">·</span>
            <span className="text-[#4A5560]">
              {isClient
                ? "You’re viewing the client copy"
                : isProvider
                ? "Viewing your provider record"
                : "Authorized administrator view"}
            </span>
            {clientTokenExpiresAt && isClient && (
              <>
                <span className="text-[#A39D93]">·</span>
                <span className="text-[#4A5560]">
                  Access expires {dateLabel(clientTokenExpiresAt)}
                </span>
              </>
            )}
          </div>

          {isClient && (
            <button
              type="button"
              onClick={handleForgetDevice}
              disabled={forgetting}
              className="inline-flex items-center gap-1 font-medium text-[#5F6B76] underline underline-offset-2 transition-colors hover:text-[#12181F]"
              title="Remove private access cookie from this browser"
            >
              <LogOut className="size-3" aria-hidden="true" />
              <span>{forgetting ? "Removing access…" : "Forget this device"}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="border-b border-[#E6E0D6] bg-[#F7F4EF]/80 px-4 py-2 text-xs text-[#5F6B76]">
      <div className="shell flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Eye className="size-3.5 text-[#5F6B76]" aria-hidden="true" />
          <span>Public agreement view · Terms are read-only</span>
        </span>
        <span className="text-2xs text-[#7A8692]">
          Private actions require the link shared by {providerDisplayName || "the provider"}
        </span>
      </div>
    </div>
  );
}

