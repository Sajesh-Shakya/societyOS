"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { STATUS_LABEL, type PipelineStatus } from "../domain/status";
import { btnGhost, btnPrimary, card, cx, input, label, postJson } from "./shared";

interface Props {
  token: string;
  status: PipelineStatus;
  next: PipelineStatus | null;
  /** Statuses the supplier may set themselves (the deposit step belongs to the buyer). */
  canAdvance: boolean;
  sampleFirst: boolean;
  locked: boolean;
}

const toMinor = (v: FormDataEntryValue | null) => Math.round(Number(v || 0) * 100);

export function SupplierPortal({ token, status, next, canAdvance, sampleFirst, locked }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (action: string, data: unknown, done: string, form?: HTMLFormElement) => {
    setBusy(action);
    setMsg(null);
    try {
      await postJson(`/api/merch/supplier/${token}`, { action, data });
      setMsg({ ok: true, text: done });
      form?.reset();
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not save" });
    } finally {
      setBusy(null);
    }
  };
  const onSubmit = (action: string, done: string, map: (f: FormData) => unknown) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void send(action, map(new FormData(e.currentTarget)), done, e.currentTarget);
  };

  return (
    <div className="space-y-4">
      {msg && <p role="status" className={cx("rounded-[3px] border px-3 py-2 text-sm font-medium", msg.ok ? "border-go/30 bg-go-soft text-go" : "border-stop/30 bg-stop-soft text-stop")}>{msg.text}</p>}

      {next && canAdvance && (
        <div className={card}>
          <h2 className="text-base font-semibold">Update status</h2>
          <p className="mt-1 text-sm text-mute">Current: {STATUS_LABEL[status]}</p>
          <button type="button" className={cx(btnPrimary, "mt-3 w-full sm:w-auto")} disabled={busy !== null} onClick={() => void send("advance", { to: next }, `Status updated: ${STATUS_LABEL[next]}`)}>
            Mark as: {STATUS_LABEL[next]}
          </button>
        </div>
      )}

      <form className={card} aria-label="Quote" onSubmit={onSubmit("quote", "Quote sent to the buyer", (f) => ({
        currency: f.get("currency"), unitMinor: toMinor(f.get("unit")), sampleFeeMinor: toMinor(f.get("sample")), freightMinor: toMinor(f.get("freight")),
        incoterm: f.get("incoterm"), leadSampleDays: Number(f.get("leadSample") || 0), leadBulkDays: Number(f.get("leadBulk") || 0), note: f.get("note") ?? "",
      }))}>
        <h2 className="text-base font-semibold">1. Quote / counter-quote</h2>
        {locked ? <p className="mt-2 text-sm text-mute">The deposit is paid against the accepted quote, so pricing is locked.</p> : (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="q-currency">Currency</label>
              <select id="q-currency" name="currency" className={input} defaultValue="USD"><option>USD</option><option>GBP</option></select>
            </div>
            <div>
              <label className={label} htmlFor="q-incoterm">Terms</label>
              <select id="q-incoterm" name="incoterm" className={input} defaultValue="FOB"><option value="FOB">FOB</option><option value="DDP">DDP UK (duty paid)</option></select>
            </div>
            <div>
              <label className={label} htmlFor="q-unit">Unit price</label>
              <input id="q-unit" name="unit" type="number" inputMode="decimal" step="0.01" min="0.01" required className={input} placeholder="11.50" />
            </div>
            <div>
              <label className={label} htmlFor="q-sample">Sample fee</label>
              <input id="q-sample" name="sample" type="number" inputMode="decimal" step="0.01" min="0" className={input} placeholder="40.00" />
            </div>
            <div>
              <label className={label} htmlFor="q-freight">Freight (total)</label>
              <input id="q-freight" name="freight" type="number" inputMode="decimal" step="0.01" min="0" className={input} placeholder="85.00" />
            </div>
            <div>
              <label className={label} htmlFor="q-lead-sample">Sample lead time (days)</label>
              <input id="q-lead-sample" name="leadSample" type="number" inputMode="numeric" min="0" max="120" className={input} placeholder="10" />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className={label} htmlFor="q-lead-bulk">Bulk lead time (days)</label>
              <input id="q-lead-bulk" name="leadBulk" type="number" inputMode="numeric" min="1" max="365" required className={input} placeholder="25" />
            </div>
            <div className="col-span-2">
              <label className={label} htmlFor="q-note">Note (optional)</label>
              <input id="q-note" name="note" maxLength={500} className={input} placeholder="Fabric availability, alternatives…" />
            </div>
            <button type="submit" className={cx(btnPrimary, "col-span-2")} disabled={busy !== null}>{busy === "quote" ? "Sending…" : "Send quote"}</button>
          </div>
        )}
      </form>

      <form className={card} aria-label="QC media" onSubmit={onSubmit("qc_media", "QC link added", (f) => ({ stage: f.get("stage"), url: f.get("url"), note: f.get("note") ?? "" }))}>
        <h2 className="text-base font-semibold">2. QC photos / video</h2>
        <p className="mt-1 text-sm text-mute">Paste a link to the photos or video (Google Drive, WeTransfer, WhatsApp). The balance is paid after pre-dispatch QC is approved.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr]">
          <div>
            <label className={label} htmlFor="qc-stage">Stage</label>
            <select id="qc-stage" name="stage" className={input} defaultValue={sampleFirst && !["in_production", "pre_dispatch_qc_uploaded", "bulk_deposit_paid"].includes(status) ? "sample" : "pre_dispatch"}>
              <option value="sample">Sample</option><option value="pre_dispatch">Pre-dispatch (bulk)</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="qc-url">Link (https://)</label>
            <input id="qc-url" name="url" type="url" required className={input} placeholder="https://drive.google.com/…" />
          </div>
          <div className="sm:col-span-2">
            <label className={label} htmlFor="qc-note">Note (optional)</label>
            <input id="qc-note" name="note" maxLength={300} className={input} />
          </div>
          <button type="submit" className={cx(btnGhost, "sm:col-span-2")} disabled={busy !== null}>Add QC link</button>
        </div>
      </form>

      <form className={card} aria-label="Shipping" onSubmit={onSubmit("tracking", "Tracking saved", (f) => ({ carrier: f.get("carrier"), trackingNumber: f.get("tracking"), invoiceNumber: f.get("invoice") }))}>
        <h2 className="text-base font-semibold">3. Tracking & commercial invoice</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div><label className={label} htmlFor="t-carrier">Carrier</label><input id="t-carrier" name="carrier" required className={input} placeholder="DHL Express" /></div>
          <div><label className={label} htmlFor="t-number">Tracking number</label><input id="t-number" name="tracking" required className={input} /></div>
          <div><label className={label} htmlFor="t-invoice">Invoice number</label><input id="t-invoice" name="invoice" required className={input} /></div>
          <button type="submit" className={cx(btnGhost, "sm:col-span-3")} disabled={busy !== null}>Save tracking</button>
        </div>
      </form>

      <form className={card} aria-label="Origin proof" onSubmit={onSubmit("origin_proof", "Origin proof saved", (f) => ({ type: f.get("type"), reference: f.get("reference"), issuedOn: f.get("issuedOn") }))}>
        <h2 className="text-base font-semibold">4. UK DCTS proof of origin</h2>
        <p className="mt-1 text-sm text-mute">
          For 0% UK duty under the Developing Countries Trading Scheme, the UK accepts an <strong>origin declaration on the commercial invoice</strong> (valid 2 years) or an <strong>unstamped GSP Form A</strong>. The EU REX system does not apply to UK shipments.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="op-type">Proof type</label>
            <select id="op-type" name="type" className={input}><option value="invoice_declaration">Invoice origin declaration</option><option value="gsp_form_a">GSP Form A (unstamped)</option></select>
          </div>
          <div><label className={label} htmlFor="op-ref">Invoice no. / Form A serial</label><input id="op-ref" name="reference" required className={input} /></div>
          <div><label className={label} htmlFor="op-date">Issue date</label><input id="op-date" name="issuedOn" type="date" required className={input} /></div>
          <button type="submit" className={cx(btnGhost, "sm:col-span-3")} disabled={busy !== null}>Save origin proof</button>
        </div>
      </form>
    </div>
  );
}
