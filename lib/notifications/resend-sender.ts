import "server-only";

import type { EmailMessage, EmailSender } from "./delivery-worker";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export interface ResendConfiguration {
  apiKey: string;
  from: string;
}

export function resolveResendConfiguration(env: Record<string, string | undefined> = process.env): ResendConfiguration | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.TRUSTLINK_EMAIL_FROM?.trim();
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

/**
 * Minimal Resend HTTP sender. No SDK is required, and no message is reported
 * as sent unless Resend accepts it with a 2xx response.
 */
export class ResendEmailSender implements EmailSender {
  constructor(private readonly configuration: ResendConfiguration) {}

  async sendEmail(message: EmailMessage): Promise<void> {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.configuration.apiKey}`,
        "Content-Type": "application/json",
        ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: this.configuration.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Email provider rejected the message (${response.status})${detail ? `: ${detail.slice(0, 300)}` : "."}`);
    }
  }
}

export function configuredEmailSender(env: Record<string, string | undefined> = process.env): EmailSender | null {
  const configuration = resolveResendConfiguration(env);
  return configuration ? new ResendEmailSender(configuration) : null;
}
