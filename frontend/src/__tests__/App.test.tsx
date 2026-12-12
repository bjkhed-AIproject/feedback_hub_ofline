import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import App from '../App';
import { getAccessToken, setTokens } from '../lib/tokens';
import { API_BASE_URL } from '../services/api';
import type { User } from '../types';
import { server } from './mocks/server';

const user: User = {
  id: 1,
  email: 'owner@example.com',
  full_name: 'Olive Owner',
  avatar_url: null,
  is_verified: false,
  created_at: '2026-01-01T00:00:00Z',
};

const openApp = (path: string) => {
  window.history.pushState({}, '', path);
  render(<App />);
};

const logIn = () => {
  setTokens({ access_token: 'access', refresh_token: 'refresh' });
  server.use(http.get(`${API_BASE_URL}/auth/me`, () => HttpResponse.json(user)));
};

it('sends visitors from / to the login page', async () => {
  openApp('/');
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
});

it('shows a 404 page', async () => {
  openApp('/nothing/here');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
});

it('opens the public form without checking the session', async () => {
  let checks = 0;
  server.use(
    http.get(`${API_BASE_URL}/auth/me`, () => {
      checks += 1;
      return new HttpResponse(null, { status: 401 });
    }),
  );
  setTokens({ access_token: 'stale', refresh_token: 'stale' });
  openApp('/f/abc123?src=token');
  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(checks).toBe(0);
  expect(getAccessToken()).toBe('stale');
  expect(window.location.pathname).toBe('/f/abc123');
});

// Checks routing only, not page content, so Phase 2 can replace the pages freely.
it.each([
  '/dashboard',
  '/forms',
  '/forms/new',
  '/forms/7',
  '/forms/7/edit',
  '/settings',
  '/profile',
])('opens %s inside the app layout for a logged-in user', async (path) => {
  logIn();
  openApp(path);
  expect(await screen.findByRole('complementary')).toBeInTheDocument();
  expect(window.location.pathname).toBe(path);
  expect(screen.queryByRole('heading', { name: 'Page not found' })).not.toBeInTheDocument();
});

it('logs out from the navigation', async () => {
  logIn();
  let revoked: unknown;
  server.use(
    http.post(`${API_BASE_URL}/auth/logout`, async ({ request }) => {
      revoked = await request.json();
      return new HttpResponse(null, { status: 204 });
    }),
  );
  openApp('/settings');

  const sidebar = await screen.findByRole('complementary');
  expect(within(sidebar).getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await userEvent.click(within(sidebar).getByRole('button', { name: 'Log out' }));

  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(getAccessToken()).toBeNull();
  await waitFor(() => expect(revoked).toEqual({ refresh_token: 'refresh' }));
});
