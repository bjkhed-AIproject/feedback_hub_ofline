import type { Answer, SentimentLabel } from '../../types';

export const SENTIMENT_LABELS: Record<SentimentLabel, string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
};

export const formatDateTime = (value: string): string =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** 0.824 becomes "+0.82". */
export const formatScore = (score: number): string => {
  const text = score.toFixed(2);
  if (Number(text) === 0) return '0.00';
  return score > 0 ? `+${text}` : text;
};

/** The average of all ratings in one response, or null if there are none. */
export const getRating = (answers: Answer[]): number | null => {
  const ratings = answers.flatMap(({ rating_value }) => rating_value ?? []);
  if (ratings.length === 0) return null;
  const average = ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
  return Math.round(average * 10) / 10;
};

const PLAIN_EMAIL = /^([^\s@?&=,;:<>()"\\%]+)@([^\s@?&=,;:<>()"\\%/#]+)$/;

/**
 * A `mailto:` link for an address that a stranger typed, or null if it is not a plain one.
 * Characters such as `?` and `&` could add recipients or text to the owner's email.
 */
export const getMailtoUrl = (email: string): string | null => {
  const [, local, domain] = PLAIN_EMAIL.exec(email) ?? [];
  if (!local || !domain) return null;
  try {
    return `mailto:${encodeURIComponent(local)}@${encodeURIComponent(domain)}`;
  } catch {
    // Broken Unicode.
    return null;
  }
};
