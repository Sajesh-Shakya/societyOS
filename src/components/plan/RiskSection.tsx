"use client";

import { MAX_RISK_ITEMS, OWNER_ROLES, OWNER_ROLE_LABEL, type RiskItem } from "@/domain/event";
import { riskBand, riskScore, type RiskBand } from "@/domain/risk-library";

const BAND_STYLE: Record<RiskBand, string> = {
  low: "border-go/40 bg-go-soft text-go",
  medium: "border-warn/40 bg-warn-soft text-warn",
  high: "border-stop/40 bg-stop-soft text-stop",
};
const BAND_LABEL: Record<RiskBand, string> = { low: "Low", medium: "Medium", high: "High" };

function Score({ likelihood, severity, label }: { likelihood: number; severity: number; label: string }) {
  const score = riskScore(likelihood, severity);
  const band = riskBand(score);
  return (
    <span className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 text-sm font-semibold tabular-nums ${BAND_STYLE[band]}`}>
      <span className="sr-only">{label}: </span>
      {score} · {BAND_LABEL[band]}
    </span>
  );
}

function ScoreSelect({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-mute">{label}</label>
      <select id={id} className="field-sm w-full tabular-nums" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
    </div>
  );
}

const BLANK: RiskItem = {
  hazard: "New hazard",
  whoHarmed: "Attendees",
  likelihood: 2,
  severity: 2,
  controls: "",
  residualLikelihood: 1,
  residualSeverity: 2,
  ownerRole: "chair",
};

export function RiskSection({ items, onChange }: { items: RiskItem[]; onChange: (items: RiskItem[]) => void }) {
  const patch = (i: number, p: Partial<RiskItem>) => onChange(items.map((r, j) => (j === i ? { ...r, ...p } : r)));

  return (
    <div>
      <p className="max-w-prose text-mute">
        A starting point based on what the event involves. Score each hazard 1 to 5 for likelihood and severity, before
        and after your controls. You are responsible for the final assessment.
      </p>
      {items.length === 0 ? <p className="card mt-4 p-4 text-mute">No hazards listed yet.</p> : null}
      <ul className="mt-4 space-y-4">
        {items.map((r, i) => (
          <li key={i} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-64">
                <label htmlFor={`hazard-${i}`} className="label">Hazard</label>
                <input id={`hazard-${i}`} className="field" maxLength={200} value={r.hazard} onChange={(e) => patch(i, { hazard: e.target.value })} />
              </div>
              <div className="flex items-center gap-2 pt-6">
                <Score likelihood={r.likelihood} severity={r.severity} label="Before controls" />
                <span aria-hidden className="text-mute">→</span>
                <Score likelihood={r.residualLikelihood} severity={r.residualSeverity} label="After controls" />
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`who-${i}`} className="label">Who could be harmed</label>
                <input id={`who-${i}`} className="field" maxLength={200} value={r.whoHarmed} onChange={(e) => patch(i, { whoHarmed: e.target.value })} />
              </div>
              <div>
                <label htmlFor={`risk-owner-${i}`} className="label">Owner</label>
                <select id={`risk-owner-${i}`} className="field" value={r.ownerRole} onChange={(e) => patch(i, { ownerRole: e.target.value as RiskItem["ownerRole"] })}>
                  {OWNER_ROLES.map((o) => (
                    <option key={o} value={o}>{OWNER_ROLE_LABEL[o]}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor={`controls-${i}`} className="label">Controls</label>
                <textarea id={`controls-${i}`} className="field min-h-20" maxLength={800} value={r.controls} onChange={(e) => patch(i, { controls: e.target.value })} />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <ScoreSelect id={`l-${i}`} label="Likelihood before" value={r.likelihood} onChange={(n) => patch(i, { likelihood: n })} />
              <ScoreSelect id={`s-${i}`} label="Severity before" value={r.severity} onChange={(n) => patch(i, { severity: n })} />
              <ScoreSelect id={`rl-${i}`} label="Likelihood after" value={r.residualLikelihood} onChange={(n) => patch(i, { residualLikelihood: n })} />
              <ScoreSelect id={`rs-${i}`} label="Severity after" value={r.residualSeverity} onChange={(n) => patch(i, { residualSeverity: n })} />
            </div>
            <div className="no-print mt-3 text-right">
              <button type="button" className="btn-quiet text-stop decoration-stop/40" onClick={() => onChange(items.filter((_, j) => j !== i))}>
                Remove<span className="sr-only"> {r.hazard}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>
      {items.length < MAX_RISK_ITEMS ? (
        <button type="button" className="btn-secondary no-print mt-4" onClick={() => onChange([...items, BLANK])}>
          Add a hazard
        </button>
      ) : null}
    </div>
  );
}
