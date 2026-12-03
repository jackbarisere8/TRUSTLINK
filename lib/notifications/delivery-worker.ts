import type { MarketplaceRepository } from "@/lib/domain/bookings";
import type { EmailDeliveryRecord } from "@/lib/domain/notifications/types";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  deepLink?: string;
  idempotencyKey?: string;
}

export interface EmailSender {
  sendEmail(message: EmailMessage): Promise<void>;
}

export class MockEmailSender implements EmailSender {
  public sentMessages: EmailMessage[] = [];
  public shouldFail = false;
  public failureMessage = "SMTP server unavailable";

  constructor(shouldFail = false, failureMessage = "SMTP server unavailable") {
    this.shouldFail = shouldFail;
    this.failureMessage = failureMessage;
  }

  get sent(): EmailMessage[] {
    return this.sentMessages;
  }

  async sendEmail(message: EmailMessage): Promise<void> {
    if (this.shouldFail) {
      throw new Error(this.failureMessage);
    }
    this.sentMessages.push({ ...message });
  }

  reset(): void {
    this.sentMessages = [];
    this.shouldFail = false;
    this.failureMessage = "SMTP server unavailable";
  }
}

export interface ProcessBatchResult {
  processed: number;
  succeeded: number;
  failed: number;
  retried: number;
  deliveries: EmailDeliveryRecord[];
}

export async function processEmailDeliveries(
  repo: Pick<MarketplaceRepository, "claimPendingEmailDeliveries" | "completeEmailDelivery">,
  sender: EmailSender,
  options: { batchSize?: number } = {}
): Promise<ProcessBatchResult> {
  const batchSize = options.batchSize ?? 10;
  const claimed = await repo.claimPendingEmailDeliveries(batchSize);

  let succeeded = 0;
  let failed = 0;
  let retried = 0;

  for (const delivery of claimed) {
    // If the delivery is already in a terminal or suppressed state, skip sending
    if (delivery.status === "SENT" || delivery.status === "SUPPRESSED_BY_PREFERENCE") {
      continue;
    }

    try {
      await sender.sendEmail({
        to: delivery.recipientEmail,
        subject: delivery.subject,
        text: delivery.bodyText,
        idempotencyKey: `trustlink-delivery-${delivery.id}`,
      });

      await repo.completeEmailDelivery(delivery.id, { success: true });
      succeeded++;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await repo.completeEmailDelivery(delivery.id, {
        success: false,
        error: errorMessage,
      });

      if (delivery.attemptCount + 1 >= delivery.maxAttempts) {
        failed++;
      } else {
        retried++;
      }
    }
  }

  return {
    processed: claimed.length,
    succeeded,
    failed,
    retried,
    deliveries: claimed,
  };
}

