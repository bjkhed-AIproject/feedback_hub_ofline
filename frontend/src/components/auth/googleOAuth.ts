import { getErrorMessage, getErrorStatus } from '../../services/api';
import { safePath } from './returnPath';

const STATE_KEY = 'google_oauth_state';
const RETURN_KEY = 'google_oauth_return_to';

export const saveOAuthRequest = (state: string, returnTo: string): void => {
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(RETURN_KEY, returnTo);
};

/** Reads and removes the stored request, so every state is used at most once. */
export const takeOAuthRequest = (): { state: string | null; returnTo: string } => {
  const state = sessionStorage.getItem(STATE_KEY);
  const returnTo = safePath(sessionStorage.getItem(RETURN_KEY));
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  return { state, returnTo };
};

export interface GoogleProblem {
  title: string;
  message: string;
}

export const describeGoogleError = (error: unknown): GoogleProblem =>
  getErrorStatus(error) === 503
    ? {
        title: "Google sign-in isn't set up",
        message: 'Please use your email and password instead.',
      }
    : { title: 'Google sign-in did not work', message: getErrorMessage(error) };
