import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { dateLabel } from "@/lib/format";
import type { AdminAuditLogRecord } from "@/lib/domain/bookings";

export const dynamic = "force-dynamic";

export default async function AuditAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireAdmin();
  const { q = "", status = "", page = "1" } = await searchParams;
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const result = await marketplaceDb.searchAdminRecords<AdminAuditLogRecord>("AUDIT_LOGS", q, status || undefined, currentPage, 20);

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="interface-heading mt-2 text-2xl sm:text-3xl">Administrative Audit Trail</h1>
        </div>
        <div className="text-xs text-surface-500">
          Showing {result.items.length} of {result.total} log entries
        </div>
      </div>

      <p className="mt-2 text-xs text-surface-600">
        Append-only record of administrative actions, moderation interventions, privacy decisions, report triage rulings, and operational changes.
      </p>

      {/* Filter / Search Form */}
      <form method="GET" className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-surface-200 bg-white p-4">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search by action or target ID..."
            className="w-full rounded border border-surface-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
          />
        </div>
        <div>
          <select
            name="status"
            defaultValue={status}
            className="rounded border border-surface-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
          >
            <option value="">All Target Types</option>
            <option value="PROVIDER">Provider</option>
            <option value="SERVICE">Service</option>
            <option value="REPORT">Report</option>
            <option value="BOOKING">Booking</option>
            <option value="JOB">Transaction</option>
            <option value="EVIDENCE">Evidence</option>
            <option value="PRIVACY">Privacy</option>
          </select>
        </div>
        <button
          type="submit"
          className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Filter
        </button>
        {(q || status) && (
          <Link href="/admin/audit" className="text-xs text-surface-500 hover:text-navy-900">
            Clear
          </Link>
        )}
      </form>

      {/* Audit Logs Table */}
      <div className="mt-6 overflow-x-auto rounded-lg border border-surface-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-200 bg-surface-50 font-semibold text-surface-700">
            <tr>
              <th className="p-3.5">Action & Target</th>
              <th className="p-3.5">Admin User</th>
              <th className="p-3.5">Reason & Details</th>
              <th className="p-3.5">Metadata</th>
              <th className="p-3.5 text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-200">
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-surface-500">
                  No audit log entries recorded yet.
                </td>
              </tr>
            ) : (
              result.items.map((log: AdminAuditLogRecord) => (
                <tr key={log.id} className="hover:bg-surface-50/60">
                  <td className="p-3.5">
                    <p className="font-semibold text-navy-900 font-mono text-[11px]">{log.action}</p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-surface-500">
                      <span className="font-semibold text-surface-700 uppercase">{log.targetType}</span>
                      <span>·</span>
                      <span className="font-mono">{log.targetId?.slice(0, 12)}…</span>
                    </div>
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-surface-600">
                    {log.adminUserId ? log.adminUserId.slice(0, 8) + "…" : "SYSTEM"}
                  </td>
                  <td className="p-3.5 max-w-xs text-surface-700">
                    {log.reason || "—"}
                  </td>
                  <td className="p-3.5 max-w-xs font-mono text-[10px] text-surface-500 truncate" title={JSON.stringify(log.metadata)}>
                    {log.metadata && Object.keys(log.metadata).length > 0 ? JSON.stringify(log.metadata) : "—"}
                  </td>
                  <td className="p-3.5 text-right text-surface-500 whitespace-nowrap">
                    {dateLabel(log.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {result.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between text-xs text-surface-600">
          <div>
            Page {result.page} of {result.totalPages}
          </div>
          <div className="flex gap-2">
            {result.page > 1 && (
              <Link
                href={`/admin/audit?page=${result.page - 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
                className="rounded border border-surface-300 px-3 py-1 hover:bg-surface-50"
              >
                Previous
              </Link>
            )}
            {result.page < result.totalPages && (
              <Link
                href={`/admin/audit?page=${result.page + 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
                className="rounded border border-surface-300 px-3 py-1 hover:bg-surface-50"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

