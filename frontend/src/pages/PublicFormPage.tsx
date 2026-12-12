import { Heading, Stack, VisuallyHidden } from '@chakra-ui/react';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { FeedbackForm } from '../components/public/FeedbackForm';
import { FormUnavailable } from '../components/public/FormUnavailable';
import { PublicShell } from '../components/public/PublicShell';
import { sessionStore } from '../components/public/sessionStore';
import { ThankYou } from '../components/public/ThankYou';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingState } from '../components/ui/LoadingState';
import { usePublicForm, useReportScan } from '../hooks/usePublicForm';
import { getErrorStatus } from '../services/api';

// Customers have no account: this page must never use AuthProvider, the `api` client or
// dashboard code. It is its own chunk in App.tsx.

interface Submitted {
  title: string;
  message: string | null;
}

const submittedKey = (publicId: string): string => `feedbackhub:submitted:${publicId}`;

/** A reload or the back button shows the thank-you screen again, rather than the form. */
const readSubmitted = (publicId: string): Submitted | null => {
  const stored = sessionStore.get(submittedKey(publicId));
  if (stored === null) return null;
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value === 'object' && value !== null && 'title' in value) {
      const { title, message } = value as Record<string, unknown>;
      return {
        title: typeof title === 'string' ? title : 'Feedback',
        message: typeof message === 'string' ? message : null,
      };
    }
  } catch {
    // Damaged: show the form.
  }
  return null;
};

function PublicForm({ publicId, src }: { publicId: string; src: string | null }) {
  const [submitted, setSubmitted] = useState(() => readSubmitted(publicId));
  // A new key gives a new, empty form after "Send another response".
  const [round, setRound] = useState(0);
  const { data: form, error, refetch, isFetching } = usePublicForm(publicId);
  useReportScan(publicId, src);

  if (submitted) {
    return (
      <PublicShell title={submitted.title}>
        <ThankYou
          message={submitted.message}
          onRestart={() => {
            sessionStore.remove(submittedKey(publicId));
            setSubmitted(null);
            setRound((current) => current + 1);
          }}
        />
      </PublicShell>
    );
  }
  if (error && getErrorStatus(error) === 404) return <FormUnavailable />;
  if (!form) {
    return (
      <PublicShell title="Feedback">
        {error ? (
          <Stack gap="4">
            <Heading as="h1" size="xl">
              The form could not be loaded
            </Heading>
            <ErrorState
              title="Please try again"
              message={
                getErrorStatus(error) === undefined
                  ? 'Check your internet connection and try again.'
                  : 'Something went wrong on our side. Please try again in a moment.'
              }
              onRetry={isFetching ? undefined : () => void refetch()}
            />
          </Stack>
        ) : (
          <>
            <VisuallyHidden asChild>
              <h1>Feedback form</h1>
            </VisuallyHidden>
            <LoadingState label="Loading the form" />
          </>
        )}
      </PublicShell>
    );
  }
  return (
    <PublicShell title={form.title}>
      <FeedbackForm
        key={round}
        form={form}
        src={src}
        onSubmitted={({ thank_you_message }) => {
          const done = { title: form.title, message: thank_you_message };
          sessionStore.set(submittedKey(publicId), JSON.stringify(done));
          setSubmitted(done);
          window.scrollTo({ top: 0 });
        }}
      />
    </PublicShell>
  );
}

export default function PublicFormPage() {
  const { publicId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const src = searchParams.get('src') || null;
  return <PublicForm key={publicId} publicId={publicId} src={src} />;
}
