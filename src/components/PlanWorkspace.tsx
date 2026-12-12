"use client";

import { useEffect, useMemo, useState } from "react";
import type { BudgetItem, FaqItem, PlanBundle, RiskItem } from "@/lib/types";

type Tab = "readiness" | "risk" | "budget" | "bot";
const TABS: Array<{ id: Tab; label: string }> = [
  { id: "readiness", label: "Deadlines" },
  { id: "risk", label: "Risk assessment" },
  { id: "budget", label: "Budget" },
  { id: "bot", label: "Member bot" },
];

const SEVERITY: Record<string, { dot: string; label: string }> = {
  BLOCKER: { dot: "bg-stop", label: "Blocker" },
  ACTION_REQUIRED: { dot: "bg-warn", label: "Action required" },
  INFO: { dot: "bg-mute/50", label: "For info" },
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Set an event date to compute";

const parts = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return {
    day: d.toLocaleDateString("en-GB", { day: "numeric", timeZone: "UTC" }),
    month: d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }),
    weekday: d.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }),
  };
};

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function PlanWorkspace({ bundle, onTelemetry }: { bundle: PlanBundle; onTelemetry?: (t: import("@/lib/types").Telemetry) => void }) {
  const [tab, setTab] = useState<Tab>("readiness");
  const { plan } = bundle;
  const ready = plan.readiness_status === "READY";

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[34rem]">
          <h2 className="text-2xl font-semibold tracking-tight">{plan.title}</h2>
          <p className="mt-2 leading-relaxed text-mute">{plan.summary}</p>
        </div>
        <span className={`inline-flex items-center gap-2 text-sm font-medium ${ready ? "text-go" : "text-warn"}`}>
          <span className={`h-2 w-2 rounded-full ${ready ? "bg-go" : "bg-warn"}`} aria-hidden />
          {ready ? "Ready" : "Action required"}
        </span>
      </div>
      <div role="tablist" className="mt-8 flex gap-6 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px whitespace-nowrap border-b-2 pb-3 text-sm transition-colors ${tab === t.id ? "border-ink font-medium text-ink" : "border-transparent text-mute hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="pt-8">
        {tab === "readiness" && <Readiness bundle={bundle} />}
        {tab === "risk" && <RiskTab initial={bundle.riskItems} />}
        {tab === "budget" && <BudgetTab items={bundle.budgetItems} headcount={plan.headcount} spend={plan.estimated_spend_gbp} />}
        {tab === "bot" && <BotTab planId={plan.id} faqs={bundle.faqs} onTelemetry={onTelemetry} />}
      </div>
    </section>
  );
}

const STATUSES = ["Not started", "Submitted", "Approved"] as const;
const UNI_NAME = { imperial: "Imperial College Union", exeter: "Exeter Students' Guild" } as const;

function daysFromToday(iso: string, today: Date) {
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - t) / 86_400_000);
}
const countdown = (n: number) => (n < 0 ? `${-n} day${n === -1 ? "" : "s"} overdue` : n === 0 ? "Due today" : `${n} day${n === 1 ? "" : "s"} left`);

function submissionDraft(plan: PlanBundle["plan"], f: PlanBundle["plan"]["compliance_flags"][number]) {
  return [
    `${f.title}`,
    `${UNI_NAME[plan.university]}`,
    `Event: ${plan.title}`,
    `Event date: ${fmtDate(plan.event_date)}`,
    `Headcount: ${plan.headcount}`,
    `Estimated spend: ${gbp(plan.estimated_spend_gbp)}`,
    f.dueDate ? `Submit by: ${fmtDate(f.dueDate)}` : "",
    "",
    f.actionRequired,
  ].filter((l, i, a) => l || a[i - 1]).join("\n");
}

function Readiness({ bundle }: { bundle: PlanBundle }) {
  const { plan } = bundle;
  const [copied, setCopied] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, number>>({});
  const [today, setToday] = useState<Date | null>(null);
  const storeKey = `soa:status:${plan.id}`;

  // Client-only: tracker progress is kept in this browser, and "today" is read after hydration to avoid a server/client mismatch.
  useEffect(() => {
    setToday(new Date());
    try { setStatus(JSON.parse(localStorage.getItem(storeKey) ?? "{}")); } catch { /* ignore corrupt value */ }
  }, [storeKey]);
  const advance = (id: string) =>
    setStatus((s) => {
      const next = { ...s, [id]: ((s[id] ?? 0) + 1) % STATUSES.length };
      try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const flags = [...plan.compliance_flags].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  const approved = flags.filter((f) => status[f.id] === 2).length;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-mute">Event date <span className="font-medium text-ink">{fmtDate(plan.event_date)}</span></p>
        {flags.length > 0 && (
          <div className="flex items-center gap-3 text-sm text-mute" aria-label={`${approved} of ${flags.length} approved`}>
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-go transition-all duration-500" style={{ width: `${(approved / flags.length) * 100}%` }} /></div>
            <span className="tabular-nums">{approved}/{flags.length} approved</span>
          </div>
        )}
      </div>

      <ol className="mt-6">
        {flags.map((f, i) => {
          const sev = SEVERITY[f.severity] ?? SEVERITY.INFO;
          const d = f.dueDate ? parts(f.dueDate) : null;
          const st = status[f.id] ?? 0;
          const left = f.dueDate && today ? daysFromToday(f.dueDate, today) : null;
          return (
            <li key={f.id} className="grid grid-cols-[5.5rem_1fr] gap-x-5 sm:grid-cols-[7rem_1fr]">
              <div className="pb-8 text-right">
                {d ? (
                  <>
                    <div className="text-3xl font-semibold leading-none tracking-tight">{d.day}</div>
                    <div className="mt-1 text-sm text-mute">{d.month}</div>
                    {left != null && st < 2 && <div className={`mt-1 text-xs ${left < 0 ? "text-stop" : left <= 14 ? "text-warn" : "text-mute/80"}`}>{countdown(left)}</div>}
                  </>
                ) : (
                  <div className="text-sm text-mute">No date</div>
                )}
              </div>
              <div className={`relative border-l pb-8 pl-6 ${i === flags.length - 1 ? "border-transparent" : "border-line"}`}>
                <span className={`absolute -left-[5px] top-2 h-2.5 w-2.5 rounded-full ring-4 ring-[#fbfbfc] ${st === 2 ? "bg-go" : sev.dot}`} aria-hidden />
                <h3 className={`font-medium leading-snug ${st === 2 ? "text-mute line-through decoration-line" : ""}`}>{f.title}</h3>
                <p className="mt-1 text-xs text-mute">
                  {sev.label}
                  {f.leadTimeWorkingDays != null && <> · {f.leadTimeWorkingDays} working days lead time</>}
                </p>
                <p className="mt-2 text-[15px] leading-relaxed text-ink/80">{f.actionRequired}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => advance(f.id)}
                    aria-label={`${f.title}: ${STATUSES[st]}. Click to change status`}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${st === 2 ? "bg-go/10 text-go" : st === 1 ? "bg-accent/10 text-accent" : "bg-wash text-mute hover:text-ink"}`}
                  >{STATUSES[st]}</button>
                  <button onClick={() => copy(f.id, submissionDraft(plan, f))} className="rounded-full bg-wash px-3 py-1 text-xs text-mute transition-colors hover:text-ink">
                    {copied === f.id ? "Copied" : "Copy submission draft"}
                  </button>
                  <a className="px-1 text-xs text-mute underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink" href={f.citationUrl} target="_blank" rel="noreferrer">{f.citationTitle}</a>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <a href={`/api/plans/${plan.id}/ics`} className="inline-block rounded-full bg-ink px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85">Add to calendar</a>

      <div className="mt-12">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-medium">WhatsApp announcement</h3>
          <button className="text-xs text-mute underline decoration-line underline-offset-4 hover:text-ink" onClick={() => copy("announce", plan.whatsapp_announcement)}>{copied === "announce" ? "Copied" : "Copy"}</button>
        </div>
        <pre className="whitespace-pre-wrap rounded-2xl bg-wash p-5 font-sans text-sm leading-relaxed">{plan.whatsapp_announcement}</pre>
      </div>
    </div>
  );
}

function RiskTab({ initial }: { initial: RiskItem[] }) {
  const [rows, setRows] = useState<RiskItem[]>(initial);
  const empty: RiskItem = { hazard: "", who_harmed: "", initial_score: "Medium (3x3)", controls: "", residual_score: "Low (1x3)" };
  const [draft, setDraft] = useState<RiskItem>(empty);
  const set = (i: number, k: keyof RiskItem, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const cell = "w-full rounded-md border border-transparent bg-transparent p-1.5 text-sm leading-snug hover:border-line focus:border-ink focus:bg-white focus:outline-none";
  return (
    <div className="overflow-x-auto">
      
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-xs text-mute"><tr className="border-b border-line">{["Hazard","Who is harmed","Initial","Controls","Residual"].map((h) => <th key={h} className="p-1.5 pb-2 font-normal">{h}</th>)}<th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line align-top">
              {(["hazard", "who_harmed", "initial_score", "controls", "residual_score"] as const).map((k) => (
                <td key={k} className="p-1"><textarea rows={k === "controls" ? 3 : 2} className={cell} value={r[k]} onChange={(e) => set(i, k, e.target.value)} aria-label={`${k} row ${i + 1}`} /></td>
              ))}
              <td className="p-1"><button className="p-1.5 text-xs text-mute hover:text-stop" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>Remove</button></td>
            </tr>
          ))}
          <tr className="align-top">
            {(["hazard", "who_harmed", "initial_score", "controls", "residual_score"] as const).map((k) => (
              <td key={k} className="p-1"><input className="mt-2 w-full rounded-md border border-line p-1.5 text-sm focus:border-ink focus:outline-none" placeholder={k.replace("_", " ")} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} aria-label={`new ${k}`} /></td>
            ))}
            <td className="p-1"><button disabled={!draft.hazard.trim() || !draft.controls.trim()} className="mt-2 rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-white disabled:opacity-30" onClick={() => { setRows([...rows, { ...draft, who_harmed: draft.who_harmed || "Participants" }]); setDraft(empty); }}>Add</button></td>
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
    <div className="space-y-10 overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="text-xs text-mute"><tr className="border-b border-line">{["Type","Category","Description","Route"].map((h) => <th key={h} className="p-1.5 pb-2 font-normal">{h}</th>)}<th className="p-1.5 pb-2 text-right font-normal">Amount</th></tr></thead>
        <tbody>
          {items.map((i, k) => (
            <tr key={k} className="border-b border-line">
              <td className="p-1.5"><span className={`inline-flex items-center gap-1.5 text-xs ${i.item_type === "income" ? "text-go" : "text-mute"}`}><span className={`h-1.5 w-1.5 rounded-full ${i.item_type === "income" ? "bg-go" : "bg-mute/50"}`} aria-hidden />{i.item_type}</span></td>
              <td className="p-1.5">{i.category}</td><td className="p-1.5">{i.description}</td><td className="p-1.5 text-mute">{i.payment_route}</td>
              <td className="p-1.5 text-right tabular-nums">{gbp(i.amount_gbp)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="font-medium">
          <tr><td colSpan={4} className="p-1.5 pt-3 text-right text-mute">Total income</td><td className="p-1.5 pt-3 text-right tabular-nums">{gbp(income)}</td></tr>
          <tr><td colSpan={4} className="p-1.5 text-right text-mute">Total expenses</td><td className="p-1.5 text-right tabular-nums">{gbp(expense)}</td></tr>
        </tfoot>
      </table>
      <div className="rounded-2xl bg-wash p-6">
        <h3 className="mb-4 text-sm font-medium">Break-even calculator</h3>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4 text-sm">
          <label className="flex flex-col text-mute">Ticket or member price (£)
            <input type="number" min={0} step="0.5" value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} className="mt-1 w-32 rounded-md border border-line bg-white p-2 text-ink focus:border-ink focus:outline-none" />
          </label>
          <label className="flex flex-col text-mute">Expected attendees
            <input type="number" min={0} value={attendees} onChange={(e) => setAttendees(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="mt-1 w-32 rounded-md border border-line bg-white p-2 text-ink focus:border-ink focus:outline-none" />
          </label>
          <div className="text-mute">Break-even: <strong className="text-ink" data-testid="break-even">{breakEven == null ? "set a price" : `${breakEven} paying attendees`}</strong></div>
          <div className={net >= 0 ? "text-go" : "text-stop"}>Net: <strong>{net >= 0 ? "+" : "−"}{gbp(Math.abs(net))}</strong></div>
        </div>
        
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
    <div className="max-w-md">
      <div className="flex h-80 flex-col gap-2 overflow-y-auto rounded-3xl bg-wash p-4" aria-live="polite">
        
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.from === "member" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${m.from === "member" ? "bg-ink text-white" : "bg-white"}`}>
              {m.text}{m.meta && <span className="ml-2 text-[10px] opacity-50">{m.meta}</span>}
            </div>
          </div>
        ))}
        {busy && <span className="h-2 w-8 animate-pulse rounded-full bg-line" aria-label="Thinking" />}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[...suggestions, ...faqs.slice(0, 2).map((f) => f.question_topic)].map((s) => (
          <button key={s} onClick={() => ask(s)} className="rounded-full border border-line px-3 py-1 text-xs text-mute transition-colors hover:border-ink hover:text-ink">{s}</button>
        ))}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Ask a question" aria-label="Member question" className="flex-1 rounded-full border border-line bg-white px-4 py-2.5 text-sm focus:border-ink focus:outline-none" />
        <button disabled={busy || !q.trim()} className="rounded-full bg-ink px-5 text-sm font-medium text-white disabled:opacity-30">Send</button>
      </form>
    </div>
  );
}
