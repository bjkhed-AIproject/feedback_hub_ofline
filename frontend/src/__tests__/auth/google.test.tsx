import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveOAuthRequest, takeOAuthRequest } from '../../components/auth/googleOAuth';
import { getAccessToken, getRefreshToken, setTokens } from '../../lib/tokens';
import { authService } from '../../services/authService';
import { apiError, json, mockApi, openApp, path, tokens, user } from './helpers';

const googleButton = () => screen.findByRole('button', { name: 'Continue with Google' });

describe('Google button', () => {
  const goTo = vi.fn<(url: string) => void>();
  beforeEach(() => {
    goTo.mockClear();
    vi.spyOn(authService, 'goTo').mockImplementation(goTo);
    mockApi('get', '/auth/providers', json({ google: true }));
  });

  it('is hidden when the server does not offer Google sign-in', async () => {
    mockApi('get', '/auth/providers', json({ google: false }));
    openApp('/login');
    expect(await screen.findByRole('button', { name: /log in|sign in/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
    expect(screen.queryByText('or')).not.toBeInTheDocument();
  });

  it('remembers state and destination, then opens Google', async () => {
    mockApi(
      'get',
      '/auth/google',
      json({ authorization_url: 'https://accounts.google.com/x', state: 'signed' }),
    );
    openApp('/settings?tab=one');
    await userEvent.click(await googleButton());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('https://accounts.google.com/x'));
    expect(takeOAuthRequest()).toEqual({ state: 'signed', returnTo: '/settings?tab=one' });
  });

  it('explains that Google is not set up', async () => {
    mockApi('get', '/auth/google', () => apiError(503, 'GOOGLE_CLIENT_ID missing'));
    openApp('/login');
    await userEvent.click(await googleButton());
    expect(await screen.findByRole('alert')).toHaveTextContent("Google sign-in isn't set up");
    expect(screen.queryByText(/GOOGLE_CLIENT_ID/)).not.toBeInTheDocument();
    expect(await googleButton()).toBeEnabled();
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe('Google callback', () => {
  it('logs in once under StrictMode and opens the original page', async () => {
    mockApi('get', '/auth/me', json(user));
    const callback = mockApi('post', '/auth/google/callback', json(tokens));
    saveOAuthRequest('signed', '/settings?tab=one');
    openApp('/auth/callback?code=abc&state=signed');

    await waitFor(() => expect(path()).toBe('/settings?tab=one'));
    expect(callback).toHaveBeenCalledTimes(1);
    expect(JSON.parse(callback.mock.calls[0]?.[0] ?? '')).toEqual({ code: 'abc', state: 'signed' });
    expect(getAccessToken()).toBe('access');
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([
    ['a different state', 'other', '?code=abc&state=signed'],
    ['no stored state', null, '?code=abc&state=signed'],
    ['no state in the URL', 'signed', '?code=abc'],
    ['an empty state', '', '?code=abc&state='],
    ['no code', 'signed', '?state=signed'],
  ])('rejects %s without calling the API', async (_name, stored, search) => {
    const callback = mockApi('post', '/auth/google/callback', json(tokens));
    if (stored !== null) saveOAuthRequest(stored, '/forms');
    openApp(`/auth/callback${search}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('This sign-in link is not valid');
    expect(callback).not.toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Back to login' })).toHaveAttribute('href', '/login');
  });

  it.each([
    ['access_denied', 'cancelled'],
    ['server_error', 'did not work'],
  ])('handles error=%s from Google', async (code, text) => {
    const callback = mockApi('post', '/auth/google/callback', json(tokens));
    saveOAuthRequest('signed', '/forms');
    openApp(`/auth/callback?error=${code}&state=signed`);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(callback).not.toHaveBeenCalled();
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([
    [503, "isn't set up"],
    [400, 'Login expired'],
  ])('shows a %i answer from the API', async (status, text) => {
    mockApi('post', '/auth/google/callback', () => apiError(status, 'Login expired'));
    saveOAuthRequest('signed', '/forms');
    openApp('/auth/callback?code=abc&state=signed');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('is not disturbed by an old session that has expired', async () => {
    setTokens({ access_token: 'old', refresh_token: 'old' });
    const me = vi.fn(() =>
      getAccessToken() === 'access'
        ? HttpResponse.json(user)
        : apiError(401, 'Not authenticated'),
    );
    mockApi('get', '/auth/me', me);
    mockApi('post', '/auth/refresh', () => apiError(401, 'Expired'));
    mockApi('post', '/auth/google/callback', json(tokens));
    saveOAuthRequest('signed', '/settings');
    openApp('/auth/callback?code=abc&state=signed');
    await waitFor(() => expect(path()).toBe('/settings'));
    expect(getRefreshToken()).toBe('refresh');
  });
});
