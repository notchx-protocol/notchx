/** Holds the place of a figure still loading, at its size, so nothing jumps when it arrives. */
export function Skeleton({ className = '' }: { readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block rounded-md bg-white/[0.08] align-middle motion-safe:animate-pulse ${className}`}
    />
  );
}
