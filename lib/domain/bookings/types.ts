import type { JobAggregate } from "../../db/repository";
import type { ProviderTrustMetrics } from "../../db/types";

export const bookingStatuses = ["REQUESTED", "DECLINED", "CANCELLED", "EXPIRED", "TERMS_SENT", "CONFIRMED"] as const;
export type BookingStatus = typeof bookingStatuses[number];

export const bookingEventTypes = [
  "REQUEST_CREATED", "PROVIDER_DECLINED", "CUSTOMER_CANCELLED", "REQUEST_EXPIRED",
  "TERMS_SENT", "CLIENT_ACCEPTED_TRANSACTION", "TRANSACTION_CANCELLED",
  "SLOT_HOLD_CREATED", "SLOT_HOLD_RELEASED", "SLOT_HOLD_CONFIRMED",
] as const;
export type BookingEventType = typeof bookingEventTypes[number];

export type MarketplaceActor = { id: string; type: "CUSTOMER" | "PROVIDER" | "ADMIN" };
export type BookingLocationMode = "REMOTE" | "PROVIDER_LOCATION" | "CUSTOMER_LOCATION";

export interface BookingRecord {
  id: string;
  publicId: string;
  customerId: string;
  providerId: string;
  providerServiceId: string;
  requestText: string;
  requestedStart: string;
  requestedEnd: string;
  timezone: "Africa/Lagos";
  durationMinutes: number;
  locationMode: BookingLocationMode;
  stateCode?: string;
  lgaCode?: string;
  broadArea?: string;
  privateAddress?: string;
  budgetMin?: string;
  budgetMax?: string;
  currency: "NGN";
  status: BookingStatus;
  version: number;
  expiresAt: string;
  linkedJobId?: string;
  holdExpiresAt?: string;
  declineReason?: string;
  providerReadAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookingEventRecord {
  id: string;
  bookingId: string;
  eventSequence: number;
  actorId: string;
  actorType: MarketplaceActor["type"] | "SYSTEM";
  eventType: BookingEventType;
  requestId?: string;
  commandHash?: string;
  expectedVersion?: number;
  metadata: Record<string, unknown>;
  occurredAt: string;
  createdAt: string;
}

export interface BookingSlotHoldRecord {
  id: string;
  bookingId: string;
  providerId: string;
  startsAt: string;
  endsAt: string;
  status: "ACTIVE" | "CONFIRMED" | "RELEASED" | "EXPIRED";
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
  releasedAt?: string;
}

export type BookingMutationRequest = { id: string; expectedVersion: number };
export type BookingCommandResult = { booking: BookingRecord; replayed: boolean };

export type BookingConfirmation = {
  booking: BookingRecord;
  providerUsername: string;
  providerName: string;
  serviceTitle: string;
  serviceName: string;
  categoryName: string;
  stateName?: string;
  lgaName?: string;
};

export type ProviderConversionContext = {
  providerLocation: string;
  priorTransactionCount: number;
  serviceTitle: string;
  categoryName: string;
};

export type ProviderRequestItem = {
  booking: BookingRecord;
  customerName: string;
  customerUsername: string;
  serviceTitle: string;
  serviceName: string;
  categoryName: string;
  stateName?: string;
  lgaName?: string;
  holdStatus?: "ACTIVE" | "CONFIRMED" | "RELEASED" | "EXPIRED";
  holdExpiresAt?: string;
  linkedJobStatus?: string;
  linkedJobPublicId?: string;
  isUnread: boolean;
};

export type ProviderRequestDetail = ProviderRequestItem & {
  events: BookingEventRecord[];
};

export type CustomerBookingItem = {
  booking: BookingRecord;
  providerName: string;
  providerUsername: string;
  serviceTitle: string;
  serviceName: string;
  categoryName: string;
  stateName?: string;
  lgaName?: string;
  holdStatus?: "ACTIVE" | "CONFIRMED" | "RELEASED" | "EXPIRED";
  holdExpiresAt?: string;
  linkedJobStatus?: string;
  linkedJobPublicId?: string;
};

export type CustomerBookingDetail = CustomerBookingItem & {
  events: BookingEventRecord[];
  linkedJobTerms?: {
    service: string;
    scope: string;
    deliverables: string[];
    price: string;
    currency: string;
    deadline: string;
    revisionsIncluded: number;
    cancellationTerms: string;
  };
};

export type CustomerTransactionItem = {
  id: string;
  publicId: string;
  providerId: string;
  providerName: string;
  providerUsername: string;
  service: string;
  price: string;
  currency: string;
  status: string;
  createdAt: string;
  updatedAt: string;
};

import type { DeliveryObservabilityStats, EmailDeliveryRecord, InAppNotificationItem, ListNotificationsResult, NotificationPreferences } from "../notifications/types";
export type { DeliveryObservabilityStats, EmailDeliveryRecord, InAppNotificationItem, ListNotificationsResult, NotificationPreferences };

export interface MarketplaceRepository {
  getBooking(id: string, actor: MarketplaceActor): Promise<BookingRecord | null>;
  getBookingConfirmation(publicId: string, customerId: string): Promise<BookingConfirmation | null>;
  listBookings(actor: MarketplaceActor): Promise<BookingRecord[]>;
  createBooking(record: BookingRecord, actor: MarketplaceActor, request: BookingMutationRequest, commandHash: string): Promise<BookingCommandResult>;
  transitionBooking(id: string, actor: MarketplaceActor, nextStatus: "DECLINED" | "CANCELLED", request: BookingMutationRequest, commandHash: string, occurredAt: string, reason?: string): Promise<BookingCommandResult>;
  getProviderConversionContext(booking: BookingRecord): Promise<ProviderConversionContext>;
  convertBooking(id: string, actor: MarketplaceActor, request: BookingMutationRequest, commandHash: string, aggregate: JobAggregate, occurredAt: string): Promise<BookingCommandResult>;
  expireBookings(now: string): Promise<number>;
  listProviderRequests(providerId: string): Promise<ProviderRequestItem[]>;
  getProviderRequest(bookingId: string, providerId: string): Promise<ProviderRequestDetail | null>;
  listCustomerBookings(customerId: string): Promise<CustomerBookingItem[]>;
  getCustomerBooking(bookingId: string, customerId: string): Promise<CustomerBookingDetail | null>;
  listCustomerTransactions(customerId: string): Promise<CustomerTransactionItem[]>;
  confirmLinkedTransaction(jobId: string, occurredAt?: string): Promise<void> | void;

  // Phase 10: Notifications & Delivery
  listInAppNotifications(userId: string, options?: { limit?: number; offset?: number; unreadOnly?: boolean }): Promise<ListNotificationsResult>;
  getUnreadNotificationCount(userId: string): Promise<number>;
  markNotificationRead(notificationId: string, userId: string): Promise<boolean>;
  markAllNotificationsRead(userId: string): Promise<number>;
  getNotificationPreferences(userId: string): Promise<NotificationPreferences>;
  updateNotificationPreferences(userId: string, preferences: { emailNotificationsEnabled: boolean; marketingEmailsEnabled: boolean; bookingUpdatesEmail: boolean; transactionUpdatesEmail: boolean }): Promise<NotificationPreferences>;
  claimPendingEmailDeliveries(batchSize?: number): Promise<EmailDeliveryRecord[]>;
  completeEmailDelivery(deliveryId: string, outcome: { success: boolean; error?: string }): Promise<{ id: string; status: string; attemptCount: number; lastError?: string; sentAt?: string }>;
  getDeliveryObservability(): Promise<DeliveryObservabilityStats>;

  // Phase 11: Trust Profile & Reviews
  getProviderTrustMetrics(providerId: string): Promise<ProviderTrustMetrics>;
  respondToReview(providerId: string, reviewId: string, response: string): Promise<{ reviewId: string; providerResponse: string; providerRespondedAt: string }>;
  reportContent(reporterUserId: string | null, targetType: "PROVIDER_PROFILE" | "REVIEW" | "SERVICE", targetId: string, reason: "INAPPROPRIATE_CONTENT" | "SPAM" | "FRAUD_OR_SCAM" | "HARASSMENT" | "OTHER", details?: string): Promise<{ reportId: string; status: string }>;
}


