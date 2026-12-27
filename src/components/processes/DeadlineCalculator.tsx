"use client";

import { useState } from "react";
import { isIsoDate, type WorkingCalendar } from "@/domain/calendar/working-days";
import { trackRequest } from "@/domain/processes/request";
import type { ProcessDefinition } from "@/domain/processes/types";
import { formatLongDate } from "@/domain/rules/presets";

/** Works out the submit-by date in the browser from the union's published lead time. Nothing is sent anywhere. */
export function DeadlineCalculator({
  process,
  calendar,
  today,
}: {
  process: Pick<ProcessDefinition, "lead" | "leadVariants" | "cutoffs" | "responseWorkingDays" | "system">;
  calendar: WorkingCalendar;
  today: string;
}) {
  const [neededBy, setNeededBy] = useState("");
  const [variant, setVariant] = useState("");
  if (!process.lead) return null;
  const tracking = isIsoDate(neededBy) ? trackRequest(process, { status: "preparing", neededBy, submittedOn: null, variant }, today, calendar) : null;
  return (
    <section aria-labelledby="calc-heading" className="card p-4 sm:p-5">
      <h2 id="calc-heading" className="font-display text-xl font-medium">When do we need to submit?</h2>
      {process.leadVariants?.length ? (
        <>
          <label htmlFor="calc-variant" className="label mt-3">Does a longer lead time apply?</label>
          <select id="calc-variant" className="field" value={variant} onChange={(e) => setVariant(e.target.value)}>
            <option value="">No, the usual lead time</option>
            {process.leadVariants.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <p className="mt-1 text-sm text-mute">If more than one applies, choose the longest.</p>
        </>
      ) : null}
      <label htmlFor="calc-date" className="label mt-3">Date you need it for</label>
      <input id="calc-date" type="date" className="field max-w-[14rem]" value={neededBy} min={today} onChange={(e) => setNeededBy(e.target.value)} />
      <p role="status" className="mt-3 min-h-6 leading-relaxed">
        {tracking?.submitBy ? (
          <>
            Submit by <strong>{formatLongDate(tracking.submitBy)}</strong>.{" "}
            {tracking.state === "late"
              ? "That date has passed: submit now and tell the union it is late, or move the date."
              : tracking.submitBy === today
                ? "That is today."
                : tracking.workingDaysLeft === 0
                  ? "That is the next working day."
                : `That is ${tracking.workingDaysLeft} working day${tracking.workingDaysLeft === 1 ? "" : "s"} from today.`}
          </>
        ) : (
          <span className="text-mute">Weekends, bank holidays and union closures are left out of the count.</span>
        )}
      </p>
    </section>
  );
}
