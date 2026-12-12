import { Button } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { LuRotateCw } from 'react-icons/lu';
import { useAnalyzeSentiment } from '../../hooks/useResponses';
import type { Response } from '../../types';

/** One analysis can take about 1.5 minutes, so an earlier retry would only pay twice. */
const PENDING_RETRY_AFTER_MS = 2 * 60_000;

export interface RetryAnalysisButtonProps {
  response: Response;
  /** Called when the analysis has started and the button is about to disappear. */
  onStarted: () => void;
}

/** Shown for a failed analysis, and for one that has been pending for too long. */
export function RetryAnalysisButton({ response, onStarted }: RetryAnalysisButtonProps) {
  const analyze = useAnalyzeSentiment();
  const { status } = response.sentiment;
  const [startedAt, setStartedAt] = useState(() => Date.parse(response.submitted_at));
  // The start whose waiting time is over. A retry sets a new start, which begins a new wait.
  const [overdueStart, setOverdueStart] = useState<number | null>(null);

  useEffect(() => {
    if (status !== 'pending') return undefined;
    const left = startedAt + PENDING_RETRY_AFTER_MS - Date.now();
    // Limited, because this device's clock may differ from the server's.
    const delay = Math.min(Math.max(left, 0), PENDING_RETRY_AFTER_MS);
    const timer = setTimeout(() => setOverdueStart(startedAt), delay);
    return () => clearTimeout(timer);
  }, [status, startedAt]);

  const canRetry = status === 'failed' || (status === 'pending' && overdueStart === startedAt);
  if (!canRetry) return null;

  const retry = () =>
    analyze.mutate(response, {
      onSuccess: () => {
        setStartedAt(Date.now());
        onStarted();
      },
    });

  return (
    <Button size="xs" variant="outline" loading={analyze.isPending} onClick={retry}>
      <LuRotateCw aria-hidden /> Retry analysis
    </Button>
  );
}
