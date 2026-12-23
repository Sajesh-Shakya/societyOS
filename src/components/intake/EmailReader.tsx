"use client";

import { useMemo, useState } from "react";
import { MAX_EMAIL_CHARS, readUnionEmail, type EmailOutcome } from "@/domain/intake/email";
import { REQUEST_STATUS_LABEL } from "@/domain/processes/request";
import { formatLongDate } from "@/domain/rules/presets";

const MEANING: Record<EmailOutcome, string> = {
  submitted: "The Union has received it. Nothing is decided yet.",
  changes_requested: "The Union wants something changed or added before it decides.",
  approved: "The Union has approved it.",
  rejected: "The Union has turned it down.",
};

/**
 * Reads a pasted Union email on the device and suggests what it means. The email is never saved or
 * sent anywhere. With `onUse`, the suggestion can be copied into the request form for a person to save.
 */
export function EmailReader({ onUse }: { onUse?: (suggestion: { status: EmailOutcome; reference: string | null }) => void }) {
  const [text, setText] = useState("");
  const [used, setUsed] = useState(false);
  const reading = useMemo(() => readUnionEmail(text), [text]);
  const empty = text.trim() === "";
  return (
    <div>
      <label htmlFor="union-email" className="label">Paste the Union&apos;s email</label>
      <textarea
        id="union-email"
        className="field min-h-36"
        value={text}
        maxLength={MAX_EMAIL_CHARS}
        onChange={(e) => {
          setText(e.target.value);
          setUsed(false);
        }}
        aria-describedby="union-email-hint"
        autoComplete="off"
        spellCheck={false}
      />
      <p id="union-email-hint" className="mt-1 text-sm text-mute">
        Read on this device by fixed rules. The email is not saved or sent anywhere. Check the result against the email before relying on it.
      </p>
      <div role="status" aria-label="What the email says" className="mt-4">
        {empty ? null : reading.outcome ? (
          <div className="card p-4">
            <p className="font-semibold">Looks like: {REQUEST_STATUS_LABEL[reading.outcome]}</p>
            <p className="mt-1 leading-relaxed">{MEANING[reading.outcome]}</p>
            {reading.evidence ? <p className="mt-2 break-words text-sm text-mute">From the email: &ldquo;{reading.evidence}&rdquo;</p> : null}
            {reading.mixed ? (
              <p className="mt-2 text-sm font-semibold text-warn">The email seems to give more than one decision. Read it in full before changing anything.</p>
            ) : null}
            {reading.reference ? <p className="mt-2 text-sm">Reference: <span className="font-semibold">{reading.reference}</span></p> : null}
            {reading.dates.length > 0 ? (
              <p className="mt-2 text-sm">Dates mentioned: {reading.dates.map((d) => formatLongDate(d)).join("; ")}</p>
            ) : null}
            {onUse ? (
              <p className="mt-3">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    onUse({ status: reading.outcome as EmailOutcome, reference: reading.reference });
                    setUsed(true);
                  }}
                >
                  {used ? "Filled in below: check and save" : "Fill in the status below"}
                </button>
              </p>
            ) : null}
          </div>
        ) : (
          <div className="card p-4">
            <p className="font-semibold">No decision found in this email.</p>
            <p className="mt-1 leading-relaxed text-mute">It does not clearly say received, approved, returned or turned down. Read it and set the status yourself.</p>
            {reading.reference ? <p className="mt-2 text-sm">Reference: <span className="font-semibold">{reading.reference}</span></p> : null}
            {reading.dates.length > 0 ? (
              <p className="mt-2 text-sm">Dates mentioned: {reading.dates.map((d) => formatLongDate(d)).join("; ")}</p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
