import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import type { AdminProviderItem } from "@/lib/domain/bookings";
import { ProviderModerationControl } from "@/components/admin/provider-moderation-control";

export const dynamic = "force-dynamic";

export default async function ProvidersAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireAdmin();
  const { q = "", status = "", page = "1" } = await searchParams;
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const result = await marketplaceDb.searchAdminRecords<AdminProviderItem>("PROVIDERS", q, status || undefined, currentPage, 20);

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 className="interface-heading mt-2 text-2xl sm:text-3xl">Provider Moderation & Directory</h1>
        </div>
        <div className="text-xs text-surface-500">
          Showing {result.items.length} of {result.total} providers
        </div>
      </div>

      {/* Filter / Search Form */}
      <form method="GET" className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-surface-200 bg-white p-4">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search by name or username..."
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
            <option value="APPROVED">Approved</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="REJECTED">Rejected</option>
            <option value="DRAFT">Draft</option>
          </select>
        </div>
        <button
          type="submit"
          className="rounded bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Filter
        </button>
        {(q || status) && (
          <Link href="/admin/providers" className="text-xs text-surface-500 hover:text-navy-900">
            Clear
          </Link>
        )}
      </form>

      {/* Providers Table */}
      <div className="mt-6 overflow-x-auto rounded-lg border border-surface-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-surface-200 bg-surface-50 font-semibold text-surface-700">
            <tr>
              <th className="p-3.5">Provider</th>
              <th className="p-3.5">Headline</th>
              <th className="p-3.5">Moderation</th>
              <th className="p-3.5">Directory</th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-200">
            {result.items.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-surface-500">
                  No providers found matching your filters.
                </td>
              </tr>
            ) : (
              result.items.map((provider: AdminProviderItem) => (
                <tr key={provider.userId} className="hover:bg-surface-50/60">
                  <td className="p-3.5">
                    <p className="font-semibold text-navy-900">{provider.displayName}</p>
                    <Link
                      href={`/p/${encodeURIComponent(provider.username)}`}
                      className="text-surface-500 hover:text-teal-800"
                      target="_blank"
                    >
                      @{provider.username} ↗
                    </Link>
                  </td>
                  <td className="p-3.5 max-w-xs truncate text-surface-600">
                    {provider.headline || "—"}
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                        provider.moderationStatus === "APPROVED"
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : provider.moderationStatus === "SUSPENDED"
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-red-50 text-red-800 border border-red-200"
                      }`}
                    >
                      {provider.moderationStatus}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium ${
                        provider.marketplaceStatus === "PUBLISHED"
                          ? "text-teal-900"
                          : "text-surface-500"
                      }`}
                    >
                      {provider.marketplaceStatus}
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    <ProviderModerationControl
                      providerId={provider.userId}
                      currentStatus={provider.moderationStatus}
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
                href={`/admin/providers?page=${result.page - 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
                className="rounded border border-surface-300 px-3 py-1 hover:bg-surface-50"
              >
                Previous
              </Link>
            )}
            {result.page < result.totalPages && (
              <Link
                href={`/admin/providers?page=${result.page + 1}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}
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

