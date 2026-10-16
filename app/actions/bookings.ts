"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { BookingService } from "@/lib/domain/bookings";
import { publicError } from "@/lib/domain/errors";
import { consumeRateLimits, rateLimitPolicies } from "@/lib/security/rate-limit";
import { currentClientAddress } from "@/lib/security/request";

export type BookingRequestActionState = { error?: string };

const text = (form: FormData, key: string) => String(form.get(key) ?? "");
const optional = (form: FormData, key: string) => text(form, key) || undefined;

export async function requestBookingAction(_state: BookingRequestActionState, form: FormData): Promise<BookingRequestActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to send this booking request." };
  if (user.role === "ADMIN") return { error: "Administrator accounts cannot request provider services." };

  const bookingId = text(form, "bookingId");
  const limit = await consumeRateLimits([
    { scope: "booking.request.address", identifier: await currentClientAddress(), policy: rateLimitPolicies.bookingCreationAddress },
    { scope: "booking.request.customer", identifier: user.userId, policy: rateLimitPolicies.bookingCreationAccount },
  ]);
  if (!limit.allowed) return { error: "Too many booking attempts. Wait a few minutes and try again." };

  let publicId: string;
  try {
    const result = await new BookingService(marketplaceDb).request(
      { id: user.userId, type: "CUSTOMER" },
      {
        bookingId,
        providerId: text(form, "providerId"),
        providerServiceId: text(form, "providerServiceId"),
        requestText: text(form, "requestText"),
        requestedStart: text(form, "requestedStart"),
        durationMinutes: Number(text(form, "durationMinutes")),
        locationMode: text(form, "locationMode"),
        stateCode: optional(form, "stateCode"),
        lgaCode: optional(form, "lgaCode"),
        broadArea: optional(form, "broadArea"),
        budgetMin: optional(form, "budgetMin"),
        budgetMax: optional(form, "budgetMax"),
      },
      { id: text(form, "requestId"), expectedVersion: 0 },
    );
    publicId = result.booking.publicId;
  } catch (error) {
    return { error: publicError(error) };
  }

  redirect(`/bookings/${publicId}/confirmation`);
}

export async function declineBookingAction(
  bookingId: string,
  expectedVersion: number,
  requestId: string,
  reason?: string
) {
  const user = await getCurrentUser();
  if (!user) return { success: false as const, error: "Sign in to manage this booking request." };
  if (user.role !== "PROVIDER") return { success: false as const, error: "Only provider accounts can decline booking requests." };

  const limit = await consumeRateLimits([
    { scope: "booking.decline.address", identifier: await currentClientAddress(), policy: rateLimitPolicies.transactionAddress },
    { scope: "booking.decline.provider", identifier: user.userId, policy: rateLimitPolicies.bookingMutationRecord },
  ]);
  if (!limit.allowed) return { success: false as const, error: "Too many attempts. Wait a few minutes and try again." };

  try {
    const service = new BookingService(marketplaceDb);
    const result = await service.decline(
      bookingId,
      { id: user.userId, type: "PROVIDER" },
      { id: requestId, expectedVersion },
      reason ? { reason } : undefined,
    );
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/requests");
    revalidatePath(`/dashboard/requests/${bookingId}`);
    return { success: true as const, booking: result.booking, replayed: result.replayed };
  } catch (error) {
    return { success: false as const, error: publicError(error) };
  }
}

export async function cancelBookingAction(
  bookingId: string,
  expectedVersion: number,
  requestId: string,
  reason?: string
) {
  const user = await getCurrentUser();
  if (!user) return { success: false as const, error: "Sign in to manage this booking request." };
  if (user.role === "ADMIN") return { success: false as const, error: "Administrators cannot cancel customer bookings." };

  const limit = await consumeRateLimits([
    { scope: "booking.cancel.address", identifier: await currentClientAddress(), policy: rateLimitPolicies.transactionAddress },
    { scope: "booking.cancel.customer", identifier: user.userId, policy: rateLimitPolicies.bookingMutationRecord },
  ]);
  if (!limit.allowed) return { success: false as const, error: "Too many attempts. Wait a few minutes and try again." };

  try {
    const service = new BookingService(marketplaceDb);
    const result = await service.cancel(
      bookingId,
      { id: user.userId, type: "CUSTOMER" },
      { id: requestId, expectedVersion },
      reason ? { reason } : undefined,
    );
    revalidatePath("/account");
    revalidatePath("/account/bookings");
    revalidatePath(`/account/bookings/${bookingId}`);
    revalidatePath("/dashboard/requests");
    revalidatePath(`/dashboard/requests/${bookingId}`);
    return { success: true as const, booking: result.booking, replayed: result.replayed };
  } catch (error) {
    return { success: false as const, error: publicError(error) };
  }
}

export async function sendBookingTermsAction(
  bookingId: string,
  expectedVersion: number,
  requestId: string,
  termsInput: {
    scope: string;
    deliverables: string[];
    price: string;
    deadline: string;
    revisions: number;
    cancellationTerms: string;
    confirmed: true;
  }
) {
  const user = await getCurrentUser();
  if (!user) return { success: false as const, error: "Sign in to prepare terms for this booking." };
  if (user.role !== "PROVIDER") return { success: false as const, error: "Only provider accounts can prepare terms." };

  const limit = await consumeRateLimits([
    { scope: "booking.terms.address", identifier: await currentClientAddress(), policy: rateLimitPolicies.transactionAddress },
    { scope: "booking.terms.provider", identifier: user.userId, policy: rateLimitPolicies.bookingMutationRecord },
  ]);
  if (!limit.allowed) return { success: false as const, error: "Too many attempts. Wait a few minutes and try again." };

  try {
    const service = new BookingService(marketplaceDb);
    const result = await service.prepareTerms(
      bookingId,
      { id: user.userId, type: "PROVIDER" },
      termsInput,
      { id: requestId, expectedVersion },
    );
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/jobs");
    revalidatePath("/dashboard/requests");
    revalidatePath(`/dashboard/requests/${bookingId}`);
    return {
      success: true as const,
      booking: result.booking,
      replayed: result.replayed,
      linkedJobId: result.booking.linkedJobId,
      token: result.token,
    };
  } catch (error) {
    return { success: false as const, error: publicError(error) };
  }
}

