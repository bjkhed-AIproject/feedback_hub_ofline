import { Link as ChakraLink } from '@chakra-ui/react';
import { Link, useLocation } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { GoogleLoginButton } from '../components/auth/GoogleLoginButton';
import { GuestOnly } from '../components/auth/GuestOnly';
import { RegisterForm } from '../components/auth/RegisterForm';
import { keepReturnState } from '../components/auth/returnPath';

export default function RegisterPage() {
  const location = useLocation();

  return (
    <GuestOnly>
      <AuthLayout
        title="Create account"
        description="Start collecting feedback in minutes."
        footer={
          <>
            Already have an account?{' '}
            <ChakraLink asChild color="colorPalette.fg" fontWeight="medium">
              <Link to="/login" state={keepReturnState(location.state)}>
                Log in
              </Link>
            </ChakraLink>
          </>
        }
      >
        <RegisterForm />
        <GoogleLoginButton />
      </AuthLayout>
    </GuestOnly>
  );
}
