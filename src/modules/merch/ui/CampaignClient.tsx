"use client";

import { useState } from "react";
import type { Size } from "../domain/catalogue";
import { formatGbp, tierFor } from "../domain/pricing";
import type { PublicCampaign } from "../server/campaigns";
import { btnPrimary, card, cx, input, label, postJson } from "./shared";

export function OrderForm({ campaign, oneSize, sandbox }: { campaign: PublicCampaign; oneSize: boolean; sandbox: boolean }) {
  const [size, setSize] = useState<Size>(oneSize ? "M" : campaign.sizes[2] ?? campaign.sizes[0]);
  const [qty, setQty] = useState(1);
  const [form, setForm] = useState({ buyerName: "", buyerEmail: "", sleeveInitials: "", backName: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = tierFor(campaign.tiers, campaign.units + qty).unitPricePence;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { url } = await postJson<{ url: string }>(`/api/merch/campaigns/${campaign.slug}/orders`, { ...form, size, qty });
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout");
      setBusy(false);
    }
  };

  if (!campaign.open) return <div className={card}><p className="text-sm font-semibold">{campaign.closedReason}</p></div>;
  return (
    <form onSubmit={submit} className={cx(card, "space-y-3")} aria-label="Order form">
      {!oneSize && (
        <div>
          <span className={label}>Size</span>
          <div className="flex flex-wrap gap-2">
            {campaign.sizes.map((s) => (
              <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)}
                className={cx("min-h-11 min-w-[52px] rounded-[3px] border px-3 text-sm font-semibold", size === s ? "border-accent bg-accent text-white" : "border-line hover:bg-wash")}>{s}</button>
            ))}
          </div>
        </div>
      )}
      {(campaign.personalise.name || campaign.personalise.number) && (
        <div className="grid grid-cols-2 gap-3">
          {campaign.personalise.name && (
            <div>
              <label className={label} htmlFor="o-back">Name to print ({campaign.personalise.name.toLowerCase()})</label>
              <input id="o-back" className={cx(input, "uppercase")} required maxLength={14} value={form.backName} onChange={set("backName")} placeholder="SHAKYA" />
            </div>
          )}
          {campaign.personalise.number && (
            <div>
              <label className={label} htmlFor="o-initials">Number to print ({campaign.personalise.number.toLowerCase()})</label>
              <input id="o-initials" className={cx(input, "uppercase")} required maxLength={4} value={form.sleeveInitials} onChange={set("sleeveInitials")} placeholder="26" />
            </div>
          )}
        </div>
      )}
      <div>
        <label className={label} htmlFor="o-name">Your name</label>
        <input id="o-name" className={input} required minLength={2} maxLength={80} autoComplete="name" value={form.buyerName} onChange={set("buyerName")} />
      </div>
      <div>
        <label className={label} htmlFor="o-email">Email</label>
        <input id="o-email" type="email" className={input} required maxLength={120} autoComplete="email" value={form.buyerEmail} onChange={set("buyerEmail")} />
      </div>
      <div>
        <label className={label} htmlFor="o-qty">Quantity</label>
        <select id="o-qty" className={input} value={qty} onChange={(e) => setQty(Number(e.target.value))}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="rounded-[3px] border border-stop/30 bg-stop-soft px-3 py-2 text-sm text-stop">{error}</p>}
      <button type="submit" className={cx(btnPrimary, "w-full")} disabled={busy}>
        {busy ? "Starting checkout…" : `Pay ${formatGbp(unit * qty)}`}
      </button>
      <p className="text-xs text-mute">
        {sandbox ? "Sandbox mode: no real card is charged. " : "Secure card payment by Stripe in GBP. "}
        The final price is confirmed by the server at checkout. If the batch reaches a lower price break, early buyers are refunded the difference.
      </p>
    </form>
  );
}

export function MockPay({ orderId, sig, slug, amount, summary }: { orderId: string; sig: string; slug: string; amount: string; summary: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pay = async () => {
    setBusy(true);
    try {
      await postJson("/api/merch/mock-pay", { orderId, sig });
      window.location.assign(`/merch/c/${slug}?paid=${orderId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed");
      setBusy(false);
    }
  };
  return (
    <div className={cx(card, "mx-auto max-w-md")}>
      <p className="inline-block rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">SANDBOX CHECKOUT</p>
      <h1 className="mt-3 text-xl font-semibold">{amount}</h1>
      <p className="mt-1 text-sm text-mute">{summary}</p>
      <p className="mt-3 text-sm">This stands in for Stripe Checkout while <code className="rounded bg-wash px-1">MOCK_PAYMENTS</code> is on. No card is charged.</p>
      {error && <p role="alert" className="mt-3 text-sm text-stop">{error}</p>}
      <button type="button" className={cx(btnPrimary, "mt-4 w-full")} disabled={busy} onClick={() => void pay()}>{busy ? "Processing…" : "Complete test payment"}</button>
      <a href={`/merch/c/${slug}?cancelled=1`} className="mt-3 block text-center text-sm font-semibold text-mute">Cancel</a>
    </div>
  );
}
