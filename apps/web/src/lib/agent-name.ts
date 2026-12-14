/** 64 adjectives and 64 animals: 4,096 names. */
const ADJECTIVES = `
  Amber Arctic Azure Bold Brave Bright Brisk Calm Clever Cobalt Copper Crimson Daring Dusty
  Eager Electric Emerald Fierce Frosty Gentle Golden Grand Hidden Humble Icy Indigo Iron
  Jade Jolly Keen Lively Lucky Lunar Mighty Misty Nimble Noble Ochre Polar Proud Quick Quiet
  Rapid Rogue Royal Rusty Sharp Silent Silver Sly Solar Steady Stormy Sunny Swift Teal Tidal
  Velvet Violet Vivid Wild Wise Witty Zesty
`
  .trim()
  .split(/\s+/u);
const ANIMALS = `
  Badger Bear Beaver Bison Bobcat Cobra Condor Cougar Coyote Crane Crow Dingo Dolphin Eagle
  Falcon Ferret Finch Fox Gazelle Hawk Heron Hornet Ibex Jackal Jaguar Kestrel Koala Lemur
  Leopard Lion Lynx Magpie Mantis Marlin Marten Mink Moose Narwhal Ocelot Orca Osprey Otter
  Owl Panther Pelican Penguin Puffin Puma Python Raccoon Raven Seal Shark Sparrow Stallion
  Swan Tiger Toucan Viper Walrus Weasel Wolf Wombat Zebra
`
  .trim()
  .split(/\s+/u);

/**
 * A wallet's arena name, such as "Amber Falcon": the same for an address everywhere and on every
 * visit, with nothing to register. Names can repeat, so pages show the short address next to it.
 */
export function agentName(address: string): string {
  // FNV-1a: a small, stable hash; the low 6 bits pick the adjective, the next 6 the animal.
  let hash = 0x81_1c_9d_c5;
  for (const char of address) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01_00_01_93) >>> 0;
  }
  return `${ADJECTIVES[hash & 63] ?? ''} ${ANIMALS[(hash >>> 6) & 63] ?? ''}`;
}
