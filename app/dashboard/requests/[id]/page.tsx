import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProvider } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService, type BookingEventType, type ProviderRequestDetail } from "@/lib/domain/bookings";
import { dateLabel, money } from "@/lib/format";
import { PrepareTermsForm } from "@/components/provider/prepare-terms-form";
import { DeclineRequestForm } from "@/components/provider/decline-request-form";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  return { title: `Request #${id.slice(0, 8)}` };
}

const eventDisplayNames: Record<BookingEventType, string> = {
  REQUEST_CREATED: "Request submitted by customer",
  TERMS_SENT: "Final terms sent by provider",
  SLOT_HOLD_CREATED: "24-hour slot hold active",
  CLIENT_ACCEPTED_TRANSACTION: "Customer accepted terms",
  SLOT_HOLD_CONFIRMED: "Booking slot confirmed",
  PROVIDER_DECLINED: "Request declined by provider",
  CUSTOMER_CANCELLED: "Request cancelled by customer",
  REQUEST_EXPIRED: "Request expired",
  SLOT_HOLD_RELEASED: "Slot hold released",
  TRANSACTION_CANCELLED: "Linked transaction cancelled",
};

function formatSchedule(start: string, durationMinutes: number) {
  const d = new Date(start);
  if (Number.isNaN(d.getTime())) return start;
  const dateStr = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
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

export default async function RequestDetailPage({ params }: PageProps) {
  const user = await requireProvider();
  const { id } = await params;

  let detail: ProviderRequestDetail;
  try {
    const service = new BookingService(marketplaceDb);
    detail = await service.getProviderRequest(id, user.userId, { id: user.userId, type: "PROVIDER" });
  } catch {
    notFound();
  }

  const { booking } = detail;
  const isRequested = booking.status === "REQUESTED";
  const isTermsSent = booking.status === "TERMS_SENT";
  const isConfirmed = booking.status === "CONFIRMED";
  const isDeclined = booking.status === "DECLINED";
  const isCancelled = booking.status === "CANCELLED";
  const isExpired = booking.status === "EXPIRED";

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-8 sm:pt-12">
      {/* Back button */}
      <div className="mb-6">
        <Link href="/dashboard/requests" className="quiet-link inline-flex items-center gap-1 text-sm font-semibold">
          <span aria-hidden="true">&larr;</span> Back to booking requests
        </Link>
      </div>

      {/* Header */}
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-[#dbe2e3] pb-6 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="break-words text-2xl font-semibold text-surface-900 sm:text-3xl">
              Request for {detail.serviceTitle}
            </h1>
            <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
              isRequested ? "bg-blue-100 text-blue-800" :
              isTermsSent ? "bg-amber-100 text-amber-800" :
              isConfirmed ? "bg-emerald-100 text-emerald-800" :
              isDeclined ? "bg-gray-100 text-gray-700" :
              isCancelled ? "bg-rose-100 text-rose-700" : "bg-zinc-100 text-zinc-600"
            }`}>
              {booking.status.replace(/_/g, " ")}
            </span>
          </div>
          <p className="mt-2 text-sm text-surface-600">
            From <strong className="font-semibold text-surface-900">{detail.customerName}</strong>
            {detail.customerUsername && <span className="text-surface-500"> (@{detail.customerUsername})</span>}
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Category: {detail.categoryName}</span>
          </p>
        </div>

        <div className="shrink-0 text-left text-xs text-surface-500 sm:text-right">
          <div>Request ID: <code className="font-mono text-xs">{booking.id.slice(0, 8)}</code></div>
          <div className="mt-1">Received {dateLabel(booking.createdAt)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Main Column */}
        <div className="space-y-8 lg:col-span-2">
          {/* Customer Request Details Card */}
          <section aria-labelledby="request-details-heading" className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm sm:p-6">
            <h2 id="request-details-heading" className="text-lg font-semibold text-surface-900">
              Customer request details
            </h2>

            <div className="mt-4 rounded-md border border-surface-200 bg-surface-50 p-4">
              <span className="block text-xs font-semibold uppercase tracking-wider text-surface-500">
                Work description
              </span>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-surface-800">
                {booking.requestText}
              </p>
            </div>

            <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-[#f0f3f4] pt-4 sm:grid-cols-2 text-sm">
              <div>
                <dt className="text-xs font-semibold text-surface-500">Requested schedule</dt>
                <dd className="mt-1 font-medium text-surface-900">
                  {formatSchedule(booking.requestedStart, booking.durationMinutes)}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold text-surface-500">Customer budget</dt>
                <dd className="mt-1 font-medium text-surface-900">
                  {budgetText(booking.budgetMin, booking.budgetMax)}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold text-surface-500">Delivery mode</dt>
                <dd className="mt-1 font-medium text-surface-900">
                  {booking.locationMode === "REMOTE" && "Remote delivery"}
                  {booking.locationMode === "PROVIDER_LOCATION" && "At provider location"}
                  {booking.locationMode === "CUSTOMER_LOCATION" && "At customer location"}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-semibold text-surface-500">Service area</dt>
                <dd className="mt-1 font-medium text-surface-900">
                  {booking.locationMode === "REMOTE"
                    ? "Remote (Any location)"
                    : [detail.lgaName, detail.stateName].filter(Boolean).join(", ") || "Physical location"}
                </dd>
              </div>

              {booking.broadArea && (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold text-surface-500">Broad area</dt>
                  <dd className="mt-1 text-surface-900">{booking.broadArea}</dd>
                </div>
              )}

              {/* Private address - Privacy preserved per spec */}
              <div className="sm:col-span-2 rounded-md border p-3 text-xs leading-5">
                <dt className="font-semibold text-surface-700">Client physical address</dt>
                {isConfirmed && booking.privateAddress ? (
                  <dd className="mt-1 text-sm font-medium text-surface-900">
                    {booking.privateAddress}
                  </dd>
                ) : (
                  <dd className="mt-1 text-surface-500">
                    Private physical address is withheld until booking terms are accepted and confirmed.
                  </dd>
                )}
              </div>
            </dl>
          </section>

          {/* State-specific Action Sections */}
          {isRequested && (
            <div className="space-y-6">
              <PrepareTermsForm
                bookingId={booking.id}
                expectedVersion={booking.version}
                serviceTitle={detail.serviceTitle}
                initialScope={booking.requestText}
                initialDeliverables={[detail.serviceTitle]}
                initialPrice={booking.budgetMin || booking.budgetMax || ""}
                initialDeadline={booking.requestedStart.slice(0, 10)}
              />

              <DeclineRequestForm
                bookingId={booking.id}
                expectedVersion={booking.version}
              />
            </div>
          )}

          {isTermsSent && (
            <section aria-labelledby="terms-sent-heading" className="rounded-lg border border-amber-300 bg-amber-50/70 p-6 shadow-sm">
              <h2 id="terms-sent-heading" className="text-lg font-semibold text-amber-900">
                Awaiting customer acceptance
              </h2>
              <p className="mt-2 text-sm text-amber-800">
                You have sent final terms for this request. A canonical transaction has been created and the requested slot is temporarily held.
              </p>
              {detail.holdExpiresAt && (
                <p className="mt-3 text-xs font-medium text-amber-900">
                  Slot hold expires: <time dateTime={detail.holdExpiresAt}>{dateLabel(detail.holdExpiresAt)}</time>.
                  If the customer does not accept before this time, the hold and terms will expire automatically.
                </p>
              )}
              {booking.linkedJobId && (
                <div className="mt-5 flex flex-wrap gap-4">
                  <Link
                    href={`/dashboard/jobs/${booking.linkedJobId}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-900"
                  >
                    View transaction workspace
                  </Link>
                  {detail.linkedJobPublicId && (
                    <Link
                      href={`/j/${detail.linkedJobPublicId}`}
                      target="_blank"
                      className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-semibold text-surface-800 hover:bg-surface-50"
                    >
                      View public agreement
                    </Link>
                  )}
                </div>
              )}
            </section>
          )}

          {isConfirmed && (
            <section aria-labelledby="confirmed-heading" className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-6 shadow-sm">
              <h2 id="confirmed-heading" className="text-lg font-semibold text-emerald-900">
                Booking confirmed!
              </h2>
              <p className="mt-2 text-sm text-emerald-800">
                The customer reviewed and accepted your terms. This booking and its calendar slot are confirmed.
              </p>
              <p className="mt-3 text-xs leading-5 text-emerald-900">
                All further active work, deliveries, revision reviews, payments, disputes, and completion are managed in the canonical transaction workspace.
              </p>
              {booking.linkedJobId && (
                <div className="mt-5">
                  <Link
                    href={`/dashboard/jobs/${booking.linkedJobId}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-900"
                  >
                    Open transaction workspace
                  </Link>
                </div>
              )}
            </section>
          )}

          {isDeclined && (
            <section aria-labelledby="declined-heading" className="rounded-lg border border-gray-300 bg-gray-50 p-6 shadow-sm">
              <h2 id="declined-heading" className="text-lg font-semibold text-gray-900">
                Request declined
              </h2>
              <p className="mt-2 text-sm text-gray-700">
                You declined this booking request. Any reserved availability has been released.
              </p>
              {booking.declineReason && (
                <div className="mt-4 rounded-md border border-gray-200 bg-white p-3 text-xs text-gray-800">
                  <strong className="block font-semibold">Reason:</strong>
                  <p className="mt-1">{booking.declineReason}</p>
                </div>
              )}
            </section>
          )}

          {isCancelled && (
            <section aria-labelledby="cancelled-heading" className="rounded-lg border border-rose-300 bg-rose-50 p-6 shadow-sm">
              <h2 id="cancelled-heading" className="text-lg font-semibold text-rose-900">
                Request cancelled
              </h2>
              <p className="mt-2 text-sm text-rose-800">
                The customer cancelled this request. Any associated slot hold was released.
              </p>
            </section>
          )}

          {isExpired && (
            <section aria-labelledby="expired-heading" className="rounded-lg border border-zinc-300 bg-zinc-50 p-6 shadow-sm">
              <h2 id="expired-heading" className="text-lg font-semibold text-zinc-900">
                Request expired
              </h2>
              <p className="mt-2 text-sm text-zinc-700">
                This request expired before terms were sent or accepted. Availability has been returned to your schedule.
              </p>
            </section>
          )}
        </div>

        {/* Sidebar Column: Timeline Events */}
        <div className="space-y-6">
          <section aria-labelledby="timeline-heading" className="rounded-lg border border-[#dbe2e3] bg-white p-6 shadow-sm">
            <h2 id="timeline-heading" className="text-base font-semibold text-surface-900">
              Booking history
            </h2>
            <p className="mt-1 text-xs text-surface-500">
              Immutable audit trail of recorded request transitions.
            </p>

            <ol className="mt-6 space-y-4 border-l border-[#dbe2e3] pl-4 text-xs">
              {detail.events.map((event) => (
                <li key={event.id} className="relative">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border border-white bg-teal-800" aria-hidden="true" />
                  <div className="font-semibold text-surface-900">
                    {eventDisplayNames[event.eventType] || event.eventType}
                  </div>
                  <time dateTime={event.occurredAt} className="mt-0.5 block text-surface-500">
                    {dateLabel(event.occurredAt)}
                  </time>
                  {event.metadata && typeof event.metadata === "object" && "reason" in event.metadata && (
                    <p className="mt-1 rounded bg-surface-50 p-2 text-surface-600">
                      Reason: {String(event.metadata.reason)}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </section>

          {/* Quick Help Card */}
          <section aria-labelledby="quick-help-heading" className="rounded-lg border border-[#dbe2e3] bg-surface-50 p-6">
            <h2 id="quick-help-heading" className="text-sm font-semibold text-surface-900">
              How booking conversion works
            </h2>
            <p className="mt-2 text-xs leading-5 text-surface-600">
              TrustLink converts booking requests into canonical transactions. The customer reviews the binding terms before acceptance. Payment is recorded directly and work delivery remains tracked by the immutable ledger.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}

