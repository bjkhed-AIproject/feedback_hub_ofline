import { Box, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { MeshBackground } from '../layout/MeshBackground';
import { PageWrapper } from '../layout/PageWrapper';
import { GlassCard } from '../ui/GlassCard';

export interface PublicShellProps {
  /** Browser tab title. */
  title: string;
  children: ReactNode;
}

/** The frame of every public page: its own `<main>`, sized for a phone first. */
export function PublicShell({ title, children }: PublicShellProps) {
  return (
    <Box as="main" minH="100dvh" px={{ base: '3', sm: '4' }} py={{ base: '4', sm: '10' }}>
      <MeshBackground />
      <PageWrapper title={title} hideHeading maxW="xl" mx="auto">
        <GlassCard hoverable={false} p={{ base: '5', sm: '8' }}>
          {children}
        </GlassCard>
        <Text textAlign="center" textStyle="xs" color="fg.muted" mt="4">
          Powered by FeedbackHub
        </Text>
      </PageWrapper>
    </Box>
  );
}
