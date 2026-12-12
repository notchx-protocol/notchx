// @ts-check
/**
 * Fills the landing page with the latest run from the NotchX API: the top-rated tokens on the
 * hero card and the run's proof in the verification receipt. The page reads fine without it,
 * so any failure leaves the static copy in place. Text goes in through textContent only.
 */

/**
 * @typedef {{ signature: string, explorerUrl: string }} Commitment
 * @typedef {{ id: number, asOf: string, tokenCount: number, payloadSha256: string, commitment: Commitment | null }} Run
 * @typedef {{ symbol: string, name: string, grade: string, score: number }} Rating
 * @typedef {{ run: Run, ratings: Rating[] }} RatingsResponse
 */

const ROTATE_MS = 5000;
const SHOWN = 3;
const GRADES = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'CC', 'C', 'D'];

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { api = '', app = '' } = document.body.dataset;

/** @param {string} name */
function field(name) {
  return document.querySelector(`[data-field="${CSS.escape(name)}"]`);
}

/** @param {string} name @param {string} text */
function setText(name, text) {
  const element = field(name);
  if (element) element.textContent = text;
}

/** @param {string} name @param {string} href */
function setHref(name, href) {
  const element = field(name);
  if (element instanceof HTMLAnchorElement) element.href = href;
}

/** @param {string} iso */
function formatDate(iso) {
  return `${new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(iso))} UTC`;
}

/** @param {unknown} value @returns {value is RatingsResponse} */
function isRatingsResponse(value) {
  if (typeof value !== 'object' || value === null) return false;
  const { run, ratings } = /** @type {Partial<RatingsResponse>} */ (value);
  return (
    typeof run?.id === 'number' &&
    typeof run.asOf === 'string' &&
    typeof run.payloadSha256 === 'string' &&
    Array.isArray(ratings) &&
    ratings.every(
      (r) =>
        typeof r.symbol === 'string' && typeof r.grade === 'string' && typeof r.score === 'number',
    )
  );
}

/** @param {Rating} rating */
function showRating(rating) {
  const grade = field('grade');
  grade?.classList.remove('rcard__grade--scale');
  setText('grade', rating.grade);
  setText('symbol', rating.symbol);
  setText('score', `Score ${rating.score.toFixed(1)}`);
}

/** @param {Rating[]} top */
function startCarousel(top) {
  const group = document.querySelector('.dots');
  const dots = [...document.querySelectorAll('.dot')].slice(0, top.length);
  if (!group || top.length < 2) return;

  let index = 0;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;

  /** @param {number} next */
  const select = (next) => {
    index = next;
    const rating = top[index];
    if (rating) showRating(rating);
    for (const [position, dot] of dots.entries()) {
      dot.classList.toggle('is-active', position === index);
      dot.setAttribute('aria-pressed', String(position === index));
    }
  };

  for (const [position, dot] of dots.entries()) {
    dot.addEventListener('click', () => {
      clearInterval(timer);
      select(position);
    });
  }
  group.removeAttribute('hidden');
  if (!reducedMotion) timer = setInterval(() => select((index + 1) % top.length), ROTATE_MS);
}

/** @param {RatingsResponse} data */
function render({ run, ratings }) {
  // Best grade first: a capped token can out-score a better-graded one.
  const top = ratings
    .toSorted((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || b.score - a.score)
    .slice(0, SHOWN);
  const first = top[0];
  if (first) showRating(first);
  startCarousel(top);

  setText('run', `Top grades from run ${String(run.id)}, ${String(run.tokenCount)} tokens rated`);
  setText('receipt-status', run.commitment ? 'Latest run · committed on Solana' : 'Latest run');
  setText('receipt-run', String(run.id));
  setText('receipt-count', String(run.tokenCount));
  setText('receipt-date', formatDate(run.asOf));
  setText('receipt-sha', run.payloadSha256);
  setText('receipt-verify', `Verify run ${String(run.id)} in your browser`);
  setHref('receipt-verify', `${app}/runs/${String(run.id)}`);
  if (run.commitment) setHref('receipt-explorer', run.commitment.explorerUrl);
}

async function load() {
  const response = await fetch(`${api}/v1/ratings`, { headers: { accept: 'application/json' } });
  if (!response.ok) return;
  const data = /** @type {unknown} */ (await response.json());
  if (isRatingsResponse(data)) render(data);
}

if (reducedMotion) {
  for (const video of document.querySelectorAll('video')) video.pause();
}

try {
  await load();
} catch {
  // Offline or API down: the static copy stays.
}
