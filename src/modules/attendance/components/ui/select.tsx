"use client";

import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/modules/attendance/lib/utils";

interface SelectContextValue {
  value: string;
  labelMap: Map<string, string>;
  registerLabel: (value: string, label: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  onSelect: (value: string) => void;
  disabled?: boolean;
}

const SelectContext = React.createContext<SelectContextValue | null>(null);

export function Select({
  value,
  defaultValue = "",
  onValueChange,
  disabled,
  children,
}: {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const [internal, setInternal] = React.useState(defaultValue);
  const [open, setOpen] = React.useState(false);
  const [, bump] = React.useState(0);
  const labelMapRef = React.useRef(new Map<string, string>());
  const containerRef = React.useRef<HTMLDivElement>(null);

  const current = value !== undefined ? value : internal;

  const registerLabel = React.useCallback((v: string, label: string) => {
    if (labelMapRef.current.get(v) !== label) {
      labelMapRef.current.set(v, label);
      bump((n) => n + 1);
    }
  }, []);

  const onSelect = React.useCallback(
    (next: string) => {
      if (value === undefined) setInternal(next);
      onValueChange?.(next);
      setOpen(false);
    },
    [value, onValueChange],
  );

  React.useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <SelectContext.Provider
      value={{
        value: current,
        labelMap: labelMapRef.current,
        registerLabel,
        open,
        setOpen,
        onSelect,
        disabled,
      }}
    >
      <div ref={containerRef} className="relative inline-block w-full">
        {children}
      </div>
    </SelectContext.Provider>
  );
}

export function SelectTrigger({
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { size?: "sm" | "default" }) {
  const ctx = React.useContext(SelectContext);
  return (
    <button
      type="button"
      disabled={ctx?.disabled || props.disabled}
      aria-expanded={ctx?.open}
      onClick={() => ctx?.setOpen(!ctx.open)}
      className={cn(
        "field flex items-center justify-between gap-2 text-left",
        className,
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      <ChevronDown aria-hidden size={16} strokeWidth={1.75} className="shrink-0 text-faint" />
    </button>
  );
}

export function SelectValue({ placeholder }: { placeholder?: string }) {
  const ctx = React.useContext(SelectContext);
  if (!ctx) return null;
  const label = ctx.labelMap.get(ctx.value);
  return <span className={label ? "text-ink" : "text-faint"}>{label ?? (ctx.value || placeholder || "Select…")}</span>;
}

export function SelectContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ctx = React.useContext(SelectContext);
  // Render children hidden when closed so SelectItem labels register for SelectValue.
  if (!ctx?.open) {
    return <div className="hidden" aria-hidden>{children}</div>;
  }
  return (
    <div
      role="listbox"
      className={cn(
        "absolute left-0 z-50 mt-1 max-h-60 w-full min-w-[10rem] overflow-y-auto rounded border border-line bg-card p-1 shadow-xs",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SelectItem({
  value,
  className,
  children,
}: {
  value: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ctx = React.useContext(SelectContext);
  const text = typeof children === "string" ? children : String(children ?? value);
  React.useEffect(() => {
    ctx?.registerLabel(value, text);
  }, [ctx, value, text]);

  const selected = ctx?.value === value;
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={() => ctx?.onSelect(value)}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded px-2.5 py-2 text-left text-sm text-ink hover:bg-wash",
        selected && "bg-wash font-semibold",
        className,
      )}
    >
      <span className="truncate">{children}</span>
      {selected ? <Check aria-hidden size={14} strokeWidth={2} className="shrink-0 text-accent" /> : null}
    </button>
  );
}
