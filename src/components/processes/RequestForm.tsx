"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/app/actions";
import { EmailReader } from "@/components/intake/EmailReader";
import { FormMessage } from "@/components/workspace/forms";
import { REQUEST_STATUSES, REQUEST_STATUS_LABEL, type RequestStatus } from "@/domain/processes/request";
import { PROCESS_AREA_LABEL, type LeadVariant, type ProcessArea } from "@/domain/processes/types";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

export interface ProcessOption {
  id: string;
  title: string;
  area: ProcessArea;
  variants?: readonly Pick<LeadVariant, "id" | "label">[];
}

export interface RequestFormValues {
  processId: string;
  title: string;
  neededBy: string;
  variant: string;
  status: RequestStatus;
  submittedOn: string;
  reference: string;
  notes: string;
}

/**
 * Create or edit a tracked request. On create the committee picks the process; afterwards it is fixed,
 * because the dates and guidance all follow from it.
 */
export function RequestForm({
  action,
  values,
  processes,
  variants,
  readOnly = false,
}: {
  action: Action;
  values: RequestFormValues;
  /** Present when creating: the processes this society's union has. */
  processes?: readonly ProcessOption[];
  /** When editing: the longer lead-time cases of this request's process. */
  variants?: readonly Pick<LeadVariant, "id" | "label">[];
  readOnly?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [status, setStatus] = useState<RequestStatus>(values.status);
  const [reference, setReference] = useState(values.reference);
  const [processId, setProcessId] = useState(values.processId);
  const creating = processes !== undefined;
  const cases = (creating ? processes.find((p) => p.id === processId)?.variants : variants) ?? [];
  const areas = creating ? [...new Set(processes.map((p) => p.area))] : [];
  return (
    <form action={submit} className="space-y-4">
      {creating || readOnly ? null : (
        <details className="card p-4">
          <summary className="cursor-pointer font-semibold">Had an email from the Union about this?</summary>
          <div className="mt-4">
            <EmailReader
              onUse={(s) => {
                setStatus(s.status);
                if (s.reference) setReference(s.reference);
              }}
            />
          </div>
        </details>
      )}
      <fieldset disabled={readOnly} className="space-y-4">
        <legend className="sr-only">Request details</legend>
        {creating ? (
          <div>
            <label htmlFor="request-process" className="label">Process</label>
            <select id="request-process" name="processId" className="field" value={processId} onChange={(e) => setProcessId(e.target.value)} required>
              {areas.map((area) => (
                <optgroup key={area} label={PROCESS_AREA_LABEL[area]}>
                  {processes.filter((p) => p.area === area).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
        ) : null}
        <div>
          <label htmlFor="request-title" className="label">What is it for?</label>
          <input id="request-title" name="title" className="field" required maxLength={120} defaultValue={values.title} aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? "request-title-hint request-error" : "request-title-hint"} autoComplete="off" />
          <p id="request-title-hint" className="mt-1 text-sm text-mute">A short name the committee will recognise, such as &quot;Room for the spring grading&quot;.</p>
        </div>
        {cases.length > 0 ? (
          <div>
            <label htmlFor="request-variant" className="label">Does a longer lead time apply?</label>
            <select id="request-variant" name="variant" className="field" key={processId} defaultValue={cases.some((c) => c.id === values.variant) ? values.variant : ""}>
              <option value="">No, the usual lead time</option>
              {cases.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <p className="mt-1 text-sm text-mute">If more than one applies, choose the longest.</p>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="request-needed" className="label">Date you need it for</label>
            <input id="request-needed" name="neededBy" type="date" className="field" defaultValue={values.neededBy} aria-describedby="request-needed-hint" />
            <p id="request-needed-hint" className="mt-1 text-sm text-mute">Optional. Sets the submit-by date and reminders. Where the union publishes no lead time, this date is the deadline.</p>
          </div>
          {creating ? null : (
            <div>
              <label htmlFor="request-status" className="label">Status</label>
              <select id="request-status" name="status" className="field" value={status} onChange={(e) => setStatus(e.target.value as RequestStatus)}>
                {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{REQUEST_STATUS_LABEL[s]}</option>)}
              </select>
            </div>
          )}
        </div>
        {!creating && status !== "preparing" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="request-submitted" className="label">Date a committee member submitted it</label>
              <input id="request-submitted" name="submittedOn" type="date" className="field" required defaultValue={values.submittedOn} />
            </div>
            <div>
              <label htmlFor="request-reference" className="label">Union reference</label>
              <input id="request-reference" name="reference" className="field" maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} aria-describedby="request-reference-hint" autoComplete="off" />
              <p id="request-reference-hint" className="mt-1 text-sm text-mute">Optional. A ticket or proposal number.</p>
            </div>
          </div>
        ) : null}
        <div>
          <label htmlFor="request-notes" className="label">Notes</label>
          <textarea id="request-notes" name="notes" className="field min-h-28" maxLength={2000} defaultValue={values.notes} aria-describedby="request-notes-hint" />
          <p id="request-notes-hint" className="mt-1 text-sm text-mute">Do not put student numbers, phone numbers or bank details here.</p>
        </div>
      </fieldset>
      <FormMessage state={state} id="request-error" />
      {readOnly ? null : (
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : creating ? "Track this request" : "Save changes"}
        </button>
      )}
    </form>
  );
}
