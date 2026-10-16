import Link from "next/link";
import { requireProvider } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService, type BookingStatus, type ProviderRequestItem } from "@/lib/domain/bookings";
import { dateLabel, money } from "@/lib/format";

export const metadata = { title: "Booking requests" };

interface PageProps {
  searchParams: Promise<{ filter?: string }>;
}

const statusFilters: { label: string; value: string; status?: BookingStatus }[] = [
  { label: "All", value: "all" },
  { label: "New", value: "REQUESTED", status: "REQUESTED" },
  { label: "Awaiting customer", value: "TERMS_SENT", status: "TERMS_SENT" },
  { label: "Confirmed", value: "CONFIRMED", status: "CONFIRMED" },
  { label: "Declined", value: "DECLINED", status: "DECLINED" },
  { label: "Cancelled", value: "CANCELLED", status: "CANCELLED" },
  { label: "Expired", value: "EXPIRED", status: "EXPIRED" },
];

function statusBadge(item: ProviderRequestItem) {
  const status = item.booking.status;
  switch (status) {
    case "REQUESTED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
          {item.isUnread && <span className="h-1.5 w-1.5 rounded-full bg-blue-600" aria-label="Unread" />}
          New request
        </span>
      );
    case "TERMS_SENT":
      return (
        <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
          Terms sent
        </span>
      );
    case "CONFIRMED":
      return (
        <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
          Confirmed
        </span>
      );
    case "DECLINED":
      return (
        <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">
          Declined
        </span>
      );
    case "CANCELLED":
      return (
        <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
          Cancelled
        </span>
      );
    case "EXPIRED":
      return (
        <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">
          Expired
        </span>
      );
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

export default async function RequestsPage({ searchParams }: PageProps) {
  const user = await requireProvider();
  const service = new BookingService(marketplaceDb);
  const allRequests = await service.listProviderRequests(user.userId, { id: user.userId, type: "PROVIDER" });

  const params = await searchParams;
  const activeFilter = params.filter || "all";

  const filteredRequests = allRequests.filter(item => {
    if (activeFilter === "all") return true;
    return item.booking.status === activeFilter;
  });

  const countFor = (val: string) => {
    if (val === "all") return allRequests.length;
    return allRequests.filter(r => r.booking.status === val).length;
  };

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-8 sm:pt-12">
      <div className="mb-8">
        <p className="eyebrow">Requests</p>
        <h1 className="interface-heading mt-2 text-[2.2rem] sm:text-[2.8rem]">Booking requests</h1>
        <p className="mt-2 text-sm text-surface-600">
          Review incoming client requests for your published services, prepare binding terms, or decline unsuitable requests.
        </p>
      </div>

      {/* Filter Tabs */}
      <nav aria-label="Filter requests by status" className="mb-8 flex max-w-full gap-2 overflow-x-auto border-b border-[#dbe2e3] pb-3 text-sm font-medium">
        {statusFilters.map(filter => {
          const count = countFor(filter.value);
          const isActive = activeFilter === filter.value;
          return (
            <Link
              key={filter.value}
              href={filter.value === "all" ? "/dashboard/requests" : `/dashboard/requests?filter=${filter.value}`}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 transition ${
                isActive
                  ? "bg-teal-800 text-white shadow-sm"
                  : "text-surface-700 hover:bg-surface-100"
              }`}
            >
              <span>{filter.label}</span>
              <span className={`rounded-full px-1.5 py-0.2 text-xs font-semibold ${
                isActive ? "bg-teal-900 text-teal-100" : "bg-surface-200 text-surface-700"
              }`}>
                {count}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Request List */}
      {filteredRequests.length === 0 ? (
        <section aria-labelledby="empty-requests-heading" className="rounded-lg border border-[#dbe2e3] bg-white p-8 text-center shadow-sm sm:p-12">
          <h2 id="empty-requests-heading" className="text-lg font-semibold text-surface-900">No requests found</h2>
          <p className="mt-2 text-sm text-surface-600">
            {activeFilter === "all"
              ? "When customers request your published services, their requests will appear here."
              : `You have no ${activeFilter.toLowerCase().replace(/_/g, " ")} booking requests right now.`}
          </p>
          {activeFilter !== "all" && (
            <Link href="/dashboard/requests" className="quiet-link mt-4 inline-block text-sm font-semibold">
              View all requests
            </Link>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map(item => (
            <article
              key={item.booking.id}
              className={`min-w-0 overflow-hidden rounded-lg border bg-white p-5 shadow-sm transition hover:border-teal-700 sm:p-6 ${
                item.isUnread ? "border-blue-300 ring-1 ring-blue-200" : "border-[#dbe2e3]"
              }`}
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <h2 className="break-words text-lg font-semibold text-surface-900">
                      <Link href={`/dashboard/requests/${item.booking.id}`} className="hover:text-teal-800">
                        {item.serviceTitle}
                      </Link>
                    </h2>
                    {statusBadge(item)}
                  </div>
                  <p className="mt-1 text-sm text-surface-600">
                    From <strong className="font-semibold text-surface-900">{item.customerName}</strong>
                    {item.customerUsername && <span className="text-surface-500"> (@{item.customerUsername})</span>}
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="text-surface-500">{item.categoryName}</span>
                  </p>
                </div>
                <div className="shrink-0 text-left text-xs text-surface-500 sm:text-right">
                  <span>Requested {dateLabel(item.booking.createdAt)}</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#f0f3f4] pt-4 text-xs text-surface-700 sm:grid-cols-3">
                <div>
                  <span className="block font-semibold text-surface-900">Schedule</span>
                  <span className="mt-0.5 block">{formatSchedule(item.booking.requestedStart, item.booking.durationMinutes)}</span>
                </div>
                <div>
                  <span className="block font-semibold text-surface-900">Location</span>
                  <span className="mt-0.5 block">
                    {item.booking.locationMode === "REMOTE" ? (
                      "Remote service"
                    ) : (
                      <>
                        In-person ({[item.lgaName, item.stateName].filter(Boolean).join(", ") || "Physical location"})
                      </>
                    )}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-surface-900">Budget</span>
                  <span className="mt-0.5 block">{budgetText(item.booking.budgetMin, item.booking.budgetMax)}</span>
                </div>
              </div>

              <div className="mt-4 line-clamp-2 break-words text-sm text-surface-600">
                &ldquo;{item.booking.requestText}&rdquo;
              </div>

              <div className="mt-5 flex flex-col justify-between gap-3 border-t border-[#f0f3f4] pt-4 sm:flex-row sm:items-center">
                <div className="min-w-0 text-xs text-surface-500">
                  {item.booking.status === "REQUESTED" && (
                    <span>Expires {dateLabel(item.booking.expiresAt)}</span>
                  )}
                  {item.booking.status === "TERMS_SENT" && item.holdExpiresAt && (
                    <span className="text-amber-800">Slot hold active until {dateLabel(item.holdExpiresAt)}</span>
                  )}
                  {item.booking.status === "CONFIRMED" && item.linkedJobStatus && (
                    <span className="font-semibold text-emerald-800">
                      Transaction {item.linkedJobStatus.replace(/_/g, " ").toLowerCase()}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  {item.booking.linkedJobId && (
                    <Link
                      href={`/dashboard/jobs/${item.booking.linkedJobId}`}
                      className="quiet-link text-xs font-semibold"
                    >
                      View transaction
                    </Link>
                  )}
                  <Link
                    href={`/dashboard/requests/${item.booking.id}`}
                    className="inline-flex min-h-9 items-center justify-center rounded-md bg-teal-800 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-900"
                  >
                    View details &amp; respond
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

