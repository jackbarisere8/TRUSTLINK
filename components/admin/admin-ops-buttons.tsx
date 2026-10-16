"use client";

import { useState, useTransition } from "react";
import { runBookingExpiryAction, cleanupOrphanEvidenceAction } from "@/app/actions/admin";

export function AdminOpsButtons() {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const handleExpiry = () => {
    setMessage(null);
    startTransition(async () => {
      const res = await runBookingExpiryAction();
      if (res.success && res.result) {
        setMessage(`Booking expiry completed: ${res.result.expiredRequestsCount} expired requests, ${res.result.releasedHoldsCount} released holds.`);
      } else {
        setMessage(`Booking expiry error: ${res.error || "Unknown error"}`);
      }
    });
  };

  const handleEvidenceCleanup = () => {
    setMessage(null);
    startTransition(async () => {
      const res = await cleanupOrphanEvidenceAction(true);
      if (res.success && res.result) {
        setMessage(`Evidence cleanup dry-run: ${res.result.cleanedCount} items identified.`);
      } else {
        setMessage(`Evidence cleanup error: ${res.error || "Unknown error"}`);
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={handleExpiry}
          disabled={isPending}
          className="rounded border border-navy-900 bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
        >
          {isPending ? "Running..." : "Run Booking Expiry Worker"}
        </button>
        <button
          type="button"
          onClick={handleEvidenceCleanup}
          disabled={isPending}
          className="rounded border border-surface-300 bg-white px-4 py-2 text-xs font-semibold text-surface-800 hover:bg-surface-50 disabled:opacity-50"
        >
          {isPending ? "Running..." : "Dry-Run Evidence Cleanup"}
        </button>
      </div>
      {message && (
        <div className="rounded border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900" role="status">
          {message}
        </div>
      )}
    </div>
  );
}

