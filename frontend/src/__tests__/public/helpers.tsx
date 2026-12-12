import { ChakraProvider } from '@chakra-ui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { configure, render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from '../../components/ui/Toaster';
import { ColorModeProvider } from '../../context/ColorModeContext';
import PublicFormPage from '../../pages/PublicFormPage';
import { API_BASE_URL } from '../../services/api';
import { system } from '../../theme';
import type { PublicForm, Question, SubmitInput } from '../../types';
import { server } from '../mocks/server';

configure({ asyncUtilTimeout: 5000 });

export const PUBLIC_URL = `${API_BASE_URL}/public/forms/pub-7`;

export const makeQuestion = (values: Partial<Question> = {}): Question => ({
  id: 11,
  type: 'rating',
  label: 'How was the food?',
  options: null,
  is_required: true,
  position: 0,
  ...values,
});

export const makePublicForm = (values: Partial<PublicForm> = {}): PublicForm => ({
  public_id: 'pub-7',
  title: 'Lunch survey',
  description: 'Tell us how it went.',
  thank_you_message: null,
  collect_contact: false,
  questions: [
    makeQuestion(),
    makeQuestion({ id: 12, type: 'text', label: 'Anything else?', is_required: false, position: 1 }),
    makeQuestion({
      id: 13,
      type: 'multiple_choice',
      label: 'What did you have?',
      options: ['Soup', 'Salad'],
      is_required: false,
      position: 2,
    }),
  ],
  ...values,
});

export interface PublicServer {
  scans: unknown[];
  submissions: SubmitInput[];
  formRequests: number;
}

/** Serves the form, counts scans and accepts submissions. Override with `server.use`. */
export const servePublicForm = (form: PublicForm | null = makePublicForm()): PublicServer => {
  const state: PublicServer = { scans: [], submissions: [], formRequests: 0 };
  server.use(
    http.get(PUBLIC_URL, () => {
      state.formRequests += 1;
      return form
        ? HttpResponse.json(form)
        : HttpResponse.json({ detail: 'Form not found', code: 'NOT_FOUND' }, { status: 404 });
    }),
    http.post(`${PUBLIC_URL}/scan`, async ({ request }) => {
      state.scans.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${PUBLIC_URL}/responses`, async ({ request }) => {
      state.submissions.push((await request.json()) as SubmitInput);
      return HttpResponse.json(
        { thank_you_message: form?.thank_you_message ?? null },
        { status: 201 },
      );
    }),
  );
  return state;
};

/**
 * Renders the page like App.tsx does: in StrictMode and without AuthProvider.
 * Returns `unmount`, so a test can open the page again like a reload.
 */
export const openPublicPage = (route = '/f/pub-7') => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter([{ path: '/f/:publicId', element: <PublicFormPage /> }], {
    initialEntries: [route],
  });
  return render(
    <StrictMode>
      <ChakraProvider value={system}>
        <ColorModeProvider>
          <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
            <Toaster />
          </QueryClientProvider>
        </ColorModeProvider>
      </ChakraProvider>
    </StrictMode>,
  );
};
