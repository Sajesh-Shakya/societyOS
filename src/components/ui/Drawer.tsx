"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * A panel that slides in over the page (from the right, or from the bottom on a phone) so a row's
 * detail never has to sit in the list. A native modal dialog: focus is trapped and Escape closes it.
 */
export function Drawer({
  open,
  onClose,
  title,
  meta,
  children,
  footer,
  scrollKey,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Changing this returns the body to the top, e.g. when stepping to another item. */
  scrollKey?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // The last open content stays rendered, inert, while the panel fades out.
  const [kept, setKept] = useState<{ title: string; meta?: ReactNode; children: ReactNode; footer?: ReactNode } | null>(null);
  if (open && (kept?.title !== title || kept.meta !== meta || kept.children !== children || kept.footer !== footer)) {
    setKept({ title, meta, children, footer });
  }
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setKept(null), 400);
    return () => clearTimeout(t);
  }, [open]);
  const shown = open ? { title, meta, children, footer } : kept;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="drawer no-print"
      aria-labelledby="drawer-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {shown ? (
        <div inert={!open} className="flex max-h-[inherit] min-h-0 min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
          <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 id="drawer-title" className="line-clamp-3 break-words text-lg font-semibold">{shown.title}</h2>
              {shown.meta ? <div className="mt-0.5 text-sm text-mute">{shown.meta}</div> : null}
            </div>
            <button type="button" className="btn-icon -mr-2 -mt-1 shrink-0" aria-label="Close" onClick={onClose}>
              <X aria-hidden size={20} strokeWidth={1.75} />
            </button>
          </header>
          <div key={scrollKey} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{shown.children}</div>
          {shown.footer ? <footer className="border-t border-line px-5 py-3 sm:px-6">{shown.footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
