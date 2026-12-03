"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { executePrivacyDeletionAction, reviewPrivacyRequestAction } from "@/app/actions/privacy";

interface PrivacyRequestControlsProps {
  requestId: string;
  status: string;
  requestType: string;
}

type Mode = "APPROVED" | "REJECTED" | "EXECUTE";

export function PrivacyRequestControls({ requestId, status, requestType }: PrivacyRequestControlsProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode | null>(null);
  const [note, setNote] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const close = () => {
    if (isPending) return;
    setMode(null);
    setNote("");
    setConfirmation("");
    setError("");
  };

  const submitReview = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode !== "APPROVED" && mode !== "REJECTED") return;
    setError("");
    startTransition(async () => {
      const result = await reviewPrivacyRequestAction(requestId, mode, note);
      if (!result.success) {
        setError(result.error || "The review decision could not be saved.");
        return;
      }
      setMode(null);
      setNote("");
      router.refresh();
    });
  };

  const submitExecution = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (confirmation !== "DELETE") {
      setError("Type DELETE to confirm execution.");
      return;
    }
    setError("");
    startTransition(async () => {
      const result = await executePrivacyDeletionAction(requestId);
      if (!result.success) {
        setError(result.error || "Deletion execution failed.");
        return;
      }
      setMode(null);
      setConfirmation("");
      router.refresh();
    });
  };

  if (requestType !== "DELETION") return null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {status === "REQUESTED" && (
          <>
            <button
              type="button"
              onClick={() => setMode("APPROVED")}
              className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => setMode("REJECTED")}
              className="rounded border border-surface-300 bg-surface-50 px-2.5 py-1 text-xs font-semibold text-surface-700 hover:bg-surface-100"
            >
              Reject
            </button>
          </>
        )}
        {status === "APPROVED" && (
          <button
            type="button"
            onClick={() => setMode("EXECUTE")}
            className="rounded border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Execute deletion
          </button>
        )}
        {status === "PROCESSING" && <span className="text-xs text-surface-500">Execution in progress</span>}
      </div>

      {mode && (
        <Dialog onClose={close} label={mode === "EXECUTE" ? "Execute account deletion" : `Review deletion request: ${mode}`}>
          <div className="w-full rounded-lg border border-surface-200 bg-white p-6 shadow-xl">
            {mode === "EXECUTE" ? (
              <>
                <h3 className="text-base font-semibold text-navy-900">Execute account deletion</h3>
                <p className="mt-2 text-sm leading-6 text-surface-600">
                  This action cannot be undone from the application. Accounts without transaction records are removed completely. Accounts with transaction or dispute records are pseudonymized, and the contract record is retained for the other participant and legal handling.
                </p>
                <form onSubmit={submitExecution} className="mt-4 space-y-4">
                  <div>
                    <label htmlFor="privacy-execute-confirmation" className="block text-xs font-semibold text-surface-700">
                      Type DELETE to confirm
                    </label>
                    <input
                      id="privacy-execute-confirmation"
                      type="text"
                      autoComplete="off"
                      value={confirmation}
                      onChange={(event) => setConfirmation(event.target.value)}
                      className="mt-1 w-full rounded border border-surface-300 p-2 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={close} disabled={isPending} className="rounded border border-surface-300 px-3 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50">
                      Cancel
                    </button>
                    <button type="submit" disabled={isPending || confirmation !== "DELETE"} className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50">
                      {isPending ? "Executing..." : "Execute deletion"}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <h3 className="text-base font-semibold text-navy-900">
                  {mode === "APPROVED" ? "Approve deletion request" : "Reject deletion request"}
                </h3>
                <p className="mt-2 text-sm leading-6 text-surface-600">
                  {mode === "APPROVED"
                    ? "Approval makes the request eligible for execution. It does not delete any data yet."
                    : "Rejection leaves the account active. Record a short reason for the audit trail."}
                </p>
                <form onSubmit={submitReview} className="mt-4 space-y-4">
                  <div>
                    <label htmlFor="privacy-review-note" className="block text-xs font-semibold text-surface-700">
                      Review note {mode === "REJECTED" ? "(recommended)" : "(optional)"}
                    </label>
                    <textarea
                      id="privacy-review-note"
                      rows={3}
                      maxLength={2000}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      className="mt-1 w-full rounded border border-surface-300 p-2 text-sm focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={close} disabled={isPending} className="rounded border border-surface-300 px-3 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50">
                      Cancel
                    </button>
                    <button type="submit" disabled={isPending} className="rounded bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
                      {isPending ? "Saving..." : mode === "APPROVED" ? "Approve request" : "Reject request"}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
