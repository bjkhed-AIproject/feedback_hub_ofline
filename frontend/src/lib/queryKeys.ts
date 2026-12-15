import type { AnalyticsParams, FormListParams, ResponseListParams } from '../types';

/**
 * React Query keys shared by all modules, so one can refresh another's data.
 * Invalidating a shorter key (such as `forms.all`) also covers the longer ones.
 */
export const queryKeys = {
  forms: {
    all: ['forms'] as const,
    list: (params: FormListParams = {}) => ['forms', 'list', params] as const,
    detail: (formId: number) => ['forms', 'detail', formId] as const,
  },
  qrCodes: {
    all: ['qr-codes'] as const,
    list: (formId: number) => ['qr-codes', 'list', formId] as const,
    image: (qrCodeId: number) => ['qr-codes', 'image', qrCodeId] as const,
  },
  responses: {
    all: ['responses'] as const,
    byForm: (formId: number) => ['responses', 'list', formId] as const,
    list: (formId: number, params: ResponseListParams = {}) =>
      ['responses', 'list', formId, params] as const,
    detail: (responseId: number) => ['responses', 'detail', responseId] as const,
  },
  analytics: {
    all: ['analytics'] as const,
    summary: (params: AnalyticsParams = {}) => ['analytics', 'summary', params] as const,
    trends: (params: AnalyticsParams = {}) => ['analytics', 'trends', params] as const,
    qrCodes: (params: AnalyticsParams = {}) => ['analytics', 'qr-codes', params] as const,
  },
  publicForm: (publicId: string) => ['public-form', publicId] as const,
  authProviders: ['auth-providers'] as const,
};
