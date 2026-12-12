import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { getReturnPath, safePath } from '../../components/auth/returnPath';
import { checkNewPassword } from '../../components/auth/validation';
import { getAccessToken } from '../../lib/tokens';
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

const submit = (name: string) => userEvent.click(screen.getByRole('button', { name }));

const fillLogin = async () => {
  await userEvent.type(await emailInput(), ' owner@example.com ');
  await userEvent.type(passwordInput(), 'secret pass');
  await submit('Log in');
};

const fillRegister = async () => {
  await userEvent.type(await emailInput(), 'owner@example.com');
  await userEvent.type(passwordInput(), 'long enough');
  await submit('Create account');
};

describe('login', () => {
  it('logs in with form data and returns to the page the visitor wanted', async () => {
    mockApi('get', '/auth/me', json(user));
    const login = mockApi('post', '/auth/login', json(tokens));
    openApp('/settings?tab=one');
    await emailInput();
    expect(path()).toBe('/login');

    await fillLogin();

    await waitFor(() => expect(path()).toBe('/settings?tab=one'));
    expect(Object.fromEntries(new URLSearchParams(login.mock.calls[0]?.[0]))).toEqual({
      username: 'owner@example.com',
      password: 'secret pass',
    });
    expect(getAccessToken()).toBe('access');
  });

  it('keeps the wanted page when the visitor registers instead', async () => {
    mockApi('get', '/auth/me', json(user));
    mockApi('post', '/auth/register', json(user, 201));
    mockApi('post', '/auth/login', json(tokens));
    openApp('/settings');
    await userEvent.click(await screen.findByRole('link', { name: 'Create an account' }));
    await screen.findByRole('heading', { name: 'Create account' });
    await fillRegister();
    await waitFor(() => expect(path()).toBe('/settings'));
  });

  it('shows inline errors, focuses the first and sends nothing', async () => {
    const login = mockApi('post', '/auth/login', json(tokens));
    openApp('/login');
    const email = await emailInput();
    expect(email).toHaveAttribute('autocomplete', 'username');
    expect(passwordInput()).toHaveAttribute('autocomplete', 'current-password');

    await submit('Log in');
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription('Enter your email address.');
    expect(passwordInput()).toHaveAccessibleDescription('Enter your password.');

    await userEvent.type(email, 'owner@example.com');
    expect(email).toBeValid();
    await submit('Log in');
    expect(passwordInput()).toHaveFocus();
    expect(login).not.toHaveBeenCalled();
  });

  it('announces wrong credentials without saying which part is wrong', async () => {
    mockApi('post', '/auth/login', () => apiError(401, 'No such user'));
    openApp('/login');
    await fillLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is not correct.',
    );
    expect(path()).toBe('/login');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  it('shows rate limit and connection errors', async () => {
    mockApi('post', '/auth/login', () => apiError(429, 'Too many requests. Please try again later.'));
    openApp('/login');
    await fillLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests');

    mockApi('post', '/auth/login', () => HttpResponse.error());
    await submit('Log in');
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('could not reach the server'),
    );
  });

  it('shows progress and submits once', async () => {
    let finish: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    mockApi('get', '/auth/me', json(user));
    const login = mockApi('post', '/auth/login', async () => {
      await pending;
      return HttpResponse.json(tokens);
    });
    openApp('/login');
    await fillLogin();
    expect(await screen.findByRole('button', { name: 'Logging in' })).toBeDisabled();
    await userEvent.type(passwordInput(), '{Enter}');
    finish();
    await waitFor(() => expect(path()).toBe('/dashboard'));
    expect(login).toHaveBeenCalledTimes(1);
  });

  it('can show the password', async () => {
    openApp('/login');
    await emailInput();
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput()).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput()).toHaveAttribute('type', 'password');
  });

  it.each(['/login', '/register'])('sends logged-in users away from %s', async (page) => {
    logIn();
    openApp(page);
    await waitFor(() => expect(path()).toBe('/dashboard'));
  });
});

describe('register', () => {
  it('creates the account and logs in', async () => {
    mockApi('get', '/auth/me', json(user));
    const register = mockApi('post', '/auth/register', json(user, 201));
    mockApi('post', '/auth/login', json(tokens));
    openApp('/register');
    await userEvent.type(await screen.findByRole('textbox', { name: /^Full name/ }), ' Olive ');
    await fillRegister();
    await waitFor(() => expect(path()).toBe('/dashboard'));
    expect(JSON.parse(register.mock.calls[0]?.[0] ?? '')).toEqual({
      email: 'owner@example.com',
      password: 'long enough',
      full_name: 'Olive',
    });
  });

  it('checks the password before sending', async () => {
    const register = mockApi('post', '/auth/register', json(user, 201));
    openApp('/register');
    await userEvent.type(await emailInput(), 'owner@example.com');
    expect(passwordInput()).toHaveAttribute('autocomplete', 'new-password');
    await userEvent.type(passwordInput(), 'short');
    await submit('Create account');
    expect(passwordInput()).toHaveFocus();
    expect(passwordInput()).toHaveAccessibleDescription(/Use at least 8 characters/);
    expect(register).not.toHaveBeenCalled();
  });

  it('puts server errors on their fields', async () => {
    mockApi('post', '/auth/register', () => apiError(409, 'This email is already registered'));
    openApp('/register');
    await fillRegister();
    await waitFor(async () =>
      expect(await emailInput()).toHaveAccessibleDescription('This email is already registered'),
    );
    expect(await emailInput()).toHaveFocus();

    mockApi(
      'post',
      '/auth/register',
      json({ detail: [{ loc: ['body', 'password'], msg: 'Too common', type: 'x' }] }, 422),
    );
    await submit('Create account');
    await waitFor(() => expect(passwordInput()).toHaveAccessibleDescription(/Too common/));
    expect(passwordInput()).toHaveFocus();
  });

  it('asks to log in when only the login after it fails', async () => {
    mockApi('post', '/auth/register', json(user, 201));
    mockApi('post', '/auth/login', () => apiError(429, 'Slow down'));
    openApp('/register');
    await fillRegister();
    expect(await screen.findByText(/Your account was created/)).toBeInTheDocument();
    expect(path()).toBe('/login');
    expect(await emailInput()).toHaveValue('owner@example.com');
  });
});

describe('rules', () => {
  it('limits new passwords to 8 characters and 72 bytes', () => {
    expect(checkNewPassword('a'.repeat(7))).toMatch(/at least 8/);
    expect(checkNewPassword('a'.repeat(8))).toBeUndefined();
    expect(checkNewPassword('a'.repeat(72))).toBeUndefined();
    expect(checkNewPassword('a'.repeat(73))).toMatch(/too long/);
    expect(checkNewPassword('é'.repeat(37))).toMatch(/too long/);
  });

  it('only returns to pages inside the app', () => {
    expect(safePath('/forms/7?tab=qr')).toBe('/forms/7?tab=qr');
    for (const bad of [null, '', 'https://evil.test', '//evil.test', '/\\evil.test', '/login?a=1']) {
      expect(safePath(bad)).toBe('/dashboard');
    }
    expect(getReturnPath({ from: { pathname: '/forms', search: '?a=1', hash: '#b' } })).toBe(
      '/forms?a=1#b',
    );
    expect(getReturnPath('nonsense')).toBe('/dashboard');
  });
});
