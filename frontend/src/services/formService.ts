import type { Form, FormInput, FormListItem, FormListParams, Page } from '../types';
import { api } from './api';

export const formService = {
  list: async (params: FormListParams = {}): Promise<Page<FormListItem>> => {
    const { data } = await api.get<Page<FormListItem>>('/forms', { params });
    return data;
  },

  get: async (formId: number): Promise<Form> => {
    const { data } = await api.get<Form>(`/forms/${formId}`);
    return data;
  },

  create: async (input: FormInput): Promise<Form> => {
    const { data } = await api.post<Form>('/forms', input);
    return data;
  },

  update: async (formId: number, input: FormInput): Promise<Form> => {
    const { data } = await api.put<Form>(`/forms/${formId}`, input);
    return data;
  },

  remove: async (formId: number): Promise<void> => {
    await api.delete(`/forms/${formId}`);
  },

  publish: async (formId: number): Promise<void> => {
    await api.post(`/forms/${formId}/publish`);
  },

  close: async (formId: number): Promise<void> => {
    await api.post(`/forms/${formId}/close`);
  },

  duplicate: async (formId: number): Promise<Form> => {
    const { data } = await api.post<Form>(`/forms/${formId}/duplicate`);
    return data;
  },
};
