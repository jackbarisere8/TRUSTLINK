"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TRUST_DISCLOSURES } from "@/lib/trust/disclosures";

interface PrivacyDataControlsProps {
  hasOpenDeletion: boolean;
}

async function errorMessage(response: Response, fallback: string) {
  const payload = await response.json().catch(() => null) as { error?: unknown } | null;
  return typeof payload?.error === "string" ? payload.error : fallback;
}

export function PrivacyDataControls({ hasOpenDeletion }: PrivacyDataControlsProps) {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportMessage, setExportMessage] = useState("");

  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [deletionError, setDeletionError] = useState("");
  const [deletionMessage, setDeletionMessage] = useState("");

  const exportData = async () => {
    setExporting(true);
    setExportError("");
    setExportMessage("");
    try {
      const response = await fetch("/api/account/export", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        setExportError(await errorMessage(response, "The export could not be generated."));
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? "trustlink-account-export.json";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportMessage("Export generated. Check your downloads.");
    } catch {
      setExportError("Connection interrupted. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  const requestDeletion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRequesting(true);
    setDeletionError("");
    setDeletionMessage("");
    try {
      const response = await fetch("/api/account/deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ confirmation, reason }),
      });
      if (!response.ok) {
        setDeletionError(await errorMessage(response, "The deletion request could not be recorded."));
        return;
      }
      const payload = await response.json() as { message?: string };
      setDeletionMessage(payload.message ?? "Deletion request received and awaiting operator review.");
      setReason("");
      setConfirmation("");
      router.refresh();
    } catch {
      setDeletionError("Connection interrupted. Please try again.");
    } finally {
      setRequesting(false);
    }
  };

  return (
    <div className="space-y-10">
      <section aria-labelledby="export-heading" className="rounded-lg border border-[#dbe2e3] bg-white p-5 sm:p-6">
        <h2 id="export-heading" className="text-xl font-semibold text-surface-900">Export your data</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-surface-600">{TRUST_DISCLOSURES.privacyExport}</p>
        <p className="mt-2 max-w-2xl text-xs leading-5 text-surface-500">
          The JSON archive includes your profile, provider details, bookings, transaction records, reviews, and notification metadata. It may contain personal data, so store it securely.
        </p>

        {exportMessage && (
          <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">
            {exportMessage}
          </div>
        )}
        {exportError && (
          <div className="mt-4 rounded-md border border-red-200 bg-danger-light p-3 text-sm text-danger-text" role="alert">
            {exportError}
          </div>
        )}

        <Button className="mt-4" type="button" variant="outline" loading={exporting} onClick={exportData}>
          Generate JSON export
        </Button>
      </section>

      <section aria-labelledby="deletion-heading" className="rounded-lg border border-rose-200 bg-rose-50/40 p-5 sm:p-6">
        <h2 id="deletion-heading" className="text-xl font-semibold text-surface-900">Request account deletion</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-surface-700">{TRUST_DISCLOSURES.privacyDeletion}</p>

        {hasOpenDeletion ? (
          <div className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
            You already have a deletion request awaiting review or execution. An operator will review it before anything is removed.
          </div>
        ) : (
          <form onSubmit={requestDeletion} className="mt-5 max-w-xl space-y-4">
            <div>
              <label htmlFor="deletion-reason" className="block text-sm font-medium text-surface-800">
                Reason (optional)
              </label>
              <textarea
                id="deletion-reason"
                rows={3}
                maxLength={2000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Tell the operator anything that would help them review your request."
                className="mt-1 w-full rounded border border-surface-300 bg-white p-3 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-200"
              />
              <p className="mt-1 text-xs text-surface-500">{reason.length} / 2000 characters</p>
            </div>

            <div>
              <label htmlFor="deletion-confirmation" className="block text-sm font-medium text-surface-800">
                Type DELETE to confirm
              </label>
              <input
                id="deletion-confirmation"
                type="text"
                autoComplete="off"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                className="mt-1 w-full rounded border border-surface-300 bg-white p-2.5 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-200"
              />
            </div>

            {deletionMessage && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">
                {deletionMessage}
              </div>
            )}
            {deletionError && (
              <div className="rounded-md border border-red-200 bg-white p-3 text-sm text-danger-text" role="alert">
                {deletionError}
              </div>
            )}

            <Button type="submit" variant="danger" loading={requesting} disabled={confirmation !== "DELETE"}>
              Submit deletion request
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}
