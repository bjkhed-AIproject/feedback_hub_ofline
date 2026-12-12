import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { LoadingState } from '../ui/LoadingState';
import { getReturnPath } from './returnPath';

/**
 * Sends logged-in users to the page they came from, or the dashboard. This is also what
 * moves the user on after a successful login or registration.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <LoadingState label="Checking your session" minH="100dvh" />;
  if (user) return <Navigate to={getReturnPath(location.state)} replace />;
  return <>{children}</>;
}
