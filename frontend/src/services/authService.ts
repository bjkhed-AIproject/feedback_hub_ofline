import type {
  AuthProviders,
  GoogleAuthUrl,
  GoogleCallbackInput,
  LoginInput,
  ProfileInput,
  RegisterInput,
  Token,
  User,
} from '../types';
import { api, publicApi } from './api';

/** Calls to /auth/*. Components use `useAuth` for everything that changes the session. */
export const authService = {
  login: async (input: LoginInput): Promise<Token> => {
    const form = new URLSearchParams({ username: input.username, password: input.password });
    return (await publicApi.post<Token>('/auth/login', form)).data;
  },

  register: async (input: RegisterInput): Promise<User> =>
    (await publicApi.post<User>('/auth/register', input)).data,

  logout: async (refreshToken: string): Promise<void> => {
    await publicApi.post('/auth/logout', { refresh_token: refreshToken });
  },

  getMe: async (): Promise<User> => (await api.get<User>('/auth/me')).data,

  updateMe: async (input: ProfileInput): Promise<User> =>
    (await api.put<User>('/auth/me', input)).data,

  /** Sign-in methods the server offers besides email and password. */
  getProviders: async (): Promise<AuthProviders> =>
    (await publicApi.get<AuthProviders>('/auth/providers')).data,

  getGoogleUrl: async (): Promise<GoogleAuthUrl> =>
    (await publicApi.get<GoogleAuthUrl>('/auth/google')).data,

  googleCallback: async (input: GoogleCallbackInput): Promise<Token> =>
    (await publicApi.post<Token>('/auth/google/callback', input)).data,

  /** Leaves the app. Kept here so tests can replace it. */
  goTo: (url: string): void => window.location.assign(url),
};
