"use client";

import { useState, useTransition } from "react";
import { retryFailedEmailAction } from "@/app/actions/admin";

interface QueueRetryButtonProps {
  deliveryId: string;
}

export function QueueRetryButton({ deliveryId }: QueueRetryButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRetry = () => {
    setError(null);
    startTransition(async () => {
      const res = await retryFailedEmailAction(deliveryId);
      if (res.success) {
        setSuccess(true);
      } else {
        setError(res.error || "Retry failed");
      }
    });
  };

  if (success) {
    return <span className="text-xs font-semibold text-emerald-700">Queued for retry</span>;
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleRetry}
        disabled={isPending}
        className="rounded border border-teal-700 bg-white px-2 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"
      >
        {isPending ? "Queuing..." : "Retry"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

