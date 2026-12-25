"use client";

import { useState } from "react";

export interface RuleExample {
  id: string;
  name: string;
  text: string;
  status: string;
  spend: string;
  payment: string;
  deadlines: { id: string; title: string; system: string; due: string }[];
  rules: string[];
}

/** The same kind of event under each union's rulebook, computed on the server by the rule engine. */
export function RulePreview({ examples }: { examples: RuleExample[] }) {
  const [id, setId] = useState(examples[0].id);
  const ex = examples.find((e) => e.id === id) ?? examples[0];
  return (
    <div data-union={ex.id} className="rounded-sheet border border-line bg-card">
      <div role="tablist" aria-label="Union" className="tabs px-5 sm:px-6">
        {examples.map((e) => (
          <button key={e.id} type="button" role="tab" id={`rule-tab-${e.id}`} aria-selected={e.id === id} aria-controls="rule-panel" onClick={() => setId(e.id)} className="tab">
            {e.name}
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
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-mute"><span className="font-semibold text-ink">Pay by:</span> {ex.payment}</p>
        </div>
      </div>
    </div>
  );
}
