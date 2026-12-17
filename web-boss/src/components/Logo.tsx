export function Logo({ size = 72 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path d="M6 26 32 10l26 16v28a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#608cff" />
      <path d="M6 26 32 10l26 16" fill="none" stroke="#ff8c46" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="20" y="34" width="24" height="24" rx="2" fill="#0b0d14" opacity="0.28" />
      <path d="M20 42h24M20 50h24" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" />
    </svg>
  );
}
