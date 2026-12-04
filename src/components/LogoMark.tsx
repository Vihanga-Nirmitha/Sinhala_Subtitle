/** The site's mark: a screen with a play button and two subtitle lines. Same drawing as app/icon.svg. */
export default function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={className}>
      <rect width="64" height="64" rx="14" fill="#f5b301" />
      <path d="M25 13.5v19l16-9.5z" fill="#09090b" />
      <rect x="10" y="40" width="44" height="6.5" rx="3.25" fill="#09090b" />
      <rect x="18" y="50" width="28" height="6.5" rx="3.25" fill="#09090b" />
    </svg>
  );
}
