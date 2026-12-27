"use client";

import { useRef, useState } from "react";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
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
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const nameAtOpen = useRef("");
  const openAt = (index: number, name: string) => {
    nameAtOpen.current = name;
    setOpenIndex(index);
  };
  const rows = items.map((item, index) => ({ item, index })).filter((r) => r.item.kind === kind);
  const patch = (index: number, p: Partial<BudgetItem>) => onChange(items.map((b, j) => (j === index ? { ...b, ...p } : b)));
  const title = kind === "expense" ? "Costs" : "Income";
  const i = openIndex;
  const open = i !== null && items[i]?.kind === kind ? items[i] : null;
  // An unnamed line fails the saved-plan schema and would hold back every later save, so an abandoned
  // rename goes back to the name it had when opened.
  const close = () => {
    if (i !== null && open && !open.label.trim()) patch(i, { label: nameAtOpen.current.trim() || BLANK(kind).label });
    setOpenIndex(null);
  };

  return (
    <section aria-labelledby={`budget-${kind}`}>
      <h3 id={`budget-${kind}`} className="section-title">{title}</h3>
      {rows.length === 0 ? <p className="mt-2 text-sm text-mute">No {title.toLowerCase()} lines yet.</p> : null}
      <ul className="mt-1 divide-y divide-line border-b border-line">
        {rows.map(({ item, index }) => (
          <li key={index}>
            <button type="button" className="row" aria-haspopup="dialog" onClick={() => openAt(index, item.label)}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{item.label || "Untitled line"}</span>
                <span className="num block text-sm text-mute">
                  {item.basis === "per_head" ? `${formatGbp(item.amountGbp)} per person × ${headcount}` : "Charged once"}
                </span>
              </span>
              <span className="num shrink-0 font-semibold">
                <span className="sr-only">Line total: </span>
                {formatGbp(lineTotal(item, headcount))}
              </span>
              <ChevronRight aria-hidden size={18} strokeWidth={1.75} className="no-print shrink-0 text-faint" />
            </button>
          </li>
        ))}
      </ul>
      {items.length < MAX_BUDGET_ITEMS ? (
        <button
          type="button"
          className="btn-secondary no-print mt-4 min-h-10"
          onClick={() => {
            onChange([...items, BLANK(kind)]);
            openAt(items.length, BLANK(kind).label);
          }}
        >
          <Plus aria-hidden size={18} strokeWidth={1.75} />
          Add {kind === "expense" ? "a cost" : "income"}
        </button>
      ) : null}

      <Drawer
        open={open !== null}
        onClose={close}
        title={open?.label || (kind === "expense" ? "Cost" : "Income")}
        meta={open ? <span className="num">Line total {formatGbp(lineTotal(open, headcount))}</span> : null}
        footer={
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="btn-quiet text-stop decoration-stop/40"
              onClick={() => {
                setOpenIndex(null);
                onChange(items.filter((_, j) => j !== i));
              }}
            >
              <Trash2 aria-hidden size={16} strokeWidth={1.75} />
              Remove<span className="sr-only"> {open?.label}</span>
            </button>
            <button type="button" className="btn-primary min-h-10" onClick={close}>Done</button>
          </div>
        }
      >
        {open && i !== null ? (
          <div className="space-y-5">
            <div>
              <label htmlFor={`b-label-${i}`} className="label">Item</label>
              <input id={`b-label-${i}`} className="field" maxLength={120} value={open.label} onChange={(e) => patch(i, { label: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`b-amount-${i}`} className="label">Amount (£)</label>
                <input
                  id={`b-amount-${i}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  className="field tabular-nums"
                  value={open.amountGbp}
                  onChange={(e) => patch(i, { amountGbp: Math.min(1_000_000, Math.max(0, Number(e.target.value) || 0)) })}
                />
              </div>
              <div>
                <label htmlFor={`b-basis-${i}`} className="label">Charged</label>
                <select
                  id={`b-basis-${i}`}
                  className="field"
                  value={open.basis}
                  onChange={(e) => {
                    const basis = e.target.value as BudgetItem["basis"];
                    patch(i, { basis, isTicket: basis === "per_head" ? open.isTicket : false });
                  }}
                >
                  <option value="fixed">Once</option>
                  <option value="per_head">Per person</option>
                </select>
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>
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
          <dd className="figure mt-1">{formatGbp(summary.expenses)}</dd>
        </div>
        <div className={stat}>
          <dt className="eyebrow">Income</dt>
          <dd className="figure mt-1">{formatGbp(summary.income)}</dd>
        </div>
        <div className={stat}>
          <dt className="eyebrow">{summary.net < 0 ? "Shortfall" : "Surplus"}</dt>
          <dd className={`figure mt-1 ${summary.net < 0 ? "!text-stop" : "!text-go"}`}>
            {formatGbp(Math.abs(summary.net))}
          </dd>
        </div>
        <div className={stat}>
          <dt className="eyebrow">Break-even</dt>
          <dd className="figure mt-1">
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
