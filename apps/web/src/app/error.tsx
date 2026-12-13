'use client';

export default function ErrorPage({ reset }: { readonly reset: () => void }) {
  return (
    <div className="page space-y-4 py-16">
      <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">
        Ratings are unavailable right now
      </h1>
      <p className="text-white/65">The NotchX API did not respond. Please try again.</p>
      <button
        type="button"
        onClick={reset}
        className="button-soft focus-visible:outline-2 focus-visible:outline-white"
      >
        Try again
      </button>
    </div>
  );
}
