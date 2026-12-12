import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseLinqInbound, verifyLinqSignature } from "./linq";

const secretBytes = Buffer.from("super-secret-key-bytes-0123456789");
const secret = `whsec_${secretBytes.toString("base64")}`;
const body = JSON.stringify({ event_type: "message.received" });
const now = 1_800_000_000;
const sign = (id: string, ts: string, b: string) =>
  `v1,${createHmac("sha256", secretBytes).update(`${id}.${ts}.${b}`).digest("base64")}`;
const hdrs = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

describe("verifyLinqSignature", () => {
  it("accepts a valid signature", () => {
    const h = hdrs({ "webhook-id": "e1", "webhook-timestamp": String(now), "webhook-signature": sign("e1", String(now), body) });
    expect(verifyLinqSignature(secret, body, h, now)).toBe(true);
  });
  it("rejects tampered body, stale timestamp and missing headers", () => {
    const h = hdrs({ "webhook-id": "e1", "webhook-timestamp": String(now), "webhook-signature": sign("e1", String(now), body) });
    expect(verifyLinqSignature(secret, body + " ", h, now)).toBe(false);
    expect(verifyLinqSignature(secret, body, h, now + 301)).toBe(false);
    expect(verifyLinqSignature(secret, body, hdrs({}), now)).toBe(false);
  });
});

describe("parseLinqInbound", () => {
  const evt = (over: object = {}) => ({
    event_type: "message.received",
    event_id: "evt-1",
    data: { chat: { id: "chat-1" }, direction: "inbound", sender_handle: { is_me: false }, parts: [{ type: "text", value: "How much?" }], ...over },
  });
  it("extracts text and chat id", () => {
    expect(parseLinqInbound(evt())).toEqual({ eventId: "evt-1", chatId: "chat-1", text: "How much?" });
  });
  it("ignores our own / outbound / non-text / other events", () => {
    expect(parseLinqInbound(evt({ sender_handle: { is_me: true } }))).toBeNull();
    expect(parseLinqInbound(evt({ direction: "outbound" }))).toBeNull();
    expect(parseLinqInbound(evt({ parts: [{ type: "media", url: "x" }] }))).toBeNull();
    expect(parseLinqInbound({ ...evt(), event_type: "message.delivered" })).toBeNull();
  });
});
