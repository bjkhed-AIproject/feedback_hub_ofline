import { Alert, Button } from '@chakra-ui/react';
import { getErrorMessage } from '../../services/api';

export interface ErrorStateProps {
  title?: string;
  /** The thrown value. It is turned into a readable message. */
  error?: unknown;
  /** Shown instead of the message from `error`. */
  message?: string;
  /** Adds a "Try again" button. */
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Something went wrong',
  error,
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <Alert.Root status="error" role="alert" rounded="xl" alignItems="center" flexWrap="wrap">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{title}</Alert.Title>
        <Alert.Description>{message ?? getErrorMessage(error, 'Please try again.')}</Alert.Description>
      </Alert.Content>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Alert.Root>
  );
}
