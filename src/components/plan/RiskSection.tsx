"use client";

import { useRef, useState } from "react";
import { ArrowRight, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { MAX_RISK_ITEMS, OWNER_ROLES, OWNER_ROLE_LABEL, type RiskItem } from "@/domain/event";
import { riskBand, riskScore, type RiskBand } from "@/domain/risk-library";

const BAND_STYLE: Record<RiskBand, string> = {
  low: "border-go-line bg-go-soft text-go",
  medium: "border-warn-line bg-warn-soft text-warn",
  high: "border-stop-line bg-stop-soft text-stop",
};
const BAND_LABEL: Record<RiskBand, string> = { low: "Low", medium: "Medium", high: "High" };

function Score({ likelihood, severity, label }: { likelihood: number; severity: number; label: string }) {
  const score = riskScore(likelihood, severity);
  const band = riskBand(score);
  return (
    <span className={`pill num ${BAND_STYLE[band]}`}>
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
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const nameAtOpen = useRef("");
  const openAt = (index: number, name: string) => {
    nameAtOpen.current = name;
    setOpenIndex(index);
  };
  const patch = (i: number, p: Partial<RiskItem>) => onChange(items.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const i = openIndex !== null && openIndex < items.length ? openIndex : null;
  const r = i !== null ? items[i] : null;
  // An unnamed hazard fails the saved-plan schema and would hold back every later save, so an abandoned
  // rename goes back to the name it had when opened.
  const close = () => {
    if (i !== null && r && !r.hazard.trim()) patch(i, { hazard: nameAtOpen.current.trim() || BLANK.hazard });
    setOpenIndex(null);
  };
  const worst = items.reduce((m, x) => Math.max(m, riskScore(x.residualLikelihood, x.residualSeverity)), 0);

  return (
    <div className="max-w-4xl">
      <p className="max-w-prose text-mute">
        A starting point based on what the event involves. Open a hazard to change its controls and scores. You are
        responsible for the final assessment.
      </p>
      {items.length === 0 ? (
        <p className="note mt-4 max-w-task">No hazards listed yet.</p>
      ) : (
        <p className="mt-4 text-sm font-semibold text-mute">
          <span className="num">{items.length}</span> hazard{items.length === 1 ? "" : "s"} · highest after controls:{" "}
          <span className="num">{worst}</span> ({BAND_LABEL[riskBand(worst)]})
        </p>
      )}
      <ul className="mt-1 divide-y divide-line border-b border-line" aria-label="Hazards">
        {items.map((x, j) => (
          <li key={j}>
            <button type="button" className="row flex-wrap" aria-haspopup="dialog" onClick={() => openAt(j, x.hazard)}>
              <span className="min-w-0 flex-1 basis-48">
                <span className="block font-semibold">{x.hazard}</span>
                <span className="block text-sm text-mute">{OWNER_ROLE_LABEL[x.ownerRole]} · {x.whoHarmed}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <Score likelihood={x.likelihood} severity={x.severity} label="Before controls" />
                <ArrowRight aria-hidden size={16} strokeWidth={1.75} className="text-faint" />
                <Score likelihood={x.residualLikelihood} severity={x.residualSeverity} label="After controls" />
                <ChevronRight aria-hidden size={18} strokeWidth={1.75} className="no-print text-faint" />
              </span>
            </button>
            <p className="hidden max-w-prose pb-4 text-sm [overflow-wrap:anywhere] print:block">
              Controls: {x.controls || "None listed."} (Likelihood × severity: {x.likelihood} × {x.severity} before, {x.residualLikelihood} × {x.residualSeverity} after.)
            </p>
          </li>
        ))}
      </ul>
      {items.length < MAX_RISK_ITEMS ? (
        <button
          type="button"
          className="btn-secondary no-print mt-5"
          onClick={() => {
            onChange([...items, BLANK]);
            openAt(items.length, BLANK.hazard);
          }}
        >
          <Plus aria-hidden size={18} strokeWidth={1.75} />
          Add a hazard
        </button>
      ) : null}

      <Drawer
        open={r !== null}
        onClose={close}
        title={r?.hazard || "Hazard"}
        meta={
          r ? (
            <span className="flex items-center gap-2">
              <Score likelihood={r.likelihood} severity={r.severity} label="Before controls" />
              <ArrowRight aria-hidden size={16} strokeWidth={1.75} className="text-faint" />
              <Score likelihood={r.residualLikelihood} severity={r.residualSeverity} label="After controls" />
            </span>
          ) : null
        }
        footer={
          r !== null && i !== null ? (
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                className="btn-quiet text-stop decoration-stop/40"
                onClick={() => {
                  setOpenIndex(null);
                  onChange(items.filter((_, j) => j !== i));
                }}
              >
                <Trash2 aria-hidden size={16} strokeWidth={1.75} />
                Remove hazard
              </button>
              <button type="button" className="btn-primary min-h-10" onClick={close}>
                Done
              </button>
            </div>
          ) : undefined
        }
      >
        {r !== null && i !== null ? (
          <div className="space-y-5">
            <div>
              <label htmlFor={`hazard-${i}`} className="label">Hazard</label>
              <input id={`hazard-${i}`} className="field" maxLength={200} value={r.hazard} onChange={(e) => patch(i, { hazard: e.target.value })} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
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
            </div>
            <fieldset className="border-t border-line pt-5">
              <legend className="float-left mb-3 w-full font-semibold">Before controls</legend>
              <div className="grid clear-both grid-cols-2 gap-4">
                <ScoreSelect id={`l-${i}`} label="Likelihood" value={r.likelihood} onChange={(n) => patch(i, { likelihood: n })} />
                <ScoreSelect id={`s-${i}`} label="Severity" value={r.severity} onChange={(n) => patch(i, { severity: n })} />
              </div>
            </fieldset>
            <div>
              <label htmlFor={`controls-${i}`} className="label">Controls</label>
              <textarea id={`controls-${i}`} className="field min-h-28" maxLength={800} value={r.controls} onChange={(e) => patch(i, { controls: e.target.value })} />
            </div>
            <fieldset className="border-t border-line pt-5">
              <legend className="float-left mb-3 w-full font-semibold">After controls</legend>
              <div className="grid clear-both grid-cols-2 gap-4">
                <ScoreSelect id={`rl-${i}`} label="Likelihood" value={r.residualLikelihood} onChange={(n) => patch(i, { residualLikelihood: n })} />
                <ScoreSelect id={`rs-${i}`} label="Severity" value={r.residualSeverity} onChange={(n) => patch(i, { residualSeverity: n })} />
              </div>
            </fieldset>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
