import { QueryClient } from '@tanstack/react-query';
import { getErrorStatus } from '../services/api';

const MAX_RETRIES = 2;

/** Retry network and server errors only. A 4xx gives the same answer every time. */
const shouldRetry = (failureCount: number, error: Error): boolean => {
  const status = getErrorStatus(error);
  if (status !== undefined && status < 500) return false;
  return failureCount < MAX_RETRIES;
};

export const createQueryClient = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: shouldRetry },
      mutations: { retry: false },
    },
  });
