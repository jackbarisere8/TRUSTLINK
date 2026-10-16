import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { dateLabel } from "@/lib/format";
import { QueueRetryButton } from "@/components/admin/queue-retry-button";

export const dynamic = "force-dynamic";

export default async function QueuesAdminPage() {
  await requireAdmin();
  const obs = await marketplaceDb.getDeliveryObservability();

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="interface-heading mt-2 text-2xl sm:text-3xl">Delivery Queues & Dead-Letter Observability</h1>
        </div>
      </div>

      <p className="mt-2 text-xs text-surface-600">
        Monitor unified in-app notification dispatches, background transactional email worker throughput, and retry failed delivery attempts.
      </p>

      {/* Metrics Row */}
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">In-App Dispatches</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{obs.inAppTotal}</p>
          <p className="mt-0.5 text-xs text-surface-500">{obs.inAppUnread} unread notifications</p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Pending / Sending</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{obs.emailPending + obs.emailSending}</p>
          <p className="mt-0.5 text-xs text-surface-500">{obs.emailPending} pending, {obs.emailSending} active</p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Emails Delivered</p>
          <p className="mt-1 text-xl font-bold text-emerald-800">{obs.emailSent}</p>
          <p className="mt-0.5 text-xs text-surface-500">Completed successfully</p>
        </div>

        <div className="rounded-lg border border-surface-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Dead-Letter / Failed</p>
          <p className={`mt-1 text-xl font-bold ${obs.emailFailed > 0 ? "text-red-700" : "text-navy-900"}`}>
            {obs.emailFailed}
          </p>
          <p className="mt-0.5 text-xs text-surface-500">{obs.emailSuppressed} suppressed by user</p>
        </div>
      </div>

      {/* Failed Deliveries Table */}
      <section className="mt-10" aria-labelledby="failures-heading">
        <div className="flex items-center justify-between">
          <h2 id="failures-heading" className="text-sm font-semibold uppercase tracking-wider text-surface-700">
            Dead-Letter Queue (Recent Failures)
          </h2>
          <span className="text-xs text-surface-500">
            {obs.recentFailures.length} failed {obs.recentFailures.length === 1 ? "record" : "records"}
          </span>
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-surface-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-200 bg-surface-50 font-semibold text-surface-700">
              <tr>
                <th className="p-3.5">Recipient & Subject</th>
                <th className="p-3.5">Error Detail</th>
                <th className="p-3.5">Attempts</th>
                <th className="p-3.5">Last Attempted</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-200">
              {obs.recentFailures.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-surface-500">
                    No failed email deliveries in the dead-letter queue. All queues healthy.
                  </td>
                </tr>
              ) : (
                obs.recentFailures.map((failure) => (
                  <tr key={failure.id} className="hover:bg-surface-50/60">
                    <td className="p-3.5 max-w-xs">
                      <p className="font-semibold text-navy-900 truncate">{failure.recipientEmail}</p>
                      <p className="text-surface-600 truncate">{failure.subject}</p>
                    </td>
                    <td className="p-3.5 max-w-sm">
                      <p className="font-mono text-[11px] text-red-700 bg-red-50 p-1.5 rounded border border-red-100 line-clamp-2">
                        {failure.lastError || "SMTP / network timeout"}
                      </p>
                    </td>
                    <td className="p-3.5 font-medium text-navy-900">
                      {failure.attemptCount} / 3
                    </td>
                    <td className="p-3.5 text-surface-500">
                      {dateLabel(failure.updatedAt)}
                    </td>
                    <td className="p-3.5 text-right">
                      <QueueRetryButton deliveryId={failure.id} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

