import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { queryKeys } from '../lib/queryKeys';
import { toast } from '../lib/toast';
import { getErrorMessage, getErrorStatus } from '../services/api';
import { responseService } from '../services/responseService';
import type { Page, Response, ResponseListParams } from '../types';

export const POLL_INTERVAL_MS = 5_000;
/** One analysis can take about 1.5 minutes. After this, the server has probably lost it. */
export const POLL_LIMIT_MS = 4 * 60_000;

type ResponseRef = Pick<Response, 'id' | 'form_id'>;

/** Decides how soon to ask again while a listed response is being analyzed. */
const usePendingInterval = () => {
  const pendingSince = useRef(new Map<number, number>());
  return useCallback((page: Page<Response> | undefined): number | false => {
    const since = pendingSince.current;
    const now = Date.now();
    let isWaiting = false;
    for (const { id, sentiment } of page?.items ?? []) {
      if (sentiment.status !== 'pending') {
        since.delete(id);
        continue;
      }
      const start = since.get(id) ?? now;
      since.set(id, start);
      if (now - start < POLL_LIMIT_MS) isWaiting = true;
    }
    return isWaiting ? POLL_INTERVAL_MS : false;
  }, []);
};

interface UseResponsesOptions {
  enabled?: boolean;
}

/**
 * One page of a form's responses. A null id never calls the API.
 * Refetches by itself for a few minutes while a listed response is being analyzed.
 */
export const useResponses = (
  formId: number | null,
  params: ResponseListParams = {},
  { enabled = true }: UseResponsesOptions = {},
) => {
  const getInterval = usePendingInterval();
  return useQuery({
    queryKey: queryKeys.responses.list(formId ?? 0, params),
    queryFn: () => responseService.list(formId ?? 0, params),
    enabled: enabled && formId !== null,
    refetchInterval: (query) => getInterval(query.state.data),
    // Keeps the old page visible while the next one loads, but never another form's responses.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === formId ? previous : undefined,
  });
};

/** Shares its cache with the QR tab. */
export const useQRCodeOptions = (formId: number) =>
  useQuery({
    queryKey: queryKeys.qrCodes.list(formId),
    queryFn: () => responseService.listQRCodes(formId),
  });

// ---------- Mutations ----------

const refreshResponses = (queryClient: QueryClient, { id, form_id }: ResponseRef) => {
  void queryClient.invalidateQueries({ queryKey: queryKeys.responses.detail(id) });
  return queryClient.invalidateQueries({ queryKey: queryKeys.responses.byForm(form_id) });
};

export const useDeleteResponse = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: ResponseRef) => {
      try {
        await responseService.remove(id);
      } catch (error) {
        // Already deleted, for example in another tab.
        if (getErrorStatus(error) !== 404) throw error;
      }
    },
    onSuccess: (_, response) => {
      toast.success('Response deleted');
      // All of these contain response counts.
      for (const queryKey of [
        queryKeys.forms.detail(response.form_id),
        queryKeys.forms.list(),
        queryKeys.qrCodes.list(response.form_id),
        queryKeys.analytics.all,
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      // Awaited, so the dialog stays busy until the response has left the list.
      return refreshResponses(queryClient, response);
    },
    onError: (error) => toast.error('Could not delete the response', getErrorMessage(error)),
  });
};

/** Run the sentiment analysis again. */
export const useAnalyzeSentiment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: ResponseRef) => responseService.analyze(id),
    onSuccess: async (sentiment, { id, form_id }) => {
      const queryKey = queryKeys.responses.byForm(form_id);
      // An older answer still on its way must not bring the old status back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueriesData<Page<Response>>({ queryKey }, (page) =>
        page && {
          ...page,
          items: page.items.map((item) => (item.id === id ? { ...item, sentiment } : item)),
        },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.responses.detail(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
    },
    onError: (error, response) => {
      const status = getErrorStatus(error);
      if (status === 409) {
        toast.info('Nothing to analyze', 'This response has no text.');
      } else if (status === 429) {
        toast.warning('Too many analyses at once', 'Please wait a minute and try again.');
      } else {
        toast.error('Could not start the analysis', getErrorMessage(error));
      }
      // The list is out of date: the response has changed or is gone.
      if (status === 409 || status === 404) void refreshResponses(queryClient, response);
    },
  });
};
