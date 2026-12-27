"use client";

import { Check, Plus } from "lucide-react";
import { setFlag } from "@/domain/plan-edit";
import { FACT_FLAGS, FACT_FLAG_LABEL, type EventFacts } from "@/domain/event";
import type { CriticalField } from "@/domain/extraction";

const MISSING_HINT: Record<CriticalField, string> = {
  eventDate: "We could not find a date. Deadlines are counted back from it.",
  headcount: "We could not find how many people are coming.",
  estimatedSpendGbp: "We could not find any costs. Enter your best estimate of total spend.",
};

function NumberField(props: {
  id: string;
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  step?: string;
  prefix?: string;
  hint?: string;
  missing?: boolean;
}) {
  const hintId = props.hint ? `${props.id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={props.id} className="label">
        {props.label}
      </label>
      <div className="relative">
        {props.prefix ? (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-mute">
            {props.prefix}
          </span>
        ) : null}
        <input
          id={props.id}
          type="number"
          inputMode="decimal"
          min={props.min ?? 0}
          step={props.step ?? "1"}
          value={Number.isFinite(props.value) ? props.value : ""}
          onChange={(e) => props.onChange(e.target.value === "" ? 0 : Number(e.target.value))}
          aria-describedby={hintId}
          aria-invalid={props.missing || undefined}
          className={`field ${props.prefix ? "pl-7" : ""} ${props.missing ? "border-warn ring-2 ring-warn/25" : ""}`}
        />
      </div>
      {props.hint ? (
        <p id={hintId} className={`mt-1 text-sm ${props.missing ? "font-medium text-warn" : "text-mute"}`}>
          {props.hint}
        </p>
      ) : null}
    </div>
  );
}

/** Editable event facts. Used to confirm an extracted draft and to edit a plan later. */
export function FactsForm({
  facts,
  onChange,
  missing = [],
  idPrefix = "facts",
}: {
  facts: EventFacts;
  onChange: (facts: EventFacts) => void;
  missing?: readonly CriticalField[];
  idPrefix?: string;
}) {
  const set = <K extends keyof EventFacts>(key: K, value: EventFacts[K]) => onChange({ ...facts, [key]: value });
  const isMissing = (f: CriticalField) => missing.includes(f);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-title`} className="label">Event name</label>
          <input id={`${idPrefix}-title`} className="field" maxLength={120} value={facts.title} onChange={(e) => set("title", e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-date`} className="label">Event date</label>
          <input
            id={`${idPrefix}-date`}
            type="date"
            className={`field ${isMissing("eventDate") ? "border-warn ring-2 ring-warn/25" : ""}`}
            value={facts.eventDate ?? ""}
            onChange={(e) => set("eventDate", e.target.value || null)}
            aria-describedby={isMissing("eventDate") ? `${idPrefix}-date-hint` : undefined}
            aria-invalid={isMissing("eventDate") || undefined}
          />
          {isMissing("eventDate") ? (
            <p id={`${idPrefix}-date-hint`} className="mt-1 text-sm font-medium text-warn">{MISSING_HINT.eventDate}</p>
          ) : null}
        </div>
        <div>
          <label htmlFor={`${idPrefix}-location`} className="label">Location</label>
          <input id={`${idPrefix}-location`} className="field" maxLength={160} value={facts.location} onChange={(e) => set("location", e.target.value)} />
        </div>
        <NumberField
          id={`${idPrefix}-headcount`}
          label="Expected attendance"
          min={1}
          value={facts.headcount}
          onChange={(n) => set("headcount", Math.max(1, Math.round(n)))}
          missing={isMissing("headcount")}
          hint={isMissing("headcount") ? MISSING_HINT.headcount : undefined}
        />
        <NumberField
          id={`${idPrefix}-spend`}
          label="Total expected spend"
          prefix="£"
          step="0.01"
          value={facts.estimatedSpendGbp}
          onChange={(n) => set("estimatedSpendGbp", Math.max(0, n))}
          missing={isMissing("estimatedSpendGbp")}
          hint={isMissing("estimatedSpendGbp") ? MISSING_HINT.estimatedSpendGbp : "Budget lines replace this once you add costs."}
        />
        <NumberField
          id={`${idPrefix}-ticket`}
          label="Ticket price or member contribution"
          prefix="£"
          step="0.01"
          value={facts.ticketPriceGbp}
          onChange={(n) => set("ticketPriceGbp", Math.max(0, n))}
          hint="Leave at 0 if it is free."
        />
        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-summary`} className="label">Short description</label>
          <textarea id={`${idPrefix}-summary`} className="field min-h-24" maxLength={600} value={facts.summary} onChange={(e) => set("summary", e.target.value)} />
        </div>
      </div>

      <fieldset>
        <legend className="label">What does the event involve?</legend>
        <p className="mb-3 text-sm text-mute">These decide which forms you need. Select every one that applies.</p>
        <div className="flex flex-wrap gap-2">
          {FACT_FLAGS.map((flag) => (
            <label
              key={flag}
              className={`relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded border px-3 text-[15px] transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                facts[flag] ? "border-accent bg-accent-soft font-semibold text-ink" : "border-[#9CA3AF] bg-card text-mute hover:border-faint hover:text-ink"
              }`}
            >
              <input
                type="checkbox"
                className="absolute inset-0 cursor-pointer opacity-0"
                checked={facts[flag]}
                onChange={(e) => onChange(setFlag(facts, flag, e.target.checked))}
              />
              {facts[flag] ? <Check aria-hidden size={16} strokeWidth={2} className="text-accent" /> : <Plus aria-hidden size={16} strokeWidth={1.75} className="text-faint" />}
              {FACT_FLAG_LABEL[flag]}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
