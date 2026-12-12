import { Button, Center, Stack } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ErrorState } from '../ui/ErrorState';
import { LoadingState } from '../ui/LoadingState';

interface ProtectedRouteProps {
  /** Defaults to the nested routes. */
  children?: ReactNode;
}

/**
 * Sends visitors to /login. The page they wanted is in `location.state.from`, except after
 * logging out: the next user should not land on the previous user's page.
 */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading, sessionError, hasLoggedOut, retrySession, logout } = useAuth();
  const location = useLocation();

  if (isLoading) return <LoadingState label="Checking your session" minH="100dvh" />;
  if (user) return <>{children ?? <Outlet />}</>;
  if (sessionError) {
    return (
      <Center as="main" minH="100dvh" px="4">
        <Stack gap="4" maxW="lg" w="full">
          <ErrorState
            title="We could not check your session"
            error={sessionError}
            onRetry={() => void retrySession()}
          />
          <Button variant="ghost" alignSelf="center" onClick={() => void logout()}>
            Log out
          </Button>
        </Stack>
      </Center>
    );
  }
  return <Navigate to="/login" replace state={hasLoggedOut ? null : { from: location }} />;
}
