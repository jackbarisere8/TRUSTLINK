import Link from "next/link";
import { requireAccountUser } from "@/lib/auth";
import { DomainError } from "@/lib/domain/errors";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService, type BookingEventType, type CustomerBookingDetail } from "@/lib/domain/bookings";
import { dateLabel, money } from "@/lib/format";
import { TRUST_DISCLOSURES } from "@/lib/trust/disclosures";
import { CancelBookingForm } from "@/components/customer/cancel-booking-form";
import AccountNotFound from "../../not-found";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  return {
    title: `Booking #${id.slice(0, 8)}`,
    robots: { index: false, follow: false },
  };
}

const eventDisplayNames: Record<BookingEventType, string> = {
  REQUEST_CREATED: "Booking request submitted",
  TERMS_SENT: "Provider sent agreement terms",
  SLOT_HOLD_CREATED: "24-hour slot hold activated",
  CLIENT_ACCEPTED_TRANSACTION: "You accepted agreement terms",
  SLOT_HOLD_CONFIRMED: "Booking slot confirmed",
  PROVIDER_DECLINED: "Provider declined request",
  CUSTOMER_CANCELLED: "You cancelled request",
  REQUEST_EXPIRED: "Booking request expired",
  SLOT_HOLD_RELEASED: "Slot hold released",
  TRANSACTION_CANCELLED: "Transaction cancelled",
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

export default async function CustomerBookingDetailPage({ params }: PageProps) {
  const user = await requireAccountUser();
  const { id } = await params;

  let detail: CustomerBookingDetail | null = null;
  try {
    const service = new BookingService(marketplaceDb);
    // The repository only returns records owned by this customer.
    detail = await service.getCustomerBooking(id, user.userId, { id: user.userId, type: "CUSTOMER" });
  } catch (error) {
    if (!(error instanceof DomainError) || error.message !== "Booking not found.") {
      throw error;
    }
  }
  if (!detail) return <AccountNotFound />;

  const { booking } = detail;
  const isRequested = booking.status === "REQUESTED";
  const isTermsSent = booking.status === "TERMS_SENT";
  const isConfirmed = booking.status === "CONFIRMED";
  const isDeclined = booking.status === "DECLINED";
  const isCancelled = booking.status === "CANCELLED";
  const isExpired = booking.status === "EXPIRED";

  // Check if policy permits cancellation
  const canCancel = isRequested || isTermsSent;

  // Extract cancel reason from event metadata if cancelled
  let cancellationReason: string | undefined;
  if (isCancelled) {
    const cancelEvent = detail.events.find(e => e.eventType === "CUSTOMER_CANCELLED");
    if (cancelEvent?.metadata && typeof cancelEvent.metadata.reason === "string") {
      cancellationReason = cancelEvent.metadata.reason;
    }
  }

  return (
    <main id="main-content" className="shell max-w-5xl pb-16 pt-8 sm:pt-12">
      {/* Back breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-6">
        <Link
          href="/account/bookings"
          className="inline-flex items-center text-sm font-semibold text-teal-800 hover:text-teal-900"
        >
          &larr; Back to all bookings
        </Link>
      </nav>

      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="interface-heading text-[2rem] sm:text-[2.6rem]">
              {detail.serviceTitle}
            </h1>
            {isRequested && (
              <span className="inline-flex items-center rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800">
                Pending provider
              </span>
            )}
            {isTermsSent && (
              <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                Terms sent — review needed
              </span>
            )}
            {isConfirmed && (
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                Confirmed
              </span>
            )}
            {isDeclined && (
              <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                Declined
              </span>
            )}
            {isCancelled && (
              <span className="inline-flex items-center rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700">
                Cancelled
              </span>
            )}
            {isExpired && (
              <span className="inline-flex items-center rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-600">
                Expired
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-surface-600">
            Booking ID: <span className="font-mono">{booking.id}</span> • Placed {dateLabel(booking.createdAt)}
          </p>
        </div>

        {isConfirmed && detail.linkedJobPublicId && (
          <Link
            href={`/j/${detail.linkedJobPublicId}`}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            Open transaction workspace
          </Link>
        )}
      </div>

      {/* State notification banner */}
      {isRequested && (
        <div className="mb-8 rounded-lg border border-blue-200 bg-blue-50/70 p-5 text-sm text-blue-900">
          <h2 className="font-semibold text-blue-950">Awaiting provider response</h2>
          <p className="mt-1 leading-relaxed">
            Your booking request has been sent to {detail.providerName}. A provisional time slot hold has been placed to protect your requested schedule. The provider will review your requirements and either send formal agreement terms or decline if unavailable.
          </p>
        </div>
      )}

      {isTermsSent && (
        <div className="mb-8 rounded-lg border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
          <h2 className="font-semibold text-amber-950">Agreement terms prepared for your review</h2>
          <p className="mt-1 leading-relaxed">
            {detail.providerName} has reviewed your request and prepared final terms for this engagement. Please review the deliverables, milestone price, and schedule below. Accepting terms confirms the booking and records your agreement. TrustLink does not hold or protect payments.
          </p>
        </div>
      )}

      {isDeclined && (
        <div className="mb-8 rounded-lg border border-gray-200 bg-gray-50 p-5 text-sm text-gray-800">
          <h2 className="font-semibold text-gray-900">This request was declined</h2>
          <p className="mt-1 leading-relaxed">
            The provider was unable to accept this booking request. Any held time slot has been released.
          </p>
          {booking.declineReason && (
            <div className="mt-3 rounded border border-gray-200 bg-white p-3">
              <span className="font-medium text-gray-700">Provider note:</span> &ldquo;{booking.declineReason}&rdquo;
            </div>
          )}
          <div className="mt-4">
            <Link href="/providers" className="font-semibold text-teal-800 hover:underline">
              Find another provider &rarr;
            </Link>
          </div>
        </div>
      )}

      {isCancelled && (
        <div className="mb-8 rounded-lg border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
          <h2 className="font-semibold text-rose-950">Booking request cancelled</h2>
          <p className="mt-1 leading-relaxed">
            This booking was cancelled. The provider has been notified and any reserved time slot was released.
          </p>
          {cancellationReason && (
            <div className="mt-3 rounded border border-rose-200 bg-white p-3 text-surface-800">
              <span className="font-medium text-surface-600">Your cancellation reason:</span> &ldquo;{cancellationReason}&rdquo;
            </div>
          )}
        </div>
      )}

      {isExpired && (
        <div className="mb-8 rounded-lg border border-zinc-200 bg-zinc-50 p-5 text-sm text-zinc-800">
          <h2 className="font-semibold text-zinc-900">Booking request expired</h2>
          <p className="mt-1 leading-relaxed">
            This request reached its expiration window without terms confirmation. You can browse active providers to submit a new request.
          </p>
          <div className="mt-4">
            <Link href="/providers" className="font-semibold text-teal-800 hover:underline">
              Browse providers &rarr;
            </Link>
          </div>
        </div>
      )}

      <div className="space-y-8">
        {/* Prepared Agreement Terms Card (when TERMS_SENT or terms available) */}
        {detail.linkedJobTerms && (
          <section
            aria-labelledby="terms-heading"
            className="rounded-lg border-2 border-teal-700 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#dbe2e3] pb-5">
              <div>
                <p className="eyebrow text-teal-800">Proposal</p>
                <h2 id="terms-heading" className="text-xl font-bold text-surface-900 sm:text-2xl">
                  Prepared agreement terms
                </h2>
                <p className="mt-1 text-base font-semibold text-teal-900">
                  {detail.linkedJobTerms.service}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs font-medium uppercase text-surface-500">Agreed price</p>
                <p className="text-2xl font-bold text-teal-800">
                  {money(detail.linkedJobTerms.price, detail.linkedJobTerms.currency)}
                </p>
                <p className="mt-1 max-w-[16rem] text-xs leading-5 text-surface-500">{TRUST_DISCLOSURES.paymentStatusMeaning}</p>
              </div>
            </div>

            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <h3 className="text-sm font-semibold text-surface-800">Scope of work</h3>
                <p className="mt-1 text-sm leading-relaxed text-surface-700 whitespace-pre-line">
                  {detail.linkedJobTerms.scope}
                </p>
              </div>

              {detail.linkedJobTerms.deliverables.length > 0 && (
                <div className="sm:col-span-2">
                  <h3 className="text-sm font-semibold text-surface-800">Deliverables</h3>
                  <ul className="mt-2 list-disc list-inside space-y-1 text-sm text-surface-700">
                    {detail.linkedJobTerms.deliverables.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-surface-800">Delivery deadline</h3>
                <p className="mt-1 text-sm text-surface-700">
                  {detail.linkedJobTerms.deadline}
                </p>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-surface-800">Included revisions</h3>
                <p className="mt-1 text-sm text-surface-700">
                  {detail.linkedJobTerms.revisionsIncluded} revision cycle{detail.linkedJobTerms.revisionsIncluded === 1 ? "" : "s"}
                </p>
              </div>

              <div className="sm:col-span-2">
                <h3 className="text-sm font-semibold text-surface-800">Cancellation & Refund terms</h3>
                <p className="mt-1 text-sm text-surface-700">
                  {detail.linkedJobTerms.cancellationTerms}
                </p>
              </div>
            </div>

            {/* Accept / Review CTA */}
            {detail.linkedJobPublicId && (
              <div className="mt-8 border-t border-[#dbe2e3] pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <p className="text-xs sm:text-sm text-surface-600">
                  {isTermsSent
                    ? "Clicking below opens the canonical agreement view where you can accept these terms and confirm the transaction."
                    : "This transaction is active in your customer workspace."}
                </p>
                <Link
                  href={`/j/${detail.linkedJobPublicId}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-teal-800 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-900 focus:outline-none focus:ring-2 focus:ring-teal-600 whitespace-nowrap"
                >
                  {isTermsSent ? "Review & accept agreement" : "Open transaction view"}
                </Link>
              </div>
            )}
          </section>
        )}

        {/* Provider Profile Summary */}
        <section aria-labelledby="provider-summary-heading" className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm sm:p-6">
          <h2 id="provider-summary-heading" className="text-base font-semibold text-surface-900">Provider details</h2>
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-lg font-semibold text-surface-900">{detail.providerName}</p>
              <p className="text-sm text-surface-600">@{detail.providerUsername}</p>
            </div>
            <Link
              href={`/p/${detail.providerUsername}`}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              View public profile
            </Link>
          </div>
        </section>

        {/* Booking Details */}
        <section aria-labelledby="booking-spec-heading" className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm sm:p-6">
          <h2 id="booking-spec-heading" className="text-base font-semibold text-surface-900">Request specifications</h2>
          <dl className="mt-4 divide-y divide-[#dbe2e3]">
            <div className="grid gap-1 py-3 sm:grid-cols-3">
              <dt className="text-sm font-medium text-surface-500">Service</dt>
              <dd className="text-sm text-surface-900 sm:col-span-2">
                {detail.serviceTitle} ({detail.serviceName})
              </dd>
            </div>

            <div className="grid gap-1 py-3 sm:grid-cols-3">
              <dt className="text-sm font-medium text-surface-500">Category</dt>
              <dd className="text-sm text-surface-900 sm:col-span-2">{detail.categoryName}</dd>
            </div>

            <div className="grid gap-1 py-3 sm:grid-cols-3">
              <dt className="text-sm font-medium text-surface-500">Requested timing</dt>
              <dd className="text-sm text-surface-900 sm:col-span-2">
                {formatSchedule(booking.requestedStart, booking.durationMinutes)}
              </dd>
            </div>

            <div className="grid gap-1 py-3 sm:grid-cols-3">
              <dt className="text-sm font-medium text-surface-500">Delivery mode</dt>
              <dd className="text-sm text-surface-900 sm:col-span-2">
                {booking.locationMode === "REMOTE" && "Remote (online collaboration)"}
                {booking.locationMode === "PROVIDER_LOCATION" && "At provider location"}
                {booking.locationMode === "CUSTOMER_LOCATION" && "At customer address"}
              </dd>
            </div>

            {(booking.stateCode || detail.stateName || booking.broadArea) && (
              <div className="grid gap-1 py-3 sm:grid-cols-3">
                <dt className="text-sm font-medium text-surface-500">Location / Area</dt>
                <dd className="text-sm text-surface-900 sm:col-span-2">
                  {[booking.broadArea, detail.lgaName, detail.stateName].filter(Boolean).join(", ")}
                </dd>
              </div>
            )}

            {booking.privateAddress && (
              <div className="grid gap-1 py-3 sm:grid-cols-3">
                <dt className="text-sm font-medium text-surface-500">Customer address</dt>
                <dd className="text-sm text-surface-900 sm:col-span-2">
                  {booking.privateAddress}
                </dd>
              </div>
            )}

            <div className="grid gap-1 py-3 sm:grid-cols-3">
              <dt className="text-sm font-medium text-surface-500">Budget range</dt>
              <dd className="text-sm text-surface-900 sm:col-span-2">
                {budgetText(booking.budgetMin, booking.budgetMax)}
              </dd>
            </div>

            <div className="grid gap-1 py-3 sm:grid-cols-3">
              <dt className="text-sm font-medium text-surface-500">Your request message</dt>
              <dd className="text-sm text-surface-900 sm:col-span-2 whitespace-pre-line">
                {booking.requestText}
              </dd>
            </div>
          </dl>
        </section>

        {/* Cancellation capability where policy permits */}
        {canCancel && (
          <CancelBookingForm
            bookingId={booking.id}
            expectedVersion={booking.version}
          />
        )}

        {/* Audit trail / Timeline */}
        <section aria-labelledby="timeline-heading" className="rounded-lg border border-[#dbe2e3] bg-white p-5 shadow-sm sm:p-6">
          <h2 id="timeline-heading" className="text-base font-semibold text-surface-900">Activity timeline</h2>
          <div className="mt-4 flow-root">
            <ol className="-mb-8">
              {detail.events.map((event, idx) => {
                const isLast = idx === detail.events.length - 1;
                const label = eventDisplayNames[event.eventType] || event.eventType;
                const date = new Intl.DateTimeFormat("en-GB", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Africa/Lagos",
                }).format(new Date(event.occurredAt));

                return (
                  <li key={event.id} className="relative pb-8">
                    {!isLast && (
                      <span
                        className="absolute left-4 top-4 -ml-px h-full w-0.5 bg-gray-200"
                        aria-hidden="true"
                      />
                    )}
                    <div className="relative flex space-x-3">
                      <div>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-50 ring-4 ring-white">
                          <span className="h-2 w-2 rounded-full bg-teal-700" />
                        </span>
                      </div>
                      <div className="flex min-w-0 flex-1 justify-between space-x-4 pt-1.5">
                        <div>
                          <p className="text-sm font-medium text-surface-900">{label}</p>
                          {event.metadata && typeof event.metadata.reason === "string" && (
                            <p className="mt-0.5 text-xs text-surface-600">
                              Reason: &ldquo;{event.metadata.reason}&rdquo;
                            </p>
                          )}
                        </div>
                        <div className="whitespace-nowrap text-right text-xs text-surface-500">
                          <time dateTime={event.occurredAt}>{date}</time>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </div>
    </main>
  );
}

