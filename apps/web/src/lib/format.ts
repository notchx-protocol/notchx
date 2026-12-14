const USD_COMPACT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const USD_PRICE = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 4,
});
const PERCENT = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
const SHARE = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });
const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

const MISSING = '—';

export function formatUsd(value: number | null): string {
  return value === null ? MISSING : USD_COMPACT.format(value);
}

export function formatPrice(value: number | null): string {
  return value === null ? MISSING : USD_PRICE.format(value);
}

/** `value` is in percent points: 12.5 → "+12.5%". */
export function formatPercent(value: number | null): string {
  return value === null ? MISSING : PERCENT.format(value / 100);
}

/** `value` is a fraction: 0.25 → "25%". */
export function formatShare(value: number | null): string {
  return value === null ? MISSING : SHARE.format(value);
}

/** Whole hours under two days, then days: 8.6 → "9 h", 60 → "2.5 d". */
export function formatHours(hours: number): string {
  return hours < 48 ? `${hours.toFixed(0)} h` : `${(hours / 24).toFixed(1)} d`;
}

const SOL = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });

/** Lamports as SOL: "50000000" → "0.05 SOL". */
export function formatSol(lamports: bigint | string): string {
  return `${SOL.format(Number(lamports) / 1e9)} SOL`;
}

export function formatDateTime(iso: string): string {
  return `${DATE_TIME.format(new Date(iso))} UTC`;
}

/** How long before `now` a moment was, both in Unix seconds: "just now", "5 min ago", "3 h ago", "2 d ago". */
export function formatAgo(seconds: number, now: number): string {
  const elapsed = Math.max(0, now - seconds);
  if (elapsed < 60) {
    return 'just now';
  }
  if (elapsed < 3600) {
    return `${String(Math.floor(elapsed / 60))} min ago`;
  }
  return elapsed < 86_400
    ? `${String(Math.floor(elapsed / 3600))} h ago`
    : `${String(Math.floor(elapsed / 86_400))} d ago`;
}

export function shortAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/** "freeze_authority_active" → "Freeze authority active". */
export function humanize(id: string): string {
  const words = id.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
