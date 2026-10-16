"use client";

import { useState, useTransition } from "react";
import { moderateProviderAction } from "@/app/actions/admin";

import { Dialog } from "@/components/ui/dialog";

interface ProviderModerationControlProps {
  providerId: string;
  currentStatus: string;
}

export function ProviderModerationControl({ providerId, currentStatus }: ProviderModerationControlProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedAction, setSelectedAction] = useState<"SUSPEND" | "REINSTATE" | "REJECT">("SUSPEND");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleOpen = (action: "SUSPEND" | "REINSTATE" | "REJECT") => {
    setSelectedAction(action);
    setReason("");
    setError(null);
    setIsOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Please provide a reason for this moderation action.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await moderateProviderAction(providerId, selectedAction, reason);
      if (res.success) {
        setIsOpen(false);
      } else {
        setError(res.error || "Action failed");
      }
    });
  };

  return (
    <div>
      <div className="flex items-center gap-2">
        {currentStatus !== "SUSPENDED" && (
          <button
            type="button"
            onClick={() => handleOpen("SUSPEND")}
            className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            Suspend
          </button>
        )}
        {currentStatus === "SUSPENDED" && (
          <button
            type="button"
            onClick={() => handleOpen("REINSTATE")}
            className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
          >
            Reinstate
          </button>
        )}
        {currentStatus !== "REJECTED" && (
          <button
            type="button"
            onClick={() => handleOpen("REJECT")}
            className="rounded border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
          >
            Reject
          </button>
        )}
      </div>

      {isOpen && (
        <Dialog onClose={() => setIsOpen(false)} label={`Confirm moderation: ${selectedAction}`}>
          <div className="w-full max-w-md rounded-lg border border-surface-200 bg-white p-6 shadow-xl">
            <h3 id="moderation-dialog-title" className="text-base font-semibold text-navy-900">
              Confirm Moderation: {selectedAction} Provider
            </h3>
            <p className="mt-1 text-xs text-surface-600">
              This action will update the provider moderation status and audit log the change.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="reason" className="block text-xs font-semibold text-surface-700">
                  Reason for moderation (Required for audit log)
                </label>
                <textarea
                  id="reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Terms of service violation, repeated complaint, identity verification failure..."
                  className="mt-1 w-full rounded border border-surface-300 p-2 text-xs focus:border-teal-700 focus:outline-none"
                  required
                />
              </div>

              {error && (
                <p className="text-xs text-red-600" role="alert">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isPending}
                  className="rounded border border-surface-300 px-3 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  {isPending ? "Submitting..." : `Confirm ${selectedAction}`}
                </button>
              </div>
            </form>
          </div>
        </Dialog>
      )}
    </div>
  );
}

