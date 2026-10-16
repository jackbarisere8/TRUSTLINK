"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { respondToReviewAction } from "@/app/actions/reviews";

export function ProviderResponseForm({
  reviewId,
  existingResponse,
  existingRespondedAt,
  isProvider,
}: {
  reviewId: string;
  existingResponse?: string;
  existingRespondedAt?: string;
  isProvider: boolean;
}) {
  const [response, setResponse] = useState(existingResponse || "");
  const [respondedAt, setRespondedAt] = useState(existingRespondedAt || "");
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  if (response) {
    return (
      <div className="mt-3 pl-4 border-l-2 border-teal-600 bg-teal-50/40 p-3 rounded-r text-sm">
        <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
          <span>Provider response</span>
          {respondedAt && (
            <time className="text-surface-500 font-normal">
              {new Date(respondedAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </time>
          )}
        </div>
        <p className="mt-1 text-surface-700 leading-relaxed">{response}</p>
      </div>
    );
  }

  if (!isProvider) return null;

  return (
    <div className="mt-3 pt-2">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs font-semibold text-teal-800 hover:text-teal-950 underline"
        >
          Respond to this review
        </button>
      ) : (
        <form
          className="space-y-3 bg-surface-50 p-4 rounded-lg border border-surface-200"
          onSubmit={(e) => {
            e.preventDefault();
            setMessage("");
            setError("");
            startTransition(async () => {
              try {
                const res = await respondToReviewAction(reviewId, response);
                if (res.error) {
                  setError(res.error);
                } else {
                  setMessage(res.message || "Response published.");
                  setResponse(res.result?.providerResponse || response);
                  setRespondedAt(res.result?.providerRespondedAt || new Date().toISOString());
                  setOpen(false);
                }
              } catch {
                setError("Unable to publish response. Please try again.");
              }
            });
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-navy-900">Write a provider response</span>
            <span className="text-xs text-surface-500">{response.length} / 2000</span>
          </div>
          <p className="text-xs text-surface-600">
            Your response will appear publicly under this client review. Providers may submit one response per review.
          </p>
          <textarea
            value={response}
            onChange={(e) => setResponse(e.target.value)}
            maxLength={2000}
            rows={3}
            required
            placeholder="Thank the client or clarify the completed transaction context..."
            className="field w-full text-sm"
          />

          {error && <p className="text-xs text-danger-text bg-danger-light p-2 rounded border border-red-200">{error}</p>}
          {message && <p className="text-xs text-emerald-800 bg-emerald-50 p-2 rounded">{message}</p>}

          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" loading={pending}>
              Publish response
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setOpen(false);
                setError("");
              }}
              disabled={pending}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

