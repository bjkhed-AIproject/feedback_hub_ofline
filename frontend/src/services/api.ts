import axios, { type InternalAxiosRequestConfig } from 'axios';
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from '../lib/tokens';
import type { Token, ValidationErrorItem } from '../types';

declare module 'axios' {
  interface InternalAxiosRequestConfig {
    /** Set once a request has been repeated after a 401, so it is never repeated twice. */
    _retry?: boolean;
  }
}

// Empty means the page's own origin, where nginx or the Vite dev server forwards /api.
export const API_BASE_URL = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/api/v1`;

const TIMEOUT_MS = 20_000;

/** Client for logged-in pages. Adds the access token and refreshes it when it expires. */
export const api = axios.create({ baseURL: API_BASE_URL, timeout: TIMEOUT_MS });

/** Client for public pages. Never sends a token, refreshes one or redirects to login. */
export const publicApi = axios.create({ baseURL: API_BASE_URL, timeout: TIMEOUT_MS });

// A 401 from these means wrong credentials, not an expired access token.
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/google',
  '/auth/google/callback',
];

type AuthFailureHandler = () => void;
let authFailureHandler: AuthFailureHandler | null = null;

/**
 * Called after tokens are cleared because the session cannot be renewed.
 * AuthProvider uses it to go to /login without a page reload. Returns a cleanup function.
 */
export const onAuthFailure = (handler: AuthFailureHandler): (() => void) => {
  authFailureHandler = handler;
  return () => {
    if (authFailureHandler === handler) authFailureHandler = null;
  };
};

const failSession = (): void => {
  clearTokens();
  if (authFailureHandler) authFailureHandler();
  else window.location.assign('/login');
};

/** No answer, a rate limit or a server error: trying again later may work. */
const isTemporaryFailure = (error: unknown): boolean => {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === undefined || status === 429 || status >= 500;
};

const requestNewTokens = async (): Promise<string> => {
  const refreshToken = getRefreshToken();
  try {
    if (!refreshToken) throw new Error('No refresh token');
    const { data } = await publicApi.post<Token>('/auth/refresh', {
      refresh_token: refreshToken,
    });
    // The user logged out or switched account during the refresh: drop the old session.
    if (getRefreshToken() !== refreshToken) throw new Error('Session changed');
    setTokens(data);
    return data.access_token;
  } catch (error) {
    // Another tab may have rotated the token first. Then its tokens are the valid ones.
    const access = getAccessToken();
    if (access && getRefreshToken() !== refreshToken) return access;
    // Being offline or a server problem says nothing about the session, so keep it.
    if (!isTemporaryFailure(error)) failSession();
    throw error;
  }
};

/**
 * One tab refreshes at a time. A refresh token works only once, and the server ends
 * every session of the user when it sees the same one twice.
 */
const requestNewTokensInOneTab = async (): Promise<string> => {
  // Only available on HTTPS and localhost.
  if (!('locks' in navigator)) return requestNewTokens();
  const before = getAccessToken();
  return navigator.locks.request('feedbackhub-token-refresh', async () => {
    const current = getAccessToken();
    // Another tab refreshed while this one waited.
    if (current && current !== before) return current;
    return requestNewTokens();
  });
};

let refreshPromise: Promise<string> | null = null;

/** All requests that fail at the same time wait for one refresh. */
const refreshAccessToken = (): Promise<string> => {
  refreshPromise ??= requestNewTokensInOneTab().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
};

const bearer = (token: string): string => `Bearer ${token}`;

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.set('Authorization', bearer(token));
  return config;
});

const canRefresh = (config: InternalAxiosRequestConfig): boolean => {
  const path = (config.url ?? '').split('?')[0] ?? '';
  return !config._retry && !NO_REFRESH_PATHS.includes(path);
};

api.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error) || error.response?.status !== 401) throw error;
  const config = error.config;
  if (!config || !canRefresh(config)) throw error;

  config._retry = true;
  const current = getAccessToken();
  const alreadyRenewed =
    current !== null && config.headers.get('Authorization') !== bearer(current);
  if (!alreadyRenewed) {
    try {
      await refreshAccessToken();
    } catch (refreshError) {
      // A temporary failure must not look like a 401, which means logged out.
      throw isTemporaryFailure(refreshError) ? refreshError : error;
    }
  }
  return api(config);
});

// ---------- Errors ----------

const STATUS_MESSAGES: Record<number, string> = {
  401: 'Please log in again.',
  403: 'You do not have access to this.',
  404: 'We could not find what you were looking for.',
  409: 'This conflicts with existing data.',
  413: 'That is too large to send.',
  422: 'Some of the information is not valid.',
  429: 'Too many attempts. Please wait a minute and try again.',
  503: 'This feature is not available right now.',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isValidationItem = (value: unknown): value is ValidationErrorItem =>
  isRecord(value) && typeof value.msg === 'string' && Array.isArray(value.loc);

const getValidationItems = (error: unknown): ValidationErrorItem[] => {
  if (!axios.isAxiosError<unknown>(error)) return [];
  const data = error.response?.data;
  if (!isRecord(data) || !Array.isArray(data.detail)) return [];
  return data.detail.filter(isValidationItem);
};

const LOCATIONS = ['body', 'query', 'path', 'header', 'cookie'];

const fieldPath = (item: ValidationErrorItem): (string | number)[] =>
  LOCATIONS.includes(String(item.loc[0])) ? item.loc.slice(1) : item.loc;

const cleanMessage = (message: string): string => message.replace(/^Value error, /, '');

/** ['questions', 0, 'label'] becomes "Questions 1 label". */
const humanize = (path: (string | number)[]): string => {
  const text = path
    .map((part) => (typeof part === 'number' ? String(part + 1) : part.replace(/_/g, ' ')))
    .join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Turn anything thrown by `api` or `publicApi` into a message that can be shown to the user. */
export const getErrorMessage = (
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string => {
  if (!axios.isAxiosError<unknown>(error)) return fallback;
  if (!error.response) {
    return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
      ? 'The server took too long to answer. Please try again.'
      : 'We could not reach the server. Check your connection and try again.';
  }

  const items = getValidationItems(error);
  if (items.length > 0) {
    const messages = items.map((item) => {
      const field = humanize(fieldPath(item));
      const message = cleanMessage(item.msg);
      return field ? `${field}: ${message}` : message;
    });
    return [...new Set(messages)].join('. ');
  }

  const { data, status } = error.response;
  if (isRecord(data) && typeof data.detail === 'string' && data.detail) return data.detail;
  return STATUS_MESSAGES[status] ?? fallback;
};

/** 422 messages by field, such as `{ email: '...', 'questions.0.label': '...' }`. */
export const getFieldErrors = (error: unknown): Record<string, string> => {
  const errors: Record<string, string> = {};
  for (const item of getValidationItems(error)) {
    const key = fieldPath(item).join('.');
    if (key && !(key in errors)) errors[key] = cleanMessage(item.msg);
  }
  return errors;
};

/** HTTP status of the error, or undefined if the server did not answer. */
export const getErrorStatus = (error: unknown): number | undefined =>
  axios.isAxiosError(error) ? error.response?.status : undefined;

/** The `code` field of an API error, if it has one. */
export const getErrorCode = (error: unknown): string | undefined => {
  if (!axios.isAxiosError<unknown>(error)) return undefined;
  const data = error.response?.data;
  return isRecord(data) && typeof data.code === 'string' ? data.code : undefined;
};

export default api;
