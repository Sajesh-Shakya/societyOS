import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/faq-bot", () => ({ answerMemberQuestion: vi.fn().mockResolvedValue({ answer: "It costs £5.", telemetry: {} }) }));
vi.mock("@/lib/store", async (orig) => ({ ...(await orig<typeof import("@/lib/store")>()), loadPlan: vi.fn().mockResolvedValue({ plan: {}, riskItems: [], budgetItems: [], faqs: [] }) }));

import { POST } from "./route";

const secretBytes = "whatsapp-test-secret-bytes";
const secret = `whsec_${Buffer.from(secretBytes).toString("base64")}`;

function signed(body: object, id = "wh_1", ts = Math.floor(Date.now() / 1000), key = secretBytes) {
  const raw = JSON.stringify(body);
  const sig = `v1,${createHmac("sha256", Buffer.from(key)).update(`${id}.${ts}.${raw}`).digest("base64")}`;
  return new Request("http://x/api/webhooks/whatsapp", {
    method: "POST",
    body: raw,
    headers: { "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": sig },
  });
}
const inbound = (id: string) => ({
  id,
  type: "message.received",
  timestamp: "2026-12-12T10:00:00Z",
  data: { chat_id: "chat_1", seq_from: 1, message: { id: "m", direction: "inbound", parts: [{ type: "text", body: "cost?" }] } },
});

describe("POST /api/webhooks/whatsapp", () => {
  let sendMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    process.env.LINQ_WHATSAPP_WEBHOOK_SECRET = secret;
    process.env.LINQ_WHATSAPP_API_KEY = "sk_sbx_test";
    process.env.LINQ_DEFAULT_PLAN_ID = "11111111-1111-4111-8111-111111111111";
    sendMock = vi.fn().mockResolvedValue(new Response("{}", { status: 202 }));
    vi.stubGlobal("fetch", sendMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("rejects a bad signature without sending", async () => {
    const res = await POST(signed(inbound("e_bad"), "wh", undefined, "wrong-key"));
    expect(res.status).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("acknowledges non-trigger events with 200 and sends nothing", async () => {
    const res = await POST(signed({ id: "e_sent", type: "message.sent", data: {} }));
    expect(res.status).toBe(200);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("replies once; a redelivery of the same event is not answered again", async () => {
    expect((await POST(signed(inbound("e_dup")))).status).toBe(200);
    const again = await POST(signed(inbound("e_dup"), "wh_2"));
    expect(await again.json()).toMatchObject({ duplicate: true });
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][1].headers["Idempotency-Key"]).toBe("soa-wa-e_dup");
  });

  it("terminal refusal (e.g. outside window 2036) is acknowledged so Linq stops retrying", async () => {
    sendMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: 2036 } }), { status: 422 }));
    const res = await POST(signed(inbound("e_term")));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ sent: false });
  });

  it("long 429 answers 503 + Retry-After and releases the claim so the redelivery can succeed", async () => {
    sendMock.mockResolvedValueOnce(new Response("{}", { status: 429, headers: { "Retry-After": "30" } }));
    const first = await POST(signed(inbound("e_429")));
    expect(first.status).toBe(503);
    expect(first.headers.get("retry-after")).toBe("30");
    sendMock.mockResolvedValue(new Response("{}", { status: 202 }));
    const retry = await POST(signed(inbound("e_429"), "wh_3"));
    expect(await retry.json()).toMatchObject({ sent: true });
  });

  it("fails closed with no secret configured", async () => {
    delete process.env.LINQ_WHATSAPP_WEBHOOK_SECRET;
    expect((await POST(signed(inbound("e_nosecret")))).status).toBe(503);
  });
});
