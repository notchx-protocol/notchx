import { notFound } from 'next/navigation';

import { source } from '@/lib/source';

export const dynamic = 'force-static';

interface Properties {
  readonly params: Promise<{ slug?: string[] }>;
}

/** A page's Markdown source, for "Copy Markdown" and for AI agents reading the docs. */
export async function GET(_request: Request, { params }: Properties) {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (page === undefined) {
    notFound();
  }
  const text = await page.data.getText('raw');
  return new Response(`# ${page.data.title}\n\n${text}`, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}

export function generateStaticParams() {
  return source.generateParams();
}
