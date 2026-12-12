import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDay } from '../../components/analytics/dateRange';
import { server } from '../mocks/server';
import {
  currentUrl,
  last,
  makeFormItem,
  makePage,
  makePoint,
  makeSummary,
  openDashboard,
  serveDashboard,
  URLS,
} from './helpers';

vi.setConfig({ testTimeout: 30_000 });

// 20:00 UTC on Dec 12 is already 01:30 on Dec 13 in India.
const NOW = Date.parse('2026-12-12T20:00:00Z');

// Only the dashboard's clock is set. Mocking Date for the whole page breaks Chakra's radio
// buttons, which compare event times with it.
vi.mock('../../components/analytics/dateRange', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../components/analytics/dateRange')>();
  return { ...actual, getUtcToday: () => actual.getUtcToday(NOW) };
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const region = (name: string) => screen.findByRole('region', { name });

/** Clicks the visible label, as a user does. The hidden radio input ignores direct clicks. */
const chooseRange = (name: string) =>
  userEvent.click(within(screen.getByRole('radiogroup', { name: 'Date range' })).getByText(name));

/** Dates appear in the browser's language, so expected texts are built the same way. */
const range = (from: string, to: string) => `${formatDay(from)} – ${formatDay(to)} (UTC days)`;

describe('totals and charts', () => {
  it('shows totals, with the positive share out of analyzed reviews only', async () => {
    serveDashboard();
    openDashboard();
    const figures = await screen.findByRole('list', { name: 'Key figures' });
    expect(within(figures).getByText('15')).toBeInTheDocument();
    expect(within(figures).getByText('4.25')).toBeInTheDocument();
    expect(within(figures).getByText(/out of 5/)).toBeInTheDocument();
    // 6 positive of 10 analyzed, not of 15 responses.
    expect(within(figures).getByText('60%')).toBeInTheDocument();
    expect(within(figures).getByText('6 of 10 analyzed reviews')).toBeInTheDocument();
    expect(within(figures).getByText('3 reviews are still being analyzed')).toBeInTheDocument();
  });

  it('shows the sentiment split in words and numbers', async () => {
    serveDashboard();
    openDashboard();
    const split = within(await region('Sentiment')).getByRole('list', { name: 'Sentiment split' });
    const rows = within(split).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Positive60% (6)',
      'Neutral20% (2)',
      'Negative20% (2)',
    ]);
  });

  it('describes both trend charts in text, and leaves days without ratings empty', async () => {
    serveDashboard();
    openDashboard();
    const trends = await region('Trends');
    expect(
      await within(trends).findByText(`15 responses in 3 days. Busiest day: ${formatDay('2026-12-12')}, with 10.`),
    ).toBeInTheDocument();
    expect(
      within(trends).getByText(/Ratings on 2 of 3 days, from 4 to 4.5 out of 5/),
    ).toBeInTheDocument();

    await userEvent.click(within(trends).getByRole('button', { name: 'Show as table' }));
    const table = within(trends).getByRole('region', { name: 'Numbers per day' });
    const row = within(table).getByRole('row', { name: new RegExp(formatDay('2026-12-11')) });
    const cells = within(row).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('0');
    expect(cells[2]).toHaveTextContent('–');
  });

  it('labels the QR table as all time and shows conversion rates', async () => {
    serveDashboard();
    openDashboard();
    const qr = await region('QR codes');
    expect(within(qr).getByText('All time')).toBeInTheDocument();
    const [, first, second] = within(qr).getAllByRole('row');
    expect(first).toHaveTextContent(/Table 4.*40.*10.*25%/);
    expect(second).toHaveTextContent(/Door.*0.*0.*–/);
  });
});

describe('empty states', () => {
  it('leads new users without forms to the form builder', async () => {
    serveDashboard({ forms: [], summary: makeSummary({ total_responses: 0 }) });
    openDashboard();
    expect(await screen.findByRole('link', { name: 'Create your first form' })).toHaveAttribute(
      'href',
      '/forms/new',
    );
    expect(screen.queryByRole('region', { name: 'Trends' })).not.toBeInTheDocument();
  });

  it('suggests a longer period when there are no responses in this one', async () => {
    const requests = serveDashboard({
      summary: makeSummary({
        total_responses: 0,
        average_rating: null,
        sentiment: { positive: 0, neutral: 0, negative: 0 },
        pending_sentiment: 0,
      }),
    });
    openDashboard();
    expect(await screen.findByText('No responses in this period')).toBeInTheDocument();
    expect(screen.getByText('No analyzed reviews yet')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show the last 90 days' }));
    await waitFor(() => expect(last(requests.summary).get('date_from')).toBe('2026-09-14'));
    expect(currentUrl()).toBe('/dashboard?range=90');
  });

  it('explains a form that does not exist', async () => {
    serveDashboard({ summary: 404, trends: 404, responses: 404, qrCodes: 404 });
    openDashboard('/dashboard?form=99');
    expect(await screen.findByText('This form does not exist')).toBeInTheDocument();
    serveDashboard();
    await userEvent.click(screen.getByRole('button', { name: 'Show all forms' }));
    expect(await screen.findByRole('list', { name: 'Key figures' })).toBeInTheDocument();
    expect(currentUrl()).toBe('/dashboard');
  });
});

describe('filters', () => {
  it('asks for the last 30 UTC days by default and never sends empty parameters', async () => {
    const requests = serveDashboard();
    openDashboard();
    await screen.findByRole('list', { name: 'Key figures' });
    const params = last(requests.summary);
    expect(params.toString()).toBe('date_from=2026-11-13&date_to=2026-12-12');
    expect(last(requests.trends).toString()).toBe(params.toString());
    expect(screen.getByText(range('2026-11-13', '2026-12-12'))).toBeInTheDocument();
  });

  it('uses UTC days in a time zone that is already on the next day', async () => {
    // Node reads TZ again whenever it changes.
    vi.stubEnv('TZ', 'Asia/Kolkata');
    expect(new Date(NOW).getDate()).toBe(13);
    const requests = serveDashboard();
    openDashboard('/dashboard?range=7');
    await screen.findByRole('list', { name: 'Key figures' });
    expect(last(requests.summary).get('date_from')).toBe('2026-12-06');
    expect(last(requests.summary).get('date_to')).toBe('2026-12-12');
    expect(screen.getByText(range('2026-12-06', '2026-12-12'))).toBeInTheDocument();
    // A day from the API is shown as that day, not the next.
    expect(
      await screen.findByText(new RegExp(`Busiest day: ${formatDay('2026-12-12')},`)),
    ).toBeInTheDocument();
  });

  it('ignores nonsense in the URL', async () => {
    const requests = serveDashboard();
    openDashboard('/dashboard?form=-3&range=forever&from=2026-02-30&to=yesterday');
    await screen.findByRole('list', { name: 'Key figures' });
    expect(last(requests.summary).toString()).toBe('date_from=2026-11-13&date_to=2026-12-12');
    expect(screen.getByRole('radio', { name: '30 days' })).toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Form' })).toHaveValue('');
  });

  it('falls back to the default for a custom range that is too long', async () => {
    const requests = serveDashboard();
    openDashboard('/dashboard?range=custom&from=2024-01-01&to=2026-12-01');
    await screen.findByRole('list', { name: 'Key figures' });
    expect(last(requests.summary).get('date_from')).toBe('2026-11-13');
  });

  it('keeps the preset and form in the URL', async () => {
    const requests = serveDashboard();
    openDashboard();
    await screen.findByRole('option', { name: 'Hotel stay' });
    await chooseRange('7 days');
    await waitFor(() => expect(currentUrl()).toBe('/dashboard?range=7'));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Form' }), 'Hotel stay');
    await waitFor(() => expect(currentUrl()).toBe('/dashboard?form=8&range=7'));
    await waitFor(() =>
      expect(last(requests.summary).toString()).toBe(
        'form_id=8&date_from=2026-12-06&date_to=2026-12-12',
      ),
    );
    // QR stats are all time, so they get no dates.
    expect(last(requests.qrCodes).toString()).toBe('form_id=8');
  });

  it('validates a custom range before using it', async () => {
    const requests = serveDashboard();
    openDashboard();
    await screen.findByRole('list', { name: 'Key figures' });
    await chooseRange('Custom');
    const from = await screen.findByLabelText('From (UTC)');
    const to = screen.getByLabelText('To (UTC)');
    const apply = screen.getByRole('button', { name: 'Apply' });

    await userEvent.clear(from);
    await userEvent.type(from, '2026-12-10');
    await userEvent.clear(to);
    await userEvent.type(to, '2026-12-01');
    await userEvent.click(apply);
    expect(
      await screen.findByText('The end date must not be before the start date.'),
    ).toBeInTheDocument();

    await userEvent.clear(from);
    await userEvent.type(from, '2025-01-01');
    await userEvent.click(apply);
    expect(await screen.findByText('Choose at most 366 days.')).toBeInTheDocument();

    await userEvent.clear(to);
    await userEvent.type(to, '2026-12-13');
    await userEvent.click(apply);
    expect(await screen.findByText(/The last possible day is today/)).toBeInTheDocument();

    await userEvent.clear(from);
    await userEvent.type(from, '2026-01-01');
    await userEvent.clear(to);
    await userEvent.type(to, '2026-06-30');
    await userEvent.click(apply);
    await waitFor(() =>
      expect(currentUrl()).toBe('/dashboard?range=custom&from=2026-01-01&to=2026-06-30'),
    );
    await waitFor(() =>
      expect(last(requests.summary).toString()).toBe('date_from=2026-01-01&date_to=2026-06-30'),
    );
  });

  it('loads every page of forms and says when not all fit', async () => {
    const forms = Array.from({ length: 150 }, (_, index) =>
      makeFormItem({ id: index + 1, title: `Form ${index + 1}` }),
    );
    const requests = serveDashboard({ forms });
    openDashboard();
    expect(await screen.findByRole('option', { name: 'Form 150' })).toBeInTheDocument();
    expect(requests.forms.map((params) => params.get('page'))).toEqual(['1', '2']);
    expect(screen.queryByText(/Lists your newest/)).not.toBeInTheDocument();
  });

  it('says how many forms are listed when there are more than 1,000', async () => {
    serveDashboard();
    // Added last, so it answers before the default list.
    server.use(
      http.get(URLS.forms, ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        const items = Array.from({ length: 100 }, (_, index) =>
          makeFormItem({ id: page * 1000 + index, title: `Form ${page}-${index}` }),
        );
        return HttpResponse.json(makePage(items, { total: 1200, page, per_page: 100 }));
      }),
    );
    openDashboard();
    expect(await screen.findByText(/Lists your newest 1,000 of 1,200 forms/)).toBeInTheDocument();
  });
});

describe('recent reviews', () => {
  it('are hidden when all forms are shown', async () => {
    const requests = serveDashboard();
    openDashboard();
    await region('Trends');
    expect(screen.queryByRole('region', { name: 'Recent reviews' })).not.toBeInTheDocument();
    expect(requests.responses).toHaveLength(0);
  });

  it('show the latest five of the selected form', async () => {
    serveDashboard();
    openDashboard('/dashboard?form=7');
    const reviews = await region('Recent reviews');
    expect(await within(reviews).findByText('The soup was great.')).toBeInTheDocument();
    expect(within(reviews).getByText('5/5')).toBeInTheDocument();
    expect(within(reviews).getByText('Positive')).toBeInTheDocument();
    expect(within(reviews).getByRole('link', { name: /Go to responses/ })).toHaveAttribute(
      'href',
      '/forms/7?tab=responses',
    );
  });

  it('ask the responses API for one page of five in the period', async () => {
    const requests = serveDashboard();
    openDashboard('/dashboard?form=7&range=7');
    await region('Recent reviews');
    await waitFor(() => expect(requests.responses).toHaveLength(1));
    expect(last(requests.responses).toString()).toBe(
      'per_page=5&date_from=2026-12-06&date_to=2026-12-12',
    );
  });
});

describe('loading and errors', () => {
  it('fails one section at a time and retries it', async () => {
    serveDashboard({ trends: 500 });
    openDashboard();
    const trends = await region('Trends');
    expect(await within(trends).findByText('Could not load the trends')).toBeInTheDocument();
    // The other sections still work.
    expect(screen.getByRole('list', { name: 'Key figures' })).toBeInTheDocument();
    expect(within(await region('QR codes')).getByText('Table 4')).toBeInTheDocument();

    serveDashboard();
    await userEvent.click(within(trends).getByRole('button', { name: 'Try again' }));
    expect(await within(trends).findByText(/15 responses in 3 days/)).toBeInTheDocument();
  });

  it('keeps old numbers on screen while new ones load', async () => {
    serveDashboard();
    openDashboard();
    const figures = await screen.findByRole('list', { name: 'Key figures' });
    expect(within(figures).getByText('15')).toBeInTheDocument();

    serveDashboard();
    server.use(
      http.get(URLS.summary, async () => {
        await delay(300);
        return HttpResponse.json(makeSummary({ total_responses: 99 }));
      }),
    );
    await chooseRange('7 days');
    await waitFor(() => expect(figures.closest('[aria-busy="true"]')).not.toBeNull());
    expect(within(figures).getByText('15')).toBeInTheDocument();
    expect(await screen.findByText('99')).toBeInTheDocument();
  });

  it('offers a retry when the forms cannot be loaded', async () => {
    serveDashboard({ forms: 500 });
    openDashboard();
    expect(await screen.findByText('Could not load your forms.')).toBeInTheDocument();
    serveDashboard();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('option', { name: 'Hotel stay' })).toBeInTheDocument();
  });

  it('shows a single chart point and an empty rating chart', async () => {
    serveDashboard({ trends: [makePoint('2026-12-12', { responses: 2 })] });
    openDashboard();
    expect(await screen.findByText('No ratings in this period.')).toBeInTheDocument();
  });
});
