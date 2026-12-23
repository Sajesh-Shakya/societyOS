import { adapters } from "@/modules/merch/adapters";
import { handlePaidEvent } from "@/modules/merch/server/campaigns";
import { HttpError, json, route } from "@/modules/merch/server/http";

export const runtime = "nodejs";

/** Stripe Checkout webhook. The signature is verified on the raw body; event ids make handling idempotent. */
export const POST = route(async (req: Request) => {
  const payments = adapters().payments();
  if (payments.mode !== "stripe") throw new HttpError(503, "Stripe is not configured");
  const event = await payments.parseWebhook(await req.text(), req.headers.get("stripe-signature"));
  if (!event) return json({ received: true, handled: "ignored" });
  return json({ received: true, handled: await handlePaidEvent("stripe", event) });
});
