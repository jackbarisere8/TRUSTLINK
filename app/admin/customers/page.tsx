import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import type { AdminCustomerItem } from "@/lib/domain/bookings";

export const dynamic = "force-dynamic";

export default async function CustomersAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  await requireAdmin();
  const { q = "", page = "1" } = await searchParams;
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const result = await marketplaceDb.searchAdminRecords<AdminCustomerItem>("CUSTOMERS", q, undefined, currentPage, 20);

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="interface-heading mt-2 text-2xl sm:text-3xl">Customer Directory</h1>
        </div>
        <div className="text-xs text-surface-500">
          Showing {result.items.length} of {result.total} customers
        </div>
      </div>

      {/* Filter / Search Form */}
      <form method="GET" className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-surface-200 bg-white p-4">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search by customer name or username..."
            className="w-full rounded border border-surface-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Search
        </button>
        {q && (
          <Link href="/admin/customers" className="text-xs text-surface-500 hover:text-navy-900">
            Clear
          </Link>
        )}
      </form>

      {/* Customers Table */}
      <div className="mt-6 overflow-x-auto rounded-lg border border-surface-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-200 bg-surface-50 font-semibold text-surface-700">
            <tr>
              <th className="p-3.5">Customer Name</th>
              <th className="p-3.5">Username / Identifier</th>
              <th className="p-3.5">User ID</th>
              <th className="p-3.5 text-right">Bookings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-200">
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-surface-500">
                  No customers found matching your search.
                </td>
              </tr>
            ) : (
              result.items.map((customer: AdminCustomerItem) => (
                <tr key={customer.userId} className="hover:bg-surface-50/60">
                  <td className="p-3.5 font-semibold text-navy-900">
                    {customer.displayName}
                  </td>
                  <td className="p-3.5 text-surface-600">
                    @{customer.username}
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-surface-500">
                    {customer.userId}
                  </td>
                  <td className="p-3.5 text-right font-medium text-navy-900">
                    {customer.bookingCount ?? 0}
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
                href={`/admin/customers?page=${result.page - 1}&q=${encodeURIComponent(q)}`}
                className="rounded border border-surface-300 px-3 py-1 hover:bg-surface-50"
              >
                Previous
              </Link>
            )}
            {result.page < result.totalPages && (
              <Link
                href={`/admin/customers?page=${result.page + 1}&q=${encodeURIComponent(q)}`}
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

