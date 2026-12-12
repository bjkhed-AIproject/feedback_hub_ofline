import { configure } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { ResponsesTab } from '../../components/responses/ResponsesTab';
import { API_BASE_URL } from '../../services/api';
import type { Page, QRCode, Response } from '../../types';
import { makeForm } from '../forms/helpers';
import { server } from '../mocks/server';
import { renderWithProviders } from '../utils';

configure({ asyncUtilTimeout: 5000 });

export const RESPONSES_URL = `${API_BASE_URL}/forms/7/responses`;
export const QR_CODES_URL = `${API_BASE_URL}/forms/7/qr-codes`;
export const responseUrl = (id: number) => `${API_BASE_URL}/responses/${id}`;

export const makeResponse = (values: Partial<Response> = {}): Response => ({
  id: 1,
  form_id: 7,
  form_title: 'Lunch survey',
  qr_code_label: null,
  customer_name: null,
  customer_email: null,
  submitted_at: '2026-03-04T12:30:00Z',
  answers: [
    {
      question_id: 11,
      question_label: 'How was the food?',
      question_type: 'rating',
      rating_value: 4,
      text_value: null,
      selected_options: null,
    },
    {
      question_id: 12,
      question_label: 'Anything else?',
      question_type: 'text',
      rating_value: null,
      text_value: 'Lovely soup',
      selected_options: null,
    },
  ],
  sentiment: { status: 'completed', label: 'positive', score: 0.82, analyzed_at: '2026-03-04T12:31:00Z' },
  ...values,
});

export const makeQRCode = (values: Partial<QRCode> = {}): QRCode => ({
  id: 3,
  form_id: 7,
  label: 'Table 4',
  url: 'http://localhost:3000/f/pub-7?src=tok',
  scan_count: 2,
  response_count: 1,
  created_at: '2026-03-01T12:00:00Z',
  ...values,
});

export interface ResponsesServer {
  /** The query string of every list request. */
  requests: URLSearchParams[];
  items: Response[];
}

/**
 * Serves `items` as a paged, unfiltered list and the QR codes. Filters only land in
 * `requests`; tests that need filtered results override the handler.
 */
export const serveResponses = (
  items: Response[],
  qrCodes: QRCode[] = [makeQRCode()],
): ResponsesServer => {
  const state: ResponsesServer = { requests: [], items };
  server.use(
    http.get(RESPONSES_URL, ({ request }) => {
      const params = new URL(request.url).searchParams;
      state.requests.push(params);
      const page = Number(params.get('page') ?? 1);
      const perPage = Number(params.get('per_page') ?? 20);
      const body: Page<Response> = {
        items: state.items.slice((page - 1) * perPage, page * perPage),
        total: state.items.length,
        page,
        per_page: perPage,
      };
      return HttpResponse.json(body);
    }),
    http.get(QR_CODES_URL, () => HttpResponse.json(qrCodes)),
    http.delete(`${API_BASE_URL}/responses/:id`, ({ params }) => {
      state.items = state.items.filter(({ id }) => String(id) !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
};

export const openTab = (status: 'published' | 'draft' = 'published') =>
  renderWithProviders(<ResponsesTab form={makeForm({ status })} />, {
    route: '/forms/7?tab=responses',
    path: '/forms/:id',
  });

export const lastRequest = (state: ResponsesServer): Record<string, string> =>
  Object.fromEntries(state.requests.at(-1) ?? []);
