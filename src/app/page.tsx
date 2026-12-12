"use client";

import Link from "next/link";
import { useState } from "react";
import { NebiusModelBadge } from "@/components/NebiusModelBadge";
import { PlanWorkspace } from "@/components/PlanWorkspace";
import type { PlanBundle, Telemetry, University } from "@/lib/types";

const PRESETS: Array<{ label: string; university: University; text: string }> = [
  { label: "BUCS Judo Championships", university: "imperial", text: "I'm the Imperial Judo Society president. We're taking 15 judoka to the BUCS Judo Championships on March 13-14, with two nights in a hotel and a hired minibus. Total spend is £800, we'll ask members for £35 each, and one BJA-licensed coach is coming." },
  { label: "London Varsity friendly", university: "imperial", text: "I'm organising a friendly for Imperial Judo Society against the UCL, King's and LSE judo clubs. We'll host it on our own mats on campus with 45 players and 3 hours of randori. I'll spend £90 on water and a first-aid kit, and entry is free." },
  { label: "Kyu grading", university: "imperial", text: "I'm running a kyu grading day for Imperial Judo Society on campus. 40 members are grading in front of an external BJA examiner. I'll pay the examiner £150 and spend £5 per member on belts and licences." },
  { label: "Loughborough camp", university: "imperial", text: "I'm planning an overnight training camp at Loughborough for Imperial Judo Society, with a guest sensei. 20 of us are going, the coach costs £450 and the hostel £650, so I'll ask for £55 each." },
  { label: "Judogi & hoodie order", university: "imperial", text: "I'm placing a club order for Imperial Judo Society through the SUMS shop: 25 embroidered hoodies at £35 each and 15 competition judogi at £60 each. The supplier invoice comes to £1,500." },
  { label: "Freshers taster", university: "imperial", text: "I'm running a free taster session for Imperial Judo Society at the Ethos sports centre. I expect 60 beginners, we'll lend them judogi, and I'm not spending anything or selling tickets." },
  { label: "Lunar New Year gala", university: "exeter", text: "I'm organising the Exeter Eurasian Society Lunar New Year gala at an Exeter venue. We expect 180 guests, a lion dance troupe and an external keynote speaker. I'll spend £1,400 and sell £12 tickets through FIXR." },
  { label: "Hotpot night", university: "exeter", text: "I'm booking a hotpot night for Exeter Eurasian Society at a restaurant in the city centre. 30 members are coming, I'll collect £18 from each person, and I'll pay the restaurant from the society account." },
  { label: "Dragon boat on the Exe", university: "exeter", text: "I'm planning a dragon boat day on the River Exe for Exeter Eurasian Society. 36 of us will be in 3 boats, the hire and coaches cost £720, and I'll charge £20 each. We'll provide life jackets." },
  { label: "Mooncake sale", university: "exeter", text: "I'm running a Mid-Autumn Festival mooncake sale for Exeter Eurasian Society on the Forum. I expect about 300 customers, the stock costs me £450, and I'll sell boxes for £4." },
  { label: "Calligraphy workshop", university: "exeter", text: "I'm hosting a calligraphy and tea workshop for Exeter Eurasian Society in a campus room. 25 students are coming, I'll pay an external tutor £120, and tickets are £6." },
  { label: "K-pop dance showcase", university: "exeter", text: "I'm putting on a K-pop and traditional dance showcase for Exeter Eurasian Society. We have 12 performers and 150 attendees, I need to hire a hall for £500, and tickets will be £8." },
];

const CHAT_SAMPLE = `[Society WhatsApp - Committee]
Treasurer: ok so are we doing the Bath trip on 20 Feb or not
President: yes 18 people, coach is £420 and the hostel is about £540 for the night
Secretary: do we need to tell the union? it's overnight right
President: think so, we'll charge £30 each, that covers most of it
Treasurer: can someone ask the instructor if he's free, he's external
Secretary: will do`;

const UNIS: Array<{ id: University; label: string; society: string }> = [
  { id: "imperial", label: "Imperial College Union", society: "Judo Society" },
  { id: "exeter", label: "Exeter Students' Guild", society: "Eurasian Society" },
];

export default function Home() {
  const [university, setUniversity] = useState<University>("imperial");
  const [mode, setMode] = useState<"plan" | "chat_extract">("plan");
  const [text, setText] = useState(PRESETS[0].text);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bundle, setBundle] = useState<PlanBundle | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);

  function switchUniversity(u: University) {
    setUniversity(u);
    if (mode === "plan") setText(PRESETS.find((p) => p.university === u)?.text ?? text);
  }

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
            placeholder={mode === "plan" ? "I'm planning… include how many people, the date and what it will cost" : "Paste the committee chat. No names or phone numbers."}
            className="w-full resize-none rounded-3xl bg-transparent px-5 pb-2 pt-5 text-[17px] leading-relaxed placeholder:text-mute/60 focus:outline-none" />
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
            <div className="flex flex-wrap items-center gap-1">
              <div className="relative">
                <select value={university} onChange={(e) => switchUniversity(e.target.value as University)} aria-label="University and society"
                  className="h-8 cursor-pointer appearance-none rounded-full bg-wash py-0 pl-3.5 pr-8 text-[13px] text-ink hover:bg-line focus:outline-none">
                  {UNIS.map((u) => <option key={u.id} value={u.id}>{u.label} · {u.society}</option>)}
                </select>
                <svg className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden><path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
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
            {PRESETS.filter((p) => p.university === university).map((p) => (
              <button key={p.label} onClick={() => setText(p.text)}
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
