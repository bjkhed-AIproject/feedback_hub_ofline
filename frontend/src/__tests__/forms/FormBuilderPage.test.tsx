import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import type { Form, FormInput } from '../../types';
import { server } from '../mocks/server';
import { currentUrl, FORMS_URL, makeForm, openPage } from './helpers';

vi.setConfig({ testTimeout: 60_000 });

const question = (position: number) => within(screen.getByRole('group', { name: `Question ${position}` }));
const labelOf = (position: number) => question(position).getByLabelText(/^Question/);
const titleField = () => screen.findByLabelText(/^Title/);
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

const serveForm = (form: Form) => {
  server.use(http.get(`${FORMS_URL}/${form.id}`, () => HttpResponse.json(form)));
};

const openEditor = async (form: Form = makeForm()) => {
  serveForm(form);
  openPage(`/forms/${form.id}/edit`);
  await titleField();
};

/** Answers PUT with the given status and body. Returns what was sent. */
const servePut = (body: object, status = 200) => {
  const sent: FormInput[] = [];
  server.use(
    http.put(`${FORMS_URL}/7`, async ({ request }) => {
      sent.push((await request.json()) as FormInput);
      return HttpResponse.json(body, { status });
    }),
  );
  return sent;
};

it('creates a form with all question types and opens it', async () => {
  let sent: unknown;
  server.use(
    http.post(FORMS_URL, async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json(makeForm(), { status: 201 });
    }),
  );
  serveForm(makeForm());
  openPage('/forms/new');
  const user = userEvent.setup();

  await user.type(await titleField(), 'Lunch survey');
  await user.type(screen.getByLabelText('Thank-you message'), 'Thanks!');
  await user.click(screen.getByRole('checkbox', { name: 'Ask for contact details' }));

  await click('Single choice');
  expect(labelOf(3)).toHaveFocus();
  await user.keyboard('Where did you sit?');
  await user.type(question(3).getByLabelText('Option 1'), 'Inside{Enter}Bar');
  await user.type(question(3).getByLabelText('Option 3'), 'Outside');
  await user.click(question(3).getByRole('checkbox', { name: 'Required' }));

  await click('Multiple choice');
  await user.keyboard('What did you like?');
  await user.type(question(4).getByLabelText('Option 1'), 'Food');
  await user.type(question(4).getByLabelText('Option 2'), 'Staff');

  const preview = within(screen.getByRole('region', { name: 'Preview' }));
  expect(preview.getByRole('heading', { name: 'Lunch survey' })).toBeInTheDocument();
  expect(preview.getByRole('radio', { name: 'Bar' })).toBeInTheDocument();
  expect(preview.getByRole('checkbox', { name: 'Staff' })).toBeInTheDocument();
  expect(preview.getByText('Thanks!')).toBeInTheDocument();

  await click('Save draft');
  await waitFor(() => expect(currentUrl()).toBe('/forms/7'));
  expect(sent).toEqual({
    title: 'Lunch survey',
    description: null,
    thank_you_message: 'Thanks!',
    collect_contact: true,
    questions: [
      { type: 'rating', label: 'How was your experience?', options: null, is_required: true },
      { type: 'text', label: 'What could we do better?', options: null, is_required: false },
      {
        type: 'single_choice',
        label: 'Where did you sit?',
        options: ['Inside', 'Bar', 'Outside'],
        is_required: true,
      },
      {
        type: 'multiple_choice',
        label: 'What did you like?',
        options: ['Food', 'Staff'],
        is_required: false,
      },
    ],
  });
});

it('finds mistakes before sending anything and focuses the first one', async () => {
  let requests = 0;
  server.use(
    http.post(FORMS_URL, () => {
      requests += 1;
      return new HttpResponse(null, { status: 500 });
    }),
  );
  openPage('/forms/new');
  const title = await titleField();
  await click('Single choice');
  await click('Save draft');
  expect(title).toHaveFocus();
  expect(title).toHaveAccessibleDescription('Enter a title.');
  expect(labelOf(3)).toBeInvalid();
  expect(question(3).getByLabelText('Option 2')).toBeInvalid();
  expect(screen.getByText('The form was not saved')).toBeInTheDocument();

  await userEvent.type(title, 'T');
  expect(title).toBeValid();
  expect(requests).toBe(0);
});

it('does not save when Enter is pressed in a field', async () => {
  openPage('/forms/new');
  await userEvent.type(await titleField(), 'Title{Enter}');
  expect(screen.queryByText('The form was not saved')).not.toBeInTheDocument();
  expect(currentUrl()).toBe('/forms/new');
});

it('sends ids of existing questions, none for new ones, and the new order', async () => {
  const sent = servePut(makeForm());
  await openEditor();
  await click('Move question 2 up');
  expect(labelOf(1)).toHaveValue('Where did you sit?');
  // The pressed button is now disabled, so the focus is on its neighbour.
  expect(question(1).getByRole('button', { name: 'Move question 1 down' })).toHaveFocus();
  expect(screen.getByText('Question moved to position 1 of 2')).toBeInTheDocument();
  await click('Text');
  await userEvent.keyboard('Anything else?');
  await click('Save changes');
  await waitFor(() => expect(currentUrl()).toBe('/forms/7'));
  expect(sent[0]?.questions).toEqual([
    {
      id: 12,
      type: 'single_choice',
      label: 'Where did you sit?',
      options: ['Inside', 'Outside'],
      is_required: false,
    },
    { id: 11, type: 'rating', label: 'How was the food?', options: null, is_required: true },
    { type: 'text', label: 'Anything else?', options: null, is_required: false },
  ]);
});

it('removes questions and options', async () => {
  const sent = servePut(makeForm());
  await openEditor();
  expect(question(2).getByRole('button', { name: 'Remove option 1' })).toBeDisabled();
  await click('Add option');
  await userEvent.keyboard('Bar');
  await click('Remove option 1');
  await click('Remove question 1');
  expect(labelOf(1)).toHaveFocus();
  await click('Save changes');
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.questions).toHaveLength(1);
  expect(sent[0]?.questions[0]).toMatchObject({ id: 12, options: ['Outside', 'Bar'] });
});

it('shows 422 messages at their fields', async () => {
  servePut(
    {
      detail: [
        { loc: ['body', 'questions', 1, 'label'], msg: 'Value error, Label is odd', type: 'x' },
      ],
    },
    422,
  );
  await openEditor();
  await userEvent.type(await titleField(), '!');
  await click('Save changes');
  await waitFor(() => expect(labelOf(2)).toBeInvalid());
  expect(labelOf(2)).toHaveAccessibleDescription('Label is odd');
  await waitFor(() => expect(labelOf(2)).toHaveFocus());
  await userEvent.type(labelOf(2), '!');
  expect(labelOf(2)).toBeValid();
  expect(await titleField()).toHaveValue('Lunch survey!');
});

it.each([400, 409])('shows the message of a %i answer and keeps the edits', async (status) => {
  servePut({ detail: 'This question already has answers', code: 'CONFLICT' }, status);
  await openEditor(makeForm({ response_count: 4 }));
  expect(screen.queryByText(/its type cannot change/)).not.toBeInTheDocument();
  await userEvent.selectOptions(question(1).getByLabelText('Answer type'), 'text');
  expect(question(1).getByText(/its type cannot change/)).toBeInTheDocument();
  await click('Save changes');
  expect(await screen.findByText('This question already has answers')).toBeInTheDocument();
  expect(question(1).getByLabelText('Answer type')).toHaveValue('text');
  expect(currentUrl()).toBe('/forms/7/edit');
});

it('explains that the form was changed elsewhere', async () => {
  servePut({ detail: 'Question 11 was removed', code: 'INVALID_QUESTION_ID' }, 400);
  await openEditor();
  await click('Save changes');
  expect(await screen.findByText(/changed in another tab/)).toBeInTheDocument();
});

it('does not explain hidden questions if there are no responses', async () => {
  await openEditor();
  expect(screen.queryByText(/hidden from the form but not erased/)).not.toBeInTheDocument();
});

it('explains what happens to answered questions if there are responses', async () => {
  await openEditor(makeForm({ response_count: 4 }));
  expect(screen.getByText('This form has 4 responses')).toBeInTheDocument();
  expect(screen.getByText(/hidden from the form but not erased/)).toBeInTheDocument();
});

it('asks before leaving with unsaved changes', async () => {
  await openEditor();
  await userEvent.type(await titleField(), '!');
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);

  await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
  const dialog = await screen.findByRole('alertdialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
  // jsdom runs no exit animation, so the closed dialog stays in the document.
  await waitFor(() => expect(dialog).toHaveAttribute('data-state', 'closed'));
  expect(currentUrl()).toBe('/forms/7/edit');
  expect(await titleField()).toHaveValue('Lunch survey!');

  await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
  await waitFor(() => expect(dialog).toHaveAttribute('data-state', 'open'));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Leave without saving' }));
  expect(await screen.findByText('Another page')).toBeInTheDocument();
});

it('lets the user leave without a question if nothing changed', async () => {
  await openEditor();
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(false);
  await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
  expect(await screen.findByText('Another page')).toBeInTheDocument();
});

it('keeps the edits when the form is fetched again in the background', async () => {
  await openEditor();
  await userEvent.type(await titleField(), '!');
  let refetched = false;
  server.use(
    http.get(`${FORMS_URL}/7`, () => {
      refetched = true;
      return HttpResponse.json(makeForm({ title: 'Changed elsewhere', questions: [] }));
    }),
  );
  await click('Refetch');
  await waitFor(() => expect(refetched).toBe(true));
  // Give a wrong overwrite time to happen.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(await titleField()).toHaveValue('Lunch survey!');
  expect(labelOf(2)).toBeInTheDocument();
});

it('stops at 50 questions', async () => {
  const [first] = makeForm().questions;
  if (!first) throw new Error('Expected a question');
  await openEditor(
    makeForm({
      questions: Array.from({ length: 50 }, (_, index) => ({ ...first, id: index + 1, position: index })),
    }),
  );
  expect(screen.getByText('50 of 50')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Text' })).toBeDisabled();
});

it('shows a missing form as not found', async () => {
  server.use(
    http.get(`${FORMS_URL}/7`, () =>
      HttpResponse.json({ detail: 'Form not found', code: 'NOT_FOUND' }, { status: 404 }),
    ),
  );
  openPage('/forms/7/edit');
  expect(await screen.findByRole('heading', { name: 'Form not found' })).toBeInTheDocument();
});
