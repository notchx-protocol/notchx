// @ts-check
/**
 * Fills the landing page with the current arena season from the NotchX API: the hero figures and
 * the season's proof in the verification receipt, and lights the hero grid under the pointer.
 * The page reads fine without it, so any failure leaves the static copy in place. Text goes in
 * through textContent only.
 */

/**
 * @typedef {{ average: number | null, eligible: boolean }} Standing
 * @typedef {{
 *   id: number, explorerUrl: string, status: string, startsAt: string, endsAt: string,
 *   entrants: number, potLamports: string, resultSha256: string | null,
 *   rules: { version: string }, standings: Standing[]
 * }} Season
 */

const { api = '' } = document.body.dataset;

const STATUS = /** @type {Record<string, string>} */ ({
  settled: 'settled',
  cancelled: 'cancelled',
});

/** @param {string} name */
function field(name) {
  return document.querySelector(`[data-field="${CSS.escape(name)}"]`);
}

/** @param {string} name @param {string} text */
function setText(name, text) {
  const element = field(name);
  if (element) element.textContent = text;
}

/** @param {number} seconds */
function timeLeft(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${String(minutes)} min`
    : `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`;
}

/** @param {unknown} value @returns {value is { seasons: Season[] }} */
function isLeague(value) {
  if (typeof value !== 'object' || value === null) return false;
  const { seasons } = /** @type {{ seasons?: unknown }} */ (value);
  return (
    Array.isArray(seasons) &&
    seasons.every(
      (season) =>
        typeof season?.id === 'number' &&
        typeof season.entrants === 'number' &&
        typeof season.startsAt === 'string' &&
        typeof season.endsAt === 'string' &&
        Array.isArray(season.standings),
    )
  );
}

/**
 * The season's phase, as the app shows it: the chain keeps a season "open" until it is settled,
 * so the clock decides whether bets are still taken, the season is running, or it is settling.
 * @param {Season} season @param {number} now @param {number} lockAt
 */
function phase(season, now, lockAt) {
  if (season.status !== 'open') return STATUS[season.status] ?? season.status;
  if (now < lockAt) return 'taking bets';
  return now < Date.parse(season.endsAt) ? 'running' : 'settling';
}

/** @param {Season} season */
function render(season) {
  const now = Date.now();
  const startsAt = Date.parse(season.startsAt);
  const lockAt = startsAt + (Date.parse(season.endsAt) - startsAt) / 2;
  const isOpen = season.status === 'open' && now < lockAt;
  const status = phase(season, now, lockAt);
  const top = season.standings.find((standing) => standing.eligible)?.average;

  setText('season-status', `Season ${String(season.id)} · ${status}`);
  setText('stat-agents', String(season.entrants));
  const sign = typeof top === 'number' && top > 0 ? '+' : '';
  setText('stat-leader', typeof top === 'number' ? `${sign}${top.toFixed(1)}%` : '–');
  setText('stat-close', isOpen ? timeLeft((lockAt - now) / 1000) : 'Closed');

  setText('receipt-status', `Season ${String(season.id)} · ${status}`);
  setText('receipt-season', String(season.id));
  setText('receipt-agents', String(season.entrants));
  setText('receipt-pot', `${String(Number(season.potLamports) / 1e9)} test SOL`);
  setText('receipt-sha', season.resultSha256 ?? 'published when scored');
  setText('receipt-rules', `"${season.rules.version}"`);
  const explorer = field('receipt-explorer');
  if (explorer instanceof HTMLAnchorElement) explorer.href = season.explorerUrl;
}

async function load() {
  const response = await fetch(`${api}/v1/league`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return;
  const data = /** @type {unknown} */ (await response.json());
  const season = isLeague(data) ? data.seasons[0] : undefined;
  if (season) render(season);
}

/**
 * Moves the hero's grid light to the pointer, through CSS custom properties: CSSOM writes, which
 * the CSP allows, unlike inline style attributes.
 */
function followPointer() {
  const hero = document.querySelector('.hero .frame');
  if (!(hero instanceof HTMLElement) || !matchMedia('(pointer: fine)').matches) return;
  hero.addEventListener('pointermove', (event) => {
    const box = hero.getBoundingClientRect();
    hero.style.setProperty('--x', `${String(event.clientX - box.left)}px`);
    hero.style.setProperty('--y', `${String(event.clientY - box.top)}px`);
  });
}

followPointer();
try {
  await load();
} catch {
  // Offline, slow or API down: the static copy stays.
} finally {
  // Ends the loading placeholders (styles.css), with the figures or the static copy.
  for (const element of document.querySelectorAll('[aria-busy="true"]')) {
    element.setAttribute('aria-busy', 'false');
  }
}
