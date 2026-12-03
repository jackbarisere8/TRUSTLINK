import Link from "next/link";
import { requireAccountUser } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService, type BookingStatus, type CustomerBookingItem } from "@/lib/domain/bookings";
import { money } from "@/lib/format";

export const metadata = { title: "Your bookings" };

interface PageProps {
  searchParams: Promise<{ status?: string }>;
}

const statusFilters: { label: string; value: string; status?: BookingStatus }[] = [
  { label: "All", value: "all" },
  { label: "Requested", value: "REQUESTED", status: "REQUESTED" },
  { label: "Terms sent", value: "TERMS_SENT", status: "TERMS_SENT" },
  { label: "Confirmed", value: "CONFIRMED", status: "CONFIRMED" },
  { label: "Declined", value: "DECLINED", status: "DECLINED" },
  { label: "Cancelled", value: "CANCELLED", status: "CANCELLED" },
  { label: "Expired", value: "EXPIRED", status: "EXPIRED" },
];

function customerStatusBadge(status: BookingStatus) {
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

function formatSchedule(start: string, durationMinutes: number) {
  const d = new Date(start);
  if (Number.isNaN(d.getTime())) return start;
  const dateStr = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Lagos",
  }).format(d);
  const hours = Math.floor(durationMinutes / 60);
  const mins = durationMinutes % 60;
  const durationLabel = hours > 0 ? (mins > 0 ? `${hours}h ${mins}m` : `${hours}h`) : `${mins}m`;
  return `${dateStr} (${durationLabel})`;
}

function budgetText(min?: string, max?: string) {
  if (min && max && min !== max) return `${money(min)} – ${money(max)}`;
  if (min) return `From ${money(min)}`;
  if (max) return `Up to ${money(max)}`;
  return "Flexible / Quote required";
}

function locationText(item: CustomerBookingItem) {
  const { booking, stateName, lgaName } = item;
  if (booking.locationMode === "REMOTE") return "Remote (online)";
  const parts = [booking.broadArea, lgaName, stateName].filter(Boolean);
  return parts.length ? parts.join(", ") : "Onsite";
}

export default async function CustomerBookingsPage({ searchParams }: PageProps) {
  const user = await requireAccountUser();
  const { status: statusQuery } = await searchParams;
  const currentFilter = statusQuery || "all";

  const service = new BookingService(marketplaceDb);
  const allBookings = await service.listCustomerBookings(user.userId, { id: user.userId, type: "CUSTOMER" }).catch(() => []);

  const counts: Record<string, number> = { all: allBookings.length };
  for (const filter of statusFilters) {
    if (filter.status) {
      counts[filter.value] = allBookings.filter(b => b.booking.status === filter.status).length;
    }
  }

  const filteredBookings = currentFilter === "all"
    ? allBookings
    : allBookings.filter(b => b.booking.status === currentFilter);

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-8 sm:pt-12">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Customer account / Bookings</p>
          <h1 className="interface-heading mt-2 text-[2.2rem] sm:text-[2.8rem]">Your booking requests</h1>
          <p className="mt-2 text-sm text-surface-600">
            Track your service requests, review incoming agreements, and view booking history.
          </p>
        </div>
        <div>
          <Link
            href="/providers"
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            Find a provider
          </Link>
        </div>
      </div>

      {/* Filter Tabs with Badges */}
      <nav aria-label="Filter bookings by status" className="mb-8 flex gap-2 overflow-x-auto pb-2 border-b border-[#dbe2e3]">
        {statusFilters.map((tab) => {
          const isActive = currentFilter === tab.value;
          const count = counts[tab.value] ?? 0;
          return (
            <Link
              key={tab.value}
              href={tab.value === "all" ? "/account/bookings" : `/account/bookings?status=${tab.value}`}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                isActive
                  ? "bg-teal-800 text-white"
                  : "bg-surface-100 text-surface-700 hover:bg-surface-200"
              }`}
              aria-current={isActive ? "page" : undefined}
            >
              <span>{tab.label}</span>
              <span
                role="status"
                aria-live="polite"
                className={`rounded-full px-2 py-0.5 text-xs ${
                  isActive ? "bg-teal-900 text-white" : "bg-surface-200 text-surface-800"
                }`}
              >
                {count}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Bookings List */}
      {filteredBookings.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#dbe2e3] bg-surface-50 p-12 text-center">
          <h2 className="text-base font-semibold text-surface-900">
            {currentFilter === "all" ? "No booking requests yet" : `No ${currentFilter.toLowerCase().replace("_", " ")} bookings found`}
          </h2>
          <p className="mt-2 text-sm text-surface-600 max-w-md mx-auto">
            {currentFilter === "all"
              ? "Search published provider services on TrustLink and send direct booking requests for home, creative, and professional services. Provider details are self-provided."
              : `There are currently no booking requests matching the status "${currentFilter.toLowerCase().replace("_", " ")}".`}
          </p>
          <div className="mt-6 flex justify-center gap-4">
            {currentFilter !== "all" ? (
              <Link
                href="/account/bookings"
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50"
              >
                View all bookings
              </Link>
            ) : (
              <Link
                href="/providers"
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-900"
              >
                Browse providers
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBookings.map((item) => {
            const { booking } = item;
            const isHoldActive = item.holdStatus === "ACTIVE" && item.holdExpiresAt;

            return (
              <article
                key={booking.id}
                className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm transition-shadow hover:shadow-md sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-surface-900 sm:text-lg">
                        <Link href={`/account/bookings/${booking.id}`} className="hover:text-teal-800 focus:underline">
                          {item.serviceTitle}
                        </Link>
                      </h2>
                      {customerStatusBadge(booking.status)}
                      {isHoldActive && (
                        <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
                          Slot held
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-surface-600">
                      Provider:{" "}
                      <Link
                        href={`/p/${item.providerUsername}`}
                        className="font-medium text-teal-800 hover:underline"
                      >
                        {item.providerName}
                      </Link>
                      {item.categoryName && ` • ${item.categoryName}`}
                    </p>

                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-surface-600 sm:text-sm">
                      <div>
                        <span className="font-medium text-surface-500">When:</span>{" "}
                        {formatSchedule(booking.requestedStart, booking.durationMinutes)}
                      </div>
                      <div>
                        <span className="font-medium text-surface-500">Location:</span>{" "}
                        {locationText(item)}
                      </div>
                      <div>
                        <span className="font-medium text-surface-500">Budget:</span>{" "}
                        {budgetText(booking.budgetMin, booking.budgetMax)}
                      </div>
                    </div>

                    {booking.requestText && (
                      <p className="line-clamp-2 text-xs sm:text-sm text-surface-700 pt-1">
                        &ldquo;{booking.requestText}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="shrink-0 flex flex-row sm:flex-col items-center sm:items-end gap-2 pt-2 sm:pt-0">
                    <Link
                      href={`/account/bookings/${booking.id}`}
                      className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      View details
                    </Link>

                    {booking.status === "TERMS_SENT" && (
                      <Link
                        href={`/account/bookings/${booking.id}`}
                        className="inline-flex min-h-11 items-center justify-center rounded-md bg-amber-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-600"
                      >
                        Review terms
                      </Link>
                    )}

                    {booking.status === "CONFIRMED" && item.linkedJobPublicId && (
                      <Link
                        href={`/j/${item.linkedJobPublicId}`}
                        className="inline-flex min-h-11 items-center justify-center rounded-md bg-emerald-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        Transaction
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
