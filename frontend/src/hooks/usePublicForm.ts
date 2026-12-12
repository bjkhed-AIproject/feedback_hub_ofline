import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { sessionStore } from '../components/public/sessionStore';
import { queryKeys } from '../lib/queryKeys';
import { publicFormService } from '../services/publicFormService';
import type { SubmitInput } from '../types';

/** A published form, as customers see it. Uses no login. */
export const usePublicForm = (publicId: string) =>
  useQuery({
    queryKey: queryKeys.publicForm(publicId),
    queryFn: () => publicFormService.get(publicId),
    // Customers fill it in once; a refetch while they type would only cost data.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

const scanKey = (publicId: string, src: string): string =>
  `feedbackhub:scan:${publicId}:${src}`;

/**
 * Counts a QR code scan once per browser session, form and code. Does nothing without
 * `src`. Runs next to the form request, never before it, and failures stay silent.
 */
export const useReportScan = (publicId: string, src: string | null) => {
  useEffect(() => {
    if (!src) return;
    const key = scanKey(publicId, src);
    // Also stops StrictMode's second effect run, which sees the mark of the first.
    if (sessionStore.get(key) !== null) return;
    sessionStore.set(key, '1');
    publicFormService.reportScan(publicId, { src }).catch(() => {
      // Not counted. A reload may count it, which is better than never.
      sessionStore.remove(key);
    });
  }, [publicId, src]);
};

export const useSubmitResponse = (publicId: string) =>
  useMutation({
    mutationFn: (input: SubmitInput) => publicFormService.submit(publicId, input),
  });
