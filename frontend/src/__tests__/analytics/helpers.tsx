import { screen } from '@testing-library/react';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { useLocation } from 'react-router-dom';
import DashboardPage from '../../pages/DashboardPage';
import { API_BASE_URL } from '../../services/api';
import type {
  FormListItem,
  Page,
  QRStats,
  Response,
  Summary,
  TrendPoint,
} from '../../types';
import { server } from '../mocks/server';
import { renderWithProviders } from '../utils';

export const URLS = {
  forms: `${API_BASE_URL}/forms`,
  summary: `${API_BASE_URL}/analytics/summary`,
  trends: `${API_BASE_URL}/analytics/trends`,
  qrCodes: `${API_BASE_URL}/analytics/qr-codes`,
  responses: `${API_BASE_URL}/forms/:id/responses`,
};

export const makeFormItem = (values: Partial<FormListItem> = {}): FormListItem => ({
  id: 7,
  public_id: 'pub-7',
  title: 'Lunch survey',
  status: 'published',
  response_count: 15,
  created_at: '2026-03-01T12:00:00Z',
  ...values,
});

export const makeSummary = (values: Partial<Summary> = {}): Summary => ({
  total_responses: 15,
  average_rating: 4.25,
  sentiment: { positive: 6, neutral: 2, negative: 2 },
  pending_sentiment: 3,
  ...values,
});

export const makePoint = (date: string, values: Partial<TrendPoint> = {}): TrendPoint => ({
  date,
  responses: 0,
  average_rating: null,
  positive: 0,
  neutral: 0,
  negative: 0,
  ...values,
});

export const makeQRStats = (values: Partial<QRStats> = {}): QRStats => ({
  qr_code_id: 1,
  label: 'Table 4',
  form_title: 'Lunch survey',
  scans: 40,
  responses: 10,
  conversion_rate: 0.25,
  ...values,
});

export const makeResponse = (values: Partial<Response> = {}): Response => ({
  id: 100,
  form_id: 7,
  form_title: 'Lunch survey',
  qr_code_label: 'Table 4',
  customer_name: null,
  customer_email: null,
  submitted_at: '2026-12-11T09:30:00Z',
  answers: [
    {
      question_id: 11,
      question_label: 'How was the food?',
      question_type: 'rating',
      rating_value: 5,
      text_value: null,
      selected_options: null,
    },
    {
      question_id: 12,
      question_label: 'Anything else?',
      question_type: 'text',
      rating_value: null,
      text_value: 'The soup was great.',
      selected_options: null,
    },
  ],
  sentiment: { status: 'completed', label: 'positive', score: 0.8, analyzed_at: null },
  ...values,
});

export const makePage = <T,>(items: T[], values: Partial<Page<T>> = {}): Page<T> => ({
  items,
  total: items.length,
  page: 1,
  per_page: 20,
  ...values,
});

export interface Data {
  forms: FormListItem[];
  summary: Summary;
  trends: TrendPoint[];
  qrCodes: QRStats[];
  responses: Page<Response>;
}

export const defaultData = (): Data => ({
  forms: [makeFormItem(), makeFormItem({ id: 8, title: 'Hotel stay' })],
  summary: makeSummary(),
  trends: [
    makePoint('2026-12-10', { responses: 5, average_rating: 4 }),
    makePoint('2026-12-11', { responses: 0 }),
    makePoint('2026-12-12', { responses: 10, average_rating: 4.5 }),
  ],
  qrCodes: [makeQRStats(), makeQRStats({ qr_code_id: 2, label: 'Door', scans: 0, responses: 0, conversion_rate: null })],
  responses: makePage([makeResponse()]),
});

/** Query strings received by each endpoint, newest last. */
export type Requests = Record<keyof typeof URLS, URLSearchParams[]>;

/** Serve the dashboard API. Each value can be replaced, or set to a status code to fail. */
export const serveDashboard = (overrides: Partial<Record<keyof Data, unknown>> = {}) => {
  const data: Record<string, unknown> = { ...defaultData(), ...overrides };
  const requests: Requests = { forms: [], summary: [], trends: [], qrCodes: [], responses: [] };
  const reply = (value: unknown) =>
    typeof value === 'number'
      ? HttpResponse.json({ detail: 'Failed', code: 'ERROR' }, { status: value })
      : HttpResponse.json(value as JsonBodyType);

  server.use(
    http.get(URLS.forms, ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.forms.push(params);
      const forms = data.forms;
      if (typeof forms === 'number') return reply(forms);
      const all = forms as FormListItem[];
      const page = Number(params.get('page') ?? 1);
      const size = Number(params.get('per_page') ?? 20);
      return reply(
        makePage(all.slice((page - 1) * size, page * size), {
          total: all.length,
          page,
          per_page: size,
        }),
      );
    }),
    ...(['summary', 'trends', 'qrCodes', 'responses'] as const).map((key) =>
      http.get(URLS[key], ({ request }) => {
        requests[key].push(new URL(request.url).searchParams);
        return reply(data[key]);
      }),
    ),
  );
  return requests;
};

function Probe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

export const openDashboard = (route = '/dashboard') =>
  renderWithProviders(
    <>
      <Probe />
      <DashboardPage />
    </>,
    { route },
  );

export const currentUrl = (): string => screen.getByTestId('location').textContent ?? '';

export const last = (list: URLSearchParams[]): URLSearchParams => {
  const item = list.at(-1);
  if (!item) throw new Error('No request was made');
  return item;
};
