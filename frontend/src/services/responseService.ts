import type { Page, QRCode, Response, ResponseListParams, Sentiment } from '../types';
import { api } from './api';

export const responseService = {
  list: async (formId: number, params: ResponseListParams = {}): Promise<Page<Response>> => {
    const { data } = await api.get<Page<Response>>(`/forms/${formId}/responses`, { params });
    return data;
  },

  remove: async (responseId: number): Promise<void> => {
    await api.delete(`/responses/${responseId}`);
  },

  /** Starts the analysis again. The result arrives later, so this returns `pending`. */
  analyze: async (responseId: number): Promise<Sentiment> => {
    const { data } = await api.post<Sentiment>(`/responses/${responseId}/sentiment/analyze`);
    return data;
  },

  /** The form's QR codes, for the filter. */
  listQRCodes: async (formId: number): Promise<QRCode[]> => {
    const { data } = await api.get<QRCode[]>(`/forms/${formId}/qr-codes`);
    return data;
  },
};
