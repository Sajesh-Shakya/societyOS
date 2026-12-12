import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  LinqSendError,
  isRetryableStatus,
  linqErrorFromResponse,
  parseRetryAfter,
  parseSecrets,
  sendWithOneRetry,
  verifyLinqSignatureAny,
} from "./linq";
import { claimWebhookEvent, releaseWebhookEvent } from "./store";

describe("secret rotation", () => {
  const mk = (b: string) => `whsec_${Buffer.from(b).toString("base64")}`;
  const sign = (b: string, id: string, ts: string, body: string) =>
    `v1,${createHmac("sha256", Buffer.from(b)).update(`${id}.${ts}.${body}`).digest("base64")}`;
  const now = 1_800_000_000;
  const body = "{}";
  const h = (sig: string) => ({ get: (k: string) => ({ "webhook-id": "e", "webhook-timestamp": String(now), "webhook-signature": sig })[k] ?? null });
  it("accepts either secret while both are configured; rejects a retired one", () => {
    const secrets = parseSecrets(`${mk("old-secret-bytes-0000")}, ${mk("new-secret-bytes-1111")}`);
    expect(secrets).toHaveLength(2);
    expect(verifyLinqSignatureAny(secrets, body, h(sign("old-secret-bytes-0000", "e", String(now), body)), now)).toBe(true);
    expect(verifyLinqSignatureAny(secrets, body, h(sign("new-secret-bytes-1111", "e", String(now), body)), now)).toBe(true);
    expect(verifyLinqSignatureAny([secrets[1]], body, h(sign("old-secret-bytes-0000", "e", String(now), body)), now)).toBe(false);
    expect(verifyLinqSignatureAny([], body, h("v1,x"), now)).toBe(false);
  });
});

describe("send errors", () => {
  it("classifies retryable vs terminal", () => {
    for (const s of [408, 429, 500, 503]) expect(isRetryableStatus(s)).toBe(true);
    for (const s of [400, 401, 404, 409, 422]) expect(isRetryableStatus(s)).toBe(false);
  });
  it("parses Retry-After in whole seconds only", () => {
    expect(parseRetryAfter("5")).toBe(5);
    expect(parseRetryAfter("0")).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
  it("builds a log-safe error: status, code, request id; never the body text", async () => {
    const res = new Response(JSON.stringify({ success: false, request_id: "req_9", error: { code: 2036, message: "secret customer text" } }), { status: 422 });
    const err = await linqErrorFromResponse("Linq send", res);
    expect(err.retryable).toBe(false);
    expect(err.message).toContain("2036");
    expect(err.message).toContain("req_9");
    expect(err.message).not.toContain("secret customer text");
  });
  it("retries once on a short Retry-After, then gives up; never retries terminal errors", async () => {
    vi.useFakeTimers();
    const fn = vi.fn().mockRejectedValueOnce(new LinqSendError("x", 429, true, 1)).mockResolvedValueOnce(undefined);
    const p = sendWithOneRetry(fn);
    await vi.advanceTimersByTimeAsync(1100);
    await p;
    expect(fn).toHaveBeenCalledTimes(2);
    const terminal = vi.fn().mockRejectedValue(new LinqSendError("t", 422, false));
    await expect(sendWithOneRetry(terminal)).rejects.toThrow("t");
    expect(terminal).toHaveBeenCalledTimes(1);
    const long = vi.fn().mockRejectedValue(new LinqSendError("l", 429, true, 60));
    await expect(sendWithOneRetry(long)).rejects.toThrow("l");
    expect(long).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("event claiming", () => {
  it("claims once, rejects duplicates, can be released for retry", async () => {
    expect(await claimWebhookEvent("imessage", "evt_claim")).toBe(true);
    expect(await claimWebhookEvent("imessage", "evt_claim")).toBe(false);
    await releaseWebhookEvent("imessage", "evt_claim");
    expect(await claimWebhookEvent("imessage", "evt_claim")).toBe(true);
  });
});
