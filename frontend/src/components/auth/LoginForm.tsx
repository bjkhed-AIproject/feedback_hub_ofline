import { Stack } from '@chakra-ui/react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage, getErrorStatus, getFieldErrors } from '../../services/api';
import { AnimatedInput } from '../ui/AnimatedInput';
import { ErrorState } from '../ui/ErrorState';
import { GradientButton } from '../ui/GradientButton';
import { PasswordInput } from './PasswordInput';
import { useFieldErrors } from './useFieldErrors';
import { checkEmail } from './validation';

/** GuestOnly leaves the page after a successful login. */
export function LoginForm({ initialEmail = '' }: { initialEmail?: string }) {
  const { login } = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { fieldProps, showErrors, clearError } = useFieldErrors(['email', 'password']);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);
    const trimmedEmail = email.trim();
    const isInvalid = showErrors({
      email: checkEmail(trimmedEmail),
      password: password ? undefined : 'Enter your password.',
    });
    if (isInvalid) return;

    setIsSubmitting(true);
    try {
      await login(trimmedEmail, password);
    } catch (error) {
      // The API calls the email "username".
      const { username, password: passwordError } = getFieldErrors(error);
      if (!showErrors({ email: username, password: passwordError })) {
        setFormError(
          getErrorStatus(error) === 401
            ? 'The email or password is not correct.'
            : getErrorMessage(error),
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)}>
      <Stack gap="5">
        {formError && <ErrorState title="Could not log in" message={formError} />}
        <AnimatedInput
          {...fieldProps('email')}
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            clearError('email');
          }}
        />
        <PasswordInput
          {...fieldProps('password')}
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            clearError('password');
          }}
        />
        <GradientButton type="submit" size="lg" loading={isSubmitting} loadingText="Logging in">
          Log in
        </GradientButton>
      </Stack>
    </form>
  );
}
