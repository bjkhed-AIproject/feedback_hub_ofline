import type { QRCode, QRCodeInput, QRImageFormat } from '../types';
import { api } from './api';

export const qrCodeService = {
  list: async (formId: number): Promise<QRCode[]> => {
    const { data } = await api.get<QRCode[]>(`/forms/${formId}/qr-codes`);
    return data;
  },

  create: async (formId: number, input: QRCodeInput): Promise<QRCode> => {
    const { data } = await api.post<QRCode>(`/forms/${formId}/qr-codes`, input);
    return data;
  },

  /** The endpoint needs a login, so a plain `<img src>` cannot load it. */
  getImage: async (qrCodeId: number, format: QRImageFormat): Promise<Blob> => {
    const { data } = await api.get<Blob>(`/qr-codes/${qrCodeId}/image`, {
      params: { format },
      responseType: 'blob',
    });
    return data;
  },

  remove: async (qrCodeId: number): Promise<void> => {
    await api.delete(`/qr-codes/${qrCodeId}`);
  },
};
