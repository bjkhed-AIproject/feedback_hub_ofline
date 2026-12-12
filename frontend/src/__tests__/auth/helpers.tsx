import { configure, render, screen } from '@testing-library/react';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { StrictMode } from 'react';
import { vi } from 'vitest';
import App from '../../App';
import { setTokens } from '../../lib/tokens';
import { API_BASE_URL } from '../../services/api';
import type { Token, User } from '../../types';
import { server } from '../mocks/server';

// The first test in a file loads the page's code, which can take longer than the default second.
configure({ asyncUtilTimeout: 5000 });

export const url = (path: string) => `${API_BASE_URL}${path}`;

export const user: User = {
  id: 1,
  email: 'owner@example.com',
  full_name: 'Olive Owner',
  avatar_url: null,
  is_verified: false,
  created_at: '2026-01-01T00:00:00Z',
};

export const tokens: Token = {
  access_token: 'access',
  refresh_token: 'refresh',
  token_type: 'bearer',
};

export const apiError = (status: number, detail: string, code = 'ERROR') =>
  HttpResponse.json({ detail, code }, { status });

type Method = 'get' | 'post' | 'put';

/** Mocks an endpoint and records the body of every request to it. */
export const mockApi = (
  method: Method,
  path: string,
  respond: () => Response | Promise<Response>,
): ReturnType<typeof vi.fn<(body: string) => void>> => {
  const calls = vi.fn<(body: string) => void>();
  server.use(
    http[method](url(path), async ({ request }) => {
      calls(await request.text());
      return respond();
    }),
  );
  return calls;
};

export const json = (body: JsonBodyType, status = 200) => () =>
  HttpResponse.json(body, { status });

/** The whole app, as in main.tsx. */
export const openApp = (path: string): void => {
  window.history.pushState(null, '', path);
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

/** Stores a session that the mocked API accepts. */
export const logIn = (as: User = user): void => {
  setTokens(tokens);
  mockApi('get', '/auth/me', json(as));
};

export const emailInput = () => screen.findByRole('textbox', { name: /^Email/ });
export const passwordInput = () => screen.getByLabelText(/^Password/, { selector: 'input' });
export const path = () => window.location.pathname + window.location.search;
