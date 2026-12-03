import Link from "next/link";
import { requireAccountUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService, type CustomerBookingItem } from "@/lib/domain/bookings";
import { Button } from "@/components/ui/button";
import { dateLabel, money } from "@/lib/format";

export const metadata = { title: "Your account" };

function customerStatusBadge(status: CustomerBookingItem["booking"]["status"]) {
  switch (status) {
    case "REQUESTED":
      return <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">Pending provider</span>;
    case "TERMS_SENT":
      return <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Terms sent — review needed</span>;
    case "CONFIRMED":
      return <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Confirmed</span>;
    case "DECLINED":
      return <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">Declined</span>;
    case "CANCELLED":
      return <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">Cancelled</span>;
    case "EXPIRED":
      return <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">Expired</span>;
  }
}

export default async function AccountPage() {
  const user = await requireAccountUser();
  const bundle = await db.getProfileBundleByUserId(user.userId);
  if (!bundle) return null;

  const service = new BookingService(marketplaceDb);
  const [bookings, transactions] = await Promise.all([
    service.listCustomerBookings(user.userId, { id: user.userId, type: "CUSTOMER" }).catch(() => []),
    service.listCustomerTransactions(user.userId, { id: user.userId, type: "CUSTOMER" }).catch(() => []),
  ]);

  const termsSentBookings = bookings.filter(b => b.booking.status === "TERMS_SENT");
  const activeBookings = bookings.filter(b => b.booking.status === "REQUESTED" || b.booking.status === "TERMS_SENT");
  const confirmedBookings = bookings.filter(b => b.booking.status === "CONFIRMED");

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-8 sm:pt-12">
      <div className="mb-8 max-w-2xl">
        <p className="eyebrow">Customer account</p>
        <h1 className="interface-heading mt-3 text-[2.5rem] sm:text-[3.2rem]">Welcome, {bundle.profile.displayName}</h1>
        <p className="mt-4 text-sm leading-7 text-surface-700">
          Manage your booking requests, review provider terms, and monitor active service transactions.
        </p>
      </div>

      {/* Pending actions notification */}
      {termsSentBookings.length > 0 && (
        <section aria-labelledby="pending-actions-heading" className="mb-8 rounded-lg border border-amber-300 bg-amber-50 p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="pending-actions-heading" className="text-base font-semibold text-amber-900">
                Action required: Agreement terms ready ({termsSentBookings.length})
              </h2>
              <p className="mt-1 text-sm text-amber-800">
                {termsSentBookings.length === 1
                  ? `${termsSentBookings[0].providerName} prepared agreement terms for "${termsSentBookings[0].serviceTitle}". Review terms to confirm your booking.`
                  : "You have multiple booking requests with prepared provider terms awaiting your review."}
              </p>
            </div>
            <Link
              href={termsSentBookings.length === 1 ? `/account/bookings/${termsSentBookings[0].booking.id}` : "/account/bookings?status=TERMS_SENT"}
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-amber-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-600 whitespace-nowrap"
            >
              Review terms
            </Link>
          </div>
        </section>
      )}

      {/* Metrics overview */}
      <section aria-label="Account activity overview" className="mb-10 grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-[#dbe2e3] bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Active requests</p>
          <p className="mt-2 text-3xl font-bold text-surface-900">{activeBookings.length}</p>
          <p className="mt-1 text-xs text-surface-500">Awaiting provider or review</p>
        </div>
        <div className="rounded-lg border border-[#dbe2e3] bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Confirmed bookings</p>
          <p className="mt-2 text-3xl font-bold text-teal-800">{confirmedBookings.length}</p>
          <p className="mt-1 text-xs text-surface-500">Accepted agreements</p>
        </div>
        <div className="rounded-lg border border-[#dbe2e3] bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-surface-500">Service transactions</p>
          <p className="mt-2 text-3xl font-bold text-surface-900">{transactions.length}</p>
          <p className="mt-1 text-xs text-surface-500">TrustLink transactions</p>
        </div>
      </section>

      {/* Recent Bookings */}
      <section className="mb-10 border-t border-[#dbe2e3] pt-8" aria-labelledby="recent-bookings-heading">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
          <div>
            <h2 id="recent-bookings-heading" className="text-xl font-semibold text-surface-900">Recent booking requests</h2>
            <p className="text-sm text-surface-600">Track provider responses and prepared agreements.</p>
          </div>
          <Link href="/account/bookings" className="text-sm font-semibold text-teal-800 hover:text-teal-900">
            View all bookings &rarr;
          </Link>
        </div>

        {bookings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#dbe2e3] bg-surface-50 p-8 text-center">
            <p className="text-sm text-surface-600">No booking requests placed yet.</p>
            <p className="mt-1 text-xs text-surface-500">Search published provider services across Nigeria and request work directly. Provider details are self-provided.</p>
            <Link
              href="/providers"
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              Find a provider
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-[#dbe2e3] rounded-lg border border-[#dbe2e3] bg-white overflow-hidden">
            {bookings.slice(0, 3).map((item) => (
              <div key={item.booking.id} className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-surface-900 text-sm sm:text-base">{item.serviceTitle}</span>
                    {customerStatusBadge(item.booking.status)}
                  </div>
                  <p className="mt-1 text-xs sm:text-sm text-surface-600">
                    Provider: <span className="font-medium text-surface-800">{item.providerName}</span>
                    {item.categoryName && ` • ${item.categoryName}`}
                  </p>
                  <p className="mt-1 text-xs text-surface-500">
                    Requested: {dateLabel(item.booking.requestedStart)}
                    {item.booking.budgetMax && ` • Budget: Up to ${money(item.booking.budgetMax)}`}
                  </p>
                </div>
                <div className="shrink-0 flex items-center gap-3">
                  <Link
                    href={`/account/bookings/${item.booking.id}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    View details
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Transactions */}
      <section className="mb-10 border-t border-[#dbe2e3] pt-8" aria-labelledby="recent-transactions-heading">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
          <div>
            <h2 id="recent-transactions-heading" className="text-xl font-semibold text-surface-900">Recent transactions</h2>
            <p className="text-sm text-surface-600">Secure milestones, payments, and deliverables.</p>
          </div>
          <Link href="/account/transactions" className="text-sm font-semibold text-teal-800 hover:text-teal-900">
            View all transactions &rarr;
          </Link>
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#dbe2e3] bg-surface-50 p-8 text-center">
            <p className="text-sm text-surface-600">No active transactions yet.</p>
            <p className="mt-1 text-xs text-surface-500">
              When a provider prepares terms for an accepted booking or you receive a TrustLink agreement, it will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#dbe2e3] rounded-lg border border-[#dbe2e3] bg-white overflow-hidden">
            {transactions.slice(0, 3).map((item) => (
              <div key={item.id} className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-surface-900 text-sm sm:text-base">{item.service}</span>
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                      {item.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm text-surface-600">
                    Provider: <span className="font-medium text-surface-800">{item.providerName}</span>
                    {` • ${money(item.price, item.currency)}`}
                  </p>
                  <p className="mt-1 text-xs text-surface-500">Created: {dateLabel(item.createdAt)}</p>
                </div>
                <div className="shrink-0 flex items-center gap-3">
                  <Link
                    href={`/j/${item.publicId}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    View agreement
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Account Details & Provider access */}
      <section className="border-t border-[#dbe2e3] pt-8" aria-labelledby="provider-access-heading">
        <h2 id="provider-access-heading" className="text-xl font-semibold text-surface-900">Provider access</h2>
        {user.providerEnabled ? (
          <>
            <p className="mt-2 max-w-xl text-sm leading-7 text-surface-600">
              Your provider workspace is enabled. You can switch between customer and provider contexts without creating another account.
            </p>
            <Button className="mt-4" href="/dashboard">Open provider workspace</Button>
          </>
        ) : (
          <>
            <p className="mt-2 max-w-xl text-sm leading-7 text-surface-600">
              Offer services with the same TrustLink account. Only a professional headline and broad service area are needed to create a private provider draft.
            </p>
            <Button className="mt-4" href="/account/become-provider">Become a provider</Button>
          </>
        )}
      </section>
    </main>
  );
}
