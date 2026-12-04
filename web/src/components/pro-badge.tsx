export function ProBadge({ compact = false }: { compact?: boolean }) {
  return <span className={`pro-badge${compact ? " pro-badge-compact" : ""}`} role="img" aria-label="Pro subscriber">
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m3 6 4 4 3-6 3 6 4-4-2 9H5L3 6Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/><path d="M5 17h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>Pro
  </span>;
}
