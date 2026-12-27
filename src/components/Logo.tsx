/** Three lines meeting at one station. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="#131416" />
      <g fill="none" strokeWidth="5.5" strokeLinecap="round">
        <path d="M9 14h6c5 0 5 10 9 10s4 10 9 10h6" stroke="#ff7a3d" />
        <path d="M9 34h6c5 0 5-10 9-10s4-10 9-10h6" stroke="#1fae7c" />
        <path d="M8 24h32" stroke="#4d84ff" />
      </g>
      <circle cx="24" cy="24" r="6.5" fill="#fff" stroke="#131416" strokeWidth="3" />
    </svg>
  );
}
