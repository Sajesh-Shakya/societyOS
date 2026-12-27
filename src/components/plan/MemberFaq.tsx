"use client";

import { useState } from "react";
import { postJson } from "@/client/api";
import { MAX_QUESTION_CHARS } from "@/domain/faq";

interface Exchange {
  question: string;
  answer: string;
  answered: boolean;
}

export function MemberFaq({ planId }: { planId: string }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<Exchange[]>([]);

  async function ask() {
    const q = question.trim();
    if (q.length < 2 || busy) return;
    setBusy(true);
    setError(null);
    const res = await postJson<{ answer: string; answered: boolean }>("/api/faq", { planId, question: q });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setLog((l) => [{ question: q, ...res.data }, ...l].slice(0, 20));
    setQuestion("");
  }

  return (
    <section aria-labelledby="ask-heading" className="mt-10">
      <h2 id="ask-heading" className="font-display text-2xl font-medium">Ask a question</h2>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <label htmlFor="member-question" className="sr-only">Your question</label>
        <input
          id="member-question"
          className="field"
          maxLength={MAX_QUESTION_CHARS}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. How much is it?"
          autoComplete="off"
        />
        <button type="submit" className="btn-primary shrink-0" disabled={busy || question.trim().length < 2}>
          {busy ? "Checking…" : "Ask"}
        </button>
      </form>
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-stop">{error}</p> : null}
      <ul aria-live="polite" className="mt-4 space-y-3">
        {log.map((x, i) => (
          <li key={`${log.length - i}-${x.question}`} className="card p-3">
            <p className="text-sm text-mute">You asked: {x.question}</p>
            <p className="mt-1 leading-relaxed">{x.answer}</p>
            {!x.answered ? <p className="mt-1 text-sm font-medium text-warn">Not confirmed yet</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
