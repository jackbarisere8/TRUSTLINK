import Link from "next/link";
import { requireAccountUser } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService } from "@/lib/domain/bookings";
import { dateLabel, money } from "@/lib/format";
import { TRUST_DISCLOSURES, paymentStatusLabel } from "@/lib/trust/disclosures";

export const metadata = { title: "Your transactions" };

function transactionStatusBadge(status: string) {
  switch (status) {
    case "SENT":
      return <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{paymentStatusLabel("SENT")}</span>;
    case "ACCEPTED":
      return <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">{paymentStatusLabel("ACCEPTED")}</span>;
    case "PAYMENT_RECORDED":
      return <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">{paymentStatusLabel("PAYMENT_RECORDED")}</span>;
    case "IN_PROGRESS":
      return <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">{paymentStatusLabel("IN_PROGRESS")}</span>;
    case "DELIVERY_SUBMITTED":
      return <span className="inline-flex items-center rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800">{paymentStatusLabel("DELIVERY_SUBMITTED")}</span>;
    case "REVISION_REQUESTED":
      return <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">{paymentStatusLabel("REVISION_REQUESTED")}</span>;
    case "COMPLETED":
      return <span className="inline-flex items-center rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-800">{paymentStatusLabel("COMPLETED")}</span>;
    case "DISPUTED":
      return <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">{paymentStatusLabel("DISPUTED")}</span>;
    case "CANCELLED":
      return <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">{paymentStatusLabel("CANCELLED")}</span>;
    default:
      return <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">{status.replaceAll("_", " ")}</span>;
  }
}

export default async function CustomerTransactionsPage() {
  const user = await requireAccountUser();
  const service = new BookingService(marketplaceDb);
  const transactions = await service.listCustomerTransactions(user.userId, { id: user.userId, type: "CUSTOMER" }).catch(() => []);

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-8 sm:pt-12">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Customer account / Transactions</p>
          <h1 className="interface-heading mt-2 text-[2.2rem] sm:text-[2.8rem]">Your transactions</h1>
          <p className="mt-2 text-sm text-surface-600">
            {TRUST_DISCLOSURES.paymentRecorded}
          </p>
        </div>
        <div>
          <Link
            href="/account/bookings"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            Manage booking requests
          </Link>
        </div>
      </div>

      {transactions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#dbe2e3] bg-surface-50 p-12 text-center">
          <h2 className="text-base font-semibold text-surface-900">No transactions recorded yet</h2>
          <p className="mt-2 text-sm text-surface-600 max-w-md mx-auto">
            Transactions appear here once a provider prepares terms for an accepted booking request, or when you receive a direct TrustLink agreement link.
          </p>
          <div className="mt-6 flex justify-center gap-4">
            <Link
              href="/providers"
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-900"
            >
              Find a provider
            </Link>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[#dbe2e3] rounded-lg border border-[#dbe2e3] bg-white overflow-hidden shadow-sm">
          {transactions.map((tx) => (
            <article
              key={tx.id}
              className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-surface-50/50 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-surface-900 text-base sm:text-lg">
                    <Link href={`/j/${tx.publicId}`} className="hover:text-teal-800 focus:underline">
                      {tx.service}
                    </Link>
                  </h2>
                  {transactionStatusBadge(tx.status)}
                </div>

                <p className="text-xs sm:text-sm text-surface-600">
                  Provider:{" "}
                  {tx.providerUsername ? (
                    <Link href={`/p/${tx.providerUsername}`} className="font-medium text-teal-800 hover:underline">
                      {tx.providerName}
                    </Link>
                  ) : (
                    <span className="font-medium text-surface-800">{tx.providerName}</span>
                  )}
                  {` • Amount: `}
                  <span className="font-semibold text-surface-900">{money(tx.price, tx.currency)}</span>
                  <span className="ml-1 text-surface-500">(reported)</span>
                </p>

                <p className="text-xs text-surface-500">
                  Transaction ref: <span className="font-mono">{tx.publicId}</span> • Initiated {dateLabel(tx.createdAt)}
                </p>
              </div>

              <div className="shrink-0 flex items-center gap-3">
                <Link
                  href={`/j/${tx.publicId}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-900 focus:outline-none focus:ring-2 focus:ring-teal-600 whitespace-nowrap"
                >
                  View agreement
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

