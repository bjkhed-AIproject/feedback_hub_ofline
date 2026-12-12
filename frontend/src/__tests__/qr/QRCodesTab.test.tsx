import { useQuery } from '@tanstack/react-query';
import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { QRCodesTab } from '../../components/qr/QRCodesTab';
import { queryKeys } from '../../lib/queryKeys';
import { toaster } from '../../lib/toast';
import { setTokens } from '../../lib/tokens';
import { API_BASE_URL } from '../../services/api';
import type { Form, QRCode } from '../../types';
import { makeForm } from '../forms/helpers';
import { server } from '../mocks/server';
import { renderWithProviders } from '../utils';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 5000 });

const LIST_URL = `${API_BASE_URL}/forms/7/qr-codes`;
const IMAGE_URL = `${API_BASE_URL}/qr-codes/:id/image`;

const makeQRCode = (values: Partial<QRCode> = {}): QRCode => ({
  id: 3,
  form_id: 7,
  label: 'Table 5',
  url: 'https://feedback.example.com/f/pub-7?src=tok3',
  scan_count: 12,
  response_count: 1,
  created_at: '2026-03-01T12:00:00Z',
  ...values,
});

const serveList = (...qrCodes: QRCode[]) =>
  server.use(http.get(LIST_URL, () => HttpResponse.json(qrCodes)));

const openTab = (form: Partial<Form> = {}) =>
  renderWithProviders(
    <StrictMode>
      <QRCodesTab form={makeForm({ status: 'published', ...form })} />
    </StrictMode>,
  );

let liveUrls: Set<string>;
let imageRequests: string[];
let downloads: { name: string; href: string }[];

/** Reports every observed element as visible. */
class VisibleObserver {
  private readonly notify: IntersectionObserverCallback;
  constructor(notify: IntersectionObserverCallback) {
    this.notify = notify;
  }
  observe(target: Element): void {
    const entry = { target, isIntersecting: true } as IntersectionObserverEntry;
    // Browsers report after observe() has returned.
    queueMicrotask(() => this.notify([entry], this as unknown as IntersectionObserver));
  }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}

beforeEach(() => {
  // The toaster is shared and shows at most four, so earlier tests could hide new ones.
  toaster.remove();
  liveUrls = new Set();
  imageRequests = [];
  downloads = [];
  let count = 0;
  // jsdom has no object URLs.
  URL.createObjectURL = () => {
    count += 1;
    const url = `blob:test/${count}`;
    liveUrls.add(url);
    return url;
  };
  URL.revokeObjectURL = (url) => void liveUrls.delete(url);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, href: this.href });
  });
  vi.stubGlobal('IntersectionObserver', VisibleObserver);
  server.use(
    http.get(IMAGE_URL, ({ request }) => {
      const { pathname, searchParams } = new URL(request.url);
      imageRequests.push(`${pathname.replace('/api/v1', '')} ${searchParams.get('format')}`);
      return new HttpResponse('image', { headers: { 'Content-Type': 'image/png' } });
    }),
  );
});

it('lists the codes with their image, counts and link', async () => {
  serveList(makeQRCode(), makeQRCode({ id: 4, label: 'Front desk', scan_count: 1 }));
  openTab();
  expect(screen.getByRole('status')).toHaveTextContent('Loading the QR codes');
  expect(await screen.findByRole('heading', { name: 'Table 5' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'QR codes (2)' })).toBeInTheDocument();
  expect(screen.getByText('12 scans')).toBeInTheDocument();
  expect(screen.getByText('1 scan')).toBeInTheDocument();
  expect(screen.getAllByText('1 response')).toHaveLength(2);
  expect(screen.getByLabelText('Link for Table 5')).toHaveValue(makeQRCode().url);
  expect(await screen.findByRole('img', { name: 'QR code for Front desk' })).toBeInTheDocument();
  expect(screen.queryByText(/cannot open/)).not.toBeInTheDocument();
});

it('loads images with the login and manages object URLs under StrictMode', async () => {
  let authorization: string | null = null;
  setTokens({ access_token: 'access', refresh_token: 'refresh' });
  serveList(makeQRCode());
  server.use(
    http.get(`${API_BASE_URL}/auth/me`, () => new HttpResponse(null, { status: 500 })),
    http.get(IMAGE_URL, ({ request }) => {
      authorization = request.headers.get('Authorization');
      return new HttpResponse('image');
    }),
  );
  const { unmount } = openTab();
  const image = await screen.findByRole('img', { name: 'QR code for Table 5' });
  expect(authorization).toBe('Bearer access');
  expect([...liveUrls]).toEqual([image.getAttribute('src')]);
  unmount();
  expect(liveUrls.size).toBe(0);
});

it('retries an image that failed without affecting the others', async () => {
  let fails = true;
  serveList(makeQRCode(), makeQRCode({ id: 4, label: 'Front desk' }));
  server.use(
    http.get(`${API_BASE_URL}/qr-codes/3/image`, () =>
      fails ? new HttpResponse(null, { status: 500 }) : new HttpResponse('image'),
    ),
  );
  openTab();
  const retry = await screen.findByRole('button', {
    name: 'Try again to load the image for Table 5',
  });
  expect(await screen.findByRole('img', { name: 'QR code for Front desk' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Print Table 5' })).toBeDisabled();
  fails = false;
  await userEvent.click(retry);
  expect(await screen.findByRole('img', { name: 'QR code for Table 5' })).toBeInTheDocument();
});

it('downloads both formats with a file name from the label', async () => {
  serveList(makeQRCode({ label: 'Bar / "left"' }));
  openTab();
  await screen.findByRole('img', { name: /^QR code for/ });
  await userEvent.click(screen.getByRole('button', { name: 'Download PNG for Bar / "left"' }));
  await waitFor(() => expect(downloads).toHaveLength(1));
  // The preview is reused.
  expect(imageRequests).toEqual(['/qr-codes/3/image png']);

  await userEvent.click(screen.getByRole('button', { name: 'Download SVG for Bar / "left"' }));
  await waitFor(() => expect(downloads).toHaveLength(2));
  expect(imageRequests).toEqual(['/qr-codes/3/image png', '/qr-codes/3/image svg']);
  expect(downloads.map(({ name }) => name)).toEqual(['qr-Bar left.png', 'qr-Bar left.svg']);
});

it('reports a failed download', async () => {
  serveList(makeQRCode());
  openTab();
  await screen.findByRole('img', { name: 'QR code for Table 5' });
  server.use(http.get(IMAGE_URL, () => new HttpResponse(null, { status: 404 })));
  await userEvent.click(screen.getByRole('button', { name: 'Download SVG for Table 5' }));
  expect(await screen.findByText('Could not download the image')).toBeInTheDocument();
  expect(downloads).toEqual([]);
});

it('copies the link, or selects it when the browser refuses', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText');
  serveList(makeQRCode());
  openTab();
  const copy = await screen.findByRole('button', { name: 'Copy link for Table 5' });
  await user.click(copy);
  expect(writeText).toHaveBeenCalledWith(makeQRCode().url);
  expect(await screen.findByText('Link copied')).toBeInTheDocument();

  writeText.mockRejectedValueOnce(new Error('Not allowed'));
  await user.click(copy);
  expect(await screen.findByText('Copy the selected link')).toBeInTheDocument();
  const input = screen.getByLabelText<HTMLInputElement>('Link for Table 5');
  expect(input.selectionEnd).toBe(makeQRCode().url.length);
});

it('creates the first code from the empty state', async () => {
  const qrCodes: QRCode[] = [];
  let body: unknown;
  server.use(
    http.get(LIST_URL, () => HttpResponse.json(qrCodes)),
    http.post(LIST_URL, async ({ request }) => {
      body = await request.json();
      qrCodes.push(makeQRCode());
      return HttpResponse.json(makeQRCode(), { status: 201 });
    }),
  );
  openTab();
  expect(await screen.findByText('No QR codes yet')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Create QR code' }));
  const dialog = await screen.findByRole('dialog', { name: 'Create a QR code' });
  await userEvent.type(within(dialog).getByLabelText(/Label/), '  Table 5 {Enter}');
  expect(await screen.findByRole('heading', { name: 'Table 5' })).toBeInTheDocument();
  expect(body).toEqual({ label: 'Table 5' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('validates the label and shows server errors', async () => {
  let requests = 0;
  serveList();
  server.use(
    http.post(LIST_URL, () => {
      requests += 1;
      return requests === 1
        ? HttpResponse.json(
            {
              detail: [
                { loc: ['body', 'label'], msg: 'Value error, Not a good label', type: 'value_error' },
              ],
            },
            { status: 422 },
          )
        : HttpResponse.json(
            { detail: 'A form can have at most 200 QR codes', code: 'QR_CODE_LIMIT_REACHED' },
            { status: 409 },
          );
    }),
  );
  openTab();
  await userEvent.click(await screen.findByRole('button', { name: 'Create QR code' }));
  const dialog = within(await screen.findByRole('dialog'));
  const input = dialog.getByLabelText(/Label/);
  const submit = dialog.getByRole('button', { name: 'Create' });

  await userEvent.type(input, '   ');
  await userEvent.click(submit);
  expect(await dialog.findByText('Enter a label.')).toBeInTheDocument();
  expect(input).toHaveFocus();

  fireEvent.change(input, { target: { value: 'a'.repeat(101) } });
  await userEvent.click(submit);
  expect(await dialog.findByText('Use at most 100 characters.')).toBeInTheDocument();
  expect(requests).toBe(0);

  // 100 characters, although JavaScript counts 200.
  fireEvent.change(input, { target: { value: '\u{1F600}'.repeat(100) } });
  await userEvent.click(submit);
  expect(await dialog.findByText('Not a good label')).toBeInTheDocument();

  await userEvent.click(submit);
  expect(await dialog.findByText('A form can have at most 200 QR codes')).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

const openDelete = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Table 5' }));
  return within(await screen.findByRole('alertdialog'));
};

it.each([204, 404])('deletes after confirmation, also when the API answers %i', async (status) => {
  const qrCodes = [makeQRCode(), makeQRCode({ id: 4, label: 'Front desk' })];
  const loads = { responses: 0, analytics: 0 };
  server.use(
    http.get(LIST_URL, () => HttpResponse.json(qrCodes)),
    http.delete(`${API_BASE_URL}/qr-codes/3`, () => {
      qrCodes.shift();
      return status === 204
        ? new HttpResponse(null, { status })
        : HttpResponse.json({ detail: 'QR code not found', code: 'NOT_FOUND' }, { status });
    }),
  );
  function OtherModules() {
    const count = (key: keyof typeof loads) => () => {
      loads[key] += 1;
      return loads[key];
    };
    useQuery({ queryKey: queryKeys.responses.list(7), queryFn: count('responses') });
    useQuery({ queryKey: queryKeys.analytics.qrCodes(), queryFn: count('analytics') });
    return null;
  }
  renderWithProviders(
    <>
      <OtherModules />
      <QRCodesTab form={makeForm({ status: 'published' })} />
    </>,
  );
  const dialog = await openDelete();
  expect(dialog.getByText(/still open the form.*no longer be tracked under .Table 5/)).toBeVisible();
  expect(dialog.getByText(/already received are kept/)).toBeVisible();
  await userEvent.click(dialog.getByRole('button', { name: 'Delete QR code' }));
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: 'Table 5' })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('heading', { name: 'Front desk' })).toBeInTheDocument();
  await waitFor(() => expect(loads).toEqual({ responses: 2, analytics: 2 }));
});

it('keeps the code when deleting is cancelled or fails', async () => {
  let requests = 0;
  serveList(makeQRCode());
  server.use(
    http.delete(`${API_BASE_URL}/qr-codes/3`, () => {
      requests += 1;
      return new HttpResponse(null, { status: 500 });
    }),
  );
  openTab();
  await userEvent.click((await openDelete()).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(requests).toBe(0);

  await userEvent.click((await openDelete()).getByRole('button', { name: 'Delete QR code' }));
  await waitFor(() => expect(requests).toBe(1));
  expect(await screen.findByText('Could not delete the QR code')).toBeInTheDocument();
  expect(requests).toBe(1);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
});

it('prints one code with the form title, again if asked', async () => {
  const print = vi.fn();
  vi.stubGlobal('print', print);
  serveList(makeQRCode());
  openTab();
  await screen.findByRole('img', { name: 'QR code for Table 5' });
  const sheet = () => document.querySelector<HTMLElement>('body > [data-print-sheet]');

  for (const times of [1, 2]) {
    await userEvent.click(screen.getByRole('button', { name: 'Print Table 5' }));
    await waitFor(() => expect(sheet()?.querySelector('img[src]')).toBeTruthy());
    expect(sheet()).toHaveTextContent('Lunch surveyScan to leave feedbackTable 5');
    // Not before the image is there.
    expect(print).toHaveBeenCalledTimes(times - 1);
    const image = sheet()?.querySelector('img');
    if (!image) throw new Error('No image');
    fireEvent.load(image);
    expect(print).toHaveBeenCalledTimes(times);
    fireEvent(window, new Event('afterprint'));
    await waitFor(() => expect(sheet()).toBeNull());
  }
  // Only the preview's URL is left.
  expect(liveUrls.size).toBe(1);
});

it.each(['http://localhost:3000', 'http://127.0.0.1:3000'])(
  'warns that phones cannot open %s',
  async (origin) => {
    serveList(makeQRCode({ url: `${origin}/f/pub-7?src=tok3` }));
    openTab();
    expect(await screen.findByText('Phones cannot open these QR codes')).toBeInTheDocument();
    expect(screen.getByText('FRONTEND_URL')).toBeInTheDocument();
  },
);

it.each([
  ['draft', /still a draft/],
  ['closed', /It is closed/],
] as const)('warns when the form is %s', async (status, message) => {
  serveList();
  openTab({ status });
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(screen.getByText('Customers cannot open this form yet')).toBeInTheDocument();
});

it('offers a retry when the list cannot be loaded', async () => {
  server.use(http.get(LIST_URL, () => new HttpResponse(null, { status: 500 })));
  openTab();
  expect(await screen.findByText('Could not load the QR codes')).toBeInTheDocument();
  serveList(makeQRCode());
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Table 5' })).toBeInTheDocument();
});
