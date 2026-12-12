import type {
  AnalyticsParams,
  FormListItem,
  Page,
  QRStats,
  Response,
  ResponseListParams,
  Summary,
  TrendPoint,
} from '../types';
import { api } from './api';
import { formService } from './formService';

/** The most the API returns at once. */
export const FORMS_PER_PAGE = 100;
const MAX_FORM_PAGES = 10;

export interface FormOptions {
  /** Newest first, at most 1,000. */
  items: FormListItem[];
  /** All forms of the user, also those left out of `items`. */
  total: number;
}

export const analyticsService = {
  summary: async (params: AnalyticsParams = {}): Promise<Summary> => {
    const { data } = await api.get<Summary>('/analytics/summary', { params });
    return data;
  },

  trends: async (params: AnalyticsParams = {}): Promise<TrendPoint[]> => {
    const { data } = await api.get<TrendPoint[]>('/analytics/trends', { params });
    return data;
  },

  /** All-time totals: the API ignores dates here. */
  qrCodes: async (params: Pick<AnalyticsParams, 'form_id'> = {}): Promise<QRStats[]> => {
    const { data } = await api.get<QRStats[]>('/analytics/qr-codes', { params });
    return data;
  },

  recentReviews: async (formId: number, params: ResponseListParams): Promise<Page<Response>> => {
    const { data } = await api.get<Page<Response>>(`/forms/${formId}/responses`, { params });
    return data;
  },

  /** Every form for the selector. The list is paginated, so this may take several requests. */
  formOptions: async (): Promise<FormOptions> => {
    const load = (page: number) => formService.list({ page, per_page: FORMS_PER_PAGE });
    const first = await load(1);
    const pageCount = Math.min(Math.ceil(first.total / FORMS_PER_PAGE), MAX_FORM_PAGES);
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => load(index + 2)),
    );
    // A form created in between moves others to the next page, which would list them twice.
    const byId = new Map(
      [first, ...rest].flatMap(({ items }) => items).map((form) => [form.id, form]),
    );
    return { items: [...byId.values()], total: first.total };
  },
};
