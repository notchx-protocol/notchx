import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="space-y-4 py-16">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="text-zinc-400">This token or run has no NotchX rating.</p>
      <Link href="/" className="text-emerald-300 hover:underline">
        Back to all ratings
      </Link>
    </div>
  );
}
