"use client";

import { useState, useTransition } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { reportContentAction } from "@/app/actions/reviews";

export function ReportButton({
  targetType,
  targetId,
  label = "Report",
  className = "text-xs text-surface-500 hover:text-navy-900 underline",
}: {
  targetType: "PROVIDER_PROFILE" | "REVIEW" | "SERVICE";
  targetId: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<"INAPPROPRIATE_CONTENT" | "SPAM" | "FRAUD_OR_SCAM" | "HARASSMENT" | "OTHER">("INAPPROPRIATE_CONTENT");
  const [details, setDetails] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [pending, startTransition] = useTransition();

  const handleClose = () => {
    setOpen(false);
    setMessage("");
    setError("");
    setSubmitted(false);
    setDetails("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setError("");
    startTransition(async () => {
      try {
        const res = await reportContentAction(targetType, targetId, reason, details);
        if (res.error) {
          setError(res.error);
        } else {
          setMessage(res.message || "Report submitted successfully.");
          setSubmitted(true);
        }
      } catch {
        setError("Unable to submit report. Please try again.");
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
        aria-label={`Report ${targetType.toLowerCase().replace("_", " ")}`}
      >
        {label}
      </button>

      {open && (
        <Dialog onClose={handleClose} label={`Report ${targetType.toLowerCase().replace("_", " ")}`}>
          <div className="bg-white p-6 rounded-xl border border-surface-200 shadow-xl max-w-lg mx-auto">
            <div className="flex items-center justify-between pb-4 border-b border-surface-100">
              <h3 className="text-lg font-semibold text-navy-900">
                Report {targetType === "PROVIDER_PROFILE" ? "profile" : targetType === "REVIEW" ? "review" : "service"}
              </h3>
              <button
                type="button"
                onClick={handleClose}
                className="text-surface-400 hover:text-navy-900 text-lg p-1"
                aria-label="Close report dialog"
              >
                ✕
              </button>
            </div>

            {submitted ? (
              <div className="py-6 space-y-4 text-center">
                <div className="text-emerald-700 font-medium">✓ Report received</div>
                <p className="text-sm text-surface-600">
                  {message || "Thank you. Our moderation team reviews reports to maintain marketplace integrity."}
                </p>
                <div className="pt-2">
                  <Button type="button" variant="outline" onClick={handleClose}>
                    Close
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <p className="text-xs text-surface-600">
                  Help us protect the marketplace. Reports are investigated in accordance with our trust and safety policies.
                </p>

                <div>
                  <label htmlFor="report-reason" className="field-label block mb-1">
                    Reason for report
                  </label>
                  <select
                    id="report-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value as typeof reason)}
                    className="field w-full"
                    required
                  >
                    <option value="INAPPROPRIATE_CONTENT">Inappropriate or offensive content</option>
                    <option value="SPAM">Spam or misleading information</option>
                    <option value="FRAUD_OR_SCAM">Fraud, scam, or payment circumvention</option>
                    <option value="HARASSMENT">Harassment or abusive behavior</option>
                    <option value="OTHER">Other concern</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="report-details" className="field-label block mb-1">
                    Details (optional, max 2000 characters)
                  </label>
                  <textarea
                    id="report-details"
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    maxLength={2000}
                    rows={4}
                    placeholder="Provide relevant context to help our moderation team review this item..."
                    className="field w-full text-sm"
                  />
                </div>

                {error && <p className="text-xs text-danger-text bg-danger-light p-2.5 rounded border border-red-200">{error}</p>}

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-100">
                  <Button type="button" variant="ghost" onClick={handleClose} disabled={pending}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={pending}>
                    Submit report
                  </Button>
                </div>
              </form>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}

