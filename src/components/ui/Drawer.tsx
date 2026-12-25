"use client";

import { useEffect, useRef, type ReactNode } from "react";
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
      {open ? (
        <div className="flex max-h-[inherit] min-h-0 min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
          <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 id="drawer-title" className="line-clamp-3 break-words text-lg font-semibold">{title}</h2>
              {meta ? <div className="mt-0.5 text-sm text-mute">{meta}</div> : null}
            </div>
            <button type="button" className="btn-icon -mr-2 -mt-1 shrink-0" aria-label="Close" onClick={onClose}>
              <X aria-hidden size={20} strokeWidth={1.75} />
            </button>
          </header>
          <div key={scrollKey} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
          {footer ? <footer className="border-t border-line px-5 py-3 sm:px-6">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
