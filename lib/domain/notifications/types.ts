export type NotificationSourceType = "BOOKING" | "TRANSACTION" | "SYSTEM";

export interface InAppNotificationItem {
  id: string;
  recipientUserId: string;
  actorId?: string;
  actorType?: string;
  sourceType: NotificationSourceType;
  bookingId?: string;
  jobId?: string;
  notificationKind: string;
  title: string;
  body: string;
  deepLink: string;
  isOperational: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  emailNotificationsEnabled: boolean;
  marketingEmailsEnabled: boolean;
  bookingUpdatesEmail: boolean;
  transactionUpdatesEmail: boolean;
  createdAt: string;
  updatedAt: string;
}

export type EmailDeliveryStatus =
  | "PENDING"
  | "SENDING"
  | "SENT"
  | "FAILED"
  | "SUPPRESSED_BY_PREFERENCE";

export interface EmailDeliveryRecord {
  id: string;
  notificationId: string;
  recipientEmail: string;
  recipientUserId?: string;
  subject: string;
  bodyText: string;
  status: EmailDeliveryStatus;
  attemptCount: number;
  maxAttempts: number;
  lastError?: string;
  sentAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryObservabilityStats {
  inAppTotal: number;
  inAppUnread: number;
  emailPending: number;
  emailSending: number;
  emailSent: number;
  emailFailed: number;
  emailSuppressed: number;
  recentFailures: Array<{
    id: string;
    notificationId: string;
    recipientEmail: string;
    subject: string;
    attemptCount: number;
    lastError?: string;
    createdAt: string;
    updatedAt: string;
  }>;
}

export interface ListNotificationsResult {
  notifications: InAppNotificationItem[];
  totalCount: number;
  unreadCount: number;
}

