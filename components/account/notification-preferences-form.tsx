"use client";

import { useState, useTransition } from "react";
import { updateNotificationPreferencesAction } from "@/app/actions/notifications";
import type { NotificationPreferences } from "@/lib/domain/notifications/types";
import { Button } from "@/components/ui/button";

export function NotificationPreferencesForm({ preferences }: { preferences: NotificationPreferences }) {
  const [masterEnabled, setMasterEnabled] = useState(preferences.emailNotificationsEnabled);
  const [bookingEnabled, setBookingEnabled] = useState(preferences.bookingUpdatesEmail);
  const [txEnabled, setTxEnabled] = useState(preferences.transactionUpdatesEmail);
  const [marketingEnabled, setMarketingEnabled] = useState(preferences.marketingEmailsEnabled);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <section aria-labelledby="notification-preferences-heading" className="space-y-6">
      <div>
        <h2 id="notification-preferences-heading" className="text-xl font-semibold text-navy-900">
          Email notification preferences
        </h2>
        <p className="mt-1 text-sm text-surface-600">
          Choose which email notifications you would like to receive.
        </p>
      </div>

      <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-4 text-sm text-teal-900">
        <div className="font-semibold text-teal-950">Important operational notices</div>
        <p className="mt-1 text-teal-800">
          Critical operational updates (such as booking confirmations, cancellations, dispute escalations, and account security notices) are always sent and cannot be disabled.
        </p>
      </div>

      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setMessage("");
          setError("");
          const formData = new FormData(e.currentTarget);
          startTransition(async () => {
            try {
              const res = await updateNotificationPreferencesAction(formData);
              if (res.error) setError(res.error);
              else setMessage(res.message || "Notification preferences updated.");
            } catch {
              setError("Failed to update preferences. Please try again.");
            }
          });
        }}
      >
        <div className="space-y-4 rounded-lg border border-surface-200 bg-white p-5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              name="emailNotificationsEnabled"
              checked={masterEnabled}
              onChange={(e) => setMasterEnabled(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-surface-300 text-teal-700 focus:ring-teal-500"
            />
            <div className="text-sm">
              <span className="font-medium text-navy-900">Email notifications active</span>
              <p className="text-surface-500">
                Master switch for optional email deliveries. Turning this off suppresses non-essential booking and marketing emails.
              </p>
            </div>
          </label>

          <hr className="border-surface-100" />

          <div className="space-y-3 pl-7">
            <label className={`flex items-start gap-3 ${masterEnabled ? "cursor-pointer" : "opacity-50 cursor-not-allowed"}`}>
              <input
                type="checkbox"
                name="bookingUpdatesEmail"
                checked={bookingEnabled}
                disabled={!masterEnabled}
                onChange={(e) => setBookingEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-surface-300 text-teal-700 focus:ring-teal-500"
              />
              <div className="text-sm">
                <span className="font-medium text-navy-900">Booking request updates</span>
                <p className="text-surface-500">
                  Receive email alerts when bookings are requested, accepted, declined, or rescheduled.
                </p>
              </div>
            </label>

            <label className={`flex items-start gap-3 ${masterEnabled ? "cursor-pointer" : "opacity-50 cursor-not-allowed"}`}>
              <input
                type="checkbox"
                name="transactionUpdatesEmail"
                checked={txEnabled}
                disabled={!masterEnabled}
                onChange={(e) => setTxEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-surface-300 text-teal-700 focus:ring-teal-500"
              />
              <div className="text-sm">
                <span className="font-medium text-navy-900">Transaction milestone & payment updates</span>
                <p className="text-surface-500">
                  Receive email notifications when funds are placed into TrustLink protection, milestones are started or completed.
                </p>
              </div>
            </label>

            <label className={`flex items-start gap-3 ${masterEnabled ? "cursor-pointer" : "opacity-50 cursor-not-allowed"}`}>
              <input
                type="checkbox"
                name="marketingEmailsEnabled"
                checked={marketingEnabled}
                disabled={!masterEnabled}
                onChange={(e) => setMarketingEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-surface-300 text-teal-700 focus:ring-teal-500"
              />
              <div className="text-sm">
                <span className="font-medium text-navy-900">Marketplace recommendations & product news</span>
                <p className="text-surface-500">
                  Occasional product announcements, safety tips, and feature updates.
                </p>
              </div>
            </label>
          </div>
        </div>

        {message && <p className="notice" role="status">{message}</p>}
        {error && <p className="p-3 bg-danger-light border border-red-200 text-xs font-medium text-danger-text" role="alert">{error}</p>}

        <Button type="submit" loading={pending}>Save notification preferences</Button>
      </form>
    </section>
  );
}

