/** Email seam. The default only records messages (no PII in logs); plug in Resend/Postmark/SES here. */
export interface EmailMessage { to: string; subject: string; text: string }
export interface EmailAdapter { send(msg: EmailMessage): Promise<void> }

const g = globalThis as unknown as { __merchOutbox?: EmailMessage[] };

export const outboxEmail: EmailAdapter = {
  async send(msg) {
    const box = (g.__merchOutbox ??= []);
    box.push(msg);
    if (box.length > 200) box.shift();
    console.info(`[merch:email] queued "${msg.subject}" (no email provider configured)`);
  },
};

export const readOutbox = (): EmailMessage[] => [...(g.__merchOutbox ?? [])];
