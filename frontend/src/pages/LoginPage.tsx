import { Alert, Link as ChakraLink } from '@chakra-ui/react';
import { Link, useLocation } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { GoogleLoginButton } from '../components/auth/GoogleLoginButton';
import { GuestOnly } from '../components/auth/GuestOnly';
import { LoginForm } from '../components/auth/LoginForm';
import { getRegisteredEmail, keepReturnState } from '../components/auth/returnPath';

export default function LoginPage() {
  const location = useLocation();
  const registeredEmail = getRegisteredEmail(location.state);

  return (
    <GuestOnly>
      <AuthLayout
        title="Log in"
        description="Welcome back to FeedbackHub."
        footer={
          <>
            New here?{' '}
            <ChakraLink asChild color="colorPalette.fg" fontWeight="medium">
              <Link to="/register" state={keepReturnState(location.state)}>
                Create an account
              </Link>
            </ChakraLink>
          </>
        }
      >
        {registeredEmail && (
          <Alert.Root status="success" role="status" rounded="xl">
            <Alert.Indicator />
            <Alert.Title>Your account was created. Please log in.</Alert.Title>
          </Alert.Root>
        )}
        <LoginForm initialEmail={registeredEmail ?? ''} />
        <GoogleLoginButton />
      </AuthLayout>
    </GuestOnly>
  );
}
