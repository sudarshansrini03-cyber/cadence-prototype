export function Emblem({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M13 36V20a11 11 0 0 1 22 0v16M19 36V21a5 5 0 0 1 10 0v15M9 36h30M24 5v4M8 14l4 3M40 14l-4 3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M24 24v13" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="24" cy="41" r="1" fill="currentColor" />
    </svg>
  );
}
