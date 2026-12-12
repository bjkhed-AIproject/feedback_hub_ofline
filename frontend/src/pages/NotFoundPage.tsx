import { Center } from '@chakra-ui/react';
import { LuMapPinOff } from 'react-icons/lu';
import { PageWrapper } from '../components/layout/PageWrapper';
import { EmptyState } from '../components/ui/EmptyState';
import { GradientButton } from '../components/ui/GradientButton';

export default function NotFoundPage() {
  return (
    <Center as="main" minH="100dvh" px="4">
      <PageWrapper title="Page not found">
        <EmptyState
          icon={<LuMapPinOff />}
          title="This page does not exist"
          description="The link may be wrong, or the page may have moved."
          action={<GradientButton to="/dashboard">Go to the dashboard</GradientButton>}
        />
      </PageWrapper>
    </Center>
  );
}
