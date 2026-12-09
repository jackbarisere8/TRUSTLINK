import "server-only";
import { getSupabaseClient } from "./supabase";
import { recordDatabaseFailure } from "./diagnostics";
import type { Json } from "./database.generated";
import type { JobAggregate } from "./repository";
import type { ProviderTrustMetrics } from "./types";
import { ConflictError, DomainError } from "../domain/errors";
import type {
  BookingCommandResult, BookingConfirmation, BookingEventRecord, BookingMutationRequest, BookingRecord,
  CustomerBookingDetail, CustomerBookingItem, CustomerTransactionItem,
  MarketplaceActor, MarketplaceRepository, ProviderConversionContext, ProviderRequestDetail, ProviderRequestItem,
  SystemHealthStats, AdminSearchResult,
} from "../domain/bookings";
import type { DeliveryObservabilityStats, EmailDeliveryRecord, InAppNotificationItem, ListNotificationsResult, NotificationPreferences } from "../domain/notifications/types";

const camel = <T>(value: unknown): T => {
  if (Array.isArray(value)) return value.map(item=>camel(item)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key,item])=>[key.replace(/_([a-z])/g,(_,letter:string)=>letter.toUpperCase()),camel(item)])) as T;
  return value as T;
};

function bookingFromDatabase(value: unknown): BookingRecord {
  const raw=camel<Record<string,unknown>>(value);
  const normalized={...raw};
  for (const key of ["stateCode","lgaCode","broadArea","privateAddress","budgetMin","budgetMax","linkedJobId","holdExpiresAt","declineReason","providerReadAt"] as const) {
    if (normalized[key] === null) delete normalized[key];
  }
  if (normalized.budgetMin !== undefined) normalized.budgetMin=String(normalized.budgetMin);
  if (normalized.budgetMax !== undefined) normalized.budgetMax=String(normalized.budgetMax);
  return normalized as unknown as BookingRecord;
}

function bookingToDatabase(booking: BookingRecord): Json {
  return {
    id: booking.id, public_id: booking.publicId, customer_id: booking.customerId,
    provider_id: booking.providerId, provider_service_id: booking.providerServiceId,
    request_text: booking.requestText, requested_start: booking.requestedStart,
    requested_end: booking.requestedEnd, timezone: booking.timezone,
    duration_minutes: booking.durationMinutes, location_mode: booking.locationMode,
    state_code: booking.stateCode ?? null, lga_code: booking.lgaCode ?? null,
    broad_area: booking.broadArea ?? null, private_address: booking.privateAddress ?? null,
    budget_min: booking.budgetMin ?? null, budget_max: booking.budgetMax ?? null,
    currency: booking.currency, status: booking.status, version: booking.version,
    expires_at: booking.expiresAt, linked_job_id: booking.linkedJobId ?? null,
    hold_expires_at: booking.holdExpiresAt ?? null, decline_reason: booking.declineReason ?? null,
    provider_read_at: booking.providerReadAt ?? null, created_at: booking.createdAt, updated_at: booking.updatedAt,
  };
}

function commandResult(value: unknown): BookingCommandResult {
  const result=camel<{booking:unknown;replayed:boolean}>(value);
  return { booking: bookingFromDatabase(result.booking), replayed: result.replayed };
}

type RpcOptions = { mapDomainErrors?: boolean };

async function rpc<T>(name: string, input?: Record<string,unknown>, options?: RpcOptions): Promise<T> {
  const {data,error,status}=await getSupabaseClient().rpc(name as never, (input ?? {}) as never);
  if (error?.code === "40001") throw new ConflictError();
  if (error) {
    recordDatabaseFailure(name, status, error.code);
    if (options?.mapDomainErrors === false) throw new Error("Supabase operation failed.");
    const message=error.message || "";
    if (/cannot request your own/i.test(message)) throw new DomainError("You cannot request your own provider service.");
    if (/service is not bookable/i.test(message)) throw new DomainError("The selected provider service is not bookable.");
    if (/duration is no longer offered/i.test(message)) throw new DomainError("That duration is no longer offered. Review the current options and try again.");
    if (/delivery option is no longer offered/i.test(message)) throw new DomainError("That delivery option is no longer offered. Review the current options and try again.");
    if (/broad location is outside/i.test(message)) throw new DomainError("That broad location is outside this service area.");
    if (/outside current availability|time is no longer available/i.test(message)) throw new DomainError("That time is no longer available. Choose another published time.");
    if (/available future date/i.test(message)) throw new DomainError("Choose an available future date and time.");
    if (/access|permission|selected provider/i.test(message)) throw new DomainError("You don't have access to this booking.");
    throw new DomainError("The booking operation could not be completed. Review the request and try again.");
  }
  return data as T;
}

export class SupabaseMarketplaceRepository implements MarketplaceRepository {
  async getBooking(id: string, actor: MarketplaceActor) {
    const data=await rpc<unknown>("tl_read_booking",{p_booking_id:id,p_actor_id:actor.id,p_actor_type:actor.type});
    return data ? bookingFromDatabase(data) : null;
  }

  async getBookingConfirmation(publicId: string, customerId: string): Promise<BookingConfirmation | null> {
    const data=await rpc<unknown>("tl_read_booking_confirmation",{p_public_id:publicId,p_customer_id:customerId});
    if (!data) return null;
    const value=camel<Record<string,unknown>>(data);
    const booking=bookingFromDatabase(value.booking);
    return {
      booking,
      providerUsername:String(value.providerUsername ?? ""),
      providerName:String(value.providerName ?? "Provider"),
      serviceTitle:String(value.serviceTitle ?? "Service"),
      serviceName:String(value.serviceName ?? "Service"),
      categoryName:String(value.categoryName ?? "Service"),
      ...(typeof value.stateName === "string" ? {stateName:value.stateName} : {}),
      ...(typeof value.lgaName === "string" ? {lgaName:value.lgaName} : {}),
    };
  }

  async listBookings(actor: MarketplaceActor) {
    const data=await rpc<unknown[]>("tl_list_bookings",{p_actor_id:actor.id,p_actor_type:actor.type});
    return (data ?? []).map(bookingFromDatabase);
  }

  async createBooking(record: BookingRecord, actor: MarketplaceActor, request: BookingMutationRequest, hash: string) {
    const data=await rpc<unknown>("tl_create_booking",{p_record:bookingToDatabase(record),p_actor_id:actor.id,p_request_id:request.id,p_command_hash:hash});
    return commandResult(data);
  }

  async transitionBooking(id: string, actor: MarketplaceActor, nextStatus: "DECLINED" | "CANCELLED", request: BookingMutationRequest, hash: string, occurredAt: string, reason?: string) {
    const data=await rpc<unknown>("tl_transition_booking",{
      p_booking_id:id,p_actor_id:actor.id,p_actor_type:actor.type,p_next_status:nextStatus,
      p_expected_version:request.expectedVersion,p_request_id:request.id,p_command_hash:hash,p_occurred_at:occurredAt,
      p_reason:reason ?? null,
    });
    return commandResult(data);
  }

  async getProviderConversionContext(booking: BookingRecord): Promise<ProviderConversionContext> {
    const client=getSupabaseClient();
    const [profileResult,serviceResult,jobsResult]=await Promise.all([
      client.from("profiles").select("city,state,country").eq("user_id",booking.providerId).maybeSingle(),
      client.from("provider_services").select("public_title,service_definition_id").eq("id",booking.providerServiceId).eq("provider_id",booking.providerId).maybeSingle(),
      client.from("jobs").select("id").eq("provider_id",booking.providerId),
    ]);
    if (profileResult.error || serviceResult.error || jobsResult.error || !profileResult.data || !serviceResult.data) throw new DomainError("Provider conversion context is unavailable.");
    const definitionResult=await client.from("service_definitions").select("category_id").eq("id",serviceResult.data.service_definition_id).maybeSingle();
    if (definitionResult.error || !definitionResult.data) throw new DomainError("Provider service definition is unavailable.");
    const categoryResult=await client.from("service_categories").select("name").eq("id",definitionResult.data.category_id).maybeSingle();
    if (categoryResult.error || !categoryResult.data) throw new DomainError("Provider service category is unavailable.");
    return {
      providerLocation:[profileResult.data.city,profileResult.data.state,profileResult.data.country].filter(Boolean).join(", "),
      priorTransactionCount:jobsResult.data?.length ?? 0,
      serviceTitle:serviceResult.data.public_title,
      categoryName:categoryResult.data.name,
    };
  }

  async convertBooking(id: string, actor: MarketplaceActor, request: BookingMutationRequest, hash: string, aggregate: JobAggregate, occurredAt: string) {
    const data=await rpc<unknown>("tl_convert_booking",{
      p_booking_id:id,p_provider_id:actor.id,p_expected_version:request.expectedVersion,
      p_request_id:request.id,p_command_hash:hash,p_job_record:aggregate as unknown as Json,p_occurred_at:occurredAt,
    });
    return commandResult(data);
  }

  expireBookings(now: string) { return rpc<number>("tl_expire_bookings",{p_now:now}); }

  async listProviderRequests(providerId: string): Promise<ProviderRequestItem[]> {
    const data = await rpc<unknown[]>("tl_list_provider_requests", { p_provider_id: providerId });
    return (data ?? []).map(item => {
      const v = camel<Record<string, unknown>>(item);
      return {
        booking: bookingFromDatabase(v.booking),
        customerName: String(v.customerName ?? "Customer"),
        customerUsername: String(v.customerUsername ?? ""),
        serviceTitle: String(v.serviceTitle ?? "Service"),
        serviceName: String(v.serviceName ?? "Service"),
        categoryName: String(v.categoryName ?? "Service"),
        ...(typeof v.stateName === "string" ? { stateName: v.stateName } : {}),
        ...(typeof v.lgaName === "string" ? { lgaName: v.lgaName } : {}),
        ...(typeof v.holdStatus === "string" ? { holdStatus: v.holdStatus as ProviderRequestItem["holdStatus"] } : {}),
        ...(typeof v.holdExpiresAt === "string" ? { holdExpiresAt: v.holdExpiresAt } : {}),
        ...(typeof v.linkedJobStatus === "string" ? { linkedJobStatus: v.linkedJobStatus } : {}),
        ...(typeof v.linkedJobPublicId === "string" ? { linkedJobPublicId: v.linkedJobPublicId } : {}),
        isUnread: Boolean(v.isUnread),
      };
    });
  }

  async getProviderRequest(bookingId: string, providerId: string): Promise<ProviderRequestDetail | null> {
    const data = await rpc<unknown>("tl_read_provider_request", { p_booking_id: bookingId, p_provider_id: providerId });
    if (!data) return null;
    const v = camel<Record<string, unknown>>(data);
    const events = (Array.isArray(v.events) ? v.events : []).map(event => camel<BookingEventRecord>(event));
    return {
      booking: bookingFromDatabase(v.booking),
      customerName: String(v.customerName ?? "Customer"),
      customerUsername: String(v.customerUsername ?? ""),
      serviceTitle: String(v.serviceTitle ?? "Service"),
      serviceName: String(v.serviceName ?? "Service"),
      categoryName: String(v.categoryName ?? "Service"),
      ...(typeof v.stateName === "string" ? { stateName: v.stateName } : {}),
      ...(typeof v.lgaName === "string" ? { lgaName: v.lgaName } : {}),
      ...(typeof v.holdStatus === "string" ? { holdStatus: v.holdStatus as ProviderRequestItem["holdStatus"] } : {}),
      ...(typeof v.holdExpiresAt === "string" ? { holdExpiresAt: v.holdExpiresAt } : {}),
      ...(typeof v.linkedJobStatus === "string" ? { linkedJobStatus: v.linkedJobStatus } : {}),
      ...(typeof v.linkedJobPublicId === "string" ? { linkedJobPublicId: v.linkedJobPublicId } : {}),
      isUnread: false,
      events,
    };
  }

  async listCustomerBookings(customerId: string): Promise<CustomerBookingItem[]> {
    const data = await rpc<unknown[]>("tl_list_customer_bookings", { p_customer_id: customerId });
    return (data ?? []).map(item => {
      const v = camel<Record<string, unknown>>(item);
      return {
        booking: bookingFromDatabase(v.booking),
        providerName: String(v.providerName ?? "Provider"),
        providerUsername: String(v.providerUsername ?? ""),
        serviceTitle: String(v.serviceTitle ?? "Service"),
        serviceName: String(v.serviceName ?? "Service"),
        categoryName: String(v.categoryName ?? "Service"),
        ...(typeof v.stateName === "string" ? { stateName: v.stateName } : {}),
        ...(typeof v.lgaName === "string" ? { lgaName: v.lgaName } : {}),
        ...(typeof v.holdStatus === "string" ? { holdStatus: v.holdStatus as CustomerBookingItem["holdStatus"] } : {}),
        ...(typeof v.holdExpiresAt === "string" ? { holdExpiresAt: v.holdExpiresAt } : {}),
        ...(typeof v.linkedJobStatus === "string" ? { linkedJobStatus: v.linkedJobStatus } : {}),
        ...(typeof v.linkedJobPublicId === "string" ? { linkedJobPublicId: v.linkedJobPublicId } : {}),
      };
    });
  }

  async getCustomerBooking(bookingId: string, customerId: string): Promise<CustomerBookingDetail | null> {
    const data = await rpc<unknown>("tl_read_customer_booking", { p_booking_id: bookingId, p_customer_id: customerId });
    if (!data) return null;
    const v = camel<Record<string, unknown>>(data);
    const events = (Array.isArray(v.events) ? v.events : []).map(event => camel<BookingEventRecord>(event));
    let linkedJobTerms: CustomerBookingDetail["linkedJobTerms"];
    if (v.linkedJobTerms && typeof v.linkedJobTerms === "object") {
      const terms = camel<Record<string, unknown>>(v.linkedJobTerms);
      linkedJobTerms = {
        service: String(terms.service ?? ""),
        scope: String(terms.scope ?? ""),
        deliverables: Array.isArray(terms.deliverables) ? terms.deliverables.map(String) : [],
        price: String(terms.price ?? "0"),
        currency: String(terms.currency ?? "NGN"),
        deadline: String(terms.deadline ?? ""),
        revisionsIncluded: Number(terms.revisionsIncluded ?? 0),
        cancellationTerms: String(terms.cancellationTerms ?? ""),
      };
    }
    return {
      booking: bookingFromDatabase(v.booking),
      providerName: String(v.providerName ?? "Provider"),
      providerUsername: String(v.providerUsername ?? ""),
      serviceTitle: String(v.serviceTitle ?? "Service"),
      serviceName: String(v.serviceName ?? "Service"),
      categoryName: String(v.categoryName ?? "Service"),
      ...(typeof v.stateName === "string" ? { stateName: v.stateName } : {}),
      ...(typeof v.lgaName === "string" ? { lgaName: v.lgaName } : {}),
      ...(typeof v.holdStatus === "string" ? { holdStatus: v.holdStatus as CustomerBookingItem["holdStatus"] } : {}),
      ...(typeof v.holdExpiresAt === "string" ? { holdExpiresAt: v.holdExpiresAt } : {}),
      ...(typeof v.linkedJobStatus === "string" ? { linkedJobStatus: v.linkedJobStatus } : {}),
      ...(typeof v.linkedJobPublicId === "string" ? { linkedJobPublicId: v.linkedJobPublicId } : {}),
      events,
      ...(linkedJobTerms ? { linkedJobTerms } : {}),
    };
  }

  async listCustomerTransactions(customerId: string): Promise<CustomerTransactionItem[]> {
    const data = await rpc<unknown[]>("tl_list_customer_transactions", { p_customer_id: customerId });
    return (data ?? []).map(item => {
      const v = camel<Record<string, unknown>>(item);
      return {
        id: String(v.id ?? ""),
        publicId: String(v.publicId ?? ""),
        providerId: String(v.providerId ?? ""),
        providerName: String(v.providerName ?? "Provider"),
        providerUsername: String(v.providerUsername ?? ""),
        service: String(v.service ?? "Service agreement"),
        price: String(v.price ?? "0"),
        currency: String(v.currency ?? "NGN"),
        status: String(v.status ?? "SENT"),
        createdAt: String(v.createdAt ?? ""),
        updatedAt: String(v.updatedAt ?? ""),
      };
    });
  }

  async confirmLinkedTransaction(jobId?: string) {
    void jobId;
    // Database triggers on public.jobs automatically synchronize and guard linked booking status.
  }

  async listInAppNotifications(userId: string, options?: { limit?: number; offset?: number; unreadOnly?: boolean }): Promise<ListNotificationsResult> {
    const data = await rpc<{ notifications: unknown[]; totalCount: number; unreadCount: number }>("tl_list_in_app_notifications", {
      p_user_id: userId,
      p_limit: options?.limit ?? 50,
      p_offset: options?.offset ?? 0,
      p_unread_only: options?.unreadOnly ?? false,
    });
    const notifications = (data?.notifications ?? []).map(item => {
      const v = camel<Record<string, unknown>>(item);
      return {
        id: String(v.id),
        recipientUserId: String(v.recipientUserId),
        ...(typeof v.actorId === "string" ? { actorId: v.actorId } : {}),
        ...(typeof v.actorType === "string" ? { actorType: v.actorType } : {}),
        sourceType: (v.sourceType as InAppNotificationItem["sourceType"]) || "SYSTEM",
        ...(typeof v.bookingId === "string" ? { bookingId: v.bookingId } : {}),
        ...(typeof v.jobId === "string" ? { jobId: v.jobId } : {}),
        notificationKind: String(v.notificationKind),
        title: String(v.title),
        body: String(v.body),
        deepLink: String(v.deepLink),
        isOperational: Boolean(v.isOperational),
        readAt: typeof v.readAt === "string" ? v.readAt : null,
        createdAt: String(v.createdAt),
      };
    });
    return {
      notifications,
      totalCount: Number(data?.totalCount ?? 0),
      unreadCount: Number(data?.unreadCount ?? 0),
    };
  }

  async getUnreadNotificationCount(userId: string): Promise<number> {
    const count = await rpc<number>("tl_get_unread_notification_count", { p_user_id: userId });
    return Number(count ?? 0);
  }

  async markNotificationRead(notificationId: string, userId: string): Promise<boolean> {
    const success = await rpc<boolean>("tl_mark_notification_read", {
      p_notification_id: notificationId,
      p_user_id: userId,
    });
    return Boolean(success);
  }

  async markAllNotificationsRead(userId: string): Promise<number> {
    const count = await rpc<number>("tl_mark_all_notifications_read", { p_user_id: userId });
    return Number(count ?? 0);
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
    const data = await rpc<Record<string, unknown>>("tl_get_notification_preferences", { p_user_id: userId });
    const v = camel<Record<string, unknown>>(data ?? {});
    return {
      userId: String(v.userId ?? userId),
      emailNotificationsEnabled: Boolean(v.emailNotificationsEnabled ?? true),
      marketingEmailsEnabled: Boolean(v.marketingEmailsEnabled ?? false),
      bookingUpdatesEmail: Boolean(v.bookingUpdatesEmail ?? true),
      transactionUpdatesEmail: Boolean(v.transactionUpdatesEmail ?? true),
      createdAt: String(v.createdAt ?? new Date().toISOString()),
      updatedAt: String(v.updatedAt ?? new Date().toISOString()),
    };
  }

  async updateNotificationPreferences(userId: string, preferences: { emailNotificationsEnabled: boolean; marketingEmailsEnabled: boolean; bookingUpdatesEmail: boolean; transactionUpdatesEmail: boolean }): Promise<NotificationPreferences> {
    const data = await rpc<Record<string, unknown>>("tl_update_notification_preferences", {
      p_user_id: userId,
      p_email_notifications: preferences.emailNotificationsEnabled,
      p_marketing_emails: preferences.marketingEmailsEnabled,
      p_booking_updates: preferences.bookingUpdatesEmail,
      p_transaction_updates: preferences.transactionUpdatesEmail,
    });
    const v = camel<Record<string, unknown>>(data ?? {});
    return {
      userId: String(v.userId ?? userId),
      emailNotificationsEnabled: Boolean(v.emailNotificationsEnabled),
      marketingEmailsEnabled: Boolean(v.marketingEmailsEnabled),
      bookingUpdatesEmail: Boolean(v.bookingUpdatesEmail),
      transactionUpdatesEmail: Boolean(v.transactionUpdatesEmail),
      createdAt: String(v.createdAt),
      updatedAt: String(v.updatedAt),
    };
  }

  async claimPendingEmailDeliveries(batchSize: number = 10): Promise<EmailDeliveryRecord[]> {
    const data = await rpc<unknown[]>("tl_claim_pending_email_deliveries", { p_batch_size: batchSize });
    return (data ?? []).map(item => {
      const v = camel<Record<string, unknown>>(item);
      return {
        id: String(v.id),
        notificationId: String(v.notificationId),
        recipientEmail: String(v.recipientEmail),
        ...(typeof v.recipientUserId === "string" ? { recipientUserId: v.recipientUserId } : {}),
        subject: String(v.subject),
        bodyText: String(v.bodyText),
        status: (v.status as EmailDeliveryRecord["status"]) || "PENDING",
        attemptCount: Number(v.attemptCount ?? 0),
        maxAttempts: Number(v.maxAttempts ?? 3),
        ...(typeof v.lastError === "string" ? { lastError: v.lastError } : {}),
        ...(typeof v.sentAt === "string" ? { sentAt: v.sentAt } : {}),
        createdAt: String(v.createdAt),
        updatedAt: String(v.updatedAt),
      };
    });
  }

  async completeEmailDelivery(deliveryId: string, outcome: { success: boolean; error?: string }) {
    const data = await rpc<Record<string, unknown>>("tl_complete_email_delivery", {
      p_delivery_id: deliveryId,
      p_success: outcome.success,
      p_error: outcome.error ?? null,
    });
    const v = camel<Record<string, unknown>>(data ?? {});
    return {
      id: String(v.id),
      status: String(v.status),
      attemptCount: Number(v.attemptCount ?? 0),
      ...(typeof v.lastError === "string" ? { lastError: v.lastError } : {}),
      ...(typeof v.sentAt === "string" ? { sentAt: v.sentAt } : {}),
    };
  }

  async getDeliveryObservability(): Promise<DeliveryObservabilityStats> {
    const data = await rpc<Record<string, unknown>>("tl_get_delivery_observability", {});
    const v = camel<Record<string, unknown>>(data ?? {});
    const failures = (Array.isArray(v.recentFailures) ? v.recentFailures : []).map(item => {
      const f = camel<Record<string, unknown>>(item);
      return {
        id: String(f.id),
        notificationId: String(f.notificationId),
        recipientEmail: String(f.recipientEmail),
        subject: String(f.subject),
        attemptCount: Number(f.attemptCount ?? 0),
        ...(typeof f.lastError === "string" ? { lastError: f.lastError } : {}),
        createdAt: String(f.createdAt),
        updatedAt: String(f.updatedAt),
      };
    });
    return {
      inAppTotal: Number(v.inAppTotal ?? 0),
      inAppUnread: Number(v.inAppUnread ?? 0),
      emailPending: Number(v.emailPending ?? 0),
      emailSending: Number(v.emailSending ?? 0),
      emailSent: Number(v.emailSent ?? 0),
      emailFailed: Number(v.emailFailed ?? 0),
      emailSuppressed: Number(v.emailSuppressed ?? 0),
      recentFailures: failures,
    };
  }

  async getProviderTrustMetrics(providerId: string): Promise<ProviderTrustMetrics> {
    const raw = await rpc<Record<string, unknown>>("tl_get_provider_trust_metrics", { p_provider_id: providerId });
    const v = camel<ProviderTrustMetrics>(raw);
    return {
      completedJobsCount: Number(v.completedJobsCount ?? 0),
      reviewCount: Number(v.reviewCount ?? 0),
      averageRating: String(v.averageRating ?? "—"),
      repeatClientCount: v.repeatClientCount ?? "—",
      onTimeJobsCount: Number(v.onTimeJobsCount ?? 0),
      onTimeRate: String(v.onTimeRate ?? "—"),
      completedServices: Array.isArray(v.completedServices) ? v.completedServices : [],
      reviews: Array.isArray(v.reviews) ? v.reviews : [],
      jobs: Array.isArray(v.jobs) ? v.jobs : [],
    };
  }

  async respondToReview(providerId: string, reviewId: string, response: string): Promise<{ reviewId: string; providerResponse: string; providerRespondedAt: string }> {
    const raw = await rpc<Record<string, unknown>>("tl_respond_to_review", {
      p_provider_id: providerId,
      p_review_id: reviewId,
      p_response: response,
    });
    const v = camel<{ reviewId: string; providerResponse: string; providerRespondedAt: string }>(raw);
    return {
      reviewId: String(v.reviewId),
      providerResponse: String(v.providerResponse),
      providerRespondedAt: String(v.providerRespondedAt),
    };
  }

  async reportContent(
    reporterUserId: string | null,
    targetType: "PROVIDER_PROFILE" | "REVIEW" | "SERVICE",
    targetId: string,
    reason: "INAPPROPRIATE_CONTENT" | "SPAM" | "FRAUD_OR_SCAM" | "HARASSMENT" | "OTHER",
    details?: string
  ): Promise<{ reportId: string; status: string }> {
    const raw = await rpc<Record<string, unknown>>("tl_report_marketplace_content", {
      p_reporter_user_id: reporterUserId,
      p_target_type: targetType,
      p_target_id: targetId,
      p_reason: reason,
      p_details: details ?? null,
    });
    const v = camel<{ reportId: string; status: string }>(raw);
    return {
      reportId: String(v.reportId),
      status: String(v.status),
    };
  }

  async moderateProvider(adminId: string, providerId: string, action: "SUSPEND" | "REINSTATE" | "REJECT", reason: string): Promise<{ providerId: string; moderationStatus: string; action: string; reason: string }> {
    const raw = await rpc<Record<string, unknown>>("tl_admin_moderate_provider", {
      p_admin_id: adminId,
      p_provider_id: providerId,
      p_action: action,
      p_reason: reason,
    });
    const v = camel<{ providerId: string; moderationStatus: string; action: string; reason: string }>(raw);
    return {
      providerId: String(v.providerId),
      moderationStatus: String(v.moderationStatus),
      action: String(v.action),
      reason: String(v.reason),
    };
  }

  async moderateService(adminId: string, serviceId: string, action: "REMOVE" | "FLAG" | "APPROVE", reason: string): Promise<{ serviceId: string; status: string; action: string; reason: string }> {
    const raw = await rpc<Record<string, unknown>>("tl_admin_moderate_service", {
      p_admin_id: adminId,
      p_service_id: serviceId,
      p_action: action,
      p_reason: reason,
    });
    const v = camel<{ serviceId: string; status: string; action: string; reason: string }>(raw);
    return {
      serviceId: String(v.serviceId),
      status: String(v.status),
      action: String(v.action),
      reason: String(v.reason),
    };
  }

  async triageReport(adminId: string, reportId: string, status: "INVESTIGATING" | "ACTIONED" | "DISMISSED", actionTaken: string, notes?: string): Promise<{ reportId: string; status: string; actionTaken: string; resolvedBy: string }> {
    const raw = await rpc<Record<string, unknown>>("tl_admin_triage_report", {
      p_admin_id: adminId,
      p_report_id: reportId,
      p_status: status,
      p_action_taken: actionTaken,
      p_notes: notes ?? null,
    });
    const v = camel<{ reportId: string; status: string; actionTaken: string; resolvedBy: string }>(raw);
    return {
      reportId: String(v.reportId),
      status: String(v.status),
      actionTaken: String(v.actionTaken),
      resolvedBy: String(v.resolvedBy),
    };
  }

  async expireStaleBookings(expiryIntervalHours?: number): Promise<{ expiredRequestsCount: number; releasedHoldsCount: number; timestamp: string }> {
    const raw = await rpc<Record<string, unknown>>("tl_expire_stale_bookings", {
      ...(expiryIntervalHours ? { p_expiry_interval: `${expiryIntervalHours} hours` } : {}),
    });
    const v = camel<{ expiredRequestsCount: number; releasedHoldsCount: number; timestamp: string }>(raw);
    return {
      expiredRequestsCount: Number(v.expiredRequestsCount ?? 0),
      releasedHoldsCount: Number(v.releasedHoldsCount ?? 0),
      timestamp: String(v.timestamp ?? new Date().toISOString()),
    };
  }

  async cleanupOrphanEvidence(adminId?: string, dryRun?: boolean): Promise<{ cleanedCount: number; dryRun: boolean; details: string[] }> {
    const raw = await rpc<Record<string, unknown>>("tl_cleanup_orphan_evidence", {
      p_admin_id: adminId ?? null,
      p_dry_run: dryRun ?? false,
    });
    const v = camel<{ cleanedCount: number; dryRun: boolean; details: string[] }>(raw);
    return {
      cleanedCount: Number(v.cleanedCount ?? 0),
      dryRun: Boolean(v.dryRun),
      details: Array.isArray(v.details) ? v.details : [],
    };
  }

  async getSystemHealth(): Promise<SystemHealthStats> {
    // Health is an operational boundary, not a booking command. Do not map an
    // RPC failure through booking-domain messages or expose those messages from
    // the public health endpoint.
    const raw = await rpc<Record<string, unknown>>("tl_get_system_health", {}, { mapDomainErrors: false });
    const v = camel<SystemHealthStats>(raw);
    return {
      overallStatus: v.overallStatus,
      databaseStatus: String(v.databaseStatus ?? "HEALTHY"),
      emailQueue: {
        pending: Number(v.emailQueue?.pending ?? 0),
        failed: Number(v.emailQueue?.failed ?? 0),
        sent: Number(v.emailQueue?.sent ?? 0),
      },
      operations: {
        openDisputes: Number(v.operations?.openDisputes ?? 0),
        pendingReports: Number(v.operations?.pendingReports ?? 0),
        pendingBookings: Number(v.operations?.pendingBookings ?? 0),
        activeSlotHolds: Number(v.operations?.activeSlotHolds ?? 0),
        suspendedProviders: Number(v.operations?.suspendedProviders ?? 0),
        recentAuditLogs: Number(v.operations?.recentAuditLogs ?? 0),
      },
      timestamp: String(v.timestamp ?? new Date().toISOString()),
    };
  }

  async searchAdminRecords<T = Record<string, unknown>>(entityType: "PROVIDERS" | "CUSTOMERS" | "BOOKINGS" | "REPORTS" | "AUDIT_LOGS", query?: string, status?: string, page = 1, limit = 20): Promise<AdminSearchResult<T>> {
    const raw = await rpc<Record<string, unknown>>("tl_admin_search_records", {
      p_entity_type: entityType,
      p_query: query ?? null,
      p_status: status ?? null,
      p_page: page,
      p_limit: limit,
    });
    const v = camel<AdminSearchResult<T>>(raw);
    return {
      items: (Array.isArray(v.items) ? v.items : []) as T[],
      total: Number(v.total ?? 0),
      page: Number(v.page ?? page),
      limit: Number(v.limit ?? limit),
      totalPages: Number(v.totalPages ?? 0),
    };
  }

  async retryFailedEmail(deliveryId: string): Promise<boolean> {
    const client = getSupabaseClient();
    const { error } = await client
      .from("email_deliveries")
      .update({ status: "PENDING", attempt_count: 0, updated_at: new Date().toISOString() })
      .eq("id", deliveryId);
    return !error;
  }
}

export const supabaseMarketplaceStore = new SupabaseMarketplaceRepository();

