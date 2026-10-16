import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { dateLabel } from "@/lib/format";
import type { AdminBookingItem } from "@/lib/domain/bookings";

export const dynamic = "force-dynamic";

export default async function BookingsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireAdmin();
  const { q = "", status = "", page = "1" } = await searchParams;
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const result = await marketplaceDb.searchAdminRecords<AdminBookingItem>("BOOKINGS", q, status || undefined, currentPage, 20);

  const statusBadge = (s: string) => {
    switch (s) {
      case "REQUESTED":
        return "bg-blue-50 text-blue-800 border-blue-200";
      case "TERMS_SENT":
        return "bg-purple-50 text-purple-800 border-purple-200";
      case "ACCEPTED":
        return "bg-emerald-50 text-emerald-800 border-emerald-200";
      case "DECLINED":
      case "CANCELLED":
        return "bg-surface-100 text-surface-700 border-surface-200";
      case "EXPIRED":
        return "bg-amber-50 text-amber-800 border-amber-200";
      default:
        return "bg-surface-50 text-surface-700 border-surface-200";
    }
  };

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="interface-heading mt-2 text-2xl sm:text-3xl">Marketplace Bookings</h1>
        </div>
        <div className="text-xs text-surface-500">
          Showing {result.items.length} of {result.total} bookings
        </div>
      </div>

      {/* Filter / Search Form */}
      <form method="GET" className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-surface-200 bg-white p-4">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search by public ID or booking UUID..."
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
            <option value="REQUESTED">Requested</option>
            <option value="TERMS_SENT">Terms Sent</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="DECLINED">Declined</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </div>
        <button
          type="submit"
          className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Filter
        </button>
        {(q || status) && (
          <Link href="/admin/bookings" className="text-xs text-surface-500 hover:text-navy-900">
            Clear
          </Link>
        )}
      </form>

      {/* Bookings Table */}
      <div className="mt-6 overflow-x-auto rounded-lg border border-surface-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-200 bg-surface-50 font-semibold text-surface-700">
            <tr>
              <th className="p-3.5">Public ID</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5">Participants</th>
              <th className="p-3.5">Requested Timing</th>
              <th className="p-3.5 text-right">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-200">
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-surface-500">
                  No bookings found matching your filters.
                </td>
              </tr>
            ) : (
              result.items.map((booking: AdminBookingItem) => (
                <tr key={booking.id} className="hover:bg-surface-50/60">
                  <td className="p-3.5 font-mono text-navy-900 font-semibold">
                    {booking.publicId}
                  </td>
                  <td className="p-3.5">
                    <span className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadge(booking.status)}`}>
                      {booking.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-surface-600 space-y-0.5">
                    <div>
                      <span className="font-medium text-navy-900">Customer:</span>{" "}
                      <span className="font-mono text-[11px]">{booking.customerId?.slice(0, 8)}…</span>
                    </div>
                    <div>
                      <span className="font-medium text-navy-900">Provider:</span>{" "}
                      <span className="font-mono text-[11px]">{booking.providerId?.slice(0, 8)}…</span>
                    </div>
                  </td>
                  <td className="p-3.5 text-surface-600">
                    <p className="font-medium text-navy-900">
                      {booking.requestedStart ? dateLabel(booking.requestedStart) : "—"}
                    </p>
                    <p className="text-[11px] text-surface-500">{booking.durationMinutes} minutes</p>
                  </td>
                  <td className="p-3.5 text-right text-surface-500">
                    {dateLabel(booking.createdAt)}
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
                href={`/admin/bookings?page=${result.page - 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
                className="rounded border border-surface-300 px-3 py-1 hover:bg-surface-50"
              >
                Previous
              </Link>
            )}
            {result.page < result.totalPages && (
              <Link
                href={`/admin/bookings?page=${result.page + 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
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

