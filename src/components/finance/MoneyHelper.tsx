"use client";

import { useState } from "react";
import Link from "next/link";
import { ConfidenceBadge } from "@/components/ui/badges";
import { isIsoDate } from "@/domain/calendar/working-days";
import {
  approvalChain,
  claimEvidence,
  IMPERIAL_FINANCE,
  invoiceChase,
  paymentRoute,
  payRun,
  payRunMayMove,
  PAY_RUN_MAY_MOVE,
  VAT_CODES,
  withVat,
  type VatCode,
} from "@/domain/finance/imperial";
import { formatGbp } from "@/domain/money";
import { formatLongDate } from "@/domain/rules/presets";
import { imperialRulebook } from "@/domain/rules/rulebooks/imperial";

const MAX_GBP = 1_000_000;

/** A typed amount as pounds, or null while the box is empty or not a sensible amount. */
function parseGbp(text: string): number | null {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value <= MAX_GBP ? value : null;
}

const VAT_CODE_IDS = Object.keys(VAT_CODES) as VatCode[];

/**
 * Works out how to pay for something, who approves it, when it is paid, and what an invoice comes to.
 * Everything is calculated in the browser from the Union's published rules. Nothing is sent anywhere.
 */
export function MoneyHelper({ today }: { today: string }) {
  const [amountText, setAmountText] = useState("");
  const [supplierInvoices, setSupplierInvoices] = useState(false);
  const [foreignCurrency, setForeignCurrency] = useState(false);
  const [receiptsText, setReceiptsText] = useState("1");
  const [approvedOn, setApprovedOn] = useState(today);
  const [afterNoon, setAfterNoon] = useState(false);
  const [netText, setNetText] = useState("");
  const [vatCode, setVatCode] = useState<VatCode>("S1");
  const [sentOn, setSentOn] = useState("");

  const amount = parseGbp(amountText);
  const route = amount === null ? null : paymentRoute({ amountGbp: amount, supplierInvoices });
  const chain = amount === null ? null : approvalChain(amount);
  const receipts = /^\d{1,3}$/.test(receiptsText) ? Number(receiptsText) : 1;
  const evidence = amount !== null && route?.route === "claim" ? claimEvidence({ amountGbp: amount, foreignCurrency, receiptCount: receipts }) : null;
  const run = isIsoDate(approvedOn) ? payRun(approvedOn, afterNoon ? 12 * 60 + 1 : 0) : null;
  const net = parseGbp(netText);
  const invoice = net === null ? null : withVat(net, vatCode);
  const chase = isIsoDate(sentOn) && sentOn <= today ? invoiceChase(sentOn, today) : null;

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="route-heading" className="card p-4 sm:p-5 lg:col-span-2">
        <h2 id="route-heading" className="font-display text-xl font-medium">How should we pay for it?</h2>
        <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <label htmlFor="money-amount" className="label">Cost in pounds</label>
            <input id="money-amount" inputMode="decimal" autoComplete="off" className="field max-w-[14rem]" value={amountText} onChange={(e) => setAmountText(e.target.value)} aria-describedby="money-amount-hint" />
            <p id="money-amount-hint" className="mt-1 text-sm text-mute">The whole cost including VAT, for example 180 or 249.99.</p>
          </div>
          <label className="flex items-start gap-3 self-center">
            <input type="checkbox" className="mt-1 h-5 w-5" checked={supplierInvoices} onChange={(e) => setSupplierInvoices(e.target.checked)} />
            <span>The supplier will send an invoice addressed to the Union</span>
          </label>
        </div>

        <div role="status" className="mt-4 min-h-6">
          {route && chain ? (
            <div className="border-t border-line pt-4">
              <p className="flex flex-wrap items-center gap-3">
                <strong className="text-lg">{route.label}</strong>
                {route.confidence === "policy-check" ? <ConfidenceBadge confidence="policy-check" /> : null}
              </p>
              <p className="mt-2 max-w-prose leading-relaxed">{route.why}</p>
              {route.warnings.length > 0 ? (
                <ul className="mt-2 max-w-prose list-disc space-y-1 pl-5 leading-relaxed">
                  {route.warnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              ) : null}
              {route.route !== "none" ? (
                <>
                  <h3 className="mt-4 font-semibold">Who approves it</h3>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 leading-relaxed">
                    {chain.approvers.map((a) => <li key={a}>{a}</li>)}
                  </ol>
                  <p className="mt-2 max-w-prose text-sm leading-relaxed text-mute">
                    {chain.worstCaseWorkingDays === 0
                      ? "Only your own committee has to approve it."
                      : `Each approver after your own committee may take ${IMPERIAL_FINANCE.approverWorkingDays} working days, so allow up to ${chain.worstCaseWorkingDays} working days.`}
                    {chain.approvers.length > 1 ? " If your group has no Management Group, the Union's staff approve in place of its chair." : ""}
                    {chain.confidence === "policy-check" ? " The Union's guides name the senior approvers differently above £10,000: confirm with the Union." : ""}
                  </p>
                </>
              ) : null}
              {route.processId ? (
                <p className="mt-3">
                  <Link href={`/processes/${route.processId}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
                    Steps for: {route.label}
                  </Link>
                </p>
              ) : null}
              <p className="mt-3 text-sm text-mute">
                Sources:{" "}
                {route.sources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 ? ", " : ""}
                    <a href={s.url} rel="noreferrer" className="underline underline-offset-4">{s.title}</a>
                  </span>
                ))}
              </p>
            </div>
          ) : (
            <p className="text-mute">{amountText.trim() ? "Enter an amount in pounds, such as 180 or 249.99." : "Enter the cost to see the route the Union expects."}</p>
          )}
        </div>
      </section>

      {evidence ? (
        <section aria-labelledby="evidence-heading" className="card p-4 sm:p-5 lg:col-span-2">
          <h2 id="evidence-heading" className="font-display text-xl font-medium">What the claim needs</h2>
          <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div>
              <label htmlFor="money-receipts" className="label">Number of receipts</label>
              <input id="money-receipts" inputMode="numeric" autoComplete="off" className="field max-w-[8rem]" value={receiptsText} onChange={(e) => setReceiptsText(e.target.value)} />
            </div>
            <label className="flex items-start gap-3 self-center">
              <input type="checkbox" className="mt-1 h-5 w-5" checked={foreignCurrency} onChange={(e) => setForeignCurrency(e.target.checked)} />
              <span>Paid in a currency other than pounds</span>
            </label>
          </div>
          <div role="status">
            <ul className="mt-4 max-w-prose list-disc space-y-1 pl-5 leading-relaxed">
              {evidence.needed.map((e) => <li key={e.id}>{e.text}</li>)}
            </ul>
            {evidence.blockers.map((b) => <p key={b} className="mt-2 font-medium text-stop">{b}</p>)}
          </div>
          <p className="mt-3 text-sm text-mute">Society OS never asks for bank details or receipts. They go into eActivities only.</p>
        </section>
      ) : null}

      <section aria-labelledby="payrun-heading" className="card p-4 sm:p-5">
        <h2 id="payrun-heading" className="font-display text-xl font-medium">When will it be paid?</h2>
        <label htmlFor="money-approved" className="label mt-3">Date the last approval comes through</label>
        <input id="money-approved" type="date" className="field max-w-[14rem]" value={approvedOn} onChange={(e) => setApprovedOn(e.target.value)} />
        <label className="mt-3 flex items-start gap-3">
          <input type="checkbox" className="mt-1 h-5 w-5" checked={afterNoon} onChange={(e) => setAfterNoon(e.target.checked)} />
          <span>After 12:00 midday that day</span>
        </label>
        <p role="status" className="mt-3 min-h-6 leading-relaxed">
          {run ? (
            <>
              It makes the cut-off at 12:00 on <strong>{formatLongDate(run.cutoff)}</strong>, is paid on {formatLongDate(run.paid)} and should reach the account by{" "}
              <strong>{formatLongDate(run.clears)}</strong>.
              {payRunMayMove(run, imperialRulebook.calendar) ? ` ${PAY_RUN_MAY_MOVE}` : ""}
            </>
          ) : (
            <span className="text-mute">Choose a date.</span>
          )}
        </p>
        <p className="mt-2 text-sm text-mute">Payments approved by Wednesday midday are paid on Thursday. Bank holidays can move a run: the Union announces those.</p>
      </section>

      <section aria-labelledby="vat-heading" className="card p-4 sm:p-5">
        <h2 id="vat-heading" className="font-display text-xl font-medium">What does the invoice come to?</h2>
        <label htmlFor="money-net" className="label mt-3">Amount before VAT, in pounds</label>
        <input id="money-net" inputMode="decimal" autoComplete="off" className="field max-w-[14rem]" value={netText} onChange={(e) => setNetText(e.target.value)} />
        <label htmlFor="money-vat" className="label mt-3">VAT code</label>
        <select id="money-vat" className="field" value={vatCode} onChange={(e) => setVatCode(e.target.value as VatCode)}>
          {VAT_CODE_IDS.map((id) => <option key={id} value={id}>{VAT_CODES[id].label}</option>)}
        </select>
        <p className="mt-1 text-sm text-mute">{VAT_CODES[vatCode].use}</p>
        <p role="status" className="mt-3 min-h-6 leading-relaxed">
          {invoice ? (
            <>
              VAT {formatGbp(invoice.vat)}. The customer pays <strong>{formatGbp(invoice.total)}</strong>.
            </>
          ) : (
            <span className="text-mute">Sponsorship from a UK organisation always carries 20% VAT, so quote sponsors the total.</span>
          )}
        </p>
      </section>

      <section aria-labelledby="chase-heading" className="card p-4 sm:p-5 lg:col-span-2">
        <h2 id="chase-heading" className="font-display text-xl font-medium">Has a customer not paid an invoice?</h2>
        <label htmlFor="money-sent" className="label mt-3">Date the invoice was sent</label>
        <input id="money-sent" type="date" className="field max-w-[14rem]" value={sentOn} max={today} onChange={(e) => setSentOn(e.target.value)} />
        <p role="status" className="mt-3 min-h-6 max-w-prose leading-relaxed">
          {chase ? chase.next.replace(/\d{4}-\d{2}-\d{2}/g, (d) => formatLongDate(d)) : <span className="text-mute">Chase the customer at {IMPERIAL_FINANCE.invoiceChaseDays} days and tell Union Finance at {IMPERIAL_FINANCE.invoiceEscalateDays}.</span>}
        </p>
      </section>
    </div>
  );
}
