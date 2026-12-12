import type { SentimentCounts } from '../../types';

export const EMPTY_VALUE = '–';

export const formatNumber = (value: number): string => value.toLocaleString();

export const formatRating = (value: number): string =>
  value.toLocaleString(undefined, { maximumFractionDigits: 2 });

export const pluralize = (count: number, one: string, many: string): string =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/** Whole percent. Never rounds to 0% or 100% unless that is exact. */
export const formatShare = (fraction: number): string => {
  const percent = Math.round(fraction * 100);
  if (percent === 0 && fraction > 0) return '<1%';
  if (percent === 100 && fraction < 1) return '>99%';
  return `${percent}%`;
};

export const countAnalyzed = ({ positive, neutral, negative }: SentimentCounts): number =>
  positive + neutral + negative;
