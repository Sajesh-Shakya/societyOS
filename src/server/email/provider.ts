import "server-only";
import { adminClient } from "../db/admin";
import { env } from "../env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  kind: "invite" | "reminder";
}

export interface EmailProvider {
  name: "resend" | "outbox" | "console";
  send(message: EmailMessage): Promise<void>;
}

const SEND_TIMEOUT_MS = 10_000;

const resend = (apiKey: string, from: string): EmailProvider => ({
  name: "resend",
  async send({ to, subject, text }) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Resend rejected the email (${res.status})`);
  },
});

/** Stores the email instead of sending it, so a deployment without Resend loses nothing. */
const outbox: EmailProvider = {
  name: "outbox",
  async send({ to, subject, text, kind }) {
    const { error } = await adminClient()!.from("email_outbox").insert({ to_email: to, subject, body_text: text, kind });
    if (error) throw new Error(`Could not store the email (${error.code})`);
  },
};

/** Local development without Supabase. The body is never logged: it can hold an invite link. */
const consoleProvider: EmailProvider = {
  name: "console",
  async send({ to, subject }) {
    console.info(`email (not sent): to=${to} subject=${JSON.stringify(subject)}`);
  },
};

export function emailProvider(): EmailProvider {
  const apiKey = env("RESEND_API_KEY");
  const from = env("EMAIL_FROM");
  if (apiKey && from) return resend(apiKey, from);
  return adminClient() ? outbox : consoleProvider;
}

export const sendEmail = (message: EmailMessage): Promise<void> => emailProvider().send(message);
