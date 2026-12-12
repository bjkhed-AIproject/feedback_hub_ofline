import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import type { FormListItem } from '../../types';
import { server } from '../mocks/server';
import { currentUrl, FORMS_URL, makeForm, makeListItem, makePage, openPage } from './helpers';

vi.setConfig({ testTimeout: 30_000 });

/** A small list API with filter and pages. Returns the queries it received. */
const serveForms = (forms: FormListItem[]) => {
  const queries: string[] = [];
  server.use(
    http.get(FORMS_URL, ({ request }) => {
      const { searchParams } = new URL(request.url);
      queries.push(searchParams.toString());
      const status = searchParams.get('status');
      const page = Number(searchParams.get('page'));
      const size = Number(searchParams.get('per_page'));
      const matches = forms.filter((form) => !status || form.status === status);
      return HttpResponse.json(
        makePage(matches.slice((page - 1) * size, page * size), { total: matches.length, page }),
      );
    }),
  );
  return queries;
};

it('shows title, status, response count and date of each form', async () => {
  serveForms([
    makeListItem({ status: 'published', response_count: 1 }),
    makeListItem({ id: 8, title: 'Hotel stay', response_count: 12 }),
  ]);
  openPage('/forms');
  const list = await screen.findByRole('list', { name: 'Forms' });
  const [first, second] = within(list).getAllByRole('listitem');
  if (!first || !second) throw new Error('Expected two cards');
  expect(within(first).getByRole('link', { name: 'Lunch survey' })).toHaveAttribute(
    'href',
    '/forms/7',
  );
  expect(within(first).getByText('Published')).toBeInTheDocument();
  expect(within(first).getByText('1 response')).toBeInTheDocument();
  expect(within(first).getByText(/2026/)).toBeInTheDocument();
  expect(within(first).getByRole('link', { name: 'Edit Lunch survey' })).toHaveAttribute(
    'href',
    '/forms/7/edit',
  );
  expect(within(second).getByText('Draft')).toBeInTheDocument();
  expect(within(second).getByText('12 responses')).toBeInTheDocument();
});

it('leads new users to the form builder', async () => {
  serveForms([]);
  openPage('/forms');
  expect(await screen.findByRole('link', { name: 'Create your first form' })).toHaveAttribute(
    'href',
    '/forms/new',
  );
});

it('filters by status and keeps the filter in the URL', async () => {
  const queries = serveForms([makeListItem(), makeListItem({ id: 8, title: 'Old', status: 'closed' })]);
  openPage('/forms?page=1');
  await screen.findByText('Lunch survey');
  await userEvent.click(screen.getByRole('radio', { name: 'Closed' }));
  await waitFor(() => expect(screen.queryByText('Lunch survey')).not.toBeInTheDocument());
  expect(screen.getByText('Old')).toBeInTheDocument();
  expect(currentUrl()).toBe('/forms?status=closed');
  expect(queries.at(-1)).toContain('status=closed');

  await userEvent.click(screen.getByRole('radio', { name: 'Published' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Show all forms' }));
  expect(await screen.findByText('Lunch survey')).toBeInTheDocument();
});

const manyForms = (count: number) =>
  Array.from({ length: count }, (_, index) => makeListItem({ id: index + 1, title: `Form ${index + 1}` }));

it('changes page', async () => {
  serveForms(manyForms(13));
  openPage('/forms');
  await screen.findByText('Form 1');
  await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
  expect(await screen.findByText('Form 13')).toBeInTheDocument();
  expect(currentUrl()).toBe('/forms?page=2');
});

it('goes to the last page if the requested one no longer exists', async () => {
  serveForms(manyForms(13));
  openPage('/forms?page=9');
  expect(await screen.findByText('Form 13')).toBeInTheDocument();
  expect(currentUrl()).toBe('/forms?page=2');
});

it('shows an error and tries again', async () => {
  server.use(http.get(FORMS_URL, () => new HttpResponse(null, { status: 500 }), { once: true }));
  openPage('/forms');
  expect(await screen.findByText('Could not load your forms')).toBeInTheDocument();
  serveForms([makeListItem()]);
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Lunch survey')).toBeInTheDocument();
});

it('publishes and closes a form and refreshes the list', async () => {
  const form = makeListItem();
  serveForms([form]);
  server.use(
    http.post(`${FORMS_URL}/7/publish`, () => {
      form.status = 'published';
      return HttpResponse.json(makeForm({ status: 'published' }));
    }),
    http.post(`${FORMS_URL}/7/close`, () => {
      form.status = 'closed';
      return HttpResponse.json(makeForm({ status: 'closed' }));
    }),
  );
  openPage('/forms');
  await userEvent.click(await screen.findByRole('button', { name: 'Publish Lunch survey' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Close Lunch survey' }));
  expect(await screen.findByRole('button', { name: 'Publish Lunch survey' })).toBeInTheDocument();
  const list = screen.getByRole('list', { name: 'Forms' });
  expect(within(list).getByText('Closed')).toBeInTheDocument();
});

it('explains why a form cannot be published', async () => {
  serveForms([makeListItem()]);
  server.use(
    http.post(`${FORMS_URL}/7/publish`, () =>
      HttpResponse.json({ detail: 'Add at least one question', code: 'BAD_REQUEST' }, { status: 400 }),
    ),
  );
  openPage('/forms');
  await userEvent.click(await screen.findByRole('button', { name: 'Publish Lunch survey' }));
  expect(await screen.findByText('Add at least one question')).toBeInTheDocument();
});

it('duplicates a form and opens the copy', async () => {
  serveForms([makeListItem()]);
  const copy = makeForm({ id: 9, title: 'Lunch survey (copy)' });
  server.use(
    http.post(`${FORMS_URL}/7/duplicate`, () => HttpResponse.json(copy, { status: 201 })),
    http.get(`${FORMS_URL}/9`, () => HttpResponse.json(copy)),
  );
  openPage('/forms');
  await userEvent.click(await screen.findByRole('button', { name: 'Duplicate Lunch survey' }));
  await waitFor(() => expect(currentUrl()).toBe('/forms/9/edit'));
  expect(await screen.findByLabelText(/^Title/)).toHaveValue('Lunch survey (copy)');
});

it('asks before deleting and states the latest number of lost responses', async () => {
  const forms = [makeListItem({ response_count: 3 })];
  serveForms(forms);
  let deletions = 0;
  server.use(
    http.get(`${FORMS_URL}/7`, () => HttpResponse.json(makeForm({ response_count: 5 }))),
    http.delete(`${FORMS_URL}/7`, () => {
      deletions += 1;
      forms.pop();
      return new HttpResponse(null, { status: 204 });
    }),
  );
  openPage('/forms');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Lunch survey' }));
  let dialog = await screen.findByRole('alertdialog');
  expect(await within(dialog).findByText(/5 responses will be lost/)).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(deletions).toBe(0);

  await userEvent.click(screen.getByRole('button', { name: 'Delete Lunch survey' }));
  dialog = await screen.findByRole('alertdialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete form' }));
  expect(await screen.findByText('No forms yet')).toBeInTheDocument();
  expect(deletions).toBe(1);
});
