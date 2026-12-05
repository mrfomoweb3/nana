/** Nana mark: a small ring with a dot — the "orb" at icon size. */
export function NanaMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.25" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.9" />
      <path d="M12 2.75a9.25 9.25 0 0 1 9.25 9.25" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <NanaMark />
      <span className="font-[family-name:var(--font-display)] text-[17px] font-medium tracking-tight">nana</span>
    </span>
  );
}
