import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { getMailtoUrl, getRating } from '../../components/responses/responseDisplay';
import { SentimentBadge } from '../../components/responses/SentimentBadge';
import type { Sentiment } from '../../types';
import { renderWithProviders } from '../utils';
import { makeResponse } from './helpers';

const renderBadge = (sentiment: Partial<Sentiment>) =>
  renderWithProviders(
    <SentimentBadge
      data-testid="badge"
      sentiment={{ status: 'completed', label: null, score: null, ...sentiment }}
    />,
  );

it.each([
  [{ status: 'completed', label: 'positive', score: 0.824 }, 'Positive', '+0.82'],
  [{ status: 'completed', label: 'negative', score: -0.5 }, 'Negative', '-0.50'],
  [{ status: 'completed', label: 'neutral', score: -0.001 }, 'Neutral', '0.00'],
  [{ status: 'pending' }, 'Analyzing', null],
  [{ status: 'failed' }, 'Analysis failed', null],
  [{ status: 'skipped' }, 'No text to analyze', null],
] as const)('describes %o in words', async (sentiment, text, score) => {
  renderBadge(sentiment);
  const badge = await screen.findByTestId('badge');
  expect(within(badge).getByText(text)).toBeInTheDocument();
  expect(badge.querySelector('svg')).toHaveAttribute('aria-hidden');
  if (score === null) expect(badge.querySelector('[title]')).toBeNull();
  else expect(badge.querySelector('[title]')).toHaveTextContent(score);
});

it('explains the score to screen readers', async () => {
  renderBadge({ label: 'positive', score: 0.5 });
  expect(await screen.findByText('score +0.50 on a scale from -1 to 1')).toBeInTheDocument();
  expect(screen.getByTitle('Score from -1 (negative) to +1 (positive)')).toHaveTextContent('+0.50');
});

it('builds mailto links only for plain addresses', () => {
  expect(getMailtoUrl('ann@example.com')).toBe('mailto:ann@example.com');
  expect(getMailtoUrl('ann+x@exämple.com')).toBe('mailto:ann%2Bx@ex%C3%A4mple.com');
  for (const email of [
    'ann@example.com?cc=boss@example.com',
    'ann@example.com&body=hi',
    'a@b@c',
    'javascript:alert(1)//@x',
    'ann example@x.com',
    'ann@x.com\nBcc: y@z.com',
  ]) {
    expect(getMailtoUrl(email)).toBeNull();
  }
});

it('averages several ratings in one response', () => {
  const [rating] = makeResponse().answers;
  expect(getRating([])).toBeNull();
  expect(getRating(makeResponse().answers)).toBe(4);
  expect(getRating([rating!, { ...rating!, question_id: 2, rating_value: 1 }])).toBe(2.5);
});
