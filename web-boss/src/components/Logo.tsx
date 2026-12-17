export function Logo({ size = 72 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path d="M8 27 32 11l24 16v25a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="currentColor" />
      <path d="M4 28 32 9l28 19" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="21" y="34" width="22" height="22" rx="2" fill="var(--logo-door, #8e8e93)" />
      <path d="M21 41.5h22M21 48.5h22" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
    </svg>
  );
}
