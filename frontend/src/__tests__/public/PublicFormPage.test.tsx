import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../mocks/server';
import { makePublicForm, makeQuestion, openPublicPage, PUBLIC_URL, servePublicForm } from './helpers';

vi.setConfig({ testTimeout: 30_000 });

const openForm = async (route?: string) => {
  const view = openPublicPage(route);
  await screen.findByRole('heading', { level: 1, name: 'Lunch survey' });
  return view;
};

const send = () => userEvent.click(screen.getByRole('button', { name: /Send feedback/ }));

const failSubmission = (status: number, body: object | null, headers: Record<string, string> = {}) =>
  server.use(
    http.post(`${PUBLIC_URL}/responses`, () =>
      body === null ? HttpResponse.error() : HttpResponse.json(body, { status, headers }),
    ),
  );

// ---------- Loading ----------

it('shows the form in its own main landmark, without a login', async () => {
  servePublicForm();
  await openForm();
  const main = screen.getByRole('main');
  expect(within(main).getByText('Tell us how it went.')).toBeInTheDocument();
  expect(within(main).getByRole('radiogroup', { name: /How was the food/ })).toBeInTheDocument();
  expect(within(main).getByRole('textbox', { name: 'Anything else?' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  expect(document.title).toBe('Lunch survey | FeedbackHub');
});

it('shows a friendly page for a form that is not available', async () => {
  servePublicForm(null);
  openPublicPage();
  expect(
    await screen.findByRole('heading', { level: 1, name: 'This form is not available' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('main')).not.toHaveTextContent(/log ?in|sign ?in/i);
});

it('offers to try again when the form cannot be loaded', async () => {
  const state = servePublicForm();
  server.use(http.get(PUBLIC_URL, () => HttpResponse.error(), { once: true }));
  openPublicPage();
  expect(await screen.findByText('Check your internet connection and try again.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Lunch survey' })).toBeInTheDocument();
  expect(state.formRequests).toBe(1);
});

// ---------- Scans ----------

it('reports a scan once per session, also in StrictMode', async () => {
  const state = servePublicForm();
  const first = await openForm('/f/pub-7?src=tok-1');
  await waitFor(() => expect(state.scans).toEqual([{ src: 'tok-1' }]));
  first.unmount();

  await openForm('/f/pub-7?src=tok-1');
  // Another code of the same form counts separately.
  const third = await openForm('/f/pub-7?src=tok-2');
  await waitFor(() => expect(state.scans).toEqual([{ src: 'tok-1' }, { src: 'tok-2' }]));
  third.unmount();
});

it('reports no scan without a src', async () => {
  const state = servePublicForm();
  await openForm('/f/pub-7');
  await openForm('/f/pub-7?src=');
  expect(state.scans).toEqual([]);
});

it('never waits for the scan, and ignores its failure', async () => {
  servePublicForm();
  server.use(http.post(`${PUBLIC_URL}/scan`, async () => {
    await delay('infinite');
    return new HttpResponse(null, { status: 204 });
  }));
  await openForm('/f/pub-7?src=slow');

  server.use(http.post(`${PUBLIC_URL}/scan`, () => HttpResponse.json({}, { status: 500 })));
  await openForm('/f/pub-7?src=broken');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('works when sessionStorage is blocked', async () => {
  // As in browsers that block storage: even reading the property throws.
  const storage = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new DOMException('Blocked', 'SecurityError');
  });
  const state = servePublicForm();
  const view = await openForm('/f/pub-7?src=blocked-storage');
  await waitFor(() => expect(state.scans).toEqual([{ src: 'blocked-storage' }]));
  view.unmount();
  // Remembered in memory until the page is really reloaded.
  await openForm('/f/pub-7?src=blocked-storage');
  expect(state.scans).toHaveLength(1);

  await userEvent.click(screen.getByRole('radio', { name: '5 out of 5' }));
  await send();
  expect(await screen.findByRole('heading', { name: 'Thank you!' })).toBeInTheDocument();
  // Forgets the response kept in memory, which would last into the next tests.
  await userEvent.click(screen.getByRole('button', { name: 'Send another response' }));
  // Before the cleanup in setup.ts, which clears sessionStorage.
  storage.mockRestore();
});

// ---------- Validation ----------

it('asks for required answers and focuses the first one', async () => {
  const state = servePublicForm();
  await openForm();
  await send();
  const group = screen.getByRole('radiogroup', { name: /How was the food/ });
  expect(group).toHaveAccessibleDescription('Please answer this question.');
  await waitFor(() => expect(screen.getByRole('radio', { name: '1 out of 5' })).toHaveFocus());
  expect(state.submissions).toEqual([]);

  await userEvent.click(screen.getByRole('radio', { name: '4 out of 5' }));
  expect(screen.queryByText('Please answer this question.')).not.toBeInTheDocument();
});

it('catches a completely empty submission', async () => {
  const state = servePublicForm(
    makePublicForm({ questions: [makeQuestion({ is_required: false })] }),
  );
  await openForm();
  await send();
  const alert = await screen.findByText('Please answer at least one question before sending.');
  expect(alert).toBeInTheDocument();
  // Text with only spaces counts as empty too.
  expect(state.submissions).toEqual([]);
});

it('counts characters near the 2,000 limit', async () => {
  servePublicForm();
  await openForm();
  const text = screen.getByRole('textbox', { name: 'Anything else?' });
  expect(text).toHaveAttribute('maxLength', '2000');
  fireEvent.change(text, { target: { value: 'a'.repeat(1799) } });
  expect(screen.queryByText(/of 2,000 characters/)).not.toBeInTheDocument();
  fireEvent.change(text, { target: { value: 'a'.repeat(1850) } });
  expect(screen.getByText('1,850 of 2,000 characters')).toBeInTheDocument();
});

// ---------- Submitting ----------

it('sends only answered questions with values of the right kind', async () => {
  const state = servePublicForm(
    makePublicForm({ thank_you_message: 'Thanks a lot!\nSee you soon.' }),
  );
  await openForm('/f/pub-7?src=tok-1');
  await userEvent.click(screen.getByRole('radio', { name: '4 out of 5' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Anything else?' }), '  Great soup  ');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Salad' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Soup' }));
  await send();

  const heading = await screen.findByRole('heading', { level: 1, name: 'Thank you!' });
  expect(heading).toHaveFocus();
  expect(state.submissions).toEqual([
    {
      src: 'tok-1',
      customer_name: null,
      customer_email: null,
      answers: [
        { question_id: 11, rating_value: 4 },
        { question_id: 12, text_value: 'Great soup' },
        { question_id: 13, selected_options: ['Soup', 'Salad'] },
      ],
    },
  ]);
  // Line breaks are kept, and the text is not HTML.
  expect(screen.getByText(/Thanks a lot!/).textContent).toBe('Thanks a lot!\nSee you soon.');
});

it('leaves out an unanswered optional question', async () => {
  const state = servePublicForm();
  await openForm();
  await userEvent.click(screen.getByRole('radio', { name: '2 out of 5' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Anything else?' }), '   ');
  await send();
  await screen.findByRole('heading', { name: 'Thank you!' });
  expect(state.submissions[0]?.answers).toEqual([{ question_id: 11, rating_value: 2 }]);
  expect(screen.getByText(/Your feedback has been sent/)).toBeInTheDocument();
});

it('keeps the thank-you screen after a reload, until a new response is started', async () => {
  const state = servePublicForm();
  const view = await openForm();
  await userEvent.click(screen.getByRole('radio', { name: '5 out of 5' }));
  await send();
  await screen.findByRole('heading', { name: 'Thank you!' });
  view.unmount();

  openPublicPage();
  expect(await screen.findByRole('heading', { name: 'Thank you!' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Send feedback/ })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Send another response' }));
  expect(await screen.findByRole('heading', { name: 'Lunch survey' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: '5 out of 5' })).not.toBeChecked();
  expect(state.submissions).toHaveLength(1);
});

it('sends once, however often the button is pressed', async () => {
  const state = servePublicForm();
  server.use(
    http.post(`${PUBLIC_URL}/responses`, async ({ request }) => {
      state.submissions.push((await request.json()) as never);
      await delay(200);
      return HttpResponse.json({ thank_you_message: null }, { status: 201 });
    }),
  );
  await openForm();
  await userEvent.click(screen.getByRole('radio', { name: '5 out of 5' }));
  const button = screen.getByRole('button', { name: /Send feedback/ });
  fireEvent.submit(button.closest('form') as HTMLFormElement);
  fireEvent.submit(button.closest('form') as HTMLFormElement);
  expect(await screen.findByRole('button', { name: /Sending/ })).toBeDisabled();
  await screen.findByRole('heading', { name: 'Thank you!' });
  expect(state.submissions).toHaveLength(1);
});

it.each([
  [429, { detail: 'Too many requests', code: 'RATE_LIMITED' }, /wait 30 seconds/],
  [400, { detail: '"How was the food?" is required', code: 'ANSWER_REQUIRED' }, /is required/],
  [404, { detail: 'Form not found', code: 'NOT_FOUND' }, /stopped accepting feedback/],
  [422, { detail: [{ loc: ['body', 'answers'], msg: 'bad', type: 'x' }] }, /could not be accepted/],
  [500, { detail: 'Internal server error', code: 'INTERNAL_ERROR' }, /on our side/],
  [0, null, /Check your connection/],
])('keeps the answers after a %s', async (status, body, message) => {
  servePublicForm();
  failSubmission(status, body, { 'Retry-After': '30' });
  await openForm();
  await userEvent.click(screen.getByRole('radio', { name: '3 out of 5' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Anything else?' }), 'Nice');
  await send();
  const alert = await screen.findByText(message);
  await waitFor(() => expect(alert.closest('[tabindex="-1"]')).toHaveFocus());
  expect(screen.getByRole('radio', { name: '3 out of 5' })).toBeChecked();
  expect(screen.getByRole('textbox', { name: 'Anything else?' })).toHaveValue('Nice');
  expect(screen.getByRole('button', { name: /Send feedback/ })).toBeEnabled();
});

it('says when the customer is offline', async () => {
  servePublicForm();
  failSubmission(0, null);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await openForm();
  await userEvent.click(screen.getByRole('radio', { name: '3 out of 5' }));
  await send();
  expect(await screen.findByText(/You seem to be offline/)).toBeInTheDocument();
});

it('asks for a reload when the form has changed', async () => {
  servePublicForm();
  failSubmission(400, { detail: 'The form has changed', code: 'UNKNOWN_QUESTION' });
  await openForm();
  await userEvent.click(screen.getByRole('radio', { name: '3 out of 5' }));
  await send();
  expect(await screen.findByText(/reload the page/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
});

// ---------- Contact details ----------

it('asks for optional contact details only when the form collects them', async () => {
  const state = servePublicForm(makePublicForm({ collect_contact: true }));
  await openForm();
  const group = screen.getByRole('group', { name: /contact details \(optional\)/ });
  expect(group).toHaveTextContent('Only the business sees them');
  const email = within(group).getByRole('textbox', { name: 'Email' });
  expect(email).not.toBeRequired();

  await userEvent.click(screen.getByRole('radio', { name: '5 out of 5' }));
  await userEvent.type(email, 'not-an-email');
  await send();
  await waitFor(() => expect(email).toHaveFocus());
  expect(email).toHaveAccessibleDescription(/check this email address/);
  expect(state.submissions).toEqual([]);

  await userEvent.clear(email);
  await userEvent.type(email, ' ann@example.com ');
  await userEvent.type(within(group).getByRole('textbox', { name: 'Name' }), 'Ann');
  await send();
  await screen.findByRole('heading', { name: 'Thank you!' });
  expect(state.submissions[0]).toMatchObject({
    customer_name: 'Ann',
    customer_email: 'ann@example.com',
  });
});

it('shows the server email error next to the field', async () => {
  servePublicForm(makePublicForm({ collect_contact: true }));
  failSubmission(400, { detail: 'Enter a valid email address', code: 'INVALID_EMAIL' });
  await openForm();
  await userEvent.click(screen.getByRole('radio', { name: '5 out of 5' }));
  const email = screen.getByRole('textbox', { name: 'Email' });
  await userEvent.type(email, 'ann@example.invalid');
  await send();
  await waitFor(() => expect(email).toHaveFocus());
  expect(email).toHaveAccessibleDescription(/check this email address/);
});
