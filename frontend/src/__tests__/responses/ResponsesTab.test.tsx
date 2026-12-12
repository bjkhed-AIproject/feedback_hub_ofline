import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { POLL_INTERVAL_MS, POLL_LIMIT_MS } from '../../hooks/useResponses';
import type { Response, Sentiment } from '../../types';
import { server } from '../mocks/server';
import {
  lastRequest,
  makeQRCode,
  makeResponse,
  openTab,
  responseUrl,
  RESPONSES_URL,
  serveResponses,
} from './helpers';

vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  vi.useRealTimers();
});

const many = (count: number): Response[] =>
  Array.from({ length: count }, (_, index) =>
    makeResponse({ id: index + 1, submitted_at: `2026-03-${String(28 - index).padStart(2, '0')}T12:00:00Z` }),
  );

// Requests can reach the mock server out of order, so look for one rather than the last.
const sent = (state: { requests: URLSearchParams[] }) =>
  state.requests.map((params) => Object.fromEntries(params));

const cards = () => screen.getAllByRole('article');

// ---------- Content ----------

it('shows each response with its answers, contact details, QR code and sentiment', async () => {
  serveResponses([
    makeResponse({
      customer_name: 'Ann',
      customer_email: 'ann@example.com',
      qr_code_label: 'Table 4',
    }),
  ]);
  openTab();
  const card = await screen.findByRole('article');
  const view = within(card);
  expect(view.getByText('How was the food?')).toBeInTheDocument();
  expect(view.getByText('4 out of 5')).toBeInTheDocument();
  expect(view.getByRole('img', { name: 'Rating 4 out of 5' })).toBeInTheDocument();
  expect(view.getByText('Lovely soup')).toBeInTheDocument();
  expect(view.getByText('Ann')).toBeInTheDocument();
  expect(view.getByRole('link', { name: 'ann@example.com' })).toHaveAttribute(
    'href',
    'mailto:ann@example.com',
  );
  expect(view.getByText('Table 4')).toBeInTheDocument();
  expect(view.getByText('Positive')).toBeInTheDocument();
  expect(card.querySelector('time')).toHaveAttribute('datetime', '2026-03-04T12:30:00Z');
  expect(screen.getByRole('heading', { name: '1 response' })).toBeInTheDocument();
});

it('shows customer text as plain text, and no link for a crafted email', async () => {
  const html = '<img src=x onerror="alert(1)">';
  serveResponses([
    makeResponse({
      customer_name: html,
      customer_email: 'ann@example.com?bcc=all@example.com',
      answers: [{ ...makeResponse().answers[1]!, text_value: `${html}\nSecond line` }],
    }),
  ]);
  openTab();
  const card = await screen.findByRole('article');
  expect(card.querySelector('img')).toBeNull();
  expect(within(card).getByText(html)).toBeInTheDocument();
  expect(within(card).getByText(/Second line/).textContent).toBe(`${html}\nSecond line`);
  expect(within(card).queryByRole('link')).not.toBeInTheDocument();
  expect(within(card).getByText('ann@example.com?bcc=all@example.com')).toBeInTheDocument();
});

// ---------- Empty states ----------

it('leads to the QR codes when there are no responses yet', async () => {
  serveResponses([]);
  openTab();
  expect(await screen.findByText('No responses yet')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Go to QR codes' })).toHaveAttribute(
    'href',
    '/forms/7?tab=qr-codes',
  );
  expect(screen.queryByRole('group', { name: 'Filter responses' })).not.toBeInTheDocument();
});

it('offers to clear the filters when nothing matches', async () => {
  const state = serveResponses([makeResponse()]);
  server.use(
    http.get(RESPONSES_URL, ({ request }) => {
      const params = new URL(request.url).searchParams;
      state.requests.push(params);
      const items = params.get('sentiment') ? [] : state.items;
      return HttpResponse.json({ items, total: items.length, page: 1, per_page: 10 });
    }),
  );
  openTab();
  await screen.findByRole('article');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sentiment' }), 'negative');
  expect(await screen.findByText('No matching responses')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '0 responses match' })).toBeInTheDocument();
  await userEvent.click(screen.getAllByRole('button', { name: /Clear all filters/ }).at(-1)!);
  expect(await screen.findByRole('article')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Sentiment' })).toHaveValue('');
  expect(screen.getByRole('heading', { name: '1 response' })).toHaveFocus();
});

// ---------- Filters and pages ----------

it('sends every filter and starts again from page 1', async () => {
  const state = serveResponses(many(25), [makeQRCode(), makeQRCode({ id: 4, label: 'Window' })]);
  openTab();
  await screen.findAllByRole('article');
  expect(lastRequest(state)).toEqual({ page: '1', per_page: '10' });

  await userEvent.click(screen.getByRole('button', { name: 'Page 2' }));
  await waitFor(() => expect(lastRequest(state).page).toBe('2'));

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sentiment' }), 'positive');
  await waitFor(() => expect(lastRequest(state)).toEqual({ page: '1', per_page: '10', sentiment: 'positive' }));

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Rating' }), '5');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'QR code' }), 'Window');
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-01' } });
  expect(screen.getByLabelText('From')).toHaveValue('2026-03-01');
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-03-31' } });
  expect(screen.getByLabelText('To')).toHaveValue('2026-03-31');
  await waitFor(() =>
    expect(sent(state)).toContainEqual({
      page: '1',
      per_page: '10',
      sentiment: 'positive',
      rating: '5',
      qr_code_id: '4',
      date_from: '2026-03-01',
      date_to: '2026-03-31',
    }),
  );

  state.requests.length = 0;
  await userEvent.click(screen.getByRole('button', { name: /Clear all filters/ }));
  await waitFor(() => expect(sent(state)).toContainEqual({ page: '1', per_page: '10' }));
});

it('does not ask for a date range that ends before it starts', async () => {
  const state = serveResponses([makeResponse()]);
  openTab();
  await screen.findByRole('article');
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-10' } });
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-03-01' } });
  expect(await screen.findByText('The start must not be after the end.')).toBeInTheDocument();
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  expect(state.requests.some((params) => params.get('date_to') === '2026-03-01')).toBe(false);
});

it('steps back a page when the last response of the last page is deleted', async () => {
  const state = serveResponses(many(11));
  openTab();
  await screen.findAllByRole('article');
  await userEvent.click(screen.getByRole('button', { name: 'Page 2' }));
  await waitFor(() => expect(cards()).toHaveLength(1));

  await userEvent.click(within(cards()[0]!).getByRole('button', { name: /Delete response/ }));
  const dialog = await screen.findByRole('alertdialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete response' }));

  await waitFor(() => expect(lastRequest(state).page).toBe('1'));
  await waitFor(() => expect(cards()).toHaveLength(10));
  expect(screen.getByRole('heading', { name: '10 responses' })).toBeInTheDocument();
  expect(await screen.findByText('Response deleted')).toBeInTheDocument();
});

it('asks before deleting, and keeps the response when cancelled', async () => {
  let deletes = 0;
  serveResponses([makeResponse()]);
  server.use(
    http.delete(responseUrl(1), () => {
      deletes += 1;
      return HttpResponse.json({ detail: 'Internal server error', code: 'INTERNAL_ERROR' }, { status: 500 });
    }),
  );
  openTab();
  const card = await screen.findByRole('article');
  await userEvent.click(within(card).getByRole('button', { name: /Delete response/ }));
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() =>
    expect(screen.getByRole('alertdialog', { hidden: true })).toHaveAttribute('data-state', 'closed'),
  );
  expect(deletes).toBe(0);
  expect(card).toBeInTheDocument();

  await userEvent.click(within(card).getByRole('button', { name: /Delete response/ }));
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete response' }));
  expect(await screen.findByText('Could not delete the response')).toBeInTheDocument();
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  expect(deletes).toBe(1);
});

// ---------- Sentiment ----------

const failed: Sentiment = { status: 'failed', label: null, score: null, analyzed_at: null };
const pending: Sentiment = { status: 'pending', label: null, score: null, analyzed_at: null };

it('retries a failed analysis', async () => {
  const state = serveResponses([makeResponse({ sentiment: failed })]);
  server.use(
    http.post(`${responseUrl(1)}/sentiment/analyze`, () => {
      state.items = [makeResponse({ sentiment: pending, submitted_at: new Date().toISOString() })];
      return HttpResponse.json(pending, { status: 202 });
    }),
  );
  openTab();
  expect(await screen.findByText('Analysis failed')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Retry analysis' }));
  expect(await screen.findByText('Analyzing')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Retry analysis' })).not.toBeInTheDocument();
});

it.each([
  [409, 'NO_TEXT_TO_ANALYZE', 'Nothing to analyze'],
  [429, 'RATE_LIMITED', 'Too many analyses at once'],
])('explains a %s when retrying', async (status, code, message) => {
  serveResponses([makeResponse({ sentiment: failed })]);
  server.use(
    http.post(`${responseUrl(1)}/sentiment/analyze`, () =>
      HttpResponse.json({ detail: 'No', code }, { status }),
    ),
  );
  openTab();
  await userEvent.click(await screen.findByRole('button', { name: 'Retry analysis' }));
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retry analysis' })).toBeEnabled();
});

it('offers a retry for an analysis pending for a long time, but not for a new one', async () => {
  serveResponses([
    makeResponse({ id: 1, sentiment: pending, submitted_at: new Date(Date.now() - 10 * 60_000).toISOString() }),
    makeResponse({ id: 2, sentiment: pending, submitted_at: new Date().toISOString() }),
  ]);
  openTab();
  await waitFor(() => expect(screen.getAllByText('Analyzing')).toHaveLength(2));
  const [old, recent] = cards();
  expect(await within(old!).findByRole('button', { name: 'Retry analysis' })).toBeInTheDocument();
  expect(within(recent!).queryByRole('button', { name: 'Retry analysis' })).not.toBeInTheDocument();
});

it('polls while an analysis is pending, and stops when it is done', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
  const state = serveResponses([makeResponse({ sentiment: pending, submitted_at: new Date().toISOString() })]);
  openTab();
  await screen.findByText('Analyzing');
  expect(state.requests).toHaveLength(1);

  await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
  await waitFor(() => expect(state.requests).toHaveLength(2));

  state.items = [makeResponse()];
  await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));
  expect(await within(screen.getByRole('article')).findByText('Positive')).toBeInTheDocument();
  const count = state.requests.length;
  await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 4));
  expect(state.requests).toHaveLength(count);
});

it('gives up polling after a few minutes', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
  const state = serveResponses([makeResponse({ sentiment: pending, submitted_at: new Date().toISOString() })]);
  openTab();
  await screen.findByText('Analyzing');
  await act(() => vi.advanceTimersByTimeAsync(POLL_LIMIT_MS + POLL_INTERVAL_MS));
  const count = state.requests.length;
  expect(count).toBeGreaterThan(2);
  expect(count).toBeLessThanOrEqual(POLL_LIMIT_MS / POLL_INTERVAL_MS + 2);
  await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 5));
  expect(state.requests).toHaveLength(count);
  // By then the owner can start it again.
  expect(screen.getByRole('button', { name: 'Retry analysis' })).toBeInTheDocument();
});
