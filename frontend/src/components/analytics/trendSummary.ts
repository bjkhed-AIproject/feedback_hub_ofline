import type { TrendPoint } from '../../types';
import { formatRating, pluralize } from './analyticsDisplay';
import { formatDay } from './dateRange';

const dayCount = (points: TrendPoint[]): string => pluralize(points.length, 'day', 'days');

/** What the responses chart shows, in words. */
export const describeResponses = (points: TrendPoint[]): string => {
  const total = points.reduce((sum, point) => sum + point.responses, 0);
  if (total === 0) return `No responses in ${dayCount(points)}.`;
  const busiest = points.reduce((best, point) => (point.responses > best.responses ? point : best));
  return `${pluralize(total, 'response', 'responses')} in ${dayCount(points)}. Busiest day: ${formatDay(busiest.date)}, with ${busiest.responses.toLocaleString()}.`;
};

/** What the rating chart shows, in words. */
export const describeRatings = (points: TrendPoint[]): string => {
  const ratings = points.flatMap(({ average_rating }) => average_rating ?? []);
  if (ratings.length === 0) return 'No ratings in this period.';
  const low = formatRating(Math.min(...ratings));
  const high = formatRating(Math.max(...ratings));
  const spread = low === high ? `always ${low}` : `from ${low} to ${high}`;
  return `Ratings on ${ratings.length} of ${dayCount(points)}, ${spread} out of 5. Days without ratings are gaps.`;
};

/** A day with a rating between days without one. A line cannot show it, so it needs a dot. */
export const isIsolatedRating = (points: TrendPoint[], index: number): boolean =>
  points[index]?.average_rating != null &&
  points[index - 1]?.average_rating == null &&
  points[index + 1]?.average_rating == null;
