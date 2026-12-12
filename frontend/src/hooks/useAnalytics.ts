import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { getUtcToday, type DateRange } from '../components/analytics/dateRange';
import { queryKeys } from '../lib/queryKeys';
import { analyticsService, FORMS_PER_PAGE } from '../services/analyticsService';
import type { AnalyticsParams, ResponseListParams } from '../types';

// React Query loads outdated data again when the user comes back to the tab,
// so nothing here polls the API.

const RECENT_REVIEWS = 5;
const CLOCK_INTERVAL_MS = 60_000;

const subscribeToClock = (onChange: () => void) => {
  const timer = window.setInterval(onChange, CLOCK_INTERVAL_MS);
  window.addEventListener('focus', onChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', onChange);
  };
};

/** The current UTC day. Moves on at midnight UTC if the page stays open. */
export const useUtcToday = (): string => useSyncExternalStore(subscribeToClock, () => getUtcToday());

export const useSummary = (params: AnalyticsParams) =>
  useQuery({
    queryKey: queryKeys.analytics.summary(params),
    queryFn: () => analyticsService.summary(params),
    placeholderData: keepPreviousData,
  });

export const useTrends = (params: AnalyticsParams) =>
  useQuery({
    queryKey: queryKeys.analytics.trends(params),
    queryFn: () => analyticsService.trends(params),
    placeholderData: keepPreviousData,
  });

/** All-time totals, so there are no dates to pass. */
export const useQRStats = (formId: number | null) => {
  const params = formId === null ? {} : { form_id: formId };
  return useQuery({
    queryKey: queryKeys.analytics.qrCodes(params),
    queryFn: () => analyticsService.qrCodes(params),
    placeholderData: keepPreviousData,
  });
};

/** The latest reviews of one form in the date range. A null id never calls the API. */
export const useRecentReviews = (formId: number | null, { from, to }: DateRange) => {
  const params: ResponseListParams = { per_page: RECENT_REVIEWS, date_from: from, date_to: to };
  return useQuery({
    queryKey: queryKeys.responses.list(formId ?? 0, params),
    queryFn: () => analyticsService.recentReviews(formId ?? 0, params),
    enabled: formId !== null,
    placeholderData: keepPreviousData,
  });
};

/** All forms for the selector. Refreshed together with the other form lists. */
export const useFormOptions = () =>
  useQuery({
    // Not the plain list key: this holds several pages in another shape.
    queryKey: [...queryKeys.forms.list({ per_page: FORMS_PER_PAGE }), 'all-pages'] as const,
    queryFn: analyticsService.formOptions,
  });
