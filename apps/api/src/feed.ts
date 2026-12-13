import type { RatingAction } from '@notchx/store';

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Characters XML 1.0 allows: tab, newline, carriage return and the ranges below. */
function isXmlCharacter(code: number): boolean {
  return (
    code === 0x9 ||
    code === 0xa ||
    code === 0xd ||
    (code >= 0x20 && code <= 0xd7_ff) ||
    (code >= 0xe0_00 && code <= 0xff_fd) ||
    code >= 0x1_00_00
  );
}

/** Escapes markup and drops characters XML cannot carry. Token names are untrusted input. */
export function xmlText(value: string): string {
  let text = '';
  for (const character of value) {
    if (isXmlCharacter(character.codePointAt(0) ?? 0)) {
      text += ESCAPES[character] ?? character;
    }
  }
  return text;
}

function title(action: RatingAction): string {
  if (action.previousGrade === null) {
    return `${action.symbol} rated ${action.grade}`;
  }
  const verb = action.kind === 'upgrade' ? 'upgraded' : 'downgraded';
  return `${action.symbol} ${verb} ${action.previousGrade} → ${action.grade}`;
}

export interface FeedOptions {
  readonly actions: readonly RatingAction[];
  /** Public origin of the web app, for entry links. */
  readonly appUrl: string;
  /** Public URL of this feed. */
  readonly selfUrl: string;
}

/** Rating actions as Atom 1.0, newest first. */
export function actionsFeed({ actions, appUrl, selfUrl }: FeedOptions): string {
  const updated = actions[0]?.asOf ?? new Date(0).toISOString();
  const entries = actions.map((action) => {
    const link = new URL(`/token/${action.address}`, appUrl).href;
    const summary = `${action.name} (${action.address}): ${title(action)}, score ${action.score.toFixed(1)}, in run ${String(action.runId)}. Grades are computed by NotchX, not Coingecko, and are not investment advice.`;
    return [
      '<entry>',
      `<id>tag:notchx.site,2026:rating-action/${String(action.runId)}/${xmlText(action.address)}</id>`,
      `<title>${xmlText(title(action))}</title>`,
      `<updated>${xmlText(action.asOf)}</updated>`,
      `<link rel="alternate" href="${xmlText(link)}"/>`,
      `<summary>${xmlText(summary)}</summary>`,
      '</entry>',
    ].join('');
  });
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '<id>tag:notchx.site,2026:rating-actions</id>',
    '<title>NotchX rating actions</title>',
    '<subtitle>Initial ratings, upgrades and downgrades of Solana long-tail tokens</subtitle>',
    `<updated>${xmlText(updated)}</updated>`,
    `<link rel="self" href="${xmlText(selfUrl)}"/>`,
    `<link rel="alternate" href="${xmlText(new URL('/actions', appUrl).href)}"/>`,
    '<author><name>NotchX</name></author>',
    ...entries,
    '</feed>',
  ].join('\n');
}
