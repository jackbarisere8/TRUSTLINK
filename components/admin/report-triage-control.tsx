"use client";

import { useState, useTransition } from "react";
import { triageReportAction } from "@/app/actions/admin";

import { Dialog } from "@/components/ui/dialog";

interface ReportTriageControlProps {
  reportId: string;
  currentStatus: string;
}

export function ReportTriageControl({ reportId, currentStatus }: ReportTriageControlProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<"INVESTIGATING" | "ACTIONED" | "DISMISSED">("INVESTIGATING");
  const [actionTaken, setActionTaken] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleOpen = (nextStatus: "INVESTIGATING" | "ACTIONED" | "DISMISSED") => {
    setStatus(nextStatus);
    setActionTaken(nextStatus === "DISMISSED" ? "Reviewed and determined no violation." : "");
    setNotes("");
    setError(null);
    setIsOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTaken.trim()) {
      setError("Please describe the action taken.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await triageReportAction(reportId, status, actionTaken, notes);
      if (res.success) {
        setIsOpen(false);
      } else {
        setError(res.error || "Triage failed");
      }
    });
  };

  return (
    <div>
      <div className="flex items-center gap-2">
        {currentStatus === "PENDING" && (
          <button
            type="button"
            onClick={() => handleOpen("INVESTIGATING")}
            className="rounded border border-blue-300 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100"
          >
            Investigate
          </button>
        )}
        {currentStatus !== "ACTIONED" && (
          <button
            type="button"
            onClick={() => handleOpen("ACTIONED")}
            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
          >
            Action
          </button>
        )}
        {currentStatus !== "DISMISSED" && (
          <button
            type="button"
            onClick={() => handleOpen("DISMISSED")}
            className="rounded border border-surface-300 bg-surface-50 px-2 py-1 text-xs font-medium text-surface-700 hover:bg-surface-100"
          >
            Dismiss
          </button>
        )}
      </div>

      {isOpen && (
        <Dialog onClose={() => setIsOpen(false)} label={`Triage report: Mark as ${status}`}>
          <div className="w-full max-w-md rounded-lg border border-surface-200 bg-white p-6 shadow-xl">
            <h3 id="triage-dialog-title" className="text-base font-semibold text-navy-900">
              Triage Report: Mark as {status}
            </h3>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="actionTaken" className="block text-xs font-semibold text-surface-700">
                  Action taken description
                </label>
                <input
                  id="actionTaken"
                  type="text"
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder="e.g. Warning issued to user, content removed, no violation found..."
                  className="mt-1 w-full rounded border border-surface-300 p-2 text-xs focus:border-teal-700 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label htmlFor="notes" className="block text-xs font-semibold text-surface-700">
                  Internal notes (Optional)
                </label>
                <textarea
                  id="notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Additional context for compliance or audit records..."
                  className="mt-1 w-full rounded border border-surface-300 p-2 text-xs focus:border-teal-700 focus:outline-none"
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
                  {isPending ? "Submitting..." : `Set ${status}`}
                </button>
              </div>
            </form>
          </div>
        </Dialog>
      )}
    </div>
  );
}

