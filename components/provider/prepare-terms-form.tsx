"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendBookingTermsAction } from "@/app/actions/bookings";

interface PrepareTermsFormProps {
  bookingId: string;
  expectedVersion: number;
  serviceTitle: string;
  initialScope: string;
  initialDeliverables?: string[];
  initialPrice?: string;
  initialDeadline?: string;
  initialRevisions?: number;
  initialCancellationTerms?: string;
}

export function PrepareTermsForm({
  bookingId,
  expectedVersion,
  serviceTitle,
  initialScope,
  initialDeliverables,
  initialPrice = "",
  initialDeadline = "",
  initialRevisions = 1,
  initialCancellationTerms = "Full refund if cancelled before work begins. No refund once work is delivered and accepted. Disputed milestones are paused pending resolution.",
}: PrepareTermsFormProps) {
  const router = useRouter();
  const [scope, setScope] = useState(initialScope);
  const [deliverables, setDeliverables] = useState<string[]>(
    initialDeliverables && initialDeliverables.length > 0 ? initialDeliverables : [serviceTitle || "Complete work delivery"]
  );
  const [price, setPrice] = useState(initialPrice);
  const [deadline, setDeadline] = useState(initialDeadline);
  const [revisions, setRevisions] = useState(initialRevisions);
  const [cancellationTerms, setCancellationTerms] = useState(initialCancellationTerms);
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddDeliverable = () => {
    if (deliverables.length < 30) {
      setDeliverables([...deliverables, ""]);
    }
  };

  const handleRemoveDeliverable = (index: number) => {
    if (deliverables.length > 1) {
      setDeliverables(deliverables.filter((_, i) => i !== index));
    }
  };

  const handleDeliverableChange = (index: number, value: string) => {
    const updated = [...deliverables];
    updated[index] = value;
    setDeliverables(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanDeliverables = deliverables.map(d => d.trim()).filter(Boolean);
    if (cleanDeliverables.length === 0) {
      setError("Add at least one deliverable.");
      return;
    }
    if (!scope.trim()) {
      setError("Provide the agreed scope description.");
      return;
    }
    if (!price || Number(price) <= 0) {
      setError("Enter a valid price in NGN.");
      return;
    }
    if (!deadline) {
      setError("Choose a valid completion deadline.");
      return;
    }
    if (!confirmed) {
      setError("Please confirm you have reviewed these final terms.");
      return;
    }

    setIsSubmitting(true);
    const requestId = crypto.randomUUID();

    try {
      const result = await sendBookingTermsAction(
        bookingId,
        expectedVersion,
        requestId,
        {
          scope: scope.trim(),
          deliverables: cleanDeliverables,
          price: price.trim(),
          deadline,
          revisions: Number(revisions),
          cancellationTerms: cancellationTerms.trim(),
          confirmed: true,
        }
      );

      if (!result.success) {
        setError(result.error);
        setIsSubmitting(false);
        return;
      }

      router.refresh();
    } catch {
      setError("An unexpected error occurred while sending terms. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm sm:p-6">
      <div className="border-b border-[#dbe2e3] pb-4">
        <h2 className="text-xl font-semibold text-surface-900">Prepare &amp; send final terms</h2>
        <p className="mt-1 text-sm text-surface-600">
          Review the requested scope and define binding transaction terms. When sent, a 24-hour slot hold is created while awaiting customer acceptance.
        </p>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        <div>
          <label htmlFor="terms-scope" className="block text-sm font-semibold text-surface-900">
            Scope of work <span className="text-red-500">*</span>
          </label>
          <p className="mt-1 text-xs text-surface-500">
            Describe the exact work, boundaries, and what is included in this booking.
          </p>
          <textarea
            id="terms-scope"
            name="scope"
            rows={4}
            required
            maxLength={10000}
            value={scope}
            onChange={e => setScope(e.target.value)}
            className="mt-2 block w-full rounded-md border border-[#dbe2e3] p-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="block text-sm font-semibold text-surface-900">
              Deliverables <span className="text-red-500">*</span>
            </label>
            {deliverables.length < 30 && (
              <button
                type="button"
                onClick={handleAddDeliverable}
                className="text-xs font-semibold text-teal-800 hover:text-teal-900"
              >
                + Add deliverable
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-surface-500">
            List the concrete outcomes the client will receive (minimum 1, maximum 30).
          </p>
          <div className="mt-2 space-y-2">
            {deliverables.map((item, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  maxLength={500}
                  placeholder={`Deliverable ${index + 1}`}
                  value={item}
                  onChange={e => handleDeliverableChange(index, e.target.value)}
                  className="block w-full rounded-md border border-[#dbe2e3] p-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
                {deliverables.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveDeliverable(index)}
                    aria-label={`Remove deliverable ${index + 1}`}
                    className="p-2 text-surface-400 hover:text-red-600"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div>
            <label htmlFor="terms-price" className="block text-sm font-semibold text-surface-900">
              Agreed fee (NGN) <span className="text-red-500">*</span>
            </label>
            <div className="relative mt-2">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm text-surface-500">
                ₦
              </span>
              <input
                id="terms-price"
                type="text"
                required
                pattern="^[0-9]+(\.[0-9]{1,2})?$"
                placeholder="150000"
                value={price}
                onChange={e => setPrice(e.target.value)}
                className="block w-full rounded-md border border-[#dbe2e3] p-2.5 pl-8 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="terms-deadline" className="block text-sm font-semibold text-surface-900">
              Completion deadline <span className="text-red-500">*</span>
            </label>
            <input
              id="terms-deadline"
              type="date"
              required
              value={deadline}
              onChange={e => setDeadline(e.target.value)}
              className="mt-2 block w-full rounded-md border border-[#dbe2e3] p-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>

          <div>
            <label htmlFor="terms-revisions" className="block text-sm font-semibold text-surface-900">
              Included revision rounds
            </label>
            <input
              id="terms-revisions"
              type="number"
              min={0}
              max={20}
              value={revisions}
              onChange={e => setRevisions(Number(e.target.value))}
              className="mt-2 block w-full rounded-md border border-[#dbe2e3] p-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="terms-cancellation" className="block text-sm font-semibold text-surface-900">
            Cancellation &amp; refund policy <span className="text-red-500">*</span>
          </label>
          <textarea
            id="terms-cancellation"
            rows={3}
            required
            maxLength={3000}
            value={cancellationTerms}
            onChange={e => setCancellationTerms(e.target.value)}
            className="mt-2 block w-full rounded-md border border-[#dbe2e3] p-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>

        <div className="rounded-md border border-amber-200 bg-amber-50/60 p-4">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              id="terms-confirmed"
              checked={confirmed}
              onChange={e => setConfirmed(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-teal-800 focus:ring-teal-700"
            />
            <span className="text-xs leading-5 text-surface-700">
              <strong className="text-surface-900">I have reviewed and confirm these final terms.</strong> Sending these terms creates exactly one linked transaction and holds the requested slot for 24 hours while awaiting customer acceptance.
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={isSubmitting || !confirmed}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 focus:outline-none focus:ring-2 focus:ring-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? "Sending terms..." : "Send terms to customer"}
          </button>
        </div>
      </form>
    </div>
  );
}

