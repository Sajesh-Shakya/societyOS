"use client";

import { MAX_BUDGET_ITEMS, type BudgetItem } from "@/domain/event";
import { lineTotal, type BudgetSummary } from "@/domain/budget";
import { formatGbp } from "@/domain/money";

const BLANK = (kind: BudgetItem["kind"]): BudgetItem => ({
  kind,
  basis: "fixed",
  label: kind === "expense" ? "New cost" : "New income",
  amountGbp: 0,
  isTicket: false,
});

function Lines({
  kind,
  items,
  headcount,
  onChange,
}: {
  kind: BudgetItem["kind"];
  items: BudgetItem[];
  headcount: number;
  onChange: (items: BudgetItem[]) => void;
}) {
  const rows = items.map((item, index) => ({ item, index })).filter((r) => r.item.kind === kind);
  const patch = (index: number, p: Partial<BudgetItem>) => onChange(items.map((b, j) => (j === index ? { ...b, ...p } : b)));
  const title = kind === "expense" ? "Costs" : "Income";

  return (
    <section aria-labelledby={`budget-${kind}`}>
      <h3 id={`budget-${kind}`} className="font-display text-xl font-medium">{title}</h3>
      {rows.length === 0 ? <p className="mt-2 text-sm text-mute">No {title.toLowerCase()} lines yet.</p> : null}
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {rows.map(({ item, index }) => (
          <li key={index} className="grid grid-cols-2 items-end gap-x-3 gap-y-2 py-3 sm:grid-cols-[1fr_7rem_9rem_6rem_auto]">
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor={`b-label-${index}`} className="mb-1 block text-xs font-semibold text-mute">Item</label>
              <input id={`b-label-${index}`} className="field-sm w-full" maxLength={120} value={item.label} onChange={(e) => patch(index, { label: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`b-amount-${index}`} className="mb-1 block text-xs font-semibold text-mute">Amount (£)</label>
              <input
                id={`b-amount-${index}`}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className="field-sm w-full tabular-nums"
                value={item.amountGbp}
                onChange={(e) => patch(index, { amountGbp: Math.min(1_000_000, Math.max(0, Number(e.target.value) || 0)) })}
              />
            </div>
            <div>
              <label htmlFor={`b-basis-${index}`} className="mb-1 block text-xs font-semibold text-mute">Charged</label>
              <select
                id={`b-basis-${index}`}
                className="field-sm w-full"
                value={item.basis}
                onChange={(e) => {
                  const basis = e.target.value as BudgetItem["basis"];
                  patch(index, { basis, isTicket: basis === "per_head" ? item.isTicket : false });
                }}
              >
                <option value="fixed">Once</option>
                <option value="per_head">Per person</option>
              </select>
            </div>
            <p className="self-center text-right font-semibold tabular-nums sm:pt-5">
              <span className="sr-only">Line total: </span>
              {formatGbp(lineTotal(item, headcount))}
            </p>
            <button
              type="button"
              className="btn-quiet no-print justify-self-end text-stop decoration-stop/40 sm:mt-5"
              onClick={() => onChange(items.filter((_, j) => j !== index))}
            >
              Remove<span className="sr-only"> {item.label}</span>
            </button>
          </li>
        ))}
      </ul>
      {items.length < MAX_BUDGET_ITEMS ? (
        <button type="button" className="btn-quiet no-print -ml-2.5 mt-1" onClick={() => onChange([...items, BLANK(kind)])}>
          Add {kind === "expense" ? "a cost" : "income"}
        </button>
      ) : null}
    </section>
  );
}

export function BudgetSection({
  items,
  headcount,
  summary,
  thresholdNote,
  onChange,
}: {
  items: BudgetItem[];
  headcount: number;
  summary: BudgetSummary;
  thresholdNote: string;
  onChange: (items: BudgetItem[]) => void;
}) {
  const stat = "border-t border-ink/80 pt-2";
  return (
    <div className="space-y-8">
      <dl aria-live="polite" className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <div className={stat}>
          <dt className="eyebrow">Costs</dt>
          <dd className="mt-1 font-display text-2xl tabular-nums">{formatGbp(summary.expenses)}</dd>
        </div>
        <div className={stat}>
          <dt className="eyebrow">Income</dt>
          <dd className="mt-1 font-display text-2xl tabular-nums">{formatGbp(summary.income)}</dd>
        </div>
        <div className={stat}>
          <dt className="eyebrow">{summary.net < 0 ? "Shortfall" : "Surplus"}</dt>
          <dd className={`mt-1 font-display text-2xl tabular-nums ${summary.net < 0 ? "text-stop" : "text-go"}`}>
            {formatGbp(Math.abs(summary.net))}
          </dd>
        </div>
        <div className={stat}>
          <dt className="eyebrow">Break-even</dt>
          <dd className="mt-1 font-display text-2xl tabular-nums">
            {summary.breakEvenHeadcount === null ? "Not reachable" : `${summary.breakEvenHeadcount} people`}
          </dd>
        </div>
      </dl>
      <p className="max-w-prose text-sm text-mute">
        Totals use {headcount} attendees. {thresholdNote}
        {summary.breakEvenHeadcount === null && summary.expenses > 0
          ? " The price per person does not cover the cost per person, so no attendance breaks even."
          : ""}
      </p>
      <Lines kind="expense" items={items} headcount={headcount} onChange={onChange} />
      <Lines kind="income" items={items} headcount={headcount} onChange={onChange} />
    </div>
  );
}
