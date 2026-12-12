import { Button, Heading, RadioGroup, Stack, Text } from '@chakra-ui/react';
import { LuLogOut, LuUser } from 'react-icons/lu';
import { Link } from 'react-router-dom';
import { PageWrapper } from '../components/layout/PageWrapper';
import { GlassCard } from '../components/ui/GlassCard';
import type { ColorModePreference } from '../context/ColorModeContext';
import { useAuth } from '../hooks/useAuth';
import { useColorMode } from '../hooks/useColorMode';

const COLOR_MODES: { value: ColorModePreference; label: string }[] = [
  { value: 'system', label: 'Same as my device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { preference, setPreference } = useColorMode();

  return (
    <PageWrapper title="Settings">
      <Stack gap="6" maxW="2xl">
        <GlassCard>
          <RadioGroup.Root
            value={preference}
            onValueChange={({ value }) => {
              const mode = COLOR_MODES.find((option) => option.value === value);
              if (mode) setPreference(mode.value);
            }}
          >
            <RadioGroup.Label fontWeight="semibold" textStyle="lg">
              Color mode
            </RadioGroup.Label>
            <Stack direction={{ base: 'column', sm: 'row' }} gap={{ base: '3', sm: '6' }} mt="3">
              {COLOR_MODES.map(({ value, label }) => (
                <RadioGroup.Item key={value} value={value}>
                  <RadioGroup.ItemHiddenInput />
                  <RadioGroup.ItemIndicator />
                  <RadioGroup.ItemText>{label}</RadioGroup.ItemText>
                </RadioGroup.Item>
              ))}
            </Stack>
          </RadioGroup.Root>
        </GlassCard>

        <GlassCard>
          <Heading as="h2" size="lg">
            Account
          </Heading>
          {user && (
            <Text color="fg.muted" mt="1" overflowWrap="anywhere">
              Logged in as {user.email}
            </Text>
          )}
          <Stack direction={{ base: 'column', sm: 'row' }} gap="3" mt="4">
            <Button asChild variant="outline" rounded="full" _active={{ transform: 'scale(0.98)' }}>
              <Link to="/profile">
                <LuUser aria-hidden /> Edit profile
              </Link>
            </Button>
            <Button
              variant="outline"
              colorPalette="red"
              rounded="full"
              _active={{ transform: 'scale(0.98)' }}
              onClick={() => void logout()}
            >
              <LuLogOut aria-hidden /> Log out
            </Button>
          </Stack>
        </GlassCard>
      </Stack>
    </PageWrapper>
  );
}
