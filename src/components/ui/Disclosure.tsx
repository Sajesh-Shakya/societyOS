"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** A title line that opens its detail on demand. Closed content still prints. */
export function Disclosure({
  title,
  meta,
  children,
  className = "",
  as: Heading = "h3",
}: {
  title: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "h2" | "h3" | "p";
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <Heading className="font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-11 w-full items-center justify-between gap-4 text-left"
        >
          <span className="min-w-0">{title}</span>
          <span className="flex shrink-0 items-center gap-2 text-sm font-medium text-mute">
            {meta}
            <ChevronDown aria-hidden size={18} strokeWidth={1.75} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </span>
        </button>
      </Heading>
      <div id={id} className={`fold ${open ? "reveal pb-1" : "hidden print:block"}`}>
        {/* inert: nothing inside takes focus while the fold is still closing. */}
        <div className="fold-inner" inert={!open}>{children}</div>
      </div>
    </div>
  );
}
