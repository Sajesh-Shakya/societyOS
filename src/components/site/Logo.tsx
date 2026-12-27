/** Four blocks that step down like an S: a plan read from the top to the deadline at the bottom right. */
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden focusable="false">
      <rect width="32" height="32" rx="8" fill="#111827" />
      <rect x="6" y="6" width="12" height="9" rx="2" fill="#fff" />
      <rect x="20" y="6" width="6" height="9" rx="2" fill="#fff" fillOpacity=".4" />
      <rect x="6" y="17" width="6" height="9" rx="2" fill="#fff" fillOpacity=".4" />
      <rect x="14" y="17" width="12" height="9" rx="2" fill="#fff" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span translate="no" className={`inline-flex items-center gap-2 text-[19px] font-semibold leading-none tracking-heading text-ink ${className}`}>
      <LogoMark />
      SocOS
    </span>
  );
}
