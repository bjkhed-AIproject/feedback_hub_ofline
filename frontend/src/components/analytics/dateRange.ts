/**
 * Days are 'YYYY-MM-DD' strings in UTC, like in the API. Never build them from local date
 * parts: in India (UTC+5:30) the local day is already the next one for part of every day.
 */

const DAY_MS = 86_400_000;
export const MAX_RANGE_DAYS = 366;
/** Limit of the API. */
export const EARLIEST_DAY = '2000-01-01';

export interface DateRange {
  from: string;
  to: string;
}

export type RangeErrors = Partial<Record<keyof DateRange, string>>;

const toDay = (time: number): string => new Date(time).toISOString().slice(0, 10);

const toTime = (day: string): number => Date.parse(`${day}T00:00:00Z`);

export const getUtcToday = (now: number = Date.now()): string => toDay(now);

/** Rejects other formats and days that do not exist, such as 2026-02-30. */
export const isDay = (value: string | null): value is string => {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = toTime(value);
  return !Number.isNaN(time) && toDay(time) === value;
};

/** The last `days` days, with today as the last one. */
export const lastDays = (days: number, today: string): DateRange => ({
  from: toDay(toTime(today) - (days - 1) * DAY_MS),
  to: today,
});

/** Both ends included. */
export const countDays = ({ from, to }: DateRange): number =>
  Math.round((toTime(to) - toTime(from)) / DAY_MS) + 1;

/** The UTC day of a timestamp or day, such as "Dec 12, 2026". */
export const formatDay = (value: string): string =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

/** Without the year, for chart axes. */
export const formatShortDay = (day: string): string =>
  new Date(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Messages by field, or null if the range can be used. */
export const validateRange = ({ from, to }: DateRange, today: string): RangeErrors | null => {
  const errors: RangeErrors = {};
  if (!isDay(from)) errors.from = 'Enter a valid start date.';
  else if (from < EARLIEST_DAY) errors.from = 'Choose a date from 2000 or later.';
  if (!isDay(to)) errors.to = 'Enter a valid end date.';
  else if (to > today) errors.to = `The last possible day is today, ${formatDay(today)} (UTC).`;
  if (errors.from || errors.to) return errors;

  if (from > to) return { to: 'The end date must not be before the start date.' };
  if (countDays({ from, to }) > MAX_RANGE_DAYS) {
    return { to: `Choose at most ${MAX_RANGE_DAYS} days.` };
  }
  return null;
};
