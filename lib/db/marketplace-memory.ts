import "server-only";
import { randomUUID } from "node:crypto";
import type { JobAggregate } from "./repository";
import type { MarketplaceReportRecord, ProviderTrustMetrics } from "./types";
import { ConflictError, DomainError } from "../domain/errors";
import { authorizeBookingTransition, bookingSlotHoldTtlMs, requireBookingParticipant } from "../domain/bookings";
import type {
  BookingCommandResult, BookingConfirmation, BookingEventRecord, BookingMutationRequest, BookingRecord,
  BookingSlotHoldRecord, CustomerBookingDetail, CustomerBookingItem, CustomerTransactionItem,
  MarketplaceActor, MarketplaceRepository, ProviderConversionContext,
  ProviderRequestDetail, ProviderRequestItem,
  AdminAuditLogRecord, AdminSearchResult, SystemHealthStats,
} from "../domain/bookings";
import type { DeliveryObservabilityStats, EmailDeliveryRecord, InAppNotificationItem, ListNotificationsResult, NotificationPreferences } from "../domain/notifications/types";

type ProviderSeed = ProviderConversionContext & { id: string; name?: string; username?: string; capacity?: number; moderationStatus?: string; published?: boolean; headline?: string; };
type ServiceSeed = { id: string; providerId: string; title: string; serviceName?: string; categoryName: string; published?: boolean };
type CustomerSeed = { id: string; name?: string; username?: string };
export type MemoryMarketplaceSeed = { providers?: ProviderSeed[]; services?: ServiceSeed[]; customers?: CustomerSeed[] };

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryMarketplaceRepository implements MarketplaceRepository {
  private bookings = new Map<string,BookingRecord>();
  private events = new Map<string,BookingEventRecord[]>();
  private holds = new Map<string,BookingSlotHoldRecord>();
  private transactions = new Map<string,JobAggregate>();
  private providers = new Map<string,ProviderSeed>();
  private services = new Map<string,ServiceSeed>();
  private customers = new Map<string,CustomerSeed>();
  private inAppNotifications = new Map<string, InAppNotificationItem>();
  private notificationPreferences = new Map<string, NotificationPreferences>();
  private emailDeliveries = new Map<string, EmailDeliveryRecord>();
  private reports = new Map<string, MarketplaceReportRecord>();
  private auditLogs: AdminAuditLogRecord[] = [];
  private evidenceCleanups: Array<{ id: string; cleanedBy?: string; fileCount: number; details: string[]; createdAt: string }> = [];
  private failConversion = false;

  constructor(seed: MemoryMarketplaceSeed = {}) {
    for (const provider of seed.providers ?? []) this.providers.set(provider.id, clone(provider));
    for (const service of seed.services ?? []) this.services.set(service.id, clone(service));
    for (const customer of seed.customers ?? []) this.customers.set(customer.id, clone(customer));
  }


  simulateNextConversionFailure() { this.failConversion = true; }

  private visible(booking: BookingRecord, actor: MarketplaceActor) {
    requireBookingParticipant(booking, actor);
    const output = clone(booking);
    if (actor.type === "PROVIDER" && booking.status !== "CONFIRMED") delete output.privateAddress;
    return output;
  }

  async getBooking(id: string, actor: MarketplaceActor) {
    const booking = this.bookings.get(id);
    return booking ? this.visible(booking, actor) : null;
  }

  async getBookingConfirmation(publicId: string, customerId: string): Promise<BookingConfirmation | null> {
    const booking = [...this.bookings.values()].find(candidate => candidate.publicId === publicId && candidate.customerId === customerId);
    if (!booking) return null;
    const provider = this.providers.get(booking.providerId);
    const service = this.services.get(booking.providerServiceId);
    if (!provider || !service) return null;
    return {
      booking: clone(booking),
      providerUsername: provider.username ?? provider.id,
      providerName: provider.name ?? "Provider",
      serviceTitle: service.title,
      serviceName: service.serviceName ?? service.title,
      categoryName: service.categoryName,
    };
  }

  async listBookings(actor: MarketplaceActor) {
    return [...this.bookings.values()]
      .filter(booking => actor.type === "ADMIN" || (actor.type === "CUSTOMER" ? booking.customerId === actor.id : booking.providerId === actor.id))
      .sort((left,right) => right.createdAt.localeCompare(left.createdAt))
      .map(booking => this.visible(booking, actor));
  }

  private replay(bookingId: string, actor: MarketplaceActor, request: BookingMutationRequest, hash: string) {
    const event = this.events.get(bookingId)?.find(candidate => candidate.requestId === request.id);
    if (!event) return null;
    if (event.actorId !== actor.id || event.actorType !== actor.type || event.commandHash !== hash || event.expectedVersion !== request.expectedVersion) {
      throw new DomainError("This request identifier was already used for a different booking action.");
    }
    const booking = this.bookings.get(bookingId);
    if (!booking) throw new DomainError("Booking not found.");
    return { booking: this.visible(booking, actor), replayed: true } satisfies BookingCommandResult;
  }

  private append(bookingId: string, actorId: string, actorType: BookingEventRecord["actorType"], eventType: BookingEventRecord["eventType"], occurredAt: string, request?: BookingMutationRequest, hash?: string, metadata: Record<string,unknown> = {}) {
    const existing = this.events.get(bookingId) ?? [];
    existing.push({
      id: randomUUID(), bookingId, eventSequence: existing.length+1, actorId, actorType, eventType,
      ...(request ? { requestId: request.id, commandHash: hash, expectedVersion: request.expectedVersion } : {}),
      metadata: clone(metadata), occurredAt, createdAt: occurredAt,
    });
    this.events.set(bookingId, existing);
  }

  async createBooking(record: BookingRecord, actor: MarketplaceActor, request: BookingMutationRequest, hash: string) {
    const replay = this.replay(record.id, actor, request, hash);
    if (replay) return replay;
    if (actor.type !== "CUSTOMER" || record.customerId !== actor.id || record.version !== 0 || record.status !== "REQUESTED") {
      throw new DomainError("A new booking must belong to the signed-in customer.");
    }
    if (this.bookings.has(record.id)) throw new DomainError("That booking identifier is already in use.");
    if (record.providerId === actor.id) throw new DomainError("You cannot request your own provider service.");
    const service = this.services.get(record.providerServiceId);
    if (!service?.published || service.providerId !== record.providerId || !this.providers.has(record.providerId)) {
      throw new DomainError("The selected provider service is not bookable.");
    }
    this.bookings.set(record.id,clone(record));
    this.append(record.id,actor.id,"CUSTOMER","REQUEST_CREATED",record.createdAt,request,hash);
    this.dispatchNotification({
      recipientUserId: record.providerId,
      actorId: actor.id,
      actorType: "CUSTOMER",
      sourceType: "BOOKING",
      bookingId: record.id,
      notificationKind: "BOOKING_REQUEST_RECEIVED",
      title: "New booking request received",
      body: "A customer placed a booking request for your service.",
      deepLink: `/dashboard/requests/${record.id}`,
      isOperational: true,
      category: "BOOKING_UPDATES",
      createdAt: record.createdAt,
    });
    return { booking: clone(record), replayed: false };
  }

  private releaseHold(bookingId: string, status: "RELEASED" | "EXPIRED", occurredAt: string) {
    const hold = this.holds.get(bookingId);
    if (!hold || hold.status !== "ACTIVE") return;
    Object.assign(hold,{ status, expiresAt: undefined, releasedAt: occurredAt, updatedAt: occurredAt });
    this.append(bookingId,"system","SYSTEM","SLOT_HOLD_RELEASED",occurredAt,undefined,undefined,{ holdStatus: status });
  }

  async transitionBooking(id: string, actor: MarketplaceActor, nextStatus: "DECLINED" | "CANCELLED", request: BookingMutationRequest, hash: string, occurredAt: string, reason?: string) {
    const replay = this.replay(id,actor,request,hash);
    if (replay) return replay;
    const current = this.bookings.get(id);
    if (!current) throw new DomainError("Booking not found.");
    if (current.version !== request.expectedVersion) throw new ConflictError();
    const eventType = authorizeBookingTransition(current,actor,nextStatus);
    const next = clone(current);
    Object.assign(next,{
      status: nextStatus,
      version: next.version+1,
      holdExpiresAt: undefined,
      ...(nextStatus === "DECLINED" && reason ? { declineReason: reason } : {}),
      updatedAt: occurredAt,
    });
    this.bookings.set(id,next);
    this.append(id,actor.id,actor.type,eventType,occurredAt,request,hash,reason ? { reason } : {});
    this.releaseHold(id,"RELEASED",occurredAt);
    if (nextStatus === "DECLINED") {
      this.dispatchNotification({
        recipientUserId: current.customerId,
        actorId: actor.id,
        actorType: "PROVIDER",
        sourceType: "BOOKING",
        bookingId: id,
        notificationKind: "BOOKING_DECLINED",
        title: "Booking request declined",
        body: "The provider declined your booking request.",
        deepLink: `/account/bookings/${id}`,
        isOperational: true,
        category: "BOOKING_UPDATES",
        createdAt: occurredAt,
      });
    } else if (nextStatus === "CANCELLED") {
      this.dispatchNotification({
        recipientUserId: current.providerId,
        actorId: actor.id,
        actorType: "CUSTOMER",
        sourceType: "BOOKING",
        bookingId: id,
        notificationKind: "BOOKING_CANCELLED",
        title: "Booking request cancelled",
        body: "The customer cancelled their booking request. Any reserved slot has been released.",
        deepLink: `/dashboard/requests/${id}`,
        isOperational: true,
        category: "BOOKING_UPDATES",
        createdAt: occurredAt,
      });
    }
    return { booking: this.visible(next,actor), replayed: false };
  }


  async getProviderConversionContext(booking: BookingRecord) {
    const provider = this.providers.get(booking.providerId);
    const service = this.services.get(booking.providerServiceId);
    if (!provider || !service?.published || service.providerId !== booking.providerId) throw new DomainError("The selected provider service is not bookable.");
    return {
      providerLocation: provider.providerLocation,
      priorTransactionCount: provider.priorTransactionCount + [...this.transactions.values()].filter(transaction => transaction.job.providerId === booking.providerId).length,
      serviceTitle: service.title,
      categoryName: service.categoryName,
    };
  }

  async convertBooking(id: string, actor: MarketplaceActor, request: BookingMutationRequest, hash: string, aggregate: JobAggregate, occurredAt: string) {
    const replay = this.replay(id,actor,request,hash);
    if (replay) return replay;
    const current = this.bookings.get(id);
    if (!current) throw new DomainError("Booking not found.");
    requireBookingParticipant(current,actor);
    if (actor.type !== "PROVIDER" || current.providerId !== actor.id) throw new DomainError("Only the selected provider can prepare final terms.");
    if (current.status !== "REQUESTED") throw new DomainError("Only a requested booking can receive terms.");
    if (current.version !== request.expectedVersion) throw new ConflictError();
    if (Date.parse(current.expiresAt) <= Date.parse(occurredAt)) throw new DomainError("The booking request has expired.");
    if (aggregate.job.id !== current.id || aggregate.job.providerId !== actor.id) throw new DomainError("The converted transaction does not match this booking.");
    const provider = this.providers.get(actor.id);
    if (!provider) throw new DomainError("Provider profile not found.");
    await this.expireBookings(occurredAt);
    const overlaps = [...this.holds.values()].filter(hold => hold.providerId===actor.id && ["ACTIVE","CONFIRMED"].includes(hold.status) && Date.parse(hold.startsAt)<Date.parse(current.requestedEnd) && Date.parse(hold.endsAt)>Date.parse(current.requestedStart));
    if (overlaps.length >= (provider.capacity ?? 1)) throw new DomainError("The requested provider slot is no longer available.");
    if (this.transactions.has(aggregate.job.id)) throw new DomainError("This booking already has a transaction.");

    const next = clone(current);
    const holdExpiresAt = new Date(Date.parse(occurredAt)+bookingSlotHoldTtlMs).toISOString();
    Object.assign(next,{ status: "TERMS_SENT", version: next.version+1, linkedJobId: aggregate.job.id, holdExpiresAt, updatedAt: occurredAt });
    const hold: BookingSlotHoldRecord = {
      id: randomUUID(), bookingId: id, providerId: actor.id, startsAt: current.requestedStart, endsAt: current.requestedEnd,
      status: "ACTIVE", expiresAt: holdExpiresAt, createdAt: occurredAt, updatedAt: occurredAt,
    };
    if (this.failConversion) { this.failConversion=false; throw new Error("Simulated conversion persistence failure."); }
    this.transactions.set(aggregate.job.id,clone(aggregate));
    this.bookings.set(id,next);
    this.holds.set(id,hold);
    this.append(id,actor.id,"PROVIDER","TERMS_SENT",occurredAt,request,hash,{ jobId: aggregate.job.id });
    this.append(id,"system","SYSTEM","SLOT_HOLD_CREATED",occurredAt,undefined,undefined,{ expiresAt: holdExpiresAt });
    this.dispatchNotification({
      recipientUserId: current.customerId,
      actorId: actor.id,
      actorType: "PROVIDER",
      sourceType: "BOOKING",
      bookingId: id,
      jobId: aggregate.job.id,
      notificationKind: "BOOKING_TERMS_SENT",
      title: "Agreement terms prepared",
      body: "The provider prepared agreement terms for your booking request. Review the terms to proceed.",
      deepLink: `/account/bookings/${id}`,
      isOperational: true,
      category: "BOOKING_UPDATES",
      createdAt: occurredAt,
    });
    return { booking: this.visible(next,actor), replayed: false };
  }

  async expireBookings(now: string) {
    let changed=0;
    for (const current of [...this.bookings.values()]) {
      const expired = current.status === "REQUESTED" ? Date.parse(current.expiresAt)<=Date.parse(now) : current.status === "TERMS_SENT" && !!current.holdExpiresAt && Date.parse(current.holdExpiresAt)<=Date.parse(now);
      if (!expired) continue;
      const next=clone(current);
      Object.assign(next,{ status: "EXPIRED", version: next.version+1, holdExpiresAt: undefined, updatedAt: now });
      this.bookings.set(next.id,next);
      this.append(next.id,"system","SYSTEM","REQUEST_EXPIRED",now);
      this.releaseHold(next.id,"EXPIRED",now);
      changed++;
    }
    return changed;
  }

  confirmLinkedTransaction(jobId: string, occurredAt: string) {
    const current=[...this.bookings.values()].find(booking => booking.linkedJobId===jobId);
    if (!current) return;
    if (current.status === "CONFIRMED") return;
    const hold=this.holds.get(current.id);
    if (current.status!=="TERMS_SENT" || !hold || hold.status!=="ACTIVE" || !hold.expiresAt || Date.parse(hold.expiresAt)<=Date.parse(occurredAt)) {
      throw new DomainError("The linked booking hold is no longer active.");
    }
    const next=clone(current);Object.assign(next,{status:"CONFIRMED",version:next.version+1,holdExpiresAt:undefined,updatedAt:occurredAt});
    Object.assign(hold,{status:"CONFIRMED",expiresAt:undefined,updatedAt:occurredAt});
    this.bookings.set(next.id,next);
    this.append(next.id,next.customerId,"CUSTOMER","CLIENT_ACCEPTED_TRANSACTION",occurredAt,undefined,undefined,{jobId});
    this.append(next.id,"system","SYSTEM","SLOT_HOLD_CONFIRMED",occurredAt,undefined,undefined,{jobId});
    this.dispatchNotification({
      recipientUserId: next.providerId,
      sourceType: "BOOKING",
      bookingId: next.id,
      jobId,
      notificationKind: "BOOKING_CONFIRMED",
      title: "Booking confirmed",
      body: "The customer accepted the agreement terms and confirmed the booking.",
      deepLink: `/dashboard/jobs/${jobId}`,
      isOperational: true,
      category: "BOOKING_UPDATES",
      createdAt: occurredAt,
    });
  }

  async listProviderRequests(providerId: string): Promise<ProviderRequestItem[]> {
    return [...this.bookings.values()]
      .filter(booking => booking.providerId === providerId)
      .sort((a,b) => b.createdAt.localeCompare(a.createdAt))
      .map(booking => {
        const service = this.services.get(booking.providerServiceId);
        const customer = this.customers.get(booking.customerId);
        const hold = this.holds.get(booking.id);
        const transaction = booking.linkedJobId ? this.transactions.get(booking.linkedJobId) : undefined;
        return {
          booking: this.visible(booking, { id: providerId, type: "PROVIDER" }),
          customerName: customer?.name ?? "Customer One",
          customerUsername: customer?.username ?? "customer-one",
          serviceTitle: service?.title ?? "Service",
          serviceName: service?.serviceName ?? service?.title ?? "Service",
          categoryName: service?.categoryName ?? "General",
          ...(booking.stateCode ? { stateName: booking.stateCode } : {}),
          ...(booking.lgaCode ? { lgaName: booking.lgaCode } : {}),
          ...(hold ? { holdStatus: hold.status, holdExpiresAt: hold.expiresAt } : {}),
          ...(transaction ? { linkedJobStatus: transaction.job.status, linkedJobPublicId: transaction.job.publicId } : {}),
          isUnread: booking.providerReadAt === undefined && booking.status === "REQUESTED",
        };
      });
  }

  async getProviderRequest(bookingId: string, providerId: string): Promise<ProviderRequestDetail | null> {
    const booking = this.bookings.get(bookingId);
    if (!booking || booking.providerId !== providerId) return null;
    if (booking.providerReadAt === undefined) {
      booking.providerReadAt = new Date().toISOString();
    }
    const service = this.services.get(booking.providerServiceId);
    const customer = this.customers.get(booking.customerId);
    const hold = this.holds.get(booking.id);
    const transaction = booking.linkedJobId ? this.transactions.get(booking.linkedJobId) : undefined;
    return {
      booking: this.visible(booking, { id: providerId, type: "PROVIDER" }),
      customerName: customer?.name ?? "Customer One",
      customerUsername: customer?.username ?? "customer-one",
      serviceTitle: service?.title ?? "Service",
      serviceName: service?.serviceName ?? service?.title ?? "Service",
      categoryName: service?.categoryName ?? "General",
      ...(booking.stateCode ? { stateName: booking.stateCode } : {}),
      ...(booking.lgaCode ? { lgaName: booking.lgaCode } : {}),
      ...(hold ? { holdStatus: hold.status, holdExpiresAt: hold.expiresAt } : {}),
      ...(transaction ? { linkedJobStatus: transaction.job.status, linkedJobPublicId: transaction.job.publicId } : {}),
      isUnread: false,
      events: this.eventsFor(bookingId),
    };
  }

  async listCustomerBookings(customerId: string): Promise<CustomerBookingItem[]> {
    return [...this.bookings.values()]
      .filter(booking => booking.customerId === customerId)
      .sort((a,b) => b.createdAt.localeCompare(a.createdAt))
      .map(booking => {
        const service = this.services.get(booking.providerServiceId);
        const provider = this.providers.get(booking.providerId);
        const hold = this.holds.get(booking.id);
        const transaction = booking.linkedJobId ? this.transactions.get(booking.linkedJobId) : undefined;
        return {
          booking: clone(booking),
          providerName: provider?.name ?? "Provider",
          providerUsername: provider?.username ?? "provider",
          serviceTitle: service?.title ?? "Service",
          serviceName: service?.serviceName ?? service?.title ?? "Service",
          categoryName: service?.categoryName ?? "General",
          ...(booking.stateCode ? { stateName: booking.stateCode } : {}),
          ...(booking.lgaCode ? { lgaName: booking.lgaCode } : {}),
          ...(hold ? { holdStatus: hold.status, holdExpiresAt: hold.expiresAt } : {}),
          ...(transaction ? { linkedJobStatus: transaction.job.status, linkedJobPublicId: transaction.job.publicId } : {}),
        };
      });
  }

  async getCustomerBooking(bookingId: string, customerId: string): Promise<CustomerBookingDetail | null> {
    const booking = this.bookings.get(bookingId);
    if (!booking || booking.customerId !== customerId) return null;
    const service = this.services.get(booking.providerServiceId);
    const provider = this.providers.get(booking.providerId);
    const hold = this.holds.get(booking.id);
    const transaction = booking.linkedJobId ? this.transactions.get(booking.linkedJobId) : undefined;
    let linkedJobTerms: CustomerBookingDetail["linkedJobTerms"];
    if (transaction?.terms) {
      linkedJobTerms = {
        service: transaction.terms.service,
        scope: transaction.terms.scope,
        deliverables: transaction.terms.deliverables,
        price: transaction.terms.price,
        currency: transaction.terms.currency,
        deadline: transaction.terms.deadline,
        revisionsIncluded: transaction.terms.revisionsIncluded,
        cancellationTerms: transaction.terms.cancellationTerms,
      };
    }
    return {
      booking: clone(booking),
      providerName: provider?.name ?? "Provider",
      providerUsername: provider?.username ?? "provider",
      serviceTitle: service?.title ?? "Service",
      serviceName: service?.serviceName ?? service?.title ?? "Service",
      categoryName: service?.categoryName ?? "General",
      ...(booking.stateCode ? { stateName: booking.stateCode } : {}),
      ...(booking.lgaCode ? { lgaName: booking.lgaCode } : {}),
      ...(hold ? { holdStatus: hold.status, holdExpiresAt: hold.expiresAt } : {}),
      ...(transaction ? { linkedJobStatus: transaction.job.status, linkedJobPublicId: transaction.job.publicId } : {}),
      events: this.eventsFor(bookingId),
      ...(linkedJobTerms ? { linkedJobTerms } : {}),
    };
  }

  async listCustomerTransactions(customerId: string): Promise<CustomerTransactionItem[]> {
    const customerBookingJobIds = new Set(
      [...this.bookings.values()]
        .filter(b => b.customerId === customerId && b.linkedJobId)
        .map(b => b.linkedJobId!)
    );
    return [...this.transactions.values()]
      .filter(aggregate => customerBookingJobIds.has(aggregate.job.id) || aggregate.job.clientId === customerId)
      .sort((a,b) => b.job.createdAt.localeCompare(a.job.createdAt))
      .map(aggregate => {
        const provider = this.providers.get(aggregate.job.providerId);
        return {
          id: aggregate.job.id,
          publicId: aggregate.job.publicId,
          providerId: aggregate.job.providerId,
          providerName: provider?.name ?? "Provider",
          providerUsername: provider?.username ?? "",
          service: aggregate.terms.service,
          price: aggregate.terms.price,
          currency: aggregate.terms.currency,
          status: aggregate.job.status,
          createdAt: aggregate.job.createdAt,
          updatedAt: aggregate.job.updatedAt,
        };
      });
  }

  dispatchNotification(params: {
    recipientUserId: string;
    actorId?: string;
    actorType?: string;
    sourceType: "BOOKING" | "TRANSACTION" | "SYSTEM";
    bookingId?: string;
    jobId?: string;
    bookingEventId?: string;
    trustEventId?: string;
    notificationKind: string;
    title: string;
    body: string;
    deepLink: string;
    isOperational: boolean;
    category?: "BOOKING_UPDATES" | "TRANSACTION_UPDATES" | "MARKETING";
    createdAt?: string;
  }): string {
    const existing = [...this.inAppNotifications.values()].find(n => {
      if (params.bookingId && n.bookingId === params.bookingId && n.recipientUserId === params.recipientUserId && n.notificationKind === params.notificationKind) return true;
      if (params.jobId && n.jobId === params.jobId && n.recipientUserId === params.recipientUserId && n.notificationKind === params.notificationKind) return true;
      return false;
    });
    if (existing) return existing.id;

    const id = randomUUID();
    const createdAt = params.createdAt ?? new Date().toISOString();
    const notification: InAppNotificationItem = {
      id,
      recipientUserId: params.recipientUserId,
      actorId: params.actorId,
      actorType: params.actorType,
      sourceType: params.sourceType,
      bookingId: params.bookingId,
      jobId: params.jobId,
      notificationKind: params.notificationKind,
      title: params.title,
      body: params.body,
      deepLink: params.deepLink,
      isOperational: params.isOperational,
      readAt: null,
      createdAt,
    };
    this.inAppNotifications.set(id, notification);

    const prefs = this.notificationPreferences.get(params.recipientUserId);
    let suppressed = false;
    if (!params.isOperational) {
      if (prefs) {
        if (!prefs.emailNotificationsEnabled) suppressed = true;
        else if (params.category === "MARKETING" && !prefs.marketingEmailsEnabled) suppressed = true;
        else if (params.category === "BOOKING_UPDATES" && !prefs.bookingUpdatesEmail) suppressed = true;
        else if (params.category === "TRANSACTION_UPDATES" && !prefs.transactionUpdatesEmail) suppressed = true;
      } else if (params.category === "MARKETING") {
        suppressed = true;
      }
    }

    const deliveryId = randomUUID();
    const delivery: EmailDeliveryRecord = {
      id: deliveryId,
      notificationId: id,
      recipientEmail: `${params.recipientUserId}@example.test`,
      recipientUserId: params.recipientUserId,
      subject: params.title,
      bodyText: params.body,
      status: suppressed ? "SUPPRESSED_BY_PREFERENCE" : "PENDING",
      attemptCount: 0,
      maxAttempts: 3,
      createdAt,
      updatedAt: createdAt,
    };
    this.emailDeliveries.set(deliveryId, delivery);
    return id;
  }

  async listInAppNotifications(userId: string, options?: { limit?: number; offset?: number; unreadOnly?: boolean }): Promise<ListNotificationsResult> {
    const userNotifications = [...this.inAppNotifications.values()]
      .filter(n => n.recipientUserId === userId && (!options?.unreadOnly || n.readAt === null))
      .sort((a,b) => b.createdAt.localeCompare(a.createdAt));
    const totalCount = [...this.inAppNotifications.values()].filter(n => n.recipientUserId === userId).length;
    const unreadCount = [...this.inAppNotifications.values()].filter(n => n.recipientUserId === userId && n.readAt === null).length;
    const limit = options?.limit ?? 50;
    const offset = options?.offset ?? 0;
    return {
      notifications: userNotifications.slice(offset, offset + limit).map(clone),
      totalCount,
      unreadCount,
    };
  }

  async getUnreadNotificationCount(userId: string): Promise<number> {
    return [...this.inAppNotifications.values()].filter(n => n.recipientUserId === userId && n.readAt === null).length;
  }

  async markNotificationRead(notificationId: string, userId: string): Promise<boolean> {
    const notification = this.inAppNotifications.get(notificationId);
    if (!notification || notification.recipientUserId !== userId || notification.readAt !== null) return false;
    notification.readAt = new Date().toISOString();
    return true;
  }

  async markAllNotificationsRead(userId: string): Promise<number> {
    let count = 0;
    const now = new Date().toISOString();
    for (const notification of this.inAppNotifications.values()) {
      if (notification.recipientUserId === userId && notification.readAt === null) {
        notification.readAt = now;
        count++;
      }
    }
    return count;
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
    const existing = this.notificationPreferences.get(userId);
    if (existing) return clone(existing);
    const now = new Date().toISOString();
    const defaultPrefs: NotificationPreferences = {
      userId,
      emailNotificationsEnabled: true,
      marketingEmailsEnabled: false,
      bookingUpdatesEmail: true,
      transactionUpdatesEmail: true,
      createdAt: now,
      updatedAt: now,
    };
    this.notificationPreferences.set(userId, defaultPrefs);
    return clone(defaultPrefs);
  }

  async updateNotificationPreferences(userId: string, preferences: { emailNotificationsEnabled: boolean; marketingEmailsEnabled: boolean; bookingUpdatesEmail: boolean; transactionUpdatesEmail: boolean }): Promise<NotificationPreferences> {
    const now = new Date().toISOString();
    const updated: NotificationPreferences = {
      userId,
      ...preferences,
      createdAt: this.notificationPreferences.get(userId)?.createdAt ?? now,
      updatedAt: now,
    };
    this.notificationPreferences.set(userId, updated);
    return clone(updated);
  }

  async claimPendingEmailDeliveries(batchSize: number = 10): Promise<EmailDeliveryRecord[]> {
    const pending = [...this.emailDeliveries.values()]
      .filter(d => d.status === "PENDING" && d.attemptCount < d.maxAttempts)
      .sort((a,b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, batchSize);
    const now = new Date().toISOString();
    for (const item of pending) {
      item.status = "SENDING";
      item.updatedAt = now;
    }
    return pending.map(clone);
  }

  async completeEmailDelivery(deliveryId: string, outcome: { success: boolean; error?: string }) {
    const delivery = this.emailDeliveries.get(deliveryId);
    if (!delivery) throw new Error("Email delivery record not found");
    const now = new Date().toISOString();
    if (outcome.success) {
      delivery.status = "SENT";
      delivery.sentAt = now;
      delivery.attemptCount += 1;
      delivery.lastError = undefined;
      delivery.updatedAt = now;
    } else {
      delivery.attemptCount += 1;
      delivery.lastError = outcome.error;
      delivery.updatedAt = now;
      if (delivery.attemptCount >= delivery.maxAttempts) {
        delivery.status = "FAILED";
      } else {
        delivery.status = "PENDING";
      }
    }
    return {
      id: delivery.id,
      status: delivery.status,
      attemptCount: delivery.attemptCount,
      lastError: delivery.lastError,
      sentAt: delivery.sentAt,
    };
  }

  async getDeliveryObservability(): Promise<DeliveryObservabilityStats> {
    const deliveries = [...this.emailDeliveries.values()];
    const failures = deliveries
      .filter(d => d.status === "FAILED")
      .sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 20)
      .map(d => ({
        id: d.id,
        notificationId: d.notificationId,
        recipientEmail: d.recipientEmail,
        subject: d.subject,
        attemptCount: d.attemptCount,
        lastError: d.lastError,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      }));
    const totalInApp = this.inAppNotifications.size;
    const unreadInApp = [...this.inAppNotifications.values()].filter(n => n.readAt === null).length;
    return {
      inAppTotal: totalInApp,
      inAppUnread: unreadInApp,
      emailPending: deliveries.filter(d => d.status === "PENDING").length,
      emailSending: deliveries.filter(d => d.status === "SENDING").length,
      emailSent: deliveries.filter(d => d.status === "SENT").length,
      emailFailed: deliveries.filter(d => d.status === "FAILED").length,
      emailSuppressed: deliveries.filter(d => d.status === "SUPPRESSED_BY_PREFERENCE").length,
      recentFailures: failures,
    };
  }

  async getProviderTrustMetrics(providerId: string): Promise<ProviderTrustMetrics> {
    const completed = [...this.transactions.values()]
      .filter(t => t.job.providerId === providerId && t.job.status === "COMPLETED")
      .sort((a,b) => (b.job.completedAt || b.job.updatedAt).localeCompare(a.job.completedAt || a.job.updatedAt));

    const reviews = completed.flatMap(t => t.reviews.map(r => ({
      reviewId: r.id,
      jobPublicId: t.job.publicId,
      service: t.terms.service,
      rating: r.rating,
      comment: r.comment,
      submittedAt: r.submittedAt,
      providerResponse: r.providerResponse,
      providerRespondedAt: r.providerRespondedAt,
    }))).sort((a,b) => b.submittedAt.localeCompare(a.submittedAt));

    const timed = completed.filter(t => t.deliveries.length && /^\d{4}-\d{2}-\d{2}$/.test(t.terms.deadline));
    const onTime = timed.filter(t => {
      const lastDelivery = t.deliveries.at(-1)!;
      return Date.parse(lastDelivery.submittedAt) <= Date.parse(t.terms.deadline + "T23:59:59.999+01:00");
    });

    const clientKeys = completed.map(t => {
      if (t.job.clientId) return `account:${t.job.clientId}`;
      const email = t.job.clientEmail?.trim().toLowerCase();
      return email ? `self-reported-email:${email}` : undefined;
    });
    const clientCounts = new Map<string, number>();
    for (const key of clientKeys) if (key) clientCounts.set(key, (clientCounts.get(key) || 0) + 1);

    const completedServices = [...new Set(completed.map(t => t.terms.service.trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b));

    const jobs = completed.slice(0, 6).map(t => ({
      publicId: t.job.publicId,
      title: t.terms.service,
      category: t.terms.serviceCategory,
      scope: t.terms.scope,
      completedAt: t.job.completedAt,
      rating: t.reviews[0]?.rating,
      comment: t.reviews[0]?.comment,
    }));

    return {
      completedJobsCount: completed.length,
      reviewCount: reviews.length,
      averageRating: reviews.length ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1) : "—",
      repeatClientCount: completed.length && clientKeys.every(Boolean)
        ? [...clientCounts.values()].filter(count => count > 1).length
        : "—",
      onTimeJobsCount: timed.length,
      onTimeRate: timed.length ? Math.round(onTime.length / timed.length * 100) + "%" : "—",
      completedServices,
      reviews: reviews.slice(0, 10),
      jobs,
    };
  }

  async respondToReview(providerId: string, reviewId: string, response: string): Promise<{ reviewId: string; providerResponse: string; providerRespondedAt: string }> {
    const cleaned = response.trim();
    if (!cleaned) throw new DomainError("Response cannot be empty.");
    if (cleaned.length > 2000) throw new DomainError("Response cannot exceed 2000 characters.");

    for (const transaction of this.transactions.values()) {
      const review = transaction.reviews.find(r => r.id === reviewId);
      if (review) {
        if (transaction.job.providerId !== providerId) {
          throw new DomainError("You are not authorized to respond to this review.");
        }
        if (review.providerResponse) {
          throw new DomainError("A response has already been submitted for this review.");
        }
        const now = new Date().toISOString();
        review.providerResponse = cleaned;
        review.providerRespondedAt = now;
        return {
          reviewId,
          providerResponse: cleaned,
          providerRespondedAt: now,
        };
      }
    }
    throw new DomainError("Review not found.");
  }

  async reportContent(
    reporterUserId: string | null,
    targetType: "PROVIDER_PROFILE" | "REVIEW" | "SERVICE",
    targetId: string,
    reason: "INAPPROPRIATE_CONTENT" | "SPAM" | "FRAUD_OR_SCAM" | "HARASSMENT" | "OTHER",
    details?: string
  ): Promise<{ reportId: string; status: string }> {
    const validReasons = ["INAPPROPRIATE_CONTENT", "SPAM", "FRAUD_OR_SCAM", "HARASSMENT", "OTHER"];
    if (!validReasons.includes(reason)) {
      throw new DomainError("Invalid report reason.");
    }
    const cleanedDetails = details?.trim() || undefined;
    if (cleanedDetails && cleanedDetails.length > 2000) {
      throw new DomainError("Details cannot exceed 2000 characters.");
    }
    const reportId = randomUUID();
    const now = new Date().toISOString();
    this.reports.set(reportId, {
      id: reportId,
      reporterUserId,
      targetType,
      targetId,
      reason,
      details: cleanedDetails,
      status: "PENDING",
      createdAt: now,
      updatedAt: now,
    });
    return {
      reportId,
      status: "PENDING",
    };
  }

  async moderateProvider(adminId: string, providerId: string, action: "SUSPEND" | "REINSTATE" | "REJECT", reason: string) {
    const provider = this.providers.get(providerId);
    if (!provider) throw new DomainError("Provider not found.");
    const prevStatus = provider.moderationStatus ?? "DRAFT";
    let newStatus: string;
    if (action === "SUSPEND") newStatus = "SUSPENDED";
    else if (action === "REINSTATE") newStatus = "APPROVED";
    else if (action === "REJECT") newStatus = "REJECTED";
    else throw new DomainError("Invalid provider moderation action.");

    provider.moderationStatus = newStatus as "APPROVED" | "SUSPENDED" | "REJECTED";
    if (newStatus === "SUSPENDED" || newStatus === "REJECTED") {
      provider.published = false;
    }
    const now = new Date().toISOString();
    this.auditLogs.unshift({
      id: randomUUID(),
      adminUserId: adminId,
      action: `MODERATE_PROVIDER_${action}`,
      targetType: "PROVIDER",
      targetId: providerId,
      reason,
      metadata: { previousStatus: prevStatus, newStatus },
      createdAt: now,
    });
    return {
      providerId,
      moderationStatus: newStatus,
      action,
      reason,
    };
  }

  async moderateService(adminId: string, serviceId: string, action: "REMOVE" | "FLAG" | "APPROVE", reason: string) {
    const service = this.services.get(serviceId);
    if (!service) throw new DomainError("Provider service not found.");
    const prevStatus = service.published ? "PUBLISHED" : "ARCHIVED";
    let newStatus: string;
    if (action === "REMOVE" || action === "FLAG") {
      service.published = false;
      newStatus = "ARCHIVED";
    } else if (action === "APPROVE") {
      service.published = true;
      newStatus = "PUBLISHED";
    } else throw new DomainError("Invalid service moderation action.");

    const now = new Date().toISOString();
    this.auditLogs.unshift({
      id: randomUUID(),
      adminUserId: adminId,
      action: `MODERATE_SERVICE_${action}`,
      targetType: "SERVICE",
      targetId: serviceId,
      reason,
      metadata: { previousStatus: prevStatus, newStatus },
      createdAt: now,
    });
    return {
      serviceId,
      status: newStatus,
      action,
      reason,
    };
  }

  async triageReport(adminId: string, reportId: string, status: "INVESTIGATING" | "ACTIONED" | "DISMISSED", actionTaken: string, notes?: string) {
    const report = this.reports.get(reportId);
    if (!report) throw new DomainError("Report not found.");
    report.status = status;
    const now = new Date().toISOString();
    report.updatedAt = now;
    this.auditLogs.unshift({
      id: randomUUID(),
      adminUserId: adminId,
      action: `TRIAGE_REPORT_${status}`,
      targetType: "REPORT",
      targetId: reportId,
      reason: notes || actionTaken,
      metadata: { targetType: report.targetType, targetId: report.targetId, status, actionTaken },
      createdAt: now,
    });
    return {
      reportId,
      status,
      actionTaken,
      resolvedBy: adminId,
    };
  }

  async expireStaleBookings(expiryIntervalHours = 72) {
    const nowMs = Date.now();
    const thresholdMs = nowMs - expiryIntervalHours * 60 * 60 * 1000;
    let expiredRequestsCount = 0;
    let releasedHoldsCount = 0;
    const nowIso = new Date().toISOString();

    for (const [id, booking] of this.bookings.entries()) {
      if (booking.status === "REQUESTED" && Date.parse(booking.createdAt) < thresholdMs) {
        booking.status = "EXPIRED";
        booking.version += 1;
        booking.updatedAt = nowIso;
        this.append(id, "SYSTEM", "SYSTEM", "REQUEST_EXPIRED", nowIso, undefined, undefined, { reason: "Automatic expiration" });
        expiredRequestsCount += 1;
      } else if (booking.status === "TERMS_SENT") {
        const hold = this.holds.get(id);
        if (hold && hold.status === "ACTIVE" && hold.expiresAt && Date.parse(hold.expiresAt) < nowMs) {
          hold.status = "RELEASED";
          hold.releasedAt = nowIso;
          booking.status = "EXPIRED";
          booking.version += 1;
          booking.updatedAt = nowIso;
          this.append(id, "SYSTEM", "SYSTEM", "REQUEST_EXPIRED", nowIso, undefined, undefined, { reason: "Slot hold expired" });
          releasedHoldsCount += 1;
          expiredRequestsCount += 1;
        }
      }
    }
    return {
      expiredRequestsCount,
      releasedHoldsCount,
      timestamp: nowIso,
    };
  }

  async cleanupOrphanEvidence(adminId?: string, dryRun = false) {
    return {
      cleanedCount: 0,
      dryRun,
      details: [],
    };
  }

  async getSystemHealth(): Promise<SystemHealthStats> {
    const deliveries = [...this.emailDeliveries.values()];
    const failedEmails = deliveries.filter(d => d.status === "FAILED").length;
    const pendingEmails = deliveries.filter(d => d.status === "PENDING").length;
    const sentEmails = deliveries.filter(d => d.status === "SENT").length;
    const openDisputes = [...this.transactions.values()].filter(t => t.disputes.some(d => d.disputeStatus !== "RESOLVED")).length;
    const pendingReports = [...this.reports.values()].filter(r => r.status === "PENDING").length;
    const pendingBookings = [...this.bookings.values()].filter(b => b.status === "REQUESTED" || b.status === "TERMS_SENT").length;
    const activeSlotHolds = [...this.holds.values()].filter(h => h.status === "ACTIVE" && h.expiresAt && Date.parse(h.expiresAt) > Date.now()).length;
    const suspendedProviders = [...this.providers.values()].filter(p => p.moderationStatus === "SUSPENDED").length;

    let overallStatus: "HEALTHY" | "WARNING" | "DEGRADED" = "HEALTHY";
    if (failedEmails > 10 || openDisputes > 10) overallStatus = "DEGRADED";
    else if (pendingEmails > 20 || pendingReports > 5) overallStatus = "WARNING";

    return {
      overallStatus,
      databaseStatus: "HEALTHY",
      emailQueue: {
        pending: pendingEmails,
        failed: failedEmails,
        sent: sentEmails,
      },
      operations: {
        openDisputes,
        pendingReports,
        pendingBookings,
        activeSlotHolds,
        suspendedProviders,
        recentAuditLogs: this.auditLogs.length,
      },
      timestamp: new Date().toISOString(),
    };
  }

  async searchAdminRecords<T = Record<string, unknown>>(entityType: "PROVIDERS" | "CUSTOMERS" | "BOOKINGS" | "REPORTS" | "AUDIT_LOGS", query = "", status?: string, page = 1, limit = 20): Promise<AdminSearchResult<T>> {
    const q = query.trim().toLowerCase();
    let allItems: unknown[] = [];

    if (entityType === "PROVIDERS") {
      allItems = [...this.providers.values()]
        .filter(p => !q || (p.name?.toLowerCase().includes(q) || p.username?.toLowerCase().includes(q)))
        .filter(p => !status || p.moderationStatus === status)
        .map(p => ({
          userId: p.id,
          displayName: p.name || p.id,
          username: p.username || p.id,
          moderationStatus: p.moderationStatus || "APPROVED",
          marketplaceStatus: p.published ? "PUBLISHED" : "DRAFT",
          headline: p.headline || "",
        }));
    } else if (entityType === "CUSTOMERS") {
      allItems = [...this.customers.values()]
        .filter(c => !q || (c.name?.toLowerCase().includes(q) || c.username?.toLowerCase().includes(q)))
        .map(c => ({
          userId: c.id,
          displayName: c.name || c.id,
          username: c.username || c.id,
          bookingCount: [...this.bookings.values()].filter(b => b.customerId === c.id).length,
        }));
    } else if (entityType === "BOOKINGS") {
      allItems = [...this.bookings.values()]
        .filter(b => !q || (b.publicId.toLowerCase().includes(q) || b.id.toLowerCase().includes(q)))
        .filter(b => !status || b.status === status)
        .sort((a,b) => b.createdAt.localeCompare(a.createdAt))
        .map(b => ({
          id: b.id,
          publicId: b.publicId,
          customerId: b.customerId,
          providerId: b.providerId,
          status: b.status,
          requestedStart: b.requestedStart,
          durationMinutes: b.durationMinutes,
          createdAt: b.createdAt,
        }));
    } else if (entityType === "REPORTS") {
      allItems = [...this.reports.values()]
        .filter(r => !q || (r.targetId.toLowerCase().includes(q) || r.reason.toLowerCase().includes(q)))
        .filter(r => !status || r.status === status)
        .sort((a,b) => b.createdAt.localeCompare(a.createdAt));
    } else if (entityType === "AUDIT_LOGS") {
      allItems = this.auditLogs
        .filter(a => !q || (a.action.toLowerCase().includes(q) || a.targetId.toLowerCase().includes(q)))
        .filter(a => !status || a.targetType === status);
    }

    const total = allItems.length;
    const offset = (Math.max(1, page) - 1) * limit;
    const items = allItems.slice(offset, offset + limit) as T[];
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async retryFailedEmail(deliveryId: string): Promise<boolean> {
    const delivery = this.emailDeliveries.get(deliveryId);
    if (!delivery) return false;
    delivery.status = "PENDING";
    delivery.attemptCount = 0;
    delivery.updatedAt = new Date().toISOString();
    return true;
  }

  seedCompletedTransaction(aggregate: JobAggregate) {
    this.transactions.set(aggregate.job.id, clone(aggregate));
  }

  seedProvider(id: string, name: string, username: string, published = true, moderationStatus: "APPROVED" | "SUSPENDED" | "REJECTED" = "APPROVED") {
    this.providers.set(id, {
      id,
      name,
      username,
      published,
      moderationStatus,
      serviceTitle: "General Service",
      categoryName: "General",
      priorTransactionCount: 0,
      providerLocation: "Lagos, Nigeria",
    });
  }

  seedService(id: string, providerId: string, title: string, published = true) {
    this.services.set(id, {
      id,
      providerId,
      title,
      categoryName: "General",
      published,
    });
  }

  seedCustomer(id: string, name: string, username: string) {
    this.customers.set(id, { id, name, username });
  }

  seedBooking(booking: Partial<BookingRecord> & { id: string; customerId: string; providerId: string; status: BookingRecord["status"] }) {
    const full: BookingRecord = {
      id: booking.id,
      publicId: booking.publicId ?? booking.id.slice(0, 8),
      customerId: booking.customerId,
      providerId: booking.providerId,
      providerServiceId: booking.providerServiceId ?? "srv-default",
      requestText: booking.requestText ?? "Booking request details",
      requestedStart: booking.requestedStart ?? new Date().toISOString(),
      requestedEnd: booking.requestedEnd ?? new Date().toISOString(),
      timezone: "Africa/Lagos",
      durationMinutes: booking.durationMinutes ?? 60,
      locationMode: booking.locationMode ?? "CUSTOMER_LOCATION",
      currency: "NGN",
      status: booking.status,
      version: booking.version ?? 0,
      createdAt: booking.createdAt ?? new Date().toISOString(),
      updatedAt: booking.updatedAt ?? new Date().toISOString(),
      expiresAt: booking.expiresAt ?? new Date().toISOString(),
    };
    this.bookings.set(booking.id, full);
  }

  seedSlotHold(hold: { bookingId: string; status: "ACTIVE" | "CONFIRMED" | "RELEASED" | "EXPIRED"; expiresAt: string }) {
    this.holds.set(hold.bookingId, {
      id: randomUUID(),
      bookingId: hold.bookingId,
      providerId: "prov-default",
      startsAt: new Date().toISOString(),
      endsAt: new Date().toISOString(),
      status: hold.status,
      expiresAt: hold.expiresAt,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  eventsFor(bookingId: string) { return clone(this.events.get(bookingId) ?? []); }
  holdFor(bookingId: string) { const hold=this.holds.get(bookingId); return hold ? clone(hold) : undefined; }
  linkedTransaction(jobId: string) { const transaction=this.transactions.get(jobId); return transaction ? clone(transaction) : undefined; }
}

