import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from '../lib/tokens';
import {
  API_BASE_URL,
  api,
  getErrorCode,
  getErrorMessage,
  getErrorStatus,
  getFieldErrors,
  onAuthFailure,
  publicApi,
} from '../services/api';
import { server } from './mocks/server';

const url = (path: string) => `${API_BASE_URL}${path}`;
const unauthorized = () =>
  HttpResponse.json({ detail: 'Not authenticated', code: 'unauthorized' }, { status: 401 });
const newTokens = () =>
  HttpResponse.json({ access_token: 'new', refresh_token: 'refresh-2', token_type: 'bearer' });

/** Accepts only the token "new". */
const protectedHandler = http.get(url('/forms'), ({ request }) =>
  request.headers.get('Authorization') === 'Bearer new'
    ? HttpResponse.json({ ok: true })
    : unauthorized(),
);

const onFailure = vi.fn();
let unsubscribe: () => void;

beforeEach(() => {
  onFailure.mockClear();
  unsubscribe = onAuthFailure(onFailure);
  setTokens({ access_token: 'old', refresh_token: 'refresh-1' });
});
afterEach(() => unsubscribe());

describe('token refresh', () => {
  it('shares one refresh between concurrent 401s and repeats each request', async () => {
    const bodies: unknown[] = [];
    server.use(
      protectedHandler,
      http.post(url('/auth/refresh'), async ({ request }) => {
        bodies.push(await request.json());
        return newTokens();
      }),
    );

    const results = await Promise.all([api.get('/forms'), api.get('/forms'), api.get('/forms')]);

    expect(results.map((result) => result.status)).toEqual([200, 200, 200]);
    expect(bodies).toEqual([{ refresh_token: 'refresh-1' }]);
    expect(getRefreshToken()).toBe('refresh-2');
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('clears the session when the refresh is rejected', async () => {
    server.use(protectedHandler, http.post(url('/auth/refresh'), unauthorized));

    const results = await Promise.allSettled([api.get('/forms'), api.get('/forms')]);

    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(onFailure).toHaveBeenCalled();
  });

  it.each([429, 503, 'offline'])('keeps the session when the refresh fails with %s', async (kind) => {
    server.use(
      protectedHandler,
      http.post(url('/auth/refresh'), () =>
        typeof kind === 'number' ? new HttpResponse(null, { status: kind }) : HttpResponse.error(),
      ),
    );

    const error = await api.get('/forms').catch((reason: unknown) => reason);

    expect(getErrorStatus(error)).toBe(typeof kind === 'number' ? kind : undefined);
    expect(getRefreshToken()).toBe('refresh-1');
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('waits for another tab that is already refreshing', async () => {
    const refresh = vi.fn(unauthorized);
    server.use(protectedHandler, http.post(url('/auth/refresh'), refresh));
    const locks = {
      request: async (_name: string, callback: () => Promise<string>) => {
        setTokens({ access_token: 'new', refresh_token: 'refresh-2' });
        return callback();
      },
    };
    Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });

    try {
      expect((await api.get('/forms')).status).toBe(200);
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not restore a session that was ended during the refresh', async () => {
    server.use(
      protectedHandler,
      http.post(url('/auth/refresh'), () => {
        clearTokens();
        return newTokens();
      }),
    );
    await expect(api.get('/forms')).rejects.toThrow();
    expect(getAccessToken()).toBeNull();
  });

  it('uses the tokens of another tab that refreshed first', async () => {
    server.use(
      protectedHandler,
      http.post(url('/auth/refresh'), () => {
        setTokens({ access_token: 'new', refresh_token: 'other-tab' });
        return unauthorized();
      }),
    );
    expect((await api.get('/forms')).status).toBe(200);
    expect(getRefreshToken()).toBe('other-tab');
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('repeats a request only once', async () => {
    let calls = 0;
    server.use(
      http.get(url('/forms'), () => {
        calls += 1;
        return unauthorized();
      }),
      http.post(url('/auth/refresh'), newTokens),
    );
    await expect(api.get('/forms')).rejects.toMatchObject({ response: { status: 401 } });
    expect(calls).toBe(2);
  });

  it('does not refresh after a failed login', async () => {
    let refreshes = 0;
    server.use(
      http.post(url('/auth/login'), unauthorized),
      http.post(url('/auth/refresh'), () => {
        refreshes += 1;
        return newTokens();
      }),
    );
    await expect(api.post('/auth/login')).rejects.toMatchObject({ response: { status: 401 } });
    expect(refreshes).toBe(0);
    expect(getAccessToken()).toBe('old');
  });

  it('publicApi sends no token and ignores 401', async () => {
    let header: string | null = 'unset';
    server.use(
      http.get(url('/public/forms/x'), ({ request }) => {
        header = request.headers.get('Authorization');
        return unauthorized();
      }),
    );
    await expect(publicApi.get('/public/forms/x')).rejects.toThrow();
    expect(header).toBeNull();
    expect(getAccessToken()).toBe('old');
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('error messages', () => {
  const failWith = async (body: Record<string, unknown>, status: number): Promise<unknown> => {
    server.use(http.get(url('/broken'), () => HttpResponse.json(body, { status })));
    return publicApi.get('/broken').catch((error: unknown) => error);
  };

  it('uses detail and code', async () => {
    const error = await failWith({ detail: 'Email is taken', code: 'email_taken' }, 409);
    expect(getErrorMessage(error)).toBe('Email is taken');
    expect(getErrorCode(error)).toBe('email_taken');
  });

  it('reads 422 responses', async () => {
    const error = await failWith(
      {
        detail: [
          { loc: ['body', 'email'], msg: 'Value error, not an email', type: 'value_error' },
          { loc: ['body', 'questions', 0, 'label'], msg: 'Field required', type: 'missing' },
        ],
      },
      422,
    );
    expect(getErrorMessage(error)).toBe('Email: not an email. Questions 1 label: Field required');
    expect(getFieldErrors(error)).toEqual({
      email: 'not an email',
      'questions.0.label': 'Field required',
    });
  });

  it('falls back by status, and for a lost connection', async () => {
    expect(getErrorMessage(await failWith({ error: 'x' }, 429))).toMatch(/Too many attempts/);
    server.use(http.get(url('/broken'), () => HttpResponse.error()));
    const offline = await publicApi.get('/broken').catch((error: unknown) => error);
    expect(getErrorMessage(offline)).toMatch(/could not reach the server/);
    expect(getErrorMessage(new Error('internal'), 'Fallback')).toBe('Fallback');
  });
});
