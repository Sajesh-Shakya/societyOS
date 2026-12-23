"use client";

import { applyFacts } from "@/domain/plan-edit";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { postJson } from "@/client/api";
import { FactsForm } from "@/components/plan/FactsForm";
import { StatusPill } from "@/components/ui/badges";
import { eventFactsSchema, type PlanContent } from "@/domain/event";
import { MAX_INPUT_CHARS, normaliseFacts, type CriticalField, type InputMode } from "@/domain/extraction";
import { evaluate } from "@/domain/rules/evaluate";
import { formatLongDate, renderPreset } from "@/domain/rules/presets";
import { RULEBOOKS } from "@/domain/rules/registry";

interface ExtractResponse {
  content: PlanContent;
  missing: CriticalField[];
  telemetry: { provider: string; model: string; latencyMs: number; outcome: string };
}

const CHAT_EXAMPLE = `Chair: ok so spring ball, thinking Saturday 13 March 2027?
Treasurer: venue quoted £2,400 for the room and £38 a head for dinner
Chair: 120 guests?
Treasurer: yeah. tickets at £55 each
Secretary: they want us to sign a contract by end of Jan`;

const MISSING_LABEL: Record<CriticalField, string> = {
  eventDate: "the event date",
  headcount: "the expected attendance",
  estimatedSpendGbp: "the total spend",
};

interface Props {
  today: string;
  /** Set inside a society workspace: the union is fixed and the plan is saved as a society event. */
  society?: { name: string; universityId: string; bodyId: string };
  saveEvent?: (content: PlanContent) => Promise<{ ok: true; path: string } | { ok: false; error: string }>;
}

export function Sandbox({ today, society, saveEvent }: Props) {
  const router = useRouter();
  const [universityId, setUniversityId] = useState(society?.universityId ?? RULEBOOKS[0].id);
  const rulebook = RULEBOOKS.find((r) => r.id === universityId) ?? RULEBOOKS[0];
  const [bodyId, setBodyId] = useState(society?.bodyId ?? rulebook.bodies[0].id);
  const body = rulebook.bodies.find((b) => b.id === bodyId) ?? rulebook.bodies[0];
  const [mode, setMode] = useState<InputMode>("describe");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"extract" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtractResponse | null>(null);
  const [touched, setTouched] = useState<CriticalField[]>([]);
  const confirmRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (draft) confirmRef.current?.focus();
  }, [draft === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseUniversity = (id: string) => {
    const next = RULEBOOKS.find((r) => r.id === id) ?? RULEBOOKS[0];
    setUniversityId(next.id);
    setBodyId(next.bodies[0].id);
  };

  const stillMissing = (draft?.missing ?? []).filter((f) => !touched.includes(f));
  const factsValid = draft ? eventFactsSchema.safeParse(draft.content.facts).success : false;
  const preview = useMemo(() => {
    if (!draft || !factsValid) return null;
    try {
      return evaluate(normaliseFacts(draft.content.facts), { today });
    } catch {
      return null;
    }
  }, [draft, factsValid, today]);

  async function extract() {
    setError(null);
    if (text.trim().length < 10) {
      setError("Tell us a little more about the event: what it is, when, how many people and what it costs.");
      return;
    }
    setBusy("extract");
    const res = await postJson<ExtractResponse>("/api/extract", { universityId, bodyId: body.id, mode, text });
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setTouched([]);
    setDraft(res.data);
  }

  async function save() {
    if (!draft) return;
    setError(null);
    if (stillMissing.length > 0) {
      setError(`Please confirm ${stillMissing.map((f) => MISSING_LABEL[f]).join(" and ")} before continuing.`);
      return;
    }
    if (!factsValid) {
      setError("Check the highlighted details: the event needs a name and at least one attendee.");
      return;
    }
    setBusy("save");
    const content = applyFacts(draft.content, draft.content.facts, { reconcileSpend: true });
    if (saveEvent) {
      const saved = await saveEvent(content).catch(() => ({ ok: false as const, error: "We could not reach the server. Please try again." }));
      if (!saved.ok) {
        setBusy(null);
        return setError(saved.error);
      }
      return router.push(saved.path);
    }
    const res = await postJson<{ id: string }>("/api/demo-plans", { content });
    if (!res.ok) {
      setBusy(null);
      return setError(res.error);
    }
    router.push(`/plan/${res.data.id}`);
  }

  if (draft) {
    return (
      <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
        <p className="eyebrow">Step 2 of 2 · {rulebook.name}</p>
        <h1 ref={confirmRef} tabIndex={-1} className="mt-3 font-serif text-3xl font-medium tracking-tight outline-none sm:text-4xl">
          Check what we found
        </h1>
        <p className="mt-3 max-w-prose leading-relaxed text-mute">
          Deadlines depend on these details, so correct anything that is wrong.
          {draft.missing.length > 0 ? " Fields marked in amber were not in your text." : ""}
        </p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]">
          <form
            className="card p-4 sm:p-6"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <FactsForm
              facts={draft.content.facts}
              missing={stillMissing}
              onChange={(facts) => {
                const changed = (draft.missing ?? []).filter((f) => facts[f] !== draft.content.facts[f]);
                if (changed.length) setTouched((t) => [...new Set([...t, ...changed])]);
                setDraft({ ...draft, content: { ...applyFacts(draft.content, facts), facts } });
              }}
            />
            {stillMissing.length > 0 ? (
              <label className="mt-5 flex min-h-11 items-start gap-3 rounded-[3px] border border-warn/40 bg-warn-soft p-3">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 shrink-0 accent-accent"
                  checked={false}
                  onChange={() => setTouched((t) => [...new Set([...t, ...stillMissing])])}
                />
                <span className="text-sm font-medium">
                  The values shown for {stillMissing.map((f) => MISSING_LABEL[f]).join(" and ")} are correct.
                </span>
              </label>
            ) : null}
            {error ? (
              <p role="alert" className="mt-5 rounded-[3px] border border-stop/40 bg-stop-soft px-3 py-2 text-sm font-medium text-stop">
                {error}
              </p>
            ) : null}
            <div className="mt-6 flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:justify-between">
              <button type="button" className="btn-secondary" onClick={() => { setDraft(null); setError(null); }}>
                Back to description
              </button>
              <button type="submit" className="btn-primary" disabled={busy !== null}>
                {busy === "save" ? "Building plan…" : "Build my plan"}
              </button>
            </div>
          </form>

          <aside aria-live="polite" className="self-start lg:sticky lg:top-6">
            <div className="card p-4">
              <p className="eyebrow">Preview</p>
              {preview ? (
                <>
                  <div className="mt-3"><StatusPill status={preview.status} /></div>
                  {preview.requirements.length === 0 ? (
                    <p className="mt-3 text-sm text-mute">No submissions needed for an event like this.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-line">
                      {preview.requirements.map((r) => (
                        <li key={r.id} className="py-2">
                          <p className="text-sm font-semibold">{r.title}</p>
                          <p className="text-sm text-mute">{r.dueDate ? `By ${formatLongDate(r.dueDate)}` : "No fixed deadline"}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="mt-3 text-sm text-mute">Complete the details to see what is required.</p>
              )}
            </div>
            <p className="mt-3 text-xs text-mute">
              Facts read by {draft.telemetry.provider === "mock" ? "built-in text rules (no AI model configured)" : `${draft.telemetry.provider} ${draft.telemetry.model}`} in{" "}
              {draft.telemetry.latencyMs} ms.
              {draft.telemetry.outcome.startsWith("fallback") ? " The AI model did not respond in time, so built-in text rules were used." : ""}
            </p>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="eyebrow">Step 1 of 2 · {society ? society.name : "Sandbox"}</p>
      <h1 className="mt-3 font-serif text-3xl font-medium tracking-tight sm:text-5xl">What are you planning?</h1>
      <p className="mt-3 max-w-prose leading-relaxed text-mute">
        Say what the event is, when it is, how many people are coming and what it costs. You will check the details
        before anything is saved.
      </p>

      <form
        className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]"
        onSubmit={(e) => {
          e.preventDefault();
          void extract();
        }}
      >
        <div className="space-y-6">
          <fieldset hidden={society !== undefined}>
            <legend className="label">Your union</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {RULEBOOKS.map((r) => (
                <label
                  key={r.id}
                  className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-[3px] border px-3 py-2 ${r.id === universityId ? "border-accent bg-accent-soft" : "border-ink/35 bg-card hover:bg-wash"}`}
                >
                  <input type="radio" name="university" className="h-5 w-5 accent-accent" checked={r.id === universityId} onChange={() => chooseUniversity(r.id)} />
                  <span>
                    <span className="block font-semibold">{r.name}</span>
                    <span className="block text-sm text-mute">{r.university}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {rulebook.bodies.length > 1 && !society ? (
            <fieldset>
              <legend className="label">Which body is your group registered with?</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {rulebook.bodies.map((b) => (
                  <label
                    key={b.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-[3px] border px-3 py-2 ${b.id === body.id ? "border-accent bg-accent-soft" : "border-ink/35 bg-card hover:bg-wash"}`}
                  >
                    <input type="radio" name="body" className="h-5 w-5 accent-accent" checked={b.id === body.id} onChange={() => setBodyId(b.id)} />
                    <span className="font-medium">{b.name}</span>
                  </label>
                ))}
              </div>
              {body.notice ? (
                <p role="status" className="mt-3 rounded-[3px] border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn">
                  <strong>Check with the Athletic Union.</strong> {body.notice}
                </p>
              ) : null}
            </fieldset>
          ) : null}
          {society && body.notice ? (
            <p role="status" className="rounded-[3px] border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn">
              <strong>Check with the Athletic Union.</strong> {body.notice}
            </p>
          ) : null}

          <div>
            <div role="tablist" aria-label="Input type" className="mb-3 inline-flex rounded-[3px] border border-ink/35 bg-card p-0.5">
              {(["describe", "chat"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`min-h-10 rounded-[2px] px-3 text-sm font-semibold ${mode === m ? "bg-ink text-white" : "text-ink hover:bg-wash"}`}
                >
                  {m === "describe" ? "Describe the event" : "Paste a committee chat"}
                </button>
              ))}
            </div>
            <label htmlFor="event-text" className="label">
              {mode === "describe" ? "Event description" : "Committee chat"}
            </label>
            <textarea
              id="event-text"
              className="field min-h-48 leading-relaxed"
              maxLength={MAX_INPUT_CHARS}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-describedby="event-text-hint"
              placeholder={
                mode === "describe"
                  ? "e.g. Pub quiz in the union bar on 12 March for about 60 people. Prizes £80, room hire £150. Tickets £4."
                  : "Paste the messages where the plan was discussed."
              }
            />
            <div id="event-text-hint" className="mt-1 flex flex-wrap justify-between gap-x-4 text-sm text-mute">
              <span>
                {society
                  ? "Only your committee can see this event. Still leave out phone numbers and student numbers."
                  : mode === "chat"
                    ? "Remove names and phone numbers first. Plans are public links."
                    : "Do not include names, student numbers or phone numbers."}
              </span>
              <span>{text.length.toLocaleString("en-GB")} / {MAX_INPUT_CHARS.toLocaleString("en-GB")}</span>
            </div>
          </div>

          {error ? (
            <p role="alert" className="rounded-[3px] border border-stop/40 bg-stop-soft px-3 py-2 text-sm font-medium text-stop">
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn-primary w-full px-6 text-base sm:w-auto" disabled={busy !== null}>
            {busy === "extract" ? "Reading your event…" : "Find my deadlines"}
          </button>
        </div>

        <aside className="self-start">
          <h2 className="eyebrow">Or start from an example</h2>
          <ul className="mt-3 space-y-2">
            {rulebook.presets.filter((p) => !society || p.bodyId === society.bodyId).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="card w-full px-3 py-2.5 text-left hover:border-accent hover:bg-accent-soft"
                  onClick={() => {
                    setMode("describe");
                    setBodyId(p.bodyId);
                    setText(renderPreset(p, today));
                    setError(null);
                  }}
                >
                  <span className="block text-[15px] font-semibold">{p.label}</span>
                  <span className="block text-sm text-mute">
                    {p.trigger === "high" ? "Needs approvals" : "Low paperwork"}
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="card w-full px-3 py-2.5 text-left hover:border-accent hover:bg-accent-soft"
                onClick={() => {
                  setMode("chat");
                  setText(CHAT_EXAMPLE);
                  setError(null);
                }}
              >
                <span className="block text-[15px] font-semibold">Committee chat about a spring ball</span>
                <span className="block text-sm text-mute">Pasted group chat</span>
              </button>
            </li>
          </ul>
        </aside>
      </form>
    </div>
  );
}
