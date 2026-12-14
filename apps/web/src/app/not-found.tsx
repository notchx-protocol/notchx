import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="page space-y-4 py-16">
      <h1 className="display text-[2.375rem] leading-[2.75rem] font-normal">Not found</h1>
      <p className="text-white/65">This token or run has no NotchX rating.</p>
      <Link href="/ratings" className="text-accent hover:underline">
        Back to all ratings
      </Link>
    </div>
  );
}
