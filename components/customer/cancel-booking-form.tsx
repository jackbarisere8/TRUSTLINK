"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cancelBookingAction } from "@/app/actions/bookings";

interface CancelBookingFormProps {
  bookingId: string;
  expectedVersion: number;
}

export function CancelBookingForm({ bookingId, expectedVersion }: CancelBookingFormProps) {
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
      const result = await cancelBookingAction(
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
      setError("An unexpected error occurred while cancelling. Please try again.");
      setIsSubmitting(false);
    }
  };

  if (!isOpen) {
    return (
      <div className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-surface-900">Cancel booking request</h3>
        <p className="mt-1 text-sm text-surface-600">
          Need to change plans? You can cancel this request before terms are accepted. Any held provider time slot will be immediately released.
        </p>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500"
        >
          Cancel booking request
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50/50 p-5 shadow-sm sm:p-6">
      <h3 className="text-base font-semibold text-red-900">Confirm cancellation</h3>
      <p className="mt-1 text-sm text-red-700">
        Are you sure you want to cancel this booking request? This action cannot be undone and will immediately release any reserved time slot.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="cancel-reason" className="block text-sm font-medium text-surface-700">
            Cancellation reason (optional)
          </label>
          <div className="mt-1">
            <textarea
              id="cancel-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              placeholder="Let the provider know why you need to cancel..."
              className="block w-full rounded-md border border-[#dbe2e3] p-3 text-sm text-surface-900 shadow-sm focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
              disabled={isSubmitting}
            />
          </div>
          <div className="mt-1 flex justify-between text-xs text-surface-500">
            <span>Optional explanation for the provider</span>
            <span>{reason.length}/500</span>
          </div>
        </div>

        {error && (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-800 border border-red-200" role="alert">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 disabled:opacity-50"
          >
            {isSubmitting ? "Cancelling..." : "Confirm cancellation"}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              setError(null);
            }}
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            Keep request
          </button>
        </div>
      </form>
    </div>
  );
}

