import { formatPercent, formatUsd } from '@/lib/format';
import type { MetricValue } from '@notchx/grading';

export const FACTOR_LABELS: Readonly<Record<string, string>> = {
  liquidity: 'Liquidity',
  activity: 'Trading activity',
  stability: 'Price stability',
  holders: 'Holder distribution',
  controls: 'Token controls',
  age: 'Market age',
};

const METRIC_LABELS: Readonly<Record<string, string>> = {
  reserveUsd: 'Pooled liquidity',
  poolCount: 'Pools',
  traders24h: 'Traders (24h)',
  volumeUsd24h: 'Volume (24h)',
  turnover: 'Volume / liquidity',
  days: 'Daily closes',
  dailyVolatility: 'Daily volatility',
  maxDrawdown: 'Max drawdown',
  top10HolderPercent: 'Top 10 holders',
  holderCount: 'Holders',
  mintAuthority: 'Mint authority',
  freezeAuthority: 'Freeze authority',
  honeypot: 'Honeypot',
  developerHoldingPercent: 'Developer holding',
  ageDays: 'Oldest pool',
};

const INTEGER = new Intl.NumberFormat('en-US');

export function metricLabel(key: string): string {
  return METRIC_LABELS[key] ?? key;
}

/** Formats a factor's raw input by what it measures. */
export function formatMetric(key: string, value: MetricValue): string {
  if (value === null) {
    return 'unknown';
  }
  if (typeof value === 'string') {
    return value;
  }
  switch (key) {
    case 'reserveUsd':
    case 'volumeUsd24h': {
      return formatUsd(value);
    }
    case 'dailyVolatility':
    case 'maxDrawdown': {
      return formatPercent(value * 100).replace('+', '');
    }
    case 'top10HolderPercent':
    case 'developerHoldingPercent': {
      return formatPercent(value).replace('+', '');
    }
    case 'turnover': {
      return `${value.toFixed(2)}×`;
    }
    case 'ageDays': {
      return `${INTEGER.format(Math.round(value))} days`;
    }
    default: {
      return INTEGER.format(value);
    }
  }
}
