import { NextResponse } from "next/server";
import { handleInbound, signatureMatches, verifyChallenge, whatsAppConfig } from "@/server/channels/whatsapp";
import { jsonError, readBody } from "@/server/http";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BODY_BYTES = 200_000;
const NOT_SET_UP = "WhatsApp is not configured.";

/** Meta calls this once, when the webhook address is saved in the app dashboard. */
export async function GET(req: Request) {
  const config = whatsAppConfig();
  if (!config) return jsonError(503, NOT_SET_UP);
  const challenge = verifyChallenge(new URL(req.url).searchParams, config);
  return challenge === null
    ? jsonError(403, "Verification failed.")
    : new NextResponse(challenge, { headers: { "content-type": "text/plain", "Cache-Control": "no-store" } });
}

/** Inbound WhatsApp messages. Nothing is read until the signature on the raw body checks out. */
export async function POST(req: Request) {
  const config = whatsAppConfig();
  if (!config) return jsonError(503, NOT_SET_UP);
  const raw = await readBody(req, MAX_BODY_BYTES);
  if (raw === null) return jsonError(413, "Request is too large.");
  if (!signatureMatches(raw, req.headers.get("x-hub-signature-256"), config.appSecret)) return jsonError(401, "Bad signature.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError(400, "Body must be JSON.");
  }
  await handleInbound(body, config);
  // Always 200 once the signature is good: any other status makes Meta send the same messages again.
  return NextResponse.json({ received: true }, { headers: { "Cache-Control": "no-store" } });
}
