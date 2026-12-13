// @ts-check
/**
 * Fills the landing page with the latest run from the NotchX API: the hero figures and the run's
 * proof in the verification receipt. The page reads fine without it, so any failure leaves the
 * static copy in place. Text goes in through textContent only.
 */

/**
 * @typedef {{ signature: string, explorerUrl: string }} Commitment
 * @typedef {{ id: number, asOf: string, tokenCount: number, payloadSha256: string, commitment: Commitment | null }} Run
 * @typedef {{ grade: string }} Rating
 * @typedef {{ run: Run, ratings: Rating[] }} RatingsResponse
 */

const INVESTMENT_GRADES = new Set(['AAA', 'AA', 'A', 'BBB']);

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
    ratings.every((r) => typeof r.grade === 'string')
  );
}

/** @param {RatingsResponse} data */
function render({ run, ratings }) {
  const investment = ratings.filter((rating) => INVESTMENT_GRADES.has(rating.grade)).length;
  setText('stat-count', String(run.tokenCount));
  setText('stat-ig', `${String(investment)} of ${String(ratings.length)}`);
  setText('stat-run', `#${String(run.id)}`);

  setText('receipt-status', run.commitment ? 'Latest run · committed on Solana' : 'Latest run');
  setText('receipt-run', String(run.id));
  setText('receipt-count', String(run.tokenCount));
  setText('receipt-date', formatDate(run.asOf));
  setText('receipt-sha', run.payloadSha256);
  setHref('receipt-verify', `${app}/runs/${String(run.id)}`);
  if (run.commitment) setHref('receipt-explorer', run.commitment.explorerUrl);
}

async function load() {
  const response = await fetch(`${api}/v1/ratings`, { headers: { accept: 'application/json' } });
  if (!response.ok) return;
  const data = /** @type {unknown} */ (await response.json());
  if (isRatingsResponse(data)) render(data);
}

try {
  await load();
} catch {
  // Offline or API down: the static copy stays.
}
