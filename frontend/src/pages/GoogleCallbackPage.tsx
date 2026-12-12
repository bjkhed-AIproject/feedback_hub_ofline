import { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import {
  describeGoogleError,
  takeOAuthRequest,
  type GoogleProblem,
} from '../components/auth/googleOAuth';
import { ErrorState } from '../components/ui/ErrorState';
import { GradientButton } from '../components/ui/GradientButton';
import { LoadingState } from '../components/ui/LoadingState';
import { useAuth } from '../hooks/useAuth';
import { authService } from '../services/authService';

type Result = { returnTo: string } | { problem: GoogleProblem };

const fail = (title: string, message: string): Result => ({ problem: { title, message } });

export default function GoogleCallbackPage() {
  const [params] = useSearchParams();
  const { loginWithTokens } = useAuth();
  const [result, setResult] = useState<Result | null>(null);
  // Google's code works once, and StrictMode runs effects twice.
  const hasStarted = useRef(false);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;

    const finishLogin = async (): Promise<Result> => {
      const request = takeOAuthRequest();
      const googleError = params.get('error');
      const code = params.get('code');
      const state = params.get('state');

      if (googleError === 'access_denied') {
        return fail('Google sign-in was cancelled', 'You can try again whenever you like.');
      }
      if (googleError) {
        return fail('Google sign-in did not work', 'Google reported a problem. Please try again.');
      }
      if (!code || !state || state !== request.state) {
        return fail(
          'This sign-in link is not valid',
          'It may have expired or been used already. Please start again from the login page.',
        );
      }
      try {
        await loginWithTokens(await authService.googleCallback({ code, state }));
        return { returnTo: request.returnTo };
      } catch (error) {
        return { problem: describeGoogleError(error) };
      }
    };

    void finishLogin().then(setResult);
  }, [params, loginWithTokens]);

  if (result && 'returnTo' in result) return <Navigate to={result.returnTo} replace />;

  return (
    <AuthLayout title={result ? 'Could not log in' : 'Logging in'}>
      {result ? (
        <>
          <ErrorState {...result.problem} />
          <GradientButton to="/login" size="lg">
            Back to login
          </GradientButton>
        </>
      ) : (
        <LoadingState label="Finishing your Google sign-in" minH="32" />
      )}
    </AuthLayout>
  );
}
