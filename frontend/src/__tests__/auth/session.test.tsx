import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ProtectedRoute } from '../../components/auth/ProtectedRoute';
import { useAuth } from '../../hooks/useAuth';
import { getAccessToken, getRefreshToken, setTokens } from '../../lib/tokens';
import { renderWithProviders } from '../utils';
import {
  apiError,
  emailInput,
  json,
  logIn,
  mockApi,
  openApp,
  passwordInput,
  path,
  tokens,
  user,
} from './helpers';

const main = async () => within(await screen.findByRole('main'));

describe('stored session', () => {
  it.each([
    ['a lost connection', () => HttpResponse.error()],
    ['a server error', () => apiError(500, 'Internal error')],
  ])('offers a retry after %s and keeps the tokens', async (_name, respond) => {
    setTokens(tokens);
    mockApi('get', '/auth/me', respond);
    openApp('/settings');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not check your session');
    expect(path()).toBe('/settings');
    expect(getRefreshToken()).toBe('refresh');

    mockApi('get', '/auth/me', json(user));
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });

  it('goes to login when the session has expired', async () => {
    setTokens(tokens);
    mockApi('get', '/auth/me', () => apiError(401, 'Expired'));
    mockApi('post', '/auth/refresh', () => apiError(401, 'Expired'));
    openApp('/settings');
    await emailInput();
    expect(path()).toBe('/login');
    expect(getAccessToken()).toBeNull();
  });

  it('logs out when another tab does', async () => {
    logIn();
    openApp('/settings');
    await screen.findByRole('heading', { name: 'Settings' });
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'refresh_token', newValue: null }));
    });
    await waitFor(() => expect(path()).toBe('/login'));
  });
});

describe('log out', () => {
  it.each([
    ['works', () => new HttpResponse(null, { status: 204 })],
    ['fails', () => apiError(500, 'Internal error')],
    ['is not reachable', () => HttpResponse.error()],
  ])('clears the session and cached data when the server call %s', async (_name, respond) => {
    logIn();
    const revoke = mockApi('post', '/auth/logout', respond);
    let queryClient: QueryClient | undefined;
    function Probe() {
      const { logout } = useAuth();
      queryClient = useQueryClient();
      return <button onClick={() => void logout()}>Leave</button>;
    }
    renderWithProviders(
      <ProtectedRoute>
        <Probe />
      </ProtectedRoute>,
      // The route only exists for logged-in users, so the redirect ends on an empty page.
      { route: '/private', path: '/private' },
    );
    const leave = await screen.findByRole('button', { name: 'Leave' });
    queryClient?.setQueryData(['forms'], ['secret form']);

    await userEvent.click(leave);

    await waitFor(() => expect(revoke).toHaveBeenCalledWith('{"refresh_token":"refresh"}'));
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(queryClient?.getQueryCache().getAll()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Leave' })).not.toBeInTheDocument();
  });

  it('does not send the next user to the last page of the previous one', async () => {
    logIn();
    mockApi('post', '/auth/logout', () => new HttpResponse(null, { status: 204 }));
    mockApi('post', '/auth/login', json(tokens));
    openApp('/settings');
    await userEvent.click(await (await main()).findByRole('button', { name: 'Log out' }));
    await userEvent.type(await emailInput(), 'next@example.com');
    await userEvent.type(passwordInput(), 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(path()).toBe('/dashboard'));
  });
});

describe('profile', () => {
  const nameInput = () => screen.findByRole('textbox', { name: 'Full name' });

  it('shows the account and saves the name', async () => {
    logIn();
    const save = mockApi('put', '/auth/me', json({ ...user, full_name: 'Nina New' }));
    openApp('/profile');
    const name = await nameInput();
    expect(name).toHaveValue('Olive Owner');
    expect(name).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue(user.email);
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('readonly');
    expect((await main()).getByText('OO')).toBeInTheDocument();

    await userEvent.clear(name);
    await userEvent.type(name, ' Nina New ');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Profile saved')).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith('{"full_name":"Nina New"}');
    const sidebar = within(screen.getByRole('complementary'));
    expect(sidebar.getByText('Nina New')).toBeInTheDocument();
  });

  it('shows the avatar picture', async () => {
    logIn({ ...user, avatar_url: 'https://example.com/me.png' });
    openApp('/profile');
    await nameInput();
    const image = document.querySelector('img');
    expect(image).toHaveAttribute('src', 'https://example.com/me.png');
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it('keeps the typed name when saving fails', async () => {
    logIn();
    mockApi('put', '/auth/me', () => apiError(500, 'Database is down'));
    openApp('/profile');
    await userEvent.type(await nameInput(), ' II');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down');
    expect(await nameInput()).toHaveValue('Olive Owner II');
  });

  it('refuses a name that is too long', async () => {
    logIn({ ...user, full_name: 'x'.repeat(256) });
    const save = mockApi('put', '/auth/me', json(user));
    openApp('/profile');
    const name = await nameInput();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription('Use at most 255 characters.');
    expect(save).not.toHaveBeenCalled();
  });
});

it('settings change the color mode and link to the profile', async () => {
  logIn();
  openApp('/settings');
  expect(await screen.findByRole('radio', { name: 'Same as my device' })).toBeChecked();
  await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
  expect(localStorage.getItem('color_mode')).toBe('dark');
  expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/profile');
});
