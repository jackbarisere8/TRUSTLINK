import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BookingDraftCleanup } from "@/components/provider/booking-draft-cleanup";
import { Footer } from "@/components/navigation/footer";
import { Navbar } from "@/components/navigation/navbar";
import { getCurrentUser } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService } from "@/lib/domain/bookings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Booking request sent | TrustLink", description: "Your saved TrustLink booking request." };

function money(value?: string) {
  return value ? `₦${Number(value).toLocaleString("en-NG")}` : "";
}

export default async function BookingConfirmationPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  if (!/^[a-f0-9]{24}$/.test(publicId)) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(`/bookings/${publicId}/confirmation`)}`);
  if (user.role === "ADMIN") notFound();

  let confirmation;
  try {
    confirmation = await new BookingService(marketplaceDb).confirmation(publicId, { id: user.userId, type: "CUSTOMER" });
  } catch {
    notFound();
  }
  const { booking } = confirmation;
  const requested = new Intl.DateTimeFormat("en-NG", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(booking.requestedStart));
  const location = booking.locationMode === "REMOTE" ? "Remote" : [confirmation.stateName, confirmation.lgaName, booking.broadArea].filter(Boolean).join(" · ") || "In person";
  const budget = booking.budgetMin ? `${money(booking.budgetMin)}${booking.budgetMax ? `–${money(booking.budgetMax)}` : ""}` : "Not provided";

  return <><Navbar/><main id="main-content" className="shell max-w-3xl pb-20 pt-10 sm:pt-16">
    <BookingDraftCleanup username={confirmation.providerUsername}/>
    <p className="eyebrow">Saved request / {booking.publicId}</p>
    <h1 className="page-heading mt-4 text-[2.7rem] sm:text-[3.8rem]">Your request was sent.</h1>
    <p className="mt-5 max-w-2xl text-base leading-7 text-surface-700">This page is loaded from the persisted booking record. The request is not yet a confirmed appointment and no payment has been taken.</p>

    <section className="mt-9 rounded border border-surface-200 bg-white p-6 sm:p-8" aria-labelledby="saved-request-heading">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold text-teal-800">{confirmation.categoryName}</p><h2 id="saved-request-heading" className="mt-2 text-2xl font-semibold">{confirmation.serviceTitle}</h2><p className="mt-1 text-sm text-surface-600">with {confirmation.providerName}</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">Request received</span></div>
      <dl className="mt-6 divide-y divide-surface-200 border-y border-surface-200 text-sm">
        <Row label="Requested time" value={`${requested} · Africa/Lagos`}/>
        <Row label="Duration" value={`${booking.durationMinutes} minutes`}/>
        <Row label="Delivery / area" value={location}/>
        <Row label="Budget" value={budget}/>
        <Row label="Request" value={booking.requestText}/>
        <Row label="Status" value={booking.status === "REQUESTED" ? "Requested — awaiting provider review" : booking.status}/>
      </dl>
    </section>

    <section className="mt-8 border-l-2 border-teal-700 pl-5"><h2 className="text-lg font-semibold">What happens next</h2><p className="mt-2 text-sm leading-6 text-surface-600">The provider can review this request and later send final scope, fee, deadline and cancellation terms. Only accepting those final TrustLink terms can confirm the booking.</p></section>
    <div className="mt-8 flex flex-wrap gap-4"><Link className="quiet-link text-sm font-semibold" href={`/p/${encodeURIComponent(confirmation.providerUsername)}`}>Back to provider profile</Link><Link className="quiet-link text-sm font-semibold" href="/providers">Find another provider</Link></div>
  </main><Footer/></>;
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="grid gap-1 py-4 sm:grid-cols-[11rem_1fr]"><dt className="font-semibold text-surface-600">{label}</dt><dd className="whitespace-pre-wrap break-words text-navy-900">{value}</dd></div>;
}
