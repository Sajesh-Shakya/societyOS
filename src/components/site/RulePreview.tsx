"use client";

import { useState, type KeyboardEvent } from "react";

export interface RuleExample {
  id: string;
  name: string;
  shortName: string;
  text: string;
  status: string;
  spend: string;
  payment: string;
  deadlines: { id: string; title: string; system: string; due: string; note: string | null }[];
  rules: string[];
}

/** The same kind of event under each union's rulebook, computed on the server by the rule engine. */
export function RulePreview({ examples }: { examples: RuleExample[] }) {
  const [id, setId] = useState(examples[0].id);
  const ex = examples.find((e) => e.id === id) ?? examples[0];
  const onKey = (ev: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    ev.preventDefault();
    const next = examples[(i + step + examples.length) % examples.length];
    setId(next.id);
    const tab = document.getElementById(`rule-tab-${next.id}`);
    tab?.focus();
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  return (
    <div data-union={ex.id} className="rounded-sheet border border-line bg-card">
      <div role="tablist" aria-label="Union" className="tabs px-5 sm:px-6">
        {examples.map((e, i) => (
          <button key={e.id} type="button" role="tab" id={`rule-tab-${e.id}`} aria-selected={e.id === id} aria-controls="rule-panel" tabIndex={e.id === id ? 0 : -1} onClick={() => setId(e.id)} onKeyDown={(ev) => onKey(ev, i)} className="tab">
            <span className="sm:hidden">{e.shortName}</span>
            <span className="hidden sm:inline">{e.name}</span>
          </button>
        ))}
      </div>
      <div id="rule-panel" role="tabpanel" aria-labelledby={`rule-tab-${ex.id}`} className="grid gap-8 p-5 sm:p-6 lg:grid-cols-2">
        <div>
          <p className="eyebrow">Example event</p>
          <blockquote className="mt-2 text-[15px] leading-relaxed text-ink">{ex.text}</blockquote>
          <p className="eyebrow mt-6">Rules that apply at this union</p>
          <ul className="mt-2 space-y-2 text-[15px] leading-relaxed text-mute">
            {ex.rules.map((r) => (
              <li key={r} className="border-l border-line pl-3">{r}</li>
            ))}
          </ul>
        </div>
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="eyebrow">What it needs</p>
            <p className="text-sm text-mute">{ex.status} · spend <span className="num">{ex.spend}</span></p>
          </div>
          <ul className="mt-2 border-t border-line">
            {ex.deadlines.map((d) => (
              <li key={d.id} className="border-b border-line py-3">
                <p className="num text-[15px] font-medium text-accent">{d.due}</p>
                <p className="mt-0.5 text-sm text-mute">{d.title} · {d.system}</p>
                {d.note ? <p className="mt-1.5"><span className="pill state-warn">{d.note}</span></p> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-mute"><span className="font-semibold text-ink">Pay by:</span> {ex.payment}</p>
        </div>
      </div>
    </div>
  );
}
