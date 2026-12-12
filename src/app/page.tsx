"use client";

import Link from "next/link";
import { useState } from "react";
import { NebiusModelBadge } from "@/components/NebiusModelBadge";
import { PlanWorkspace } from "@/components/PlanWorkspace";
import type { PlanBundle, Telemetry, University } from "@/lib/types";

const PRESETS: Array<{ label: string; university: University; text: string }> = [
  { label: "Imperial BUCS Nationals Trip", university: "imperial", text: "15 judoka to BUCS Nationals March 13-14, hotel + minibus, £800 total spend, £35 member contribution" },
  { label: "Imperial Custom Fleece Order", university: "imperial", text: "25 custom-embroidered club fleeces at £35 each via SUMS shop, supplier invoice £650" },
  { label: "Exeter Charity Ball & Speaker", university: "exeter", text: "180 guests at Exeter venue, external keynote speaker, £1,400 spend, £12 FIXR tickets" },
];

const CHAT_SAMPLE = `[Society WhatsApp - Committee]
Treasurer: ok so are we doing the Bath trip on 20 Feb or not
President: yes 18 people, coach is £420 and the hostel is about £540 for the night
Secretary: do we need to tell the union? it's overnight right
President: think so, we'll charge £30 each, that covers most of it
Treasurer: can someone ask the instructor if he's free, he's external
Secretary: will do`;

const UNIS: Array<{ id: University; label: string }> = [
  { id: "imperial", label: "Imperial College Union" },
  { id: "exeter", label: "Exeter Students' Guild" },
];

export default function Home() {
  const [university, setUniversity] = useState<University>("imperial");
  const [mode, setMode] = useState<"plan" | "chat_extract">("plan");
  const [text, setText] = useState(PRESETS[0].text);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bundle, setBundle] = useState<PlanBundle | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);

  function switchMode(m: "plan" | "chat_extract") {
    setMode(m);
    setText(m === "chat_extract" ? CHAT_SAMPLE : PRESETS.find((p) => p.university === university)?.text ?? PRESETS[0].text);
  }

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ university, rawInput: text, mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setBundle({ plan: data.plan, riskItems: data.riskItems, budgetItems: data.budgetItems, faqs: data.faqs });
      setTelemetry(data.telemetry);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Society Ops Autopilot</h1>
          <p className="text-sm text-slate-600">Know what approvals you need, by when, before you book anything.</p>
        </div>
        <NebiusModelBadge telemetry={telemetry} />
      </header>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2" role="group" aria-label="University">
          {UNIS.map((u) => (
            <button key={u.id} aria-pressed={university === u.id} onClick={() => setUniversity(u.id)}
              className={`rounded-full border px-4 py-1.5 text-sm font-medium ${university === u.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 hover:bg-slate-100"}`}>{u.label}</button>
          ))}
          <span className="mx-2 hidden w-px bg-slate-200 sm:block" />
          {(["plan", "chat_extract"] as const).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => switchMode(m)}
              className={`rounded-full border px-4 py-1.5 text-sm ${mode === m ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-100"}`}>
              {m === "plan" ? "Plan Event / Trip" : "Extract from Committee Chat"}
            </button>
          ))}
        </div>

        {mode === "plan" && (
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p.label} onClick={() => { setUniversity(p.university); setText(p.text); }}
                className="rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium hover:bg-slate-200">{p.label}</button>
            ))}
          </div>
        )}

        <label className="mt-3 block text-sm font-medium" htmlFor="raw">
          {mode === "plan" ? "Describe your event or trip" : "Paste the committee chat (use anonymised text, no phone numbers)"}
        </label>
        <textarea id="raw" value={text} onChange={(e) => setText(e.target.value)} rows={mode === "chat_extract" ? 8 : 3} maxLength={6000}
          className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" />
        <div className="mt-3 flex items-center gap-3">
          <button onClick={run} disabled={loading || text.trim().length < 5}
            className="rounded-md bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            {loading ? "Analysing…" : "Check readiness"}
          </button>
          <span className="text-xs text-slate-500">No login. Demo data only; don&apos;t enter personal details.</span>
        </div>
        {error && <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      </section>

      {loading && <div className="mt-6 animate-pulse rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Extracting facts, applying {university === "imperial" ? "Imperial" : "Exeter"} rules, drafting your risk assessment and budget…</div>}

      {bundle && !loading && (
        <>
          <div className="mt-4 text-sm">
            Shareable link: <Link className="text-blue-700 underline" href={`/plan/${bundle.plan.id}`}>/plan/{bundle.plan.id.slice(0, 8)}…</Link>
          </div>
          <PlanWorkspace key={bundle.plan.id} bundle={bundle} onTelemetry={setTelemetry} />
        </>
      )}

      {!bundle && !loading && (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          Pick a preset or describe your event, then press <strong>Check readiness</strong>.
        </div>
      )}
    </main>
  );
}
