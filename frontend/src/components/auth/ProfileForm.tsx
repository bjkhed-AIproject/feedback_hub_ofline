import { Avatar, HStack, Stack, Text } from '@chakra-ui/react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { toast } from '../../lib/toast';
import { getErrorMessage, getFieldErrors } from '../../services/api';
import type { User } from '../../types';
import { AnimatedInput } from '../ui/AnimatedInput';
import { ErrorState } from '../ui/ErrorState';
import { GradientButton } from '../ui/GradientButton';
import { useFieldErrors } from './useFieldErrors';
import { checkName } from './validation';

export function ProfileForm({ user }: { user: User }) {
  const { updateProfile } = useAuth();
  const [fullName, setFullName] = useState(user.full_name ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const { fieldProps, showErrors, clearError } = useFieldErrors(['full_name']);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    setFormError(null);
    const name = fullName.trim();
    if (showErrors({ full_name: checkName(name) })) return;

    setIsSaving(true);
    try {
      await updateProfile({ full_name: name || null });
      toast.success('Profile saved');
    } catch (error) {
      if (!showErrors({ full_name: getFieldErrors(error).full_name })) {
        setFormError(getErrorMessage(error));
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)}>
      <Stack gap="6">
        <HStack gap="4">
          <Avatar.Root size="2xl" colorPalette="brand">
            <Avatar.Fallback name={user.full_name ?? user.email} />
            {/* Google refuses avatar requests that carry some referrers. */}
            {user.avatar_url && (
              <Avatar.Image src={user.avatar_url} alt="Your avatar" referrerPolicy="no-referrer" />
            )}
          </Avatar.Root>
          <Stack gap="0" minW="0">
            {user.full_name && (
              <Text fontWeight="semibold" truncate>
                {user.full_name}
              </Text>
            )}
            <Text color="fg.muted" truncate>
              {user.email}
            </Text>
          </Stack>
        </HStack>
        {formError && <ErrorState title="Could not save your profile" message={formError} />}
        <AnimatedInput
          {...fieldProps('full_name')}
          label="Full name"
          autoComplete="name"
          value={fullName}
          onChange={(event) => {
            setFullName(event.target.value);
            clearError('full_name');
          }}
        />
        <AnimatedInput
          label="Email"
          type="email"
          autoComplete="email"
          value={user.email}
          readOnly
          helperText="Your email address cannot be changed."
        />
        <GradientButton
          type="submit"
          alignSelf="flex-start"
          loading={isSaving}
          loadingText="Saving"
        >
          Save changes
        </GradientButton>
      </Stack>
    </form>
  );
}
