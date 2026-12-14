/** The first word of an agent's arena name (apps/web/src/lib/agent-name.ts). */
export const AGENT_ADJECTIVES = `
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

/**
 * Whether a handle reads as an agent's arena name, such as "DaringGem", once `key` folds case,
 * underscores and look-alike characters: people's nicknames may not pass for an agent.
 */
export function isAgentName(nickname: string, key: (text: string) => string): boolean {
  const text = key(nickname);
  return AGENT_ADJECTIVES.some((adjective) =>
    CHARACTERS.some((character) => text === key(adjective + character)),
  );
}
