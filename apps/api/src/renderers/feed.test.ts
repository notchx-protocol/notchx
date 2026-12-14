import { describe, expect, it } from 'vitest';

import type { RatingAction } from '@notchx/store';

import { actionsFeed, xmlText } from './feed.ts';

const ACTION: RatingAction = {
  address: 'Mint1111111111111111111111111111',
  name: 'Tom & "Jerry" <script>',
  symbol: 'T&J',
  runId: 7,
  asOf: '2026-12-13T02:21:35.663Z',
  kind: 'downgrade',
  grade: 'BBB',
  previousGrade: 'A',
  score: 64.25,
  imageUrl: null,
};

describe('xmlText', () => {
  it('escapes markup and drops characters XML cannot carry', () => {
    expect(xmlText(`a<b>&'"`)).toBe('a&lt;b&gt;&amp;&apos;&quot;');
    expect(xmlText(`ok${String.fromCodePoint(0, 0x1b, 0xd8_00)}!`)).toBe('ok!');
    expect(xmlText('emoji 🚀 and モエ')).toBe('emoji 🚀 and モエ');
  });
});

describe('actionsFeed', () => {
  const feed = actionsFeed({
    actions: [ACTION, { ...ACTION, kind: 'initial', previousGrade: null, grade: 'A', runId: 6 }],
    appUrl: 'https://app.notchx.site',
    selfUrl: 'https://api.notchx.site/v1/actions/feed',
  });

  it('describes each action with an escaped title and a link to the token', () => {
    expect(feed).toContain('<title>T&amp;J downgraded A → BBB</title>');
    expect(feed).toContain('<title>T&amp;J rated A</title>');
    expect(feed).toContain(
      '<link rel="alternate" href="https://app.notchx.site/token/Mint1111111111111111111111111111"/>',
    );
    expect(feed).toContain('Tom &amp; &quot;Jerry&quot; &lt;script&gt;');
    expect(feed).not.toContain('<script>');
  });

  it('is an Atom feed updated at its newest action', () => {
    expect(feed.startsWith('<?xml version="1.0" encoding="utf-8"?>')).toBe(true);
    expect(feed).toContain('<updated>2026-12-13T02:21:35.663Z</updated>');
    expect(feed.match(/<entry>/g)).toHaveLength(2);
  });
});
