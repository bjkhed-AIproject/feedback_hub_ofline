import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  countDays,
  getUtcToday,
  isDay,
  lastDays,
  validateRange,
} from '../../components/analytics/dateRange';
import { readFilters, writeFilters } from '../../components/analytics/filters';
import { describeRatings, isIsolatedRating } from '../../components/analytics/trendSummary';
import type { TrendPoint } from '../../types';

const TODAY = '2026-12-12';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('UTC days', () => {
  it.each(['Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Kiritimati'])(
    'are the same in %s',
    (zone) => {
      vi.stubEnv('TZ', zone);
      expect(getUtcToday(Date.parse('2026-12-12T20:00:00Z'))).toBe(TODAY);
      expect(getUtcToday(Date.parse('2026-12-12T00:10:00Z'))).toBe(TODAY);
      expect(lastDays(30, TODAY)).toEqual({ from: '2026-11-13', to: TODAY });
      // Across the end of daylight saving time in the US.
      expect(countDays({ from: '2026-10-30', to: '2026-11-03' })).toBe(5);
    },
  );

  it('rejects days that do not exist', () => {
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('2026-2-3')).toBe(false);
    expect(isDay('2028-02-29')).toBe(true);
  });

  it('allows at most 366 days, ending today at the latest', () => {
    expect(validateRange({ from: '2025-12-12', to: TODAY }, TODAY)).toBeNull();
    expect(validateRange({ from: '2025-12-11', to: TODAY }, TODAY)?.to).toMatch(/366/);
    expect(validateRange({ from: TODAY, to: '2026-12-13' }, TODAY)?.to).toMatch(/today/);
    expect(validateRange({ from: '', to: TODAY }, TODAY)?.from).toBeDefined();
  });
});

describe('URL filters', () => {
  const read = (query: string) => readFilters(new URLSearchParams(query), TODAY);

  it('fall back to the last 30 days and all forms', () => {
    for (const query of ['', 'range=1', 'form=abc', 'form=0', 'form=99999999999', 'range=custom']) {
      expect(read(query)).toEqual({ formId: null, range: '30', dates: lastDays(30, TODAY) });
    }
  });

  it('round-trip', () => {
    const filters = read('form=8&range=custom&from=2026-01-01&to=2026-03-01');
    expect(filters).toEqual({
      formId: 8,
      range: 'custom',
      dates: { from: '2026-01-01', to: '2026-03-01' },
    });
    expect(writeFilters(filters).toString()).toBe(
      'form=8&range=custom&from=2026-01-01&to=2026-03-01',
    );
    expect(writeFilters(read('range=30')).toString()).toBe('');
  });
});

describe('ratings over time', () => {
  const point = (average_rating: number | null): TrendPoint => ({
    date: TODAY,
    responses: 1,
    average_rating,
    positive: 0,
    neutral: 0,
    negative: 0,
  });

  it('treat missing ratings as gaps, not zero', () => {
    const points = [point(null), point(3), point(null), point(5), point(4)];
    expect(describeRatings(points)).toBe(
      'Ratings on 3 of 5 days, from 3 to 5 out of 5. Days without ratings are gaps.',
    );
    expect(isIsolatedRating(points, 1)).toBe(true);
    expect(isIsolatedRating(points, 3)).toBe(false);
    expect(isIsolatedRating(points, 2)).toBe(false);
  });
});
