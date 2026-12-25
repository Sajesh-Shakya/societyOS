"use client";

import { useMemo, useState, useTransition } from "react";
import type { FormState } from "@/app/app/actions";
import type { WorkingCalendar } from "@/domain/calendar/working-days";
import { checkAnswers, cleanAnswers, isStored, maxLengthOf, visibleFields } from "@/domain/forms/check";
import { prefillLink } from "@/domain/forms/prefill";
import { copySheet, helperPack, sheetText } from "@/domain/forms/sheet";
import type { Answers, FormDefinition, FormField } from "@/domain/forms/types";

const inputId = (field: FormField) => `pack-${field.id}`;

function FieldInput({ field, value, problem, disabled, onChange }: {
  field: FormField;
  value: string | string[] | undefined;
  problem?: string;
  disabled: boolean;
  onChange: (value: string | string[]) => void;
}) {
  const id = inputId(field);
  const hint = field.help || problem ? `${id}-hint` : undefined;
  const text = typeof value === "string" ? value : "";
  const label = (
    <>
      {field.label}
      {field.required ? <span className="text-mute"> (required)</span> : null}
    </>
  );
  const notes = hint ? (
    <div id={hint} className="mt-1 space-y-1 text-sm">
      {field.help ? <p className="text-mute">{field.help}</p> : null}
      {problem ? <p className="font-medium text-stop">{problem}</p> : null}
    </div>
  ) : null;

  if (!isStored(field)) {
    return (
      <div>
        <p className="label">{label}</p>
        <p className="mt-1 rounded border border-dashed border-line px-3 py-2 text-sm text-mute">
          {field.kind === "upload" ? "A file to attach on the union's form. Society OS does not hold it." : "Type this on the union's form. Society OS does not keep personal details."}
        </p>
        {field.help ? <p className="mt-1 text-sm text-mute">{field.help}</p> : null}
      </div>
    );
  }
  if (field.kind === "multi" || field.kind === "confirm") {
    const picked = Array.isArray(value) ? value : text ? [text] : [];
    return (
      <fieldset disabled={disabled} aria-describedby={hint}>
        <legend className="label">{label}</legend>
        <div className="mt-2 space-y-2">
          {field.options?.map((option, i) => (
            <label key={option} htmlFor={`${id}-${i}`} className="flex items-start gap-3 leading-snug">
              <input
                id={`${id}-${i}`}
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0"
                checked={picked.includes(option)}
                onChange={(e) => {
                  if (field.kind === "confirm") onChange(e.target.checked ? option : "");
                  else onChange(e.target.checked ? [...picked, option] : picked.filter((v) => v !== option));
                }}
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
        {notes}
      </fieldset>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {field.kind === "choice" ? (
        <select id={id} className="field" value={text} disabled={disabled} aria-describedby={hint} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      ) : field.kind === "longtext" ? (
        <textarea id={id} className="field min-h-28" value={text} disabled={disabled} maxLength={maxLengthOf(field)} aria-describedby={hint} aria-invalid={problem ? true : undefined} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          id={id}
          className="field"
          type={field.kind === "date" ? "date" : field.kind === "time" ? "time" : "text"}
          inputMode={field.kind === "number" ? "decimal" : undefined}
          value={text}
          disabled={disabled}
          maxLength={maxLengthOf(field)}
          autoComplete="off"
          aria-describedby={hint}
          aria-invalid={problem ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {notes}
    </div>
  );
}

/**
 * Prepares the answers for one union form and shows them as a sheet to copy across. Everything is
 * worked out in the browser; with `save` the cleaned answers are kept for the society. Nothing is
 * ever sent to the union: a committee member opens the form and submits it.
 */
export function PackBuilder({ form, initial, today, calendar, save, readOnly = false }: {
  form: FormDefinition;
  initial: Answers;
  today: string;
  calendar: WorkingCalendar;
  save?: (answers: Answers) => Promise<FormState>;
  readOnly?: boolean;
}) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const [state, setState] = useState<FormState>({});
  const [copied, setCopied] = useState(false);
  const [copiedForHelper, setCopiedForHelper] = useState(false);
  const [pending, startTransition] = useTransition();
  const shown = useMemo(() => visibleFields(form, cleanAnswers(form, answers)), [form, answers]);
  const check = useMemo(() => checkAnswers(form, answers, { today, calendar }), [form, answers, today, calendar]);
  const sheet = useMemo(() => copySheet(form, answers), [form, answers]);
  const prefill = useMemo(() => prefillLink(form, answers), [form, answers]);
  const typedIn = prefill !== null && prefill.filled.length > 0;
  const problemFor = (id: string) => check.problems.find((p) => p.fieldId === id)?.message;
  const set = (id: string, value: string | string[]) => {
    setAnswers((prev) => ({ ...prev, [id]: value }));
    setState({});
    setCopied(false);
    setCopiedForHelper(false);
  };

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <section aria-labelledby="pack-questions">
        <h2 id="pack-questions" className="font-serif text-2xl font-medium">Prepare the answers</h2>
        <p className="mt-2 text-sm leading-relaxed text-mute">{form.startWith} The questions below follow the form&apos;s wording and order.</p>
        <div className="mt-6 space-y-6">
          {shown.map((field) => (
            <FieldInput key={field.id} field={field} value={answers[field.id]} problem={problemFor(field.id)} disabled={readOnly} onChange={(v) => set(field.id, v)} />
          ))}
        </div>
        {save && !readOnly ? (
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" disabled={pending} onClick={() => startTransition(async () => setState(await save(cleanAnswers(form, answers))))}>
              {pending ? "Saving…" : "Save answers"}
            </button>
            <p role="status" className={`text-sm ${state.error ? "font-medium text-stop" : "text-mute"}`}>{state.error ?? state.notice ?? ""}</p>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="pack-sheet" className="lg:sticky lg:top-6 lg:self-start">
        <h2 id="pack-sheet" className="font-serif text-2xl font-medium">Your pack</h2>
        <div role="status" className="card mt-4 p-4">
          <p className="font-semibold">
            {check.ready ? "Ready for a committee member to review and submit." : `${check.missing.length} required ${check.missing.length === 1 ? "answer" : "answers"} missing${check.problems.length ? `, ${check.problems.length} to fix` : ""}.`}
          </p>
          {check.problems.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {check.problems.map((p) => <li key={`${p.fieldId}-${p.message}`}>{p.message}</li>)}
            </ul>
          ) : null}
          {check.uploads.length + check.onForm.length > 0 ? (
            <p className="mt-2 text-sm text-mute">
              On the form itself: {check.uploads.length} {check.uploads.length === 1 ? "file" : "files"} to attach and {check.onForm.length} personal {check.onForm.length === 1 ? "detail" : "details"} to type.
            </p>
          ) : null}
        </div>
        <dl className="mt-4 divide-y divide-line border-y border-line">
          {sheet.map((row) => (
            <div key={row.field.id} className="py-3">
              <dt className="text-sm text-mute">{row.field.label}</dt>
              <dd className={`mt-1 whitespace-pre-wrap break-words ${row.kind === "answer" ? "" : "text-sm italic text-mute"}`}>
                {row.kind === "answer" ? row.value : row.kind === "upload" ? "Attach the file on the form" : row.kind === "on-form" ? "Type this on the form" : "Not answered yet"}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(sheetText(form, answers));
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Copied" : "Copy the pack as text"}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(JSON.stringify(helperPack(form, answers)));
                setCopiedForHelper(true);
              } catch {
                setCopiedForHelper(false);
              }
            }}
          >
            {copiedForHelper ? "Copied" : "Copy for the form helper"}
          </button>
          <a href={typedIn ? prefill.url : form.url} target="_blank" rel="noopener noreferrer" className="btn-secondary">
            {typedIn ? "Open the union's form with these answers" : "Open the union's form"}
          </a>
        </div>
        {typedIn && (
          <div className="mt-3 text-sm leading-relaxed text-mute">
            <p>
              The link opens the union&apos;s form with {prefill.filled.length} {prefill.filled.length === 1 ? "answer" : "answers"} typed in. The answers travel in the link itself, so share it only with your committee.
            </p>
            {prefill.byHand.length > 0 && <p className="mt-2">Copy across by hand: {prefill.byHand.map((f) => f.label).join("; ")}.</p>}
          </div>
        )}
        <p className="mt-3 text-sm leading-relaxed text-mute">
          The form helper is a browser add-on that types a copied pack into the form open in your own tab. It never presses Submit.{" "}
          <a className="underline" href="https://github.com/Sajesh-Shakya/societyOS/tree/main/extension#readme" target="_blank" rel="noopener noreferrer">How to add it</a>
        </p>
        <p className="mt-3 text-sm leading-relaxed text-mute">
          Society OS does not submit anything. A committee member opens the union&apos;s form, {typedIn ? "checks every answer, adds the personal details and files" : "copies these answers across"}, and submits it.
        </p>
      </section>
    </div>
  );
}
