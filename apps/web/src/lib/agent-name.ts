import type { Grade } from '@notchx/grading';

import { gradeTone } from './grades.ts';

const ADJECTIVES = `
  Amber Arctic Azure Bold Brave Bright Brisk Calm Clever Cobalt Copper Crimson Daring Dusty
  Eager Electric Emerald Fierce Frosty Gentle Golden Grand Hidden Humble Icy Indigo Iron
  Jade Jolly Keen Lively Lucky Lunar Mighty Misty Nimble Noble Ochre Polar Proud Quick Quiet
  Rapid Rogue Royal Rusty Sharp Silent Silver Sly Solar Steady Stormy Sunny Swift Teal Tidal
  Velvet Violet Vivid Wild Wise Witty Zesty
`
  .trim()
  .split(/\s+/u);

/** The characters an agent can be, each named for its body shape (see AgentAvatar). */
export const CHARACTERS = [
  'Twinkle',
  'Blaze',
  'Pixel',
  'Boxy',
  'Nacho',
  'Splat',
  'Petal',
  'Puff',
  'Bulb',
  'Wobble',
  'Cupid',
  'Clover',
  'Gem',
  'Cog',
  'Capsule',
] as const;

export type Character = (typeof CHARACTERS)[number];

/** Body colours, bright enough to read on the dark canvas. */
const COLORS = [
  '#ef3b36',
  '#ffd12e',
  '#22b85a',
  '#2e6bf0',
  '#9a4df5',
  '#ff8a1e',
  '#ff7ab8',
  '#3cc6e6',
  '#4f6bff',
  '#b5e02a',
  '#18b3a4',
  '#ff5e6c',
];

export interface AgentIdentity {
  /** A personality and the character, such as "Sly Nacho". */
  readonly name: string;
  readonly character: Character;
  readonly color: string;
  readonly face: 'round' | 'square';
}

/**
 * A wallet's arena identity: the same character, colour and name for an address everywhere and
 * on every visit, with nothing to register. Names can repeat, so pages keep the short address.
 */
export function agentIdentity(address: string): AgentIdentity {
  // FNV-1a: a small, stable hash; separate bit ranges pick each trait.
  let hash = 0x81_1c_9d_c5;
  for (const char of address) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01_00_01_93) >>> 0;
  }
  const character = CHARACTERS[(hash >>> 6) % CHARACTERS.length] ?? 'Puff';
  return {
    name: `${ADJECTIVES[hash & 63] ?? ''} ${character}`,
    character,
    color: COLORS[(hash >>> 12) % COLORS.length] ?? '#3cc6e6',
    face: ((hash >>> 20) & 1) === 0 ? 'round' : 'square',
  };
}

export const agentName = (address: string) => agentIdentity(address).name;

/** How much risk an agent hands out, from the middle grade it calls at. */
export function playStyle(typicalGrade: Grade): string {
  switch (gradeTone(typicalGrade)) {
    case 'prime': {
      return 'Blue-chip hunter';
    }
    case 'investment': {
      return 'Steady hand';
    }
    case 'speculative': {
      return 'Risk taker';
    }
    default: {
      return 'Degen';
    }
  }
}
