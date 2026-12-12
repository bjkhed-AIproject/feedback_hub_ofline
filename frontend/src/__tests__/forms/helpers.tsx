import { useQueryClient } from '@tanstack/react-query';
import { configure, screen } from '@testing-library/react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { queryKeys } from '../../lib/queryKeys';
import FormBuilderPage from '../../pages/FormBuilderPage';
import FormDetailPage from '../../pages/FormDetailPage';
import FormsPage from '../../pages/FormsPage';
import { API_BASE_URL } from '../../services/api';
import type { Form, FormListItem, Page, Question } from '../../types';
import { renderWithProviders } from '../utils';

// Whole pages are rendered here, which takes longer than the default second on a busy machine.
configure({ asyncUtilTimeout: 5000 });

export const FORMS_URL = `${API_BASE_URL}/forms`;

export const makeQuestion = (values: Partial<Question> = {}): Question => ({
  id: 11,
  type: 'rating',
  label: 'How was the food?',
  options: null,
  is_required: true,
  position: 0,
  ...values,
});

export const makeForm = (values: Partial<Form> = {}): Form => ({
  id: 7,
  public_id: 'pub-7',
  title: 'Lunch survey',
  description: null,
  status: 'draft',
  thank_you_message: null,
  collect_contact: false,
  response_count: 0,
  questions: [
    makeQuestion(),
    makeQuestion({
      id: 12,
      type: 'single_choice',
      label: 'Where did you sit?',
      options: ['Inside', 'Outside'],
      is_required: false,
      position: 1,
    }),
  ],
  created_at: '2026-03-01T12:00:00Z',
  updated_at: '2026-03-02T12:00:00Z',
  ...values,
});

export const makeListItem = (values: Partial<FormListItem> = {}): FormListItem => ({
  id: 7,
  public_id: 'pub-7',
  title: 'Lunch survey',
  status: 'draft',
  response_count: 0,
  created_at: '2026-03-01T12:00:00Z',
  ...values,
});

export const makePage = <T,>(items: T[], values: Partial<Page<T>> = {}): Page<T> => ({
  items,
  total: items.length,
  page: 1,
  per_page: 12,
  ...values,
});

function Probe() {
  const { pathname, search } = useLocation();
  const queryClient = useQueryClient();
  return (
    <>
      <output data-testid="location">{pathname + search}</output>
      <Link to="/elsewhere">Elsewhere</Link>
      <button
        type="button"
        onClick={() => void queryClient.invalidateQueries({ queryKey: queryKeys.forms.all })}
      >
        Refetch
      </button>
    </>
  );
}

/** Render the form pages at a URL, like App.tsx does but without the layout. */
export const openPage = (route: string) =>
  renderWithProviders(
    <>
      <Probe />
      <Routes>
        <Route path="/forms" element={<FormsPage />} />
        <Route path="/forms/new" element={<FormBuilderPage key="new" />} />
        <Route path="/forms/:id" element={<FormDetailPage />} />
        <Route path="/forms/:id/edit" element={<FormBuilderPage key="edit" />} />
        <Route path="*" element={<p>Another page</p>} />
      </Routes>
    </>,
    { route },
  );

export const currentUrl = (): string => screen.getByTestId('location').textContent ?? '';
