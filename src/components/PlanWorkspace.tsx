"use client";

import { useMemo, useState } from "react";
import type { BudgetItem, FaqItem, PlanBundle, RiskItem } from "@/lib/types";

type Tab = "readiness" | "risk" | "budget" | "bot";
const TABS: Array<{ id: Tab; label: string }> = [
  { id: "readiness", label: "Readiness & Deadlines" },
  { id: "risk", label: "Guided Risk Assessment" },
  { id: "budget", label: "Budget & Break-Even" },
  { id: "bot", label: "WhatsApp FAQ Bot" },
];

const SEVERITY_STYLE: Record<string, string> = {
  BLOCKER: "bg-red-100 text-red-800 border-red-200",
  ACTION_REQUIRED: "bg-amber-100 text-amber-900 border-amber-200",
  INFO: "bg-slate-100 text-slate-700 border-slate-200",
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Set an event date to compute";

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function PlanWorkspace({ bundle, onTelemetry }: { bundle: PlanBundle; onTelemetry?: (t: import("@/lib/types").Telemetry) => void }) {
  const [tab, setTab] = useState<Tab>("readiness");
  const { plan } = bundle;
  const ready = plan.readiness_status === "READY";

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4">
        <div>
          <h2 className="text-lg font-semibold">{plan.title}</h2>
          <p className="text-sm text-slate-600">{plan.summary}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${ready ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
          {ready ? "READY" : "ACTION REQUIRED"}
        </span>
      </div>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-slate-200 px-2 pt-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-t-md px-3 py-2 text-sm font-medium ${tab === t.id ? "border-x border-t border-slate-200 bg-white text-slate-900" : "text-slate-500 hover:text-slate-800"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="p-4">
        {tab === "readiness" && <Readiness bundle={bundle} />}
        {tab === "risk" && <RiskTab initial={bundle.riskItems} />}
        {tab === "budget" && <BudgetTab items={bundle.budgetItems} headcount={plan.headcount} spend={plan.estimated_spend_gbp} />}
        {tab === "bot" && <BotTab planId={plan.id} faqs={bundle.faqs} onTelemetry={onTelemetry} />}
      </div>
    </section>
  );
}

function Readiness({ bundle }: { bundle: PlanBundle }) {
  const { plan } = bundle;
  const [copied, setCopied] = useState(false);
  const ready = plan.readiness_status === "READY";
  return (
    <div className="space-y-4">
      <div className={`rounded-lg border p-3 text-sm font-medium ${ready ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
        {ready ? "No approvals blocking this event." : "Approvals are needed before this event can go ahead. Deadlines are counted back from the event date in working days."}
        {" "}Event date: <strong>{fmtDate(plan.event_date)}</strong>
      </div>
      <ul className="space-y-3">
        {plan.compliance_flags.map((f) => (
          <li key={f.id} className="rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${SEVERITY_STYLE[f.severity]}`}>{f.severity.replace("_", " ")}</span>
              <h3 className="font-medium">{f.title}</h3>
              {f.leadTimeWorkingDays != null && <span className="text-xs text-slate-500">{f.leadTimeWorkingDays} working days lead time</span>}
            </div>
            <p className="mt-1 text-sm text-slate-700">{f.actionRequired}</p>
            <p className="mt-1 text-sm">{f.dueDate ? <>Submit by <strong>{fmtDate(f.dueDate)}</strong></> : null}</p>
            <a className="mt-1 inline-block text-xs text-blue-700 underline" href={f.citationUrl} target="_blank" rel="noreferrer">{f.citationTitle}</a>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <a href={`/api/plans/${plan.id}/ics`} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">Download .ics deadlines</a>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-semibold">WhatsApp announcement</h3>
          <button
            className="text-xs text-blue-700 underline"
            onClick={async () => { await navigator.clipboard.writeText(plan.whatsapp_announcement); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          >{copied ? "Copied" : "Copy"}</button>
        </div>
        <pre className="whitespace-pre-wrap rounded-lg bg-emerald-50 p-3 text-sm text-slate-800">{plan.whatsapp_announcement}</pre>
      </div>
    </div>
  );
}

function RiskTab({ initial }: { initial: RiskItem[] }) {
  const [rows, setRows] = useState<RiskItem[]>(initial);
  const empty: RiskItem = { hazard: "", who_harmed: "", initial_score: "Medium (3x3)", controls: "", residual_score: "Low (1x3)" };
  const [draft, setDraft] = useState<RiskItem>(empty);
  const set = (i: number, k: keyof RiskItem, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const cell = "w-full rounded border border-transparent bg-transparent p-1 text-sm hover:border-slate-300 focus:border-blue-400 focus:bg-white";
  return (
    <div className="overflow-x-auto">
      <p className="mb-2 text-xs text-slate-500">Click any cell to edit. Edits are local to this view.</p>
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-xs uppercase text-slate-500"><tr><th className="p-1">Hazard</th><th className="p-1">Who is harmed</th><th className="p-1">Initial</th><th className="p-1">Controls</th><th className="p-1">Residual</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100 align-top">
              {(["hazard", "who_harmed", "initial_score", "controls", "residual_score"] as const).map((k) => (
                <td key={k} className="p-1"><textarea rows={k === "controls" ? 3 : 2} className={cell} value={r[k]} onChange={(e) => set(i, k, e.target.value)} aria-label={`${k} row ${i + 1}`} /></td>
              ))}
              <td className="p-1"><button className="text-xs text-red-700" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>Remove</button></td>
            </tr>
          ))}
          <tr className="border-t border-slate-200 bg-slate-50 align-top">
            {(["hazard", "who_harmed", "initial_score", "controls", "residual_score"] as const).map((k) => (
              <td key={k} className="p-1"><input className="w-full rounded border border-slate-300 p-1 text-sm" placeholder={k.replace("_", " ")} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} aria-label={`new ${k}`} /></td>
            ))}
            <td className="p-1"><button disabled={!draft.hazard.trim() || !draft.controls.trim()} className="rounded bg-slate-900 px-2 py-1 text-xs text-white disabled:opacity-40" onClick={() => { setRows([...rows, { ...draft, who_harmed: draft.who_harmed || "Participants" }]); setDraft(empty); }}>Add</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function BudgetTab({ items, headcount, spend }: { items: BudgetItem[]; headcount: number; spend: number }) {
  const income = items.filter((i) => i.item_type === "income").reduce((s, i) => s + i.amount_gbp, 0);
  const expense = items.filter((i) => i.item_type === "expense").reduce((s, i) => s + i.amount_gbp, 0);
  const [price, setPrice] = useState<number>(headcount > 0 && income > 0 ? Math.round((income / headcount) * 100) / 100 : 0);
  const [attendees, setAttendees] = useState<number>(headcount);
  const { breakEven, net } = useMemo(() => {
    const otherIncome = income - (price > 0 ? price * headcount : 0);
    const needed = price > 0 ? Math.ceil(Math.max(0, expense - Math.max(0, otherIncome)) / price) : null;
    return { breakEven: needed, net: Math.max(0, otherIncome) + price * attendees - expense };
  }, [income, expense, price, attendees, headcount]);
  return (
    <div className="space-y-4">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-slate-500"><tr><th className="p-1">Type</th><th className="p-1">Category</th><th className="p-1">Description</th><th className="p-1">Route</th><th className="p-1 text-right">Amount</th></tr></thead>
        <tbody>
          {items.map((i, k) => (
            <tr key={k} className="border-t border-slate-100">
              <td className="p-1"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${i.item_type === "income" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{i.item_type}</span></td>
              <td className="p-1">{i.category}</td><td className="p-1">{i.description}</td><td className="p-1">{i.payment_route}</td>
              <td className="p-1 text-right tabular-nums">{gbp(i.amount_gbp)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-slate-200 font-medium">
          <tr><td colSpan={4} className="p-1 text-right">Total income</td><td className="p-1 text-right tabular-nums">{gbp(income)}</td></tr>
          <tr><td colSpan={4} className="p-1 text-right">Total expenses</td><td className="p-1 text-right tabular-nums">{gbp(expense)}</td></tr>
        </tfoot>
      </table>
      <div className="rounded-lg border border-slate-200 p-3">
        <h3 className="mb-2 text-sm font-semibold">Break-even calculator</h3>
        <div className="flex flex-wrap items-end gap-4 text-sm">
          <label className="flex flex-col">Ticket / member price (£)
            <input type="number" min={0} step="0.5" value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-32 rounded border border-slate-300 p-1" />
          </label>
          <label className="flex flex-col">Expected attendees
            <input type="number" min={0} value={attendees} onChange={(e) => setAttendees(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="mt-1 w-32 rounded border border-slate-300 p-1" />
          </label>
          <div>Break-even: <strong data-testid="break-even">{breakEven == null ? "set a price" : `${breakEven} paying attendees`}</strong></div>
          <div className={net >= 0 ? "text-emerald-700" : "text-rose-700"}>Net: <strong>{net >= 0 ? "+" : "−"}{gbp(Math.abs(net))}</strong></div>
        </div>
        <p className="mt-2 text-xs text-slate-500">Planned spend {gbp(spend)}. Income lines other than the member price are held constant.</p>
      </div>
    </div>
  );
}

interface Msg { from: "member" | "bot"; text: string; meta?: string }

function BotTab({ planId, faqs, onTelemetry }: { planId: string; faqs: FaqItem[]; onTelemetry?: (t: import("@/lib/types").Telemetry) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setMsgs((m) => [...m, { from: "member", text }]);
    setQ("");
    setBusy(true);
    try {
      const res = await fetch("/api/webhooks/linq", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId, question: text }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      onTelemetry?.(data.telemetry);
      setMsgs((m) => [...m, { from: "bot", text: data.answer, meta: `${data.telemetry.latencyMs} ms` }]);
    } catch (e) {
      setMsgs((m) => [...m, { from: "bot", text: `Sorry, I couldn't answer: ${e instanceof Error ? e.message : "error"}` }]);
    } finally { setBusy(false); }
  }
  const suggestions = ["How much does it cost?", "When is the deadline?", "Do I need a licence?"];
  return (
    <div className="mx-auto max-w-md">
      <div className="h-80 space-y-2 overflow-y-auto rounded-lg bg-[#efeae2] p-3" aria-live="polite">
        {msgs.length === 0 && <p className="text-center text-sm text-slate-500">Ask the bot as a member would. Answers come only from this plan&apos;s facts.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.from === "member" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm shadow-sm ${m.from === "member" ? "bg-[#d9fdd3]" : "bg-white"}`}>
              {m.text}{m.meta && <span className="ml-2 text-[10px] text-slate-400">{m.meta}</span>}
            </div>
          </div>
        ))}
        {busy && <p className="text-xs text-slate-500">typing…</p>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {[...suggestions, ...faqs.slice(0, 2).map((f) => f.question_topic)].map((s) => (
          <button key={s} onClick={() => ask(s)} className="rounded-full border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100">{s}</button>
        ))}
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Type a member question" className="flex-1 rounded border border-slate-300 p-2 text-sm" />
        <button disabled={busy || !q.trim()} className="rounded bg-emerald-600 px-3 text-sm font-medium text-white disabled:opacity-40">Send</button>
      </form>
    </div>
  );
}
