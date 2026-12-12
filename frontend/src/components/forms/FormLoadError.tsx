import { LuFileQuestion } from 'react-icons/lu';
import { getErrorStatus } from '../../services/api';
import { PageWrapper } from '../layout/PageWrapper';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { GradientButton } from '../ui/GradientButton';

export interface FormLoadErrorProps {
  /** Leave out for an invalid id, which counts as not found. */
  error?: unknown;
  onRetry?: () => void;
}

/** Page content for a form that does not exist or could not be loaded. */
export function FormLoadError({ error, onRetry }: FormLoadErrorProps) {
  if (error && getErrorStatus(error) !== 404) {
    return (
      <PageWrapper title="Form">
        <ErrorState title="Could not load this form" error={error} onRetry={onRetry} />
      </PageWrapper>
    );
  }
  return (
    <PageWrapper title="Form not found">
      <EmptyState
        icon={<LuFileQuestion />}
        title="This form does not exist"
        description="It may have been deleted, or the link may be wrong."
        action={<GradientButton to="/forms">Back to your forms</GradientButton>}
      />
    </PageWrapper>
  );
}
