/** Four bento tiles that step down like an S; the lime tile is the deadline you are heading for. */
export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden focusable="false">
      <rect width="32" height="32" rx="9" fill="#2c3fe0" />
      <rect x="6" y="6" width="12" height="9" rx="3" fill="#fff" />
      <rect x="20" y="6" width="6" height="9" rx="3" fill="#fff" fillOpacity=".45" />
      <rect x="6" y="17" width="6" height="9" rx="3" fill="#fff" fillOpacity=".45" />
      <rect x="14" y="17" width="12" height="9" rx="3" fill="#dcf37a" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display text-[22px] font-semibold leading-none tracking-tight ${className}`}>
      <LogoMark />
      <span>
        Soc<span className="text-accent">OS</span>
      </span>
    </span>
  );
}
