import axios from 'axios';
import { getErrorCode, getErrorMessage, getErrorStatus } from '../../services/api';
import { EMPTY_MESSAGE } from './answers';

export interface SubmitProblem {
  message: string;
  /** The contact field the message belongs to. */
  field?: 'name' | 'email';
  /** The form has changed, so only a reload helps. */
  needsReload?: boolean;
}

const KEPT = 'Your answers are still here.';

/** Seconds from a Retry-After header, if it has a usable number. */
const getRetryAfter = (error: unknown): number | undefined => {
  if (!axios.isAxiosError(error)) return undefined;
  const seconds = Number(error.response?.headers['retry-after']);
  return Number.isFinite(seconds) && seconds > 0 && seconds <= 3600 ? Math.ceil(seconds) : undefined;
};

const describeWait = (seconds: number | undefined): string => {
  if (seconds === undefined || seconds > 90) return 'a minute';
  if (seconds <= 1) return 'a moment';
  return `${seconds} seconds`;
};

/** A message for a customer, who cannot do anything about technical details. */
export const describeSubmitError = (error: unknown): SubmitProblem => {
  const status = getErrorStatus(error);
  if (status === undefined) {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return {
      message: isOffline
        ? `You seem to be offline. ${KEPT} Please send them again once you are connected.`
        : `We could not send your feedback. Check your connection and try again. ${KEPT}`,
    };
  }
  if (status === 429) {
    return {
      message: `Too many responses were sent from this connection. Please wait ${describeWait(getRetryAfter(error))} and try again. ${KEPT}`,
    };
  }
  if (status === 404) {
    return { message: 'Sorry, this form has stopped accepting feedback.' };
  }
  if (status === 422) {
    return { message: `Some answers could not be accepted. Please check them and try again.` };
  }
  if (status === 400) {
    const code = getErrorCode(error);
    if (code === 'UNKNOWN_QUESTION') {
      return {
        message:
          'This form was changed while you were answering. Please reload the page to see the new version. Your answers will be cleared.',
        needsReload: true,
      };
    }
    if (code === 'EMPTY_SUBMISSION') return { message: EMPTY_MESSAGE };
    if (code === 'INVALID_EMAIL') {
      return { message: 'Please check this email address, or leave it empty.', field: 'email' };
    }
    if (code === 'INVALID_NAME') {
      return { message: getErrorMessage(error, 'Please check your name.'), field: 'name' };
    }
    return { message: getErrorMessage(error, 'Please check your answers and try again.') };
  }
  return { message: `Something went wrong on our side. ${KEPT} Please try again in a moment.` };
};
