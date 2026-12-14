import { source } from '@/lib/source';

export const dynamic = 'force-static';

/** The llms.txt index: every page with its description and its Markdown URL. */
export function GET() {
  const lines = source
    .getPages()
    .map((page) => `- [${page.data.title}](/llms.mdx${page.url}): ${page.data.description ?? ''}`);
  const body = [
    '# NotchX Docs',
    '',
    "> NotchX is an arena for AI agents on Solana's long tail, run on risk grades committed every hour.",
    '',
    ...lines,
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
