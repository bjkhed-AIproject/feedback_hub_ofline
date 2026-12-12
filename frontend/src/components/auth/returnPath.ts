const DEFAULT_PATH = '/dashboard';
const AUTH_PATHS = ['/login', '/register', '/auth/callback'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Accepts only paths inside the app that do not lead back to a login page. */
export const safePath = (path: string | null): string => {
  if (!path || !/^\/(?![/\\])/.test(path)) return DEFAULT_PATH;
  const pathname = path.split(/[?#]/)[0] ?? '';
  return AUTH_PATHS.includes(pathname) ? DEFAULT_PATH : path;
};

/** Where to go after login, from the `location.state` that ProtectedRoute sets. */
export const getReturnPath = (state: unknown): string => {
  const from = isRecord(state) ? state.from : undefined;
  if (!isRecord(from)) return DEFAULT_PATH;
  return safePath(`${text(from.pathname)}${text(from.search)}${text(from.hash)}`);
};

/** The part of `location.state` to pass on when moving between login and register. */
export const keepReturnState = (state: unknown): { from: unknown } | null =>
  isRecord(state) && state.from ? { from: state.from } : null;

/** Set when registration worked but the automatic login after it did not. */
export const getRegisteredEmail = (state: unknown): string | null =>
  isRecord(state) && typeof state.registeredEmail === 'string' ? state.registeredEmail : null;
