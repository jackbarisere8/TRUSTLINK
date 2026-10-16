import { createHash, randomBytes } from "node:crypto";
import { createAggregate } from "../jobs";
import { ConflictError, DomainError } from "../errors";
import { requireBookingParticipant } from "./state-machine";
import { bookingMutationRequestSchema, createBookingSchema, declineBookingSchema, finalTermsSchema } from "./schemas";
import type { BookingRecord, CustomerBookingDetail, CustomerBookingItem, CustomerTransactionItem, MarketplaceActor, MarketplaceRepository, ProviderRequestDetail, ProviderRequestItem } from "./types";

export * from "./types";
export * from "./state-machine";

export const bookingRequestTtlMs = 72 * 60 * 60 * 1000;
export const bookingSlotHoldTtlMs = 24 * 60 * 60 * 1000;

const commandHash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const publicBookingId = () => randomBytes(12).toString("hex");

export class BookingService {
  constructor(private readonly repository: MarketplaceRepository, private readonly now: () => Date = () => new Date()) {}

  async request(actor: MarketplaceActor, input: unknown, requestInput: unknown) {
    if (actor.type !== "CUSTOMER") throw new DomainError("Sign in as a customer to request a booking.");
    const parsed = createBookingSchema.safeParse(input);
    const request = bookingMutationRequestSchema.safeParse(requestInput);
    if (!parsed.success) throw new DomainError(parsed.error.issues[0].message);
    if (!request.success || request.data.expectedVersion !== 0) throw new DomainError("Refresh before submitting this booking request.");
    if (parsed.data.providerId === actor.id) throw new DomainError("You cannot request your own provider service.");
    const now = this.now();
    const start = new Date(parsed.data.requestedStart);
    if (start.getTime() <= now.getTime()) throw new DomainError("Choose a booking time in the future.");
    const record: BookingRecord = {
      id: parsed.data.bookingId,
      publicId: publicBookingId(),
      customerId: actor.id,
      providerId: parsed.data.providerId,
      providerServiceId: parsed.data.providerServiceId,
      requestText: parsed.data.requestText,
      requestedStart: start.toISOString(),
      requestedEnd: new Date(start.getTime()+parsed.data.durationMinutes*60_000).toISOString(),
      timezone: "Africa/Lagos",
      durationMinutes: parsed.data.durationMinutes,
      locationMode: parsed.data.locationMode,
      ...(parsed.data.stateCode ? { stateCode: parsed.data.stateCode } : {}),
      ...(parsed.data.lgaCode ? { lgaCode: parsed.data.lgaCode } : {}),
      ...(parsed.data.broadArea ? { broadArea: parsed.data.broadArea } : {}),
      ...(parsed.data.privateAddress ? { privateAddress: parsed.data.privateAddress } : {}),
      ...(parsed.data.budgetMin ? { budgetMin: parsed.data.budgetMin } : {}),
      ...(parsed.data.budgetMax ? { budgetMax: parsed.data.budgetMax } : {}),
      currency: "NGN",
      status: "REQUESTED",
      version: 0,
      expiresAt: new Date(now.getTime()+bookingRequestTtlMs).toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    return this.repository.createBooking(record, actor, request.data, commandHash({ type: "REQUEST", input: parsed.data }));
  }

  async get(id: string, actor: MarketplaceActor) {
    const booking = await this.repository.getBooking(id, actor);
    if (!booking) throw new DomainError("Booking not found.");
    return booking;
  }

  async confirmation(publicId: string, actor: MarketplaceActor) {
    if (actor.type !== "CUSTOMER") throw new DomainError("Only the customer who made this request can view its confirmation.");
    if (!/^[a-f0-9]{24}$/.test(publicId)) throw new DomainError("Booking not found.");
    const confirmation = await this.repository.getBookingConfirmation(publicId, actor.id);
    if (!confirmation) throw new DomainError("Booking not found.");
    return confirmation;
  }

  list(actor: MarketplaceActor) { return this.repository.listBookings(actor); }

  async listProviderRequests(providerId: string, actor: MarketplaceActor): Promise<ProviderRequestItem[]> {
    if (actor.type !== "PROVIDER" || actor.id !== providerId) throw new DomainError("You don't have access to this provider request workspace.");
    return this.repository.listProviderRequests(providerId);
  }

  async getProviderRequest(bookingId: string, providerId: string, actor: MarketplaceActor): Promise<ProviderRequestDetail> {
    if (actor.type !== "PROVIDER" || actor.id !== providerId) throw new DomainError("You don't have access to this provider request.");
    const detail = await this.repository.getProviderRequest(bookingId, providerId);
    if (!detail) throw new DomainError("Booking request not found.");
    return detail;
  }

  async listCustomerBookings(customerId: string, actor: MarketplaceActor): Promise<CustomerBookingItem[]> {
    if (actor.type !== "CUSTOMER" || actor.id !== customerId) throw new DomainError("You don't have access to this customer booking workspace.");
    return this.repository.listCustomerBookings(customerId);
  }

  async getCustomerBooking(bookingId: string, customerId: string, actor: MarketplaceActor): Promise<CustomerBookingDetail> {
    if (actor.type !== "CUSTOMER" || actor.id !== customerId) throw new DomainError("Booking not found.");
    const detail = await this.repository.getCustomerBooking(bookingId, customerId);
    if (!detail) throw new DomainError("Booking not found.");
    return detail;
  }

  async listCustomerTransactions(customerId: string, actor: MarketplaceActor): Promise<CustomerTransactionItem[]> {
    if (actor.type !== "CUSTOMER" || actor.id !== customerId) throw new DomainError("You don't have access to this customer transaction workspace.");
    return this.repository.listCustomerTransactions(customerId);
  }

  private async transition(id: string, actor: MarketplaceActor, nextStatus: "DECLINED" | "CANCELLED", requestInput: unknown, reasonInput?: unknown) {
    const request = bookingMutationRequestSchema.safeParse(requestInput);
    if (!request.success) throw new DomainError("Refresh before updating this booking.");
    const current = await this.get(id, actor);
    requireBookingParticipant(current, actor);
    if ((nextStatus === "DECLINED" && actor.type !== "PROVIDER") || (nextStatus === "CANCELLED" && actor.type !== "CUSTOMER")) {
      throw new DomainError("You don't have permission to perform this booking action.");
    }
    let reason: string | undefined;
    if (reasonInput !== undefined) {
      const parsedReason = declineBookingSchema.safeParse(typeof reasonInput === "string" ? { reason: reasonInput } : reasonInput);
      if (!parsedReason.success) throw new DomainError(parsedReason.error.issues[0].message);
      reason = parsedReason.data.reason;
    }
    try {
      return await this.repository.transitionBooking(id, actor, nextStatus, request.data, commandHash({ type: nextStatus, reason }), this.now().toISOString(), reason);
    } catch (error) {
      if (error instanceof ConflictError) throw error;
      throw error;
    }
  }

  decline(id: string, actor: MarketplaceActor, request: unknown, reasonInput?: unknown) { return this.transition(id, actor, "DECLINED", request, reasonInput); }
  cancel(id: string, actor: MarketplaceActor, request: unknown, reasonInput?: unknown) { return this.transition(id, actor, "CANCELLED", request, reasonInput); }

  confirmLinkedTransaction(jobId: string, occurredAt = this.now().toISOString()) {
    return this.repository.confirmLinkedTransaction(jobId, occurredAt);
  }


  async prepareTerms(id: string, actor: MarketplaceActor, input: unknown, requestInput: unknown) {
    if (actor.type !== "PROVIDER") throw new DomainError("Only the selected provider can prepare final terms.");
    const terms = finalTermsSchema.safeParse(input);
    const request = bookingMutationRequestSchema.safeParse(requestInput);
    if (!terms.success) throw new DomainError(terms.error.issues[0].message);
    if (!request.success) throw new DomainError("Refresh before preparing final terms.");
    const booking = await this.get(id, actor);
    requireBookingParticipant(booking, actor);
    const context = await this.repository.getProviderConversionContext(booking);
    const created = createAggregate({
      creationId: booking.id,
      providerId: actor.id,
      title: context.serviceTitle,
      category: context.categoryName,
      scope: terms.data.scope,
      deliverables: terms.data.deliverables,
      price: terms.data.price,
      currency: "NGN",
      deadline: terms.data.deadline,
      revisions: terms.data.revisions,
      cancellationTerms: terms.data.cancellationTerms,
      sourceChannel: "TrustLink Marketplace",
      repeatUse: context.priorTransactionCount === 0 ? "FIRST" : "PROMPTED",
      providerLocation: context.providerLocation,
    });
    const result = await this.repository.convertBooking(
      id, actor, request.data,
      commandHash({ type: "TERMS_SENT", terms: terms.data }),
      created.aggregate, this.now().toISOString(),
    );
    return { ...result, token: result.replayed ? undefined : created.token };
  }

  expire(now = this.now()) { return this.repository.expireBookings(now.toISOString()); }
}
