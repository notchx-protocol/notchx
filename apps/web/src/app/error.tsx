'use client';

export default function ErrorPage({ reset }: { readonly reset: () => void }) {
  return (
    <div className="space-y-4 py-16">
      <h1 className="text-2xl font-semibold">Ratings are unavailable right now</h1>
      <p className="text-zinc-400">The NotchX API did not respond. Please try again.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-white px-5 py-2 text-sm font-medium text-zinc-950 hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Try again
      </button>
    </div>
  );
}
