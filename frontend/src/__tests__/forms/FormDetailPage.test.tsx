import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import type { Form } from '../../types';
import { server } from '../mocks/server';
import { currentUrl, FORMS_URL, makeForm, makePage, openPage } from './helpers';

vi.setConfig({ testTimeout: 30_000 });

const serveForm = (form: Form) => {
  server.use(http.get(`${FORMS_URL}/7`, () => HttpResponse.json(form)));
};

const openDetail = async (form: Form = makeForm(), search = '') => {
  serveForm(form);
  openPage(`/forms/7${search}`);
  await screen.findByRole('heading', { level: 1, name: form.title });
};

it('shows the key facts and questions', async () => {
  await openDetail(makeForm({ response_count: 3, description: 'Tell us more' }));
  const overview = within(screen.getByRole('tabpanel'));
  expect(overview.getByText('Tell us more')).toBeInTheDocument();
  expect(overview.getByText('How was the food?')).toBeInTheDocument();
  expect(overview.getByText('Inside, Outside')).toBeInTheDocument();
  expect(screen.getByText('3 responses')).toBeInTheDocument();
});

it('keeps the active tab in the URL', async () => {
  await openDetail();
  expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('tab', { name: 'QR Codes' }));
  await waitFor(() => expect(currentUrl()).toBe('/forms/7?tab=qr-codes'));
  await userEvent.click(screen.getByRole('tab', { name: 'Overview' }));
  await waitFor(() => expect(currentUrl()).toBe('/forms/7'));
});

it.each([
  ['?tab=responses', 'Responses'],
  ['?tab=qr-codes', 'QR Codes'],
  ['?tab=unknown', 'Overview'],
])('opens %s on the %s tab', async (search, name) => {
  await openDetail(makeForm(), search);
  expect(screen.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
});

it('leads from a draft to a published form', async () => {
  const form = makeForm();
  await openDetail(form);
  server.use(
    http.post(`${FORMS_URL}/7/publish`, () => {
      form.status = 'published';
      return HttpResponse.json(form);
    }),
  );
  expect(screen.getByText('Next step: publish your form')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Publish form' }));
  expect(await screen.findByRole('link', { name: 'Go to QR codes' })).toHaveAttribute(
    'href',
    '/forms/7?tab=qr-codes',
  );
  expect(screen.getByRole('button', { name: 'Close Lunch survey' })).toBeInTheDocument();
});

it('asks for questions before a draft can be published', async () => {
  await openDetail(makeForm({ questions: [] }));
  expect(screen.getByRole('link', { name: 'Add questions' })).toHaveAttribute(
    'href',
    '/forms/7/edit',
  );
});

it('copies the public link', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText');
  await openDetail();
  const link = 'http://localhost:3000/f/pub-7';
  expect(screen.getByLabelText('Public link')).toHaveValue(link);
  await user.click(screen.getByRole('button', { name: 'Copy' }));
  expect(writeText).toHaveBeenCalledWith(link);
  expect(await screen.findByText('Link copied')).toBeInTheDocument();

  writeText.mockRejectedValueOnce(new Error('Not allowed'));
  await user.click(screen.getByRole('button', { name: 'Copy' }));
  expect(await screen.findByText('Copy the selected link')).toBeInTheDocument();
});

it('returns to the list after deleting, without asking for the deleted form again', async () => {
  let deleted = false;
  let lateRequests = 0;
  await openDetail(makeForm({ response_count: 1 }));
  server.use(
    http.get(`${FORMS_URL}/7`, () => {
      if (deleted) lateRequests += 1;
      return HttpResponse.json(makeForm({ response_count: 1 }));
    }),
    http.delete(`${FORMS_URL}/7`, () => {
      deleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(FORMS_URL, () => HttpResponse.json(makePage([]))),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Delete Lunch survey' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByText(/1 response will be lost/)).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete form' }));
  expect(await screen.findByText('No forms yet')).toBeInTheDocument();
  expect(currentUrl()).toBe('/forms');
  expect(lateRequests).toBe(0);
});

it('shows a 404 state', async () => {
  server.use(
    http.get(`${FORMS_URL}/7`, () =>
      HttpResponse.json({ detail: 'Form not found', code: 'NOT_FOUND' }, { status: 404 }),
    ),
  );
  openPage('/forms/7');
  expect(await screen.findByRole('heading', { name: 'Form not found' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to your forms' })).toHaveAttribute('href', '/forms');
});

it.each(['/forms/abc', '/forms/0', '/forms/-1', '/forms/1.5', '/forms/99999999999', '/forms/abc/edit'])(
  'does not call the API for %s',
  async (path) => {
    let requests = 0;
    server.use(
      http.get(`${FORMS_URL}/:id`, () => {
        requests += 1;
        return HttpResponse.json(makeForm());
      }),
    );
    openPage(path);
    expect(await screen.findByRole('heading', { name: 'Form not found' })).toBeInTheDocument();
    expect(requests).toBe(0);
  },
);
