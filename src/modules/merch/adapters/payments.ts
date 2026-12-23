/**
 * Payments seam. The platform is the UK merchant of record: buyers pay the platform in GBP and the
 * factory is paid out-of-band (Wise / SWIFT / Payoneer / WorldFirst). Stripe does not onboard
 * Pakistan-registered businesses, so there is deliberately no Stripe Connect payout here.
 */
import { createHmac } from "node:crypto";
import Stripe from "stripe";
import { merchConfig } from "../config";

export interface CheckoutRequest {
  orderId: string;
  campaignSlug: string;
  description: string;
  unitAmountPence: number;
  quantity: number;
  buyerEmail: string;
  /** Minutes the checkout stays payable; the order's units are held for the same time. */
  holdMinutes: number;
}
export interface CheckoutSession { url: string; ref: string }
export interface PaidEvent { eventId: string; orderId: string; amountPence: number; ref: string }

export interface PaymentsAdapter {
  mode: "stripe" | "mock";
  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>;
  /** Verifies the webhook signature and returns a paid event, or null for events we ignore. Throws on a bad signature. */
  parseWebhook(rawBody: string, signature: string | null): Promise<PaidEvent | null>;
}

export class PaymentsConfigError extends Error {}
export class WebhookSignatureError extends Error {}

export function stripePayments(secretKey: string, webhookSecret: string): PaymentsAdapter {
  const stripe = new Stripe(secretKey);
  return {
    mode: "stripe",
    async createCheckout(req) {
      const base = merchConfig.baseUrl();
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          customer_email: req.buyerEmail,
          line_items: [{ quantity: req.quantity, price_data: { currency: "gbp", unit_amount: req.unitAmountPence, product_data: { name: req.description } } }],
          expires_at: Math.floor(Date.now() / 1000) + req.holdMinutes * 60 + 30,
          metadata: { merch_order_id: req.orderId },
          payment_intent_data: { metadata: { merch_order_id: req.orderId } },
          success_url: `${base}/merch/c/${req.campaignSlug}?paid=${req.orderId}`,
          cancel_url: `${base}/merch/c/${req.campaignSlug}?cancelled=1`,
        },
        { idempotencyKey: `merch_order_${req.orderId}` },
      );
      if (!session.url) throw new Error("Stripe did not return a checkout URL");
      return { url: session.url, ref: session.id };
    },
    async parseWebhook(rawBody, signature) {
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(rawBody, signature ?? "", webhookSecret);
      } catch {
        throw new WebhookSignatureError("Invalid Stripe signature");
      }
      if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return null;
      const session = event.data.object;
      const orderId = session.metadata?.merch_order_id;
      if (session.payment_status !== "paid" || !orderId || session.currency !== "gbp" || session.amount_total == null) return null;
      return { eventId: event.id, orderId, amountPence: session.amount_total, ref: session.id };
    },
  };
}

const mockSecret = () => merchConfig.sessionSecret() || "merch-mock-payments";
export const mockSignature = (orderId: string) => createHmac("sha256", mockSecret()).update(`mock-pay.${orderId}`).digest("hex").slice(0, 32);

/** Sandbox provider: a hosted-checkout lookalike page inside the app, same paid-event path as Stripe. */
export const mockPayments: PaymentsAdapter = {
  mode: "mock",
  async createCheckout(req) {
    return { url: `/merch/c/${req.campaignSlug}/pay?order=${req.orderId}&sig=${mockSignature(req.orderId)}`, ref: `mock_cs_${req.orderId}` };
  },
  async parseWebhook() {
    return null;
  },
};

export function defaultPayments(): PaymentsAdapter {
  const { secretKey, webhookSecret } = merchConfig.stripe();
  if (secretKey && webhookSecret) return stripePayments(secretKey, webhookSecret);
  if (merchConfig.mockPayments()) return mockPayments;
  throw new PaymentsConfigError("Payments are not configured: set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET, or MOCK_PAYMENTS=true for the sandbox.");
}
