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

  const seg = (on: boolean) =>
    `rounded-full px-3 py-1 text-[13px] transition-colors ${on ? "bg-ink text-white" : "text-mute hover:text-ink"}`;
  const uniShort: Record<University, string> = { imperial: "Imperial", exeter: "Exeter" };

  return (
    <main className="mx-auto max-w-[46rem] px-5 pb-24 pt-8">
      <header className="flex items-center justify-between text-sm">
        <span className="font-medium tracking-tight">Society Ops</span>
        <NebiusModelBadge telemetry={telemetry} />
      </header>

      <section className="pt-20 sm:pt-28">
        <h1 className="text-center text-[2.75rem] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-6xl">What are you planning?</h1>

        <div className="mt-10 rounded-3xl border border-line bg-white shadow-[0_1px_2px_rgba(14,17,22,0.04),0_12px_32px_-16px_rgba(14,17,22,0.16)] transition-shadow focus-within:border-ink/30">
          <label className="sr-only" htmlFor="raw">{mode === "plan" ? "Describe your event or trip" : "Committee chat"}</label>
          <textarea id="raw" value={text} onChange={(e) => setText(e.target.value)} rows={mode === "chat_extract" ? 7 : 3} maxLength={6000}
            placeholder={mode === "plan" ? "15 members to a competition in March, minibus and hotel, about £800" : "Paste the committee chat. No names or phone numbers."}
            className="w-full resize-none rounded-3xl bg-transparent px-5 pb-2 pt-5 text-[17px] leading-relaxed placeholder:text-mute/60 focus:outline-none" />
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
            <div className="flex flex-wrap items-center gap-1">
              <div className="flex gap-0.5 rounded-full bg-wash p-0.5" role="group" aria-label="University">
                {UNIS.map((u) => (
                  <button key={u.id} aria-pressed={university === u.id} aria-label={u.label} onClick={() => setUniversity(u.id)} className={seg(university === u.id)}>{uniShort[u.id]}</button>
                ))}
              </div>
              <div className="flex gap-0.5 rounded-full bg-wash p-0.5" role="group" aria-label="Input type">
                {(["plan", "chat_extract"] as const).map((m) => (
                  <button key={m} aria-pressed={mode === m} onClick={() => switchMode(m)} className={seg(mode === m)}>{m === "plan" ? "Describe" : "Chat"}</button>
                ))}
              </div>
            </div>
            <button onClick={run} disabled={loading || text.trim().length < 5} aria-label="Check approvals"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-white transition-transform hover:scale-105 disabled:opacity-30 disabled:hover:scale-100">
              {loading ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M8 13V3m0 0L3.5 7.5M8 3l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
            </button>
          </div>
        </div>

        {mode === "plan" && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {PRESETS.map((p) => (
              <button key={p.label} onClick={() => { setUniversity(p.university); setText(p.text); }}
                className="rounded-full bg-wash px-3.5 py-1.5 text-[13px] text-mute transition-colors hover:bg-line hover:text-ink">{p.label}</button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="mt-5 text-center text-sm text-stop">{error}</p>}
      </section>

      {loading && (
        <div className="mt-16 space-y-3" aria-live="polite" aria-label="Loading">
          {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-wash" />)}
        </div>
      )}

      {bundle && !loading && (
        <div className="mt-16 border-t border-line pt-10">
          <PlanWorkspace key={bundle.plan.id} bundle={bundle} onTelemetry={setTelemetry} />
          <p className="mt-12 text-sm">
            <Link className="text-mute underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink" href={`/plan/${bundle.plan.id}`}>Open shareable link</Link>
          </p>
        </div>
      )}
    </main>
  );
}
