import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { dateLabel } from "@/lib/format";
import type { AdminReportItem } from "@/lib/domain/bookings";
import { ReportTriageControl } from "@/components/admin/report-triage-control";

export const dynamic = "force-dynamic";

export default async function ReportsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireAdmin();
  const { q = "", status = "", page = "1" } = await searchParams;
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const result = await marketplaceDb.searchAdminRecords<AdminReportItem>("REPORTS", q, status || undefined, currentPage, 20);

  const statusBadge = (s: string) => {
    switch (s) {
      case "PENDING":
        return "bg-amber-50 text-amber-800 border-amber-200";
      case "INVESTIGATING":
        return "bg-blue-50 text-blue-800 border-blue-200";
      case "ACTIONED":
        return "bg-emerald-50 text-emerald-800 border-emerald-200";
      case "DISMISSED":
        return "bg-surface-100 text-surface-700 border-surface-200";
      default:
        return "bg-surface-50 text-surface-700 border-surface-200";
    }
  };

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="interface-heading mt-2 text-2xl sm:text-3xl">Content Reports & Triage</h1>
        </div>
        <div className="text-xs text-surface-500">
          Showing {result.items.length} of {result.total} reports
        </div>
      </div>

      <p className="mt-2 text-xs text-surface-600">
        Investigate user-submitted flags against provider profiles, reviews, or service listings. Decisions are recorded in audit logs.
      </p>

      {/* Filter / Search Form */}
      <form method="GET" className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-surface-200 bg-white p-4">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search by target ID or reason..."
            className="w-full rounded border border-surface-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
          />
        </div>
        <div>
          <select
            name="status"
            defaultValue={status}
            className="rounded border border-surface-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="INVESTIGATING">Investigating</option>
            <option value="ACTIONED">Actioned</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
        </div>
        <button
          type="submit"
          className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Filter
        </button>
        {(q || status) && (
          <Link href="/admin/reports" className="text-xs text-surface-500 hover:text-navy-900">
            Clear
          </Link>
        )}
      </form>

      {/* Reports Table */}
      <div className="mt-6 overflow-x-auto rounded-lg border border-surface-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-200 bg-surface-50 font-semibold text-surface-700">
            <tr>
              <th className="p-3.5">Target</th>
              <th className="p-3.5">Reason & Details</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5">Reported</th>
              <th className="p-3.5 text-right">Triage Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-200">
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-surface-500">
                  No content reports found matching your filters.
                </td>
              </tr>
            ) : (
              result.items.map((report: AdminReportItem) => (
                <tr key={report.id} className="hover:bg-surface-50/60">
                  <td className="p-3.5 space-y-1">
                    <span className="inline-block rounded bg-surface-100 px-2 py-0.5 text-[10px] font-bold text-surface-700 uppercase">
                      {report.targetType}
                    </span>
                    <p className="font-mono text-[11px] text-surface-600 truncate max-w-[150px]" title={report.targetId}>
                      {report.targetId}
                    </p>
                  </td>
                  <td className="p-3.5 max-w-sm">
                    <p className="font-semibold text-navy-900">{report.reason}</p>
                    {report.details && (
                      <p className="mt-1 text-[11px] text-surface-600 line-clamp-2">
                        “{report.details}”
                      </p>
                    )}
                  </td>
                  <td className="p-3.5">
                    <span className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadge(report.status)}`}>
                      {report.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-surface-500">
                    {dateLabel(report.createdAt)}
                  </td>
                  <td className="p-3.5 text-right">
                    <ReportTriageControl
                      reportId={report.id}
                      currentStatus={report.status}
                    />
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
                href={`/admin/reports?page=${result.page - 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
                className="rounded border border-surface-300 px-3 py-1 hover:bg-surface-50"
              >
                Previous
              </Link>
            )}
            {result.page < result.totalPages && (
              <Link
                href={`/admin/reports?page=${result.page + 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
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

