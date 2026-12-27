"use client";

import { applyFacts } from "@/domain/plan-edit";
import { ArrowLeft, CircleAlert } from "lucide-react";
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

function StepHeading({ n, of, children }: { n: number; of: number; children: React.ReactNode }) {
  return (
    <>
      <p className="eyebrow">Step <span className="num">{n}</span> of <span className="num">{of}</span></p>
      <h2 className="section-title mt-1">{children}</h2>
    </>
  );
}

/** An answer already given, with a way back to it. */
function Answered({ label, value, onChange }: { label: string; value: string; onChange?: () => void }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-x-4 border-b border-line py-3">
      <dt className="eyebrow col-start-1">{label}</dt>
      <dd className="col-start-1 mt-0.5 line-clamp-2 min-w-0 break-words text-[15px]">{value}</dd>
      {onChange ? (
        <dd className="col-start-2 row-span-2 row-start-1">
          <button type="button" className="btn-quiet" onClick={onChange}>
            Change<span className="sr-only"> {label.toLowerCase()}</span>
          </button>
        </dd>
      ) : null}
    </div>
  );
}

const OPTION = "flex min-h-12 cursor-pointer items-center gap-3 rounded border px-4 py-2.5";
const optionClass = (on: boolean) => `${OPTION} ${on ? "border-accent bg-accent-soft" : "border-line bg-card hover:border-faint"}`;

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

  const back = (selector: string) => {
    setDraft(null);
    setError(null);
    // The intake form mounts on the next paint; move focus to the step being changed.
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus()));
  };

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

  const stepCount = society ? 2 : 3;
  const textError = error !== null && !draft && text.trim().length < 10;

  if (draft) {
    return (
      <div data-union={universityId} className="page-task py-8 sm:py-12">
        <h1 ref={confirmRef} tabIndex={-1} className="page-title outline-none">
          Check what we found
        </h1>
        <p className="lede">
          Deadlines depend on these details, so correct anything that is wrong.
          {draft.missing.length > 0 ? " Fields marked in amber were not in your text." : ""}
        </p>

        <dl className="mt-8 border-t border-line">
          <Answered label="Union" value={rulebook.bodies.length > 1 ? `${rulebook.name}, ${body.name}` : rulebook.name} onChange={society ? undefined : () => back('input[name="university"]:checked')} />
          <Answered label={mode === "describe" ? "Event description" : "Committee chat"} value={text} onChange={() => back("#event-text")} />
        </dl>

        <form
          className="mt-8"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <StepHeading n={stepCount} of={stepCount}>Confirm the details that set your deadlines</StepHeading>
          <div className="mt-5">
            <FactsForm
              facts={draft.content.facts}
              missing={stillMissing}
              onChange={(facts) => {
                const changed = (draft.missing ?? []).filter((f) => facts[f] !== draft.content.facts[f]);
                if (changed.length) setTouched((t) => [...new Set([...t, ...changed])]);
                setDraft({ ...draft, content: { ...applyFacts(draft.content, facts), facts } });
              }}
            />
          </div>
          {stillMissing.length > 0 ? (
            <label className="state-warn mt-6 flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
                checked={false}
                onChange={() => setTouched((t) => [...new Set([...t, ...stillMissing])])}
              />
              <span className="text-sm font-medium">
                The values shown for {stillMissing.map((f) => MISSING_LABEL[f]).join(" and ")} are correct.
              </span>
            </label>
          ) : null}

          <section aria-live="polite" aria-labelledby="preview-h" className="section mt-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="preview-h" className="section-title">What this event needs</h2>
              {preview ? <StatusPill status={preview.status} /> : null}
            </div>
            {preview ? (
              preview.requirements.length === 0 ? (
                <p className="mt-3 text-[15px] text-mute">No submissions needed for an event like this.</p>
              ) : (
                <ul className="mt-2">
                  {preview.requirements.map((r) => (
                    <li key={r.id} className="flex flex-col gap-0.5 border-b border-line py-3 last:border-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                      <span className="text-[15px] font-medium">{r.title}</span>
                      <span className="num shrink-0 text-sm text-mute">{r.dueDate ? `By ${formatLongDate(r.dueDate)}` : "No fixed deadline"}</span>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p className="mt-3 text-[15px] text-mute">Complete the details to see what is required.</p>
            )}
          </section>

          {error ? (
            <p role="alert" className="state-stop mt-6 flex items-start gap-2 text-sm font-medium">
              <CircleAlert aria-hidden size={18} strokeWidth={1.75} className="mt-0.5 shrink-0" />
              {error}
            </p>
          ) : null}
          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" className="btn-secondary" onClick={() => back("#event-text")}>
              <ArrowLeft aria-hidden size={18} strokeWidth={1.75} />
              Back to description
            </button>
            <button type="submit" className="btn-primary px-6" disabled={busy !== null}>
              {busy === "save" ? "Building plan…" : "Build my plan"}
            </button>
          </div>
          <p className="mt-6 text-[13px] text-faint">
            Facts read by {draft.telemetry.provider === "mock" ? "built-in text rules (no AI model configured)" : `${draft.telemetry.provider} ${draft.telemetry.model}`} in{" "}
            <span className="num">{draft.telemetry.latencyMs} ms</span>.
            {draft.telemetry.outcome.startsWith("fallback") ? " The AI model did not respond in time, so built-in text rules were used." : ""}
          </p>
        </form>
      </div>
    );
  }

  const presets = rulebook.presets.filter((p) => !society || p.bodyId === society.bodyId);

  return (
    <div data-union={universityId} className="page-task py-8 sm:py-12">
      <p className="eyebrow">{society ? society.name : "Sandbox"}</p>
      <h1 className="page-title mt-1">What are you planning?</h1>
      <p className="lede">
        Say what the event is, when it is, how many people are coming and what it costs. You will check the details
        before anything is saved.
      </p>

      <form
        className="mt-8 space-y-10"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void extract();
        }}
      >
        {society ? null : (
          <section className="section">
            <fieldset>
              <legend className="contents"><StepHeading n={1} of={stepCount}>Your union</StepHeading></legend>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {RULEBOOKS.map((r) => (
                  <label key={r.id} className={optionClass(r.id === universityId)}>
                    <input type="radio" name="university" className="h-5 w-5 shrink-0 accent-accent" checked={r.id === universityId} onChange={() => chooseUniversity(r.id)} />
                    <span>
                      <span className="block font-semibold">{r.name}</span>
                      <span className="block text-sm text-mute">{r.university}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {rulebook.bodies.length > 1 ? (
              <fieldset className="mt-6">
                <legend className="label">Which body is your group registered with?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {rulebook.bodies.map((b) => (
                    <label key={b.id} className={optionClass(b.id === body.id)}>
                      <input type="radio" name="body" className="h-5 w-5 shrink-0 accent-accent" checked={b.id === body.id} onChange={() => setBodyId(b.id)} />
                      <span className="font-medium">{b.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
          </section>
        )}
        {body.notice ? (
          <p role="status" className="state-warn text-sm">
            <strong>Check with the Athletic Union.</strong> {body.notice}
          </p>
        ) : null}

        <section className="section">
          <StepHeading n={society ? 1 : 2} of={stepCount}>The event</StepHeading>
          <div role="tablist" aria-label="Input type" className="tabs mt-4">
            {(["describe", "chat"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className="tab">
                {m === "describe" ? "Describe the event" : "Paste a committee chat"}
              </button>
            ))}
          </div>
          <div className="mt-5">
            <label htmlFor="event-text" className="label">
              {mode === "describe" ? "Event description" : "Committee chat"}
            </label>
            <p id="event-text-hint" className="mb-2 text-sm text-mute">
              {society
                ? "Only your committee can see this event. Still leave out phone numbers and student numbers."
                : mode === "chat"
                  ? "Remove names and phone numbers first. Plans are public links."
                  : "Do not include names, student numbers or phone numbers."}
            </p>
            <textarea
              id="event-text"
              autoComplete="off"
              className="field min-h-44 leading-relaxed"
              maxLength={MAX_INPUT_CHARS}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-invalid={textError || undefined}
              aria-describedby={textError ? "event-text-error event-text-hint" : "event-text-hint"}
              placeholder={
                mode === "describe"
                  ? "Pub quiz in the union bar on 12 March for about 60 people. Prizes £80, room hire £150. Tickets £4…"
                  : "Paste the messages where the plan was discussed…"
              }
            />
            <div className="mt-1.5 flex items-start justify-between gap-4">
              {textError ? (
                <p id="event-text-error" role="alert" className="field-error mt-0">
                  <CircleAlert aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
                  {error}
                </p>
              ) : <span />}
              <span className="num shrink-0 text-[13px] text-faint">{text.length.toLocaleString("en-GB")} / {MAX_INPUT_CHARS.toLocaleString("en-GB")}</span>
            </div>
          </div>

          <div className="mt-6">
            <h3 className="text-sm font-semibold">Or start from an example</h3>
            <ul className="mt-2 border-t border-line">
              {presets.map((p) => (
                <li key={p.id} className="border-b border-line">
                  <button
                    type="button"
                    className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 py-2.5 text-left hover:bg-wash"
                    onClick={() => {
                      setMode("describe");
                      setBodyId(p.bodyId);
                      setText(renderPreset(p, today));
                      setError(null);
                    }}
                  >
                    <span className="text-[15px] font-medium">{p.label}</span>
                    <span className="text-sm text-mute">{p.trigger === "high" ? "Needs approvals" : "Low paperwork"}</span>
                  </button>
                </li>
              ))}
              <li className="border-b border-line">
                <button
                  type="button"
                  className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 py-2.5 text-left hover:bg-wash"
                  onClick={() => {
                    setMode("chat");
                    setText(CHAT_EXAMPLE);
                    setError(null);
                  }}
                >
                  <span className="text-[15px] font-medium">Committee chat about a spring ball</span>
                  <span className="text-sm text-mute">Pasted group chat</span>
                </button>
              </li>
            </ul>
          </div>
        </section>

        <div>
          {error && !textError ? (
            <p role="alert" className="state-stop mb-5 flex items-start gap-2 text-sm font-medium">
              <CircleAlert aria-hidden size={18} strokeWidth={1.75} className="mt-0.5 shrink-0" />
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn-primary w-full px-6 sm:w-auto" disabled={busy !== null}>
            {busy === "extract" ? "Reading your event…" : "Find my deadlines"}
          </button>
          <p className="mt-3 text-sm text-mute">Next: confirm the date, attendance and spend we found.</p>
        </div>
      </form>
    </div>
  );
}
