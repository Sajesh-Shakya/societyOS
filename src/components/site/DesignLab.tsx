"use client";

import { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";

// Preview-only switches for the layering and motion experiments in globals.css. Not shipped: see layout.tsx.
const OPTIONS = [
  ["Tint", "tint-page", "Page tint", "Union-coloured wash behind the page and landing hero"],
  ["Tint", "tint-sections", "Section tints", "Tinted summary, tab panels, bands and drawer header"],
  ["Shadows", "depth-cards", "Layered cards", "Soft shadows on sheets, lists, buttons and the header"],
  ["Shadows", "depth-hover", "Hover lift", "Rows and cards rise under the pointer; buttons press in"],
  ["Motion", "motion-tabs", "Sliding tabs", "Underline glides between tabs; panels slide in"],
  ["Motion", "motion-rows", "Staggered rows", "List rows arrive one after another"],
  ["Motion", "motion-drawer", "Drawer in and out", "Drawer content cascades in; panel and dimming fade out"],
] as const;
const KEY = "socos-design-lab";
const ALL = OPTIONS.map((o) => o[1] as string);

export function DesignLab() {
  const [on, setOn] = useState<string[]>(ALL);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved !== null) setOn(saved.split(" ").filter((id) => ALL.includes(id)));
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.dataset.fx = on.join(" ");
    try {
      localStorage.setItem(KEY, on.join(" "));
    } catch {}
  }, [on]);

  if (!open) {
    return (
      <button type="button" className="btn-secondary no-print fixed bottom-4 right-4 z-40 shadow-lift" onClick={() => setOpen(true)}>
        <SlidersHorizontal aria-hidden size={18} strokeWidth={1.75} />
        Design lab
      </button>
    );
  }
  return (
    <aside aria-label="Design lab" className="no-print fixed bottom-4 right-4 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-sheet border border-line bg-card p-4 text-sm shadow-float">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Design lab</h2>
        <button type="button" className="btn-icon -mr-2 -mt-2 h-9 w-9" aria-label="Hide design lab" onClick={() => setOpen(false)}>
          <X aria-hidden size={18} strokeWidth={1.75} />
        </button>
      </div>
      <ul className="mt-1 space-y-2">
        {OPTIONS.map(([group, id, label, hint]) => (
          <li key={id}>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-ink"
                checked={on.includes(id)}
                onChange={(e) => setOn(e.target.checked ? [...on, id] : on.filter((x) => x !== id))}
              />
              <span>
                <span className="font-medium">{group}: {label}</span>
                <span className="block text-[13px] text-mute">{hint}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2 border-t border-line pt-3">
        <button type="button" className="btn-secondary min-h-9 flex-1 py-1 text-sm" onClick={() => setOn(ALL)}>All on</button>
        <button type="button" className="btn-secondary min-h-9 flex-1 py-1 text-sm" onClick={() => setOn([])}>All off</button>
      </div>
    </aside>
  );
}
