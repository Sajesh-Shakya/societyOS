"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { STYLES } from "../domain/catalogue";
import { LEDGER_DISCLAIMER, PAYOUT_METHODS, PAYOUT_METHOD_LABEL, formatMinor, type MarginSummary } from "../domain/ledger";
import { formatGbp, type CampaignTier } from "../domain/pricing";
import { STATUS_LABEL, type PipelineStatus } from "../domain/status";
import type { SupplierBundle } from "../server/brief";
import { btnGhost, btnPrimary, card, cx, input, label, postJson } from "./shared";

export interface AdminCampaign {
  id: string; slug: string; title: string; societyName: string; status: string; pipeline: PipelineStatus; next: PipelineStatus | null;
  moq: number; units: number; closesAt: string; sampleFirst: boolean; po: string | null; designSlug: string; designVersion: number;
  margin: MarginSummary; unionFlags: string[];
  quotes: { id: string; at: string; accepted: boolean; summary: string }[];
  qc: { stage: string; url: string; note: string; at: string }[];
  qcApproved: { sample: boolean; preDispatch: boolean };
  tracking: string | null; originProof: string | null;
  due: { currency: "GBP" | "USD"; deposit: number; balance: number } | null;
  payouts: { stage: string; amount: string; method: string; reference: string; paidOn: string }[];
  links: { id: string; label: string; expiresAt: string; revoked: boolean }[];
}

export function AdminLogin() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className={cx(card, "mx-auto max-w-sm")} onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try {
        await postJson("/api/merch/admin/session", { passcode: new FormData(e.currentTarget).get("passcode") });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Sign-in failed");
      } finally {
        setBusy(false);
      }
    }}>
      <h1 className="text-xl font-semibold">Merch admin</h1>
      <label className={cx(label, "mt-4")} htmlFor="passcode">Admin passcode</label>
      <input id="passcode" name="passcode" type="password" required autoComplete="current-password" className={input} />
      {error && <p role="alert" className="mt-2 text-sm text-stop">{error}</p>}
      <button className={cx(btnPrimary, "mt-4 w-full")} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

const ROWS: [keyof MarginSummary, string, 1 | -1][] = [
  ["gross_collected", "Gross collected", 1], ["estimated_stripe_fees", "Estimated Stripe fees", -1], ["price_break_rebates", "Price-break refunds owed", -1],
  ["supplier_quoted_cost", "Supplier quoted cost", -1], ["uk_import_vat_duty_reserve", "UK import VAT / duty reserve", -1],
];

export function AdminDashboard({ campaigns, sandbox, storeMode }: { campaigns: AdminCampaign[]; sandbox: boolean; storeMode: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bundle, setBundle] = useState<{ campaignId: string; url: string; bundle: SupplierBundle | null } | null>(null);
  const [open, setOpen] = useState<string | null>(campaigns[0]?.id ?? null);
  const [tiers, setTiers] = useState<CampaignTier[]>([{ minQty: 20, unitPricePence: 3200 }, { minQty: 30, unitPricePence: 3000 }, { minQty: 50, unitPricePence: 2800 }]);

  const act = async (action: string, campaignId: string | null, data: Record<string, unknown> = {}, done = "Saved") => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await postJson<{ token?: string; bundle?: SupplierBundle | null; slug?: string }>("/api/merch/admin", { action, campaignId, data });
      if (res.token && campaignId) setBundle({ campaignId, url: `${window.location.origin}/merch/supplier/${res.token}`, bundle: res.bundle ?? null });
      setMsg({ ok: true, text: done });
      router.refresh();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Action failed" });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const netTotal = campaigns.reduce((n, c) => n + c.margin.platform_cut_net, 0);

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-4">
        <div className={cx(card, "flex flex-col lg:col-span-2")}>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Merch operations</h1>
          <p className="mt-1 text-sm text-mute">{sandbox ? "Sandbox payments" : "Live Stripe payments"} · {storeMode} store</p>
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            <a className={btnGhost} href="/api/merch/admin/export?kind=reconciliation">Reconciliation CSV</a>
            <button type="button" className={btnGhost} onClick={async () => { await fetch("/api/merch/admin/session", { method: "DELETE" }); router.refresh(); }}>Sign out</button>
          </div>
        </div>
        <div className="rounded-tile bg-tile-sky p-5 sm:p-6">
          <p className="text-[13px] font-semibold">Campaigns</p>
          <p className="mt-2 font-display text-4xl font-semibold leading-none">{campaigns.length}</p>
          <p className="mt-2 text-sm">{campaigns.filter((c) => c.status === "live").length} taking orders</p>
        </div>
        <div className={cx("rounded-tile p-5 sm:p-6", netTotal >= 0 ? "bg-tile-lime" : "bg-stop-soft")}>
          <p className="text-[13px] font-semibold">Platform cut (net), all campaigns</p>
          <p className="mt-2 font-display text-4xl font-semibold leading-none tabular-nums">{formatGbp(netTotal)}</p>
          <p className="mt-2 text-sm">{campaigns.reduce((n, c) => n + c.units, 0)} units paid</p>
        </div>
      </div>
      {msg && <p role="status" className={cx("rounded-xl border px-4 py-2.5 text-sm font-medium", msg.ok ? "border-go/30 bg-go-soft text-go" : "border-stop/30 bg-stop-soft text-stop")}>{msg.text}</p>}

      <details className={card} open={campaigns.length === 0}>
        <summary className="cursor-pointer font-display text-xl font-semibold tracking-tight">New group-buy campaign</summary>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="New campaign" onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const ok = await act("create_campaign", null, {
            designSlug: String(f.get("designSlug") ?? "").trim().toLowerCase().split("/").pop(), title: f.get("title"), societyName: f.get("societyName"),
            moq: Number(f.get("moq")), maxUnits: Number(f.get("maxUnits")), closesAt: new Date(`${f.get("closesAt")}T23:59:00`).toISOString(), sampleFirst: f.get("sampleFirst") === "on", tiers,
          }, "Campaign created");
          if (ok) form.reset();
        }}>
          <div><label className={label} htmlFor="c-design">Design code (from the studio share link)</label><input id="c-design" name="designSlug" required className={cx(input, "font-mono")} /></div>
          <div><label className={label} htmlFor="c-title">Campaign title</label><input id="c-title" name="title" required minLength={3} maxLength={80} className={input} placeholder="Hockey Club tour hoodie 2027" /></div>
          <div><label className={label} htmlFor="c-society">Society</label><input id="c-society" name="societyName" required maxLength={80} className={input} /></div>
          <div><label className={label} htmlFor="c-close">Order deadline</label><input id="c-close" name="closesAt" type="date" required className={input} /></div>
          <div><label className={label} htmlFor="c-moq">MOQ (20 to 50)</label><input id="c-moq" name="moq" type="number" min={20} max={50} defaultValue={25} required className={input} /></div>
          <div><label className={label} htmlFor="c-max">Batch cap</label><input id="c-max" name="maxUnits" type="number" min={20} max={500} defaultValue={60} required className={input} /></div>
          <fieldset className="sm:col-span-2">
            <legend className={label}>Price breaks (GBP per piece, by total units in the batch)</legend>
            <div className="grid grid-cols-3 gap-2">
              {tiers.map((t, i) => (
                <div key={i} className="rounded-2xl bg-paper p-3">
                  <label className="text-[11px] text-mute" htmlFor={`t-q-${i}`}>From units</label>
                  <input id={`t-q-${i}`} type="number" min={1} className={cx(input, "mb-1")} value={t.minQty} onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, minQty: Number(e.target.value) } : x)))} />
                  <label className="text-[11px] text-mute" htmlFor={`t-p-${i}`}>Price £</label>
                  <input id={`t-p-${i}`} type="number" step="0.5" min={1} className={input} value={t.unitPricePence / 100} onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, unitPricePence: Math.round(Number(e.target.value) * 100) } : x)))} />
                </div>
              ))}
            </div>
          </fieldset>
          <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="sampleFirst" defaultChecked className="h-5 w-5" /> Sample first (approve a physical sample before paying the bulk deposit)</label>
          <button className={cx(btnPrimary, "sm:col-span-2")} disabled={busy}>Create campaign</button>
        </form>
      </details>

      {campaigns.length === 0 && <p className="text-sm text-mute">No campaigns yet. Save a design in the studio ({STYLES.length} styles), then create a campaign with its design code.</p>}

      {campaigns.map((c) => (
        <section key={c.id} className={card} data-campaign={c.slug}>
          <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
            <span>
              <span className="block font-display text-xl font-semibold tracking-tight">{c.title}</span>
              <span className="text-sm text-mute">{c.societyName} · {c.units}/{c.moq} MOQ · {STATUS_LABEL[c.pipeline]} · {c.status}</span>
            </span>
            <span className={cx("rounded-full px-3 py-1 text-sm font-semibold", c.margin.platform_cut_net >= 0 ? "bg-go-soft text-go" : "bg-stop-soft text-stop")} data-testid="platform-cut">
              Net {formatGbp(c.margin.platform_cut_net)}
            </span>
          </button>

          {open === c.id && (
            <div className="mt-5 grid gap-3 lg:grid-cols-2">
              <div className="rounded-2xl bg-paper p-4 sm:p-5">
                <h3 className="text-sm font-semibold">Margin ledger</h3>
                <table className="mt-2 w-full text-sm" data-testid="ledger">
                  <tbody>
                    {ROWS.map(([k, l, sign]) => (
                      <tr key={k} className="border-t border-line"><td className="py-1.5 text-mute">{l}</td><td className="py-1.5 text-right tabular-nums">{formatGbp(sign * (c.margin[k] as number))}</td></tr>
                    ))}
                    <tr className="border-t-2 border-ink font-semibold"><td className="py-2">Platform cut (net)</td><td className="py-2 text-right tabular-nums">{formatGbp(c.margin.platform_cut_net)}</td></tr>
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-mute">{c.margin.quote_missing ? "No accepted supplier quote yet, so supplier cost and import reserve are 0. " : `${c.margin.reserve_note}. `}Customs duty {formatGbp(c.margin.customs_duty)} (0% assumed under UK DCTS), import VAT {formatGbp(c.margin.import_vat)} (20%).</p>
                <p className="mt-1 text-xs font-semibold text-warn">{LEDGER_DISCLAIMER}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a className={btnGhost} href={`/merch/c/${c.slug}`}>Campaign page</a>
                  <a className={btnGhost} href={`/merch/d/${c.designSlug}?v=${c.designVersion}`}>Design v{c.designVersion}</a>
                  <a className={btnGhost} href={`/api/merch/campaigns/${c.slug}/sizes`}>Size CSV</a>
                  <a className={btnGhost} href={`/api/merch/admin/export?kind=buyers&campaign=${c.id}`}>Orders with buyers CSV</a>
                  <a className={btnGhost} href={`/api/merch/admin/export?kind=union&campaign=${c.id}`}>Society Union Cost Summary</a>
                  {c.status === "live" && <button type="button" className={btnGhost} disabled={busy} onClick={() => void act("close", c.id, {}, "Campaign closed")}>Close orders</button>}
                </div>
                {c.unionFlags.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-warn">{c.unionFlags.map((f) => <li key={f}>{f}</li>)}</ul>}
              </div>

              <div className="grid content-start gap-3">
                <div className="rounded-2xl bg-paper p-4 sm:p-5">
                  <h3 className="text-sm font-semibold">Supplier</h3>
                  <p className="mt-1 text-sm">PO reference: {c.po ? <strong className="font-mono">{c.po}</strong> : <button type="button" className="font-semibold text-accent underline" disabled={busy} onClick={() => void act("generate_po", c.id, {}, "PO reference generated")}>Generate</button>}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className={btnGhost} disabled={busy} onClick={() => void act("create_link", c.id, { label: "Sialkot supplier" }, "Supplier link created. Copy it now, it is shown once.")}>New supplier link</button>
                    {c.next && <button type="button" className={btnGhost} disabled={busy} onClick={() => void act("advance", c.id, { to: c.next }, "Status updated")}>Mark: {STATUS_LABEL[c.next]}</button>}
                  </div>
                  {bundle?.campaignId === c.id && (
                    <div className="mt-3 rounded-2xl bg-tile-sky p-4 text-sm">
                      <p className="font-semibold">Supplier portal link (shown once)</p>
                      <input readOnly className={cx(input, "mt-1 font-mono text-xs")} value={bundle.url} data-testid="supplier-url" onFocus={(e) => e.currentTarget.select()} />
                      {bundle.bundle && (
                        <>
                          <div className="mt-2 flex flex-wrap gap-2">{bundle.bundle.links.map((l) => <a key={l.label} className={btnGhost} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>)}</div>
                          <textarea readOnly rows={7} className="mt-2 w-full rounded-lg border border-line bg-card p-2 font-mono text-xs" value={bundle.bundle.text} aria-label="Supplier brief" />
                        </>
                      )}
                    </div>
                  )}
                  {c.links.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-mute">
                      {c.links.map((l) => (
                        <li key={l.id} className="flex items-center justify-between gap-2">
                          <span>{l.label} · {l.revoked ? "revoked" : `expires ${l.expiresAt.slice(0, 10)}`}</span>
                          {!l.revoked && <button type="button" className="font-semibold text-stop" disabled={busy} onClick={() => void act("revoke_link", null, { linkId: l.id }, "Link revoked")}>Revoke</button>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl bg-paper p-4 sm:p-5">
                  <h3 className="text-sm font-semibold">Quotes</h3>
                  {c.quotes.length === 0 ? <p className="text-sm text-mute">No quote yet.</p> : c.quotes.map((q) => (
                    <div key={q.id} className="mt-1 flex items-center justify-between gap-2 border-t border-line py-1.5 text-sm">
                      <span>{q.summary} <span className="text-xs text-mute">{q.at.slice(0, 10)}</span></span>
                      {q.accepted ? <span className="text-xs font-semibold text-go">ACCEPTED</span> : <button type="button" className="min-h-[36px] font-semibold text-accent" disabled={busy} onClick={() => void act("accept_quote", c.id, { updateId: q.id }, "Quote accepted")}>Accept</button>}
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl bg-paper p-4 sm:p-5">
                  <h3 className="text-sm font-semibold">QC & shipping</h3>
                  {c.qc.length === 0 && <p className="text-sm text-mute">No QC media yet.</p>}
                  {c.qc.map((q, i) => <p key={i} className="text-sm"><span className="text-mute">{q.stage === "sample" ? "Sample" : "Pre-dispatch"}:</span> <a className="break-all text-accent underline" href={q.url} target="_blank" rel="noreferrer noopener">{q.url}</a> {q.note}</p>)}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {c.sampleFirst && (c.qcApproved.sample ? <span className="text-xs font-semibold text-go">SAMPLE QC APPROVED</span> : <button type="button" className={btnGhost} disabled={busy} onClick={() => void act("approve_qc", c.id, { stage: "sample" }, "Sample QC approved")}>Approve sample QC</button>)}
                    {c.qcApproved.preDispatch ? <span className="text-xs font-semibold text-go">PRE-DISPATCH QC APPROVED</span> : <button type="button" className={btnGhost} disabled={busy} onClick={() => void act("approve_qc", c.id, { stage: "pre_dispatch" }, "Pre-dispatch QC approved")}>Approve pre-dispatch QC</button>}
                  </div>
                  {c.tracking && <p className="mt-2 text-sm">Tracking: {c.tracking}</p>}
                  {c.originProof && <p className="text-sm">Origin proof: {c.originProof}</p>}
                </div>

                <div className="rounded-2xl bg-paper p-4 sm:p-5">
                  <h3 className="text-sm font-semibold">Supplier settlement (manual transfer, 50% / 50%)</h3>
                  {!c.due ? <p className="text-sm text-mute">Accept a quote to see what is due.</p> : (
                    <>
                      <p className="text-sm">Deposit {formatMinor(c.due.deposit, c.due.currency)} · balance before dispatch {formatMinor(c.due.balance, c.due.currency)}</p>
                      {c.payouts.map((p) => <p key={p.stage} className="text-sm text-go">{p.stage} paid: {p.amount} via {p.method}, ref {p.reference} ({p.paidOn})</p>)}
                      {c.payouts.length < 2 && c.status === "live" && <p className="mt-1 text-sm font-semibold text-warn">Close orders first. Amounts are not final while orders are open, so do not transfer yet.</p>}
                      {c.payouts.length === 0 && c.status !== "live" && c.units < c.moq && <p className="mt-1 text-sm font-semibold text-warn">Below the minimum of {c.moq}: refund buyers instead of paying a deposit.</p>}
                      {c.payouts.length < 2 && c.status !== "live" && (c.payouts.length > 0 || c.units >= c.moq) && (
                        <form className="mt-2 grid grid-cols-2 gap-2" aria-label="Record payout" onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void act("record_payout", c.id, { stage: c.payouts.length === 0 ? "deposit" : "balance", method: f.get("method"), reference: f.get("reference"), paidOn: f.get("paidOn") }, "Payout recorded");
                        }}>
                          <select name="method" className={input} aria-label="Payout method">{PAYOUT_METHODS.map((m) => <option key={m} value={m}>{PAYOUT_METHOD_LABEL[m]}</option>)}</select>
                          <input name="paidOn" type="date" required className={input} aria-label="Payment date" />
                          <input name="reference" required minLength={3} className={input} placeholder="Transfer reference" aria-label="Transfer reference" />
                          <button className={btnPrimary} disabled={busy}>Record {c.payouts.length === 0 ? "deposit" : "balance"}</button>
                        </form>
                      )}
                      <p className="mt-1 text-xs text-mute">Pay the factory by Wise, SWIFT/TT, Payoneer or WorldFirst, then record it here. Stripe is used only to collect from UK buyers.</p>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
