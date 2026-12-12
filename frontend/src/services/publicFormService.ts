import type { PublicForm, ScanInput, SubmitInput, SubmitResult } from '../types';
import { publicApi } from './api';

const formUrl = (publicId: string): string => `/public/forms/${encodeURIComponent(publicId)}`;

/** Calls that need no login. */
export const publicFormService = {
  get: async (publicId: string): Promise<PublicForm> => {
    const { data } = await publicApi.get<PublicForm>(formUrl(publicId));
    return data;
  },

  reportScan: async (publicId: string, input: ScanInput): Promise<void> => {
    await publicApi.post(`${formUrl(publicId)}/scan`, input);
  },

  submit: async (publicId: string, input: SubmitInput): Promise<SubmitResult> => {
    const { data } = await publicApi.post<SubmitResult>(`${formUrl(publicId)}/responses`, input);
    return data;
  },
};
