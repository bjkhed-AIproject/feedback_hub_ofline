import { Stack } from '@chakra-ui/react';
import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage, getErrorStatus, getFieldErrors } from '../../services/api';
import { AnimatedInput } from '../ui/AnimatedInput';
import { ErrorState } from '../ui/ErrorState';
import { GradientButton } from '../ui/GradientButton';
import { PasswordInput } from './PasswordInput';
import { keepReturnState } from './returnPath';
import { useFieldErrors } from './useFieldErrors';
import { checkEmail, checkName, checkNewPassword } from './validation';

/** GuestOnly leaves the page after a successful registration. */
export function RegisterForm() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { fieldProps, showErrors, clearError } = useFieldErrors(['full_name', 'email', 'password']);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);
    const name = fullName.trim();
    const trimmedEmail = email.trim();
    const isInvalid = showErrors({
      full_name: checkName(name),
      email: checkEmail(trimmedEmail),
      password: checkNewPassword(password),
    });
    if (isInvalid) return;

    setIsSubmitting(true);
    try {
      const isLoggedIn = await register({
        email: trimmedEmail,
        password,
        full_name: name || null,
      });
      if (!isLoggedIn) {
        await navigate('/login', {
          replace: true,
          state: { ...keepReturnState(location.state), registeredEmail: trimmedEmail },
        });
      }
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      const isShown = showErrors({
        full_name: fieldErrors.full_name,
        email: getErrorStatus(error) === 409 ? getErrorMessage(error) : fieldErrors.email,
        password: fieldErrors.password,
      });
      if (!isShown) setFormError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)}>
      <Stack gap="5">
        {formError && <ErrorState title="Could not create your account" message={formError} />}
        <AnimatedInput
          {...fieldProps('full_name')}
          label="Full name (optional)"
          autoComplete="name"
          value={fullName}
          onChange={(event) => {
            setFullName(event.target.value);
            clearError('full_name');
          }}
        />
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
          helperText="At least 8 characters."
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            clearError('password');
          }}
        />
        <GradientButton
          type="submit"
          size="lg"
          loading={isSubmitting}
          loadingText="Creating account"
        >
          Create account
        </GradientButton>
      </Stack>
    </form>
  );
}
