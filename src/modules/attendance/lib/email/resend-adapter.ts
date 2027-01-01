import { env } from "@/server/env";
import type { EmailChannelAdapter } from "./types";

const RESEND_API_URL = "https://api.resend.com/emails";

export class ResendNotConfiguredError extends Error {
  constructor(missingVar: string) {
    super(`${missingVar} is not set -- cannot send email via Resend.`);
    this.name = "ResendNotConfiguredError";
  }
}

export class ResendApiError extends Error {
  constructor(status: number, body: string) {
    super(`Resend API returned ${status}: ${body}`);
    this.name = "ResendApiError";
  }
}

export class ResendEmailAdapter implements EmailChannelAdapter {
  async send(input: {
    to: string;
    subject: string;
    body: string;
    idempotencyKey: string;
  }): Promise<{ providerMessageId: string }> {
    const apiKey = env("RESEND_API_KEY");
    if (!apiKey) throw new ResendNotConfiguredError("RESEND_API_KEY");
    const from = env("CHASE_FROM_EMAIL") || env("EMAIL_FROM");
    if (!from) throw new ResendNotConfiguredError("CHASE_FROM_EMAIL");
    const replyTo = env("CHASE_REPLY_TO");
    const testRecipient = env("CHASE_TEST_RECIPIENT");

    const to = testRecipient || input.to;
    const subject = testRecipient ? `[TEST for ${input.to}] ${input.subject}` : input.subject;

    const payload: Record<string, string> = {
      from,
      to,
      subject,
      text: input.body,
    };
    if (replyTo) payload.reply_to = replyTo;

    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      throw new ResendApiError(response.status, bodyText);
    }

    const data = (await response.json()) as { id: string };
    return { providerMessageId: data.id };
  }
}

export const resendEmailAdapter = new ResendEmailAdapter();
