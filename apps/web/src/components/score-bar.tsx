/** SVG attributes, not inline styles, so the strict CSP needs no 'unsafe-inline'. */
export function ScoreBar({
  score,
  fillClass,
}: {
  readonly score: number;
  readonly fillClass: string;
}) {
  const width = Math.max(0, Math.min(100, score));
  return (
    <svg
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      className="h-1.5 w-full rounded-full"
      aria-hidden="true"
    >
      <rect width="100" height="4" rx="2" className="fill-white/10" />
      <rect width={width} height="4" rx="2" className={fillClass} />
    </svg>
  );
}
