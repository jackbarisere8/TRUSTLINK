"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { requestPasswordResetAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";

export function SecuritySettingsForm({ email }: { email: string }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const handleRequestReset = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setError("");
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await requestPasswordResetAction(form);
        if (result?.error) setError(result.error);
        else setMessage(result?.message || "Password reset link sent to your email.");
      } catch {
        setError("Connection interrupted. Please try again.");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-surface-900">Security & credentials</h2>
        <p className="mt-1 text-sm text-surface-600">
          Update your password or request a secure recovery link.
        </p>
      </div>

      <div className="rounded-lg border border-[#dbe2e3] bg-surface-50/50 p-5 sm:p-6 space-y-4">
        <div>
          <span className="block text-xs font-medium uppercase tracking-wider text-surface-500">
            Account email
          </span>
          <span className="mt-1 block text-sm font-semibold text-surface-900">{email}</span>
        </div>

        <p className="text-xs sm:text-sm text-surface-600 leading-relaxed">
          To update your password or reset your login credentials, request a password reset email sent to your registered address.
        </p>

        <form onSubmit={handleRequestReset} className="space-y-3">
          <input type="hidden" name="email" value={email} />

          {message && (
            <div className="rounded-md bg-emerald-50 p-3 text-xs sm:text-sm text-emerald-800 border border-emerald-200" role="status">
              {message}
            </div>
          )}

          {error && (
            <div className="rounded-md bg-danger-light p-3 text-xs sm:text-sm text-danger-text border border-red-200" role="alert">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Button type="submit" loading={pending} variant="outline">
              Send password reset link
            </Button>
            <Link
              href="/auth/recovery"
              className="text-xs sm:text-sm font-medium text-teal-800 hover:underline"
            >
              Have a recovery token? Enter here &rarr;
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

