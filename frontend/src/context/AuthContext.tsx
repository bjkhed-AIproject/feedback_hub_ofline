import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from '../lib/tokens';
import { getErrorStatus, onAuthFailure } from '../services/api';
import { authService } from '../services/authService';
import type { ProfileInput, RegisterInput, Token, User } from '../types';

export interface AuthContextType {
  user: User | null;
  /** True while a stored session is being checked. */
  isLoading: boolean;
  /** Set when the stored session could not be checked. The tokens are kept for a retry. */
  sessionError: unknown;
  /** True after a deliberate log out, as opposed to an expired session. */
  hasLoggedOut: boolean;
  /** Checks the stored session again after a `sessionError`. */
  retrySession: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  /**
   * Creates the account and logs in. Rejects if the account was not created.
   * Resolves to false if it was created but logging in failed.
   */
  register: (input: RegisterInput) => Promise<boolean>;
  /** Starts a session with tokens from elsewhere, such as Google login. */
  loginWithTokens: (tokens: Token) => Promise<void>;
  /** Never rejects: the local session ends even if the server cannot be reached. */
  logout: () => Promise<void>;
  /** Loads the user again, for example after a profile change. */
  refreshUser: () => Promise<void>;
  updateProfile: (input: ProfileInput) => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(() => getAccessToken() !== null);
  const [sessionError, setSessionError] = useState<unknown>(null);
  const [hasLoggedOut, setHasLoggedOut] = useState(false);
  // Goes up whenever the session changes, so late answers for an old one are ignored.
  const sessionId = useRef(0);

  /** Forget the user and everything loaded for them, but leave the stored tokens alone. */
  const forgetUser = useCallback(
    (loggedOut: boolean) => {
      sessionId.current += 1;
      queryClient.clear();
      setUser(null);
      setSessionError(null);
      setIsLoading(false);
      setHasLoggedOut(loggedOut);
    },
    [queryClient],
  );

  const endSession = useCallback(
    (loggedOut: boolean) => {
      clearTokens();
      forgetUser(loggedOut);
    },
    [forgetUser],
  );

  useEffect(() => onAuthFailure(() => endSession(false)), [endSession]);

  const checkSession = useCallback(() => {
    sessionId.current += 1;
    const id = sessionId.current;
    const ifCurrent = (update: () => void) => {
      if (id !== sessionId.current) return;
      update();
      setIsLoading(false);
    };
    return authService.getMe().then(
      (me) => ifCurrent(() => setUser(me)),
      (error: unknown) =>
        ifCurrent(() => {
          if (getErrorStatus(error) === 401) endSession(false);
          else setSessionError(error);
        }),
    );
  }, [endSession]);

  // `isLoading` already starts as true when there is a session to check.
  useEffect(() => {
    if (getAccessToken() !== null) void checkSession();
  }, [checkSession]);

  const retrySession = useCallback(async () => {
    setIsLoading(true);
    setSessionError(null);
    await checkSession();
  }, [checkSession]);

  // Logging out in one tab logs out the others. Storage events only reach other tabs.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      const isRemoved =
        event.key === null || (event.key === 'refresh_token' && event.newValue === null);
      if (!isRemoved) return;
      forgetUser(true);
      // Someone may have logged in again before this tab got the event.
      if (getAccessToken() !== null) void retrySession();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [forgetUser, retrySession]);

  const loginWithTokens = useCallback(
    async (tokens: Token) => {
      queryClient.clear();
      setTokens(tokens);
      sessionId.current += 1;
      const id = sessionId.current;
      try {
        const me = await authService.getMe();
        if (id !== sessionId.current) return;
        setUser(me);
        setSessionError(null);
        setIsLoading(false);
        setHasLoggedOut(false);
      } catch (error) {
        if (id === sessionId.current) endSession(false);
        throw error;
      }
    },
    [endSession, queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) =>
      loginWithTokens(await authService.login({ username: email, password })),
    [loginWithTokens],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      await authService.register(input);
      try {
        await login(input.email, input.password);
        return true;
      } catch {
        return false;
      }
    },
    [login],
  );

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    endSession(true);
    if (!refreshToken) return;
    try {
      await authService.logout(refreshToken);
    } catch {
      // The local session is already gone, and the token expires by itself.
    }
  }, [endSession]);

  /** Shows the user that `request` returns, unless the session changed meanwhile. */
  const applyUser = useCallback(async (request: Promise<User>) => {
    const id = sessionId.current;
    const me = await request;
    if (id === sessionId.current) setUser(me);
  }, []);

  const refreshUser = useCallback(() => applyUser(authService.getMe()), [applyUser]);

  const updateProfile = useCallback(
    (input: ProfileInput) => applyUser(authService.updateMe(input)),
    [applyUser],
  );

  const value = useMemo(
    () => ({
      user,
      isLoading,
      sessionError,
      hasLoggedOut,
      retrySession,
      login,
      register,
      loginWithTokens,
      logout,
      refreshUser,
      updateProfile,
    }),
    [
      user,
      isLoading,
      sessionError,
      hasLoggedOut,
      retrySession,
      login,
      register,
      loginWithTokens,
      logout,
      refreshUser,
      updateProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
