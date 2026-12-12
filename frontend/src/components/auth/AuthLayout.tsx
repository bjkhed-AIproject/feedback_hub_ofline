import { Box, Center, Heading, Stack, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { Logo } from '../layout/Logo';
import { MeshBackground } from '../layout/MeshBackground';
import { PageWrapper } from '../layout/PageWrapper';
import { GlassCard } from '../ui/GlassCard';

interface AuthLayoutProps {
  title: string;
  description?: string;
  /** Shown below the card. */
  footer?: ReactNode;
  children: ReactNode;
}

/** Centered card for the pages outside the app layout. */
export function AuthLayout({ title, description, footer, children }: AuthLayoutProps) {
  return (
    <Box as="main">
      <MeshBackground />
      <Center minH="100dvh" px="4" py="8">
        <PageWrapper title={title} hideHeading w="full" maxW="md">
          <Stack gap="6">
            <Center>
              <Logo />
            </Center>
            <GlassCard hoverable={false}>
              <Stack gap="6">
                <Box>
                  <Heading as="h1" size="2xl">
                    {title}
                  </Heading>
                  {description && (
                    <Text color="fg.muted" mt="1">
                      {description}
                    </Text>
                  )}
                </Box>
                {children}
              </Stack>
            </GlassCard>
            {footer && (
              <Text textAlign="center" color="fg.muted">
                {footer}
              </Text>
            )}
          </Stack>
        </PageWrapper>
      </Center>
    </Box>
  );
}
