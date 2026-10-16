"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { declineBookingAction } from "@/app/actions/bookings";

interface DeclineRequestFormProps {
  bookingId: string;
  expectedVersion: number;
}

export function DeclineRequestForm({ bookingId, expectedVersion }: DeclineRequestFormProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const requestId = crypto.randomUUID();
    try {
      const result = await declineBookingAction(
        bookingId,
        expectedVersion,
        requestId,
        reason.trim() || undefined
      );

      if (!result.success) {
        setError(result.error);
        setIsSubmitting(false);
        return;
      }

      setIsOpen(false);
      router.refresh();
    } catch {
      setError("An unexpected error occurred while declining. Please try again.");
      setIsSubmitting(false);
    }
  };

  if (!isOpen) {
    return (
      <div className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-surface-900">Decline this request</h3>
        <p className="mt-1 text-sm text-surface-600">
          If you are unable to fulfill this request or the scope is unsuitable, you can decline it.
        </p>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500"
        >
          Decline request
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50/40 p-5 shadow-sm sm:p-6">
      <h3 className="text-base font-semibold text-red-900">Decline booking request</h3>
      <p className="mt-1 text-sm text-red-700">
        Declining is permanent and will notify the customer. Any held availability will be released immediately.
      </p>

      {error && (
        <div role="alert" className="mt-4 rounded-md border border-red-300 bg-white p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="decline-reason" className="block text-sm font-semibold text-surface-900">
            Reason for declining (optional, up to 500 characters)
          </label>
          <textarea
            id="decline-reason"
            rows={3}
            maxLength={500}
            placeholder="e.g. Fully booked during the requested period or scope is outside current offerings."
            value={reason}
            onChange={e => setReason(e.target.value)}
            className="mt-2 block w-full rounded-md border border-[#dbe2e3] bg-white p-3 text-sm focus:border-red-600 focus:outline-none focus:ring-1 focus:ring-red-600"
          />
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-red-700 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-800 focus:outline-none focus:ring-2 focus:ring-red-500 disabled:opacity-50"
          >
            {isSubmitting ? "Declining..." : "Confirm decline"}
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => { setIsOpen(false); setError(null); }}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-surface-300 bg-white px-4 py-2 text-sm font-semibold text-surface-700 hover:bg-surface-50 focus:outline-none"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

